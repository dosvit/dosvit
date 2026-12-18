import { z } from 'zod'

import { checksumJson } from './canonical-json'
import { identityMigrationFeatureKey } from './identity/identity-migration-source'
import {
  type CutoverEvidenceEntry,
  checksumMigrationCutoverPlan,
} from './migration-cutover-evidence'
import { loadCutoverEvidence } from './migration-cutover-evidence-store'
import {
  type MigrationCutoverPlan,
  parseMigrationCutoverPlan,
} from './migration-cutover-plan'
import type { JsonValue } from './migration-model'
import {
  checksumMunicipalityFreshTargetBundle,
  type MunicipalityFreshTargetBundle,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const migrationKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)

const prerequisiteStateSchema = z
  .object({
    manifestChecksum: checksumSchema,
    reconciliationChecksum: checksumSchema,
    completionEvidenceChecksum: checksumSchema,
  })
  .strict()

const signingKeyIdsSchema = z
  .object({
    execution: checksumSchema,
    approval: checksumSchema,
    rollback: checksumSchema,
  })
  .strict()

const artifactBindingFields = {
  municipalityId: z.string().uuid(),
  municipalityKey: migrationKeySchema,
  bundleChecksum: checksumSchema,
  scopeId: z.string().min(1).max(260),
  planChecksum: checksumSchema,
  manifestChecksum: checksumSchema,
  reconciliationChecksum: checksumSchema,
  completionEvidenceChecksum: checksumSchema,
  journalHeadChecksum: checksumSchema,
  journalEntryCount: z.number().int().positive().max(100),
  evidenceSequence: z.number().int().positive().max(100),
  evidenceRefChecksum: checksumSchema,
  migrationResultChecksum: checksumSchema,
  finalEvidenceSignerKeyId: checksumSchema,
  signingKeyIds: signingKeyIdsSchema,
  artifactBindingChecksum: checksumSchema,
}

const coreArtifactBindingSchema = z
  .object({
    scope: z.literal('core'),
    featureKey: z.literal('core-shell'),
    ...artifactBindingFields,
  })
  .strict()

const identityArtifactBindingSchema = z
  .object({
    scope: z.literal('identity'),
    featureKey: z.literal(identityMigrationFeatureKey),
    ...artifactBindingFields,
  })
  .strict()

export const municipalityPrerequisiteEvidenceVerificationSchema = z
  .object({
    kind: z.literal(
      'dosvit-municipality-prerequisite-evidence-verification/v1',
    ),
    municipalityId: z.string().uuid(),
    municipalityKey: migrationKeySchema,
    bundleChecksum: checksumSchema,
    prerequisites: z
      .object({
        core: prerequisiteStateSchema,
        identity: prerequisiteStateSchema,
      })
      .strict(),
    artifacts: z
      .object({
        core: coreArtifactBindingSchema,
        identity: identityArtifactBindingSchema,
      })
      .strict(),
    verificationChecksum: checksumSchema,
  })
  .strict()

export type MunicipalityPrerequisiteEvidenceVerification = z.infer<
  typeof municipalityPrerequisiteEvidenceVerificationSchema
>

export type MunicipalityPrerequisiteEvidenceWorkspace = {
  readonly plan: unknown
  readonly directory: string
}

export type MunicipalityPrerequisiteEvidenceErrorCode =
  | 'PREREQUISITE_ARTIFACT_INVALID'
  | 'PREREQUISITE_BUNDLE_MISMATCH'
  | 'PREREQUISITE_EVIDENCE_INCOMPLETE'
  | 'PREREQUISITE_SCOPE_MISMATCH'

export class MunicipalityPrerequisiteEvidenceError extends Error {
  readonly code: MunicipalityPrerequisiteEvidenceErrorCode

  constructor(
    code: MunicipalityPrerequisiteEvidenceErrorCode,
    safeMessage: string,
  ) {
    super(safeMessage)
    this.name = 'MunicipalityPrerequisiteEvidenceError'
    this.code = code
  }
}

type PrerequisiteScope = 'core' | 'identity'

const expectedFeatureKey = (scope: PrerequisiteScope): string =>
  scope === 'core' ? 'core-shell' : identityMigrationFeatureKey

const asJson = (value: unknown): JsonValue => value as JsonValue

const checksumWithout = <Value extends Record<string, unknown>>(
  value: Value,
  omittedKey: keyof Value,
): string => {
  const payload = { ...value }
  delete payload[omittedKey]
  return checksumJson(asJson(payload))
}

const parseWorkspacePlan = (
  scope: PrerequisiteScope,
  workspace: MunicipalityPrerequisiteEvidenceWorkspace,
): MigrationCutoverPlan => {
  try {
    return parseMigrationCutoverPlan(workspace.plan)
  } catch {
    throw new MunicipalityPrerequisiteEvidenceError(
      'PREREQUISITE_ARTIFACT_INVALID',
      `${scope} prerequisite cutover plan is not a strict artifact`,
    )
  }
}

const assertWorkspaceScope = (input: {
  readonly scope: PrerequisiteScope
  readonly bundle: MunicipalityFreshTargetBundle
  readonly plan: MigrationCutoverPlan
}): void => {
  const { bundle, plan, scope } = input
  if (
    plan.municipalityId !== bundle.municipalityId ||
    plan.municipalityKey !== bundle.municipalityKey ||
    plan.featureKey !== expectedFeatureKey(scope)
  ) {
    throw new MunicipalityPrerequisiteEvidenceError(
      'PREREQUISITE_SCOPE_MISMATCH',
      `${scope} prerequisite evidence targets a different municipality or scope`,
    )
  }

  const expected = bundle[scope]
  const planChecksum = checksumMigrationCutoverPlan(plan)
  const authority =
    scope === 'core' ? bundle.municipalityAuthority : bundle.identityAuthority
  const authorityMatches =
    planChecksum === authority.cutoverPlanChecksum &&
    plan.ownerSigningKeys.approval.keyId ===
      authority.writeOpenApprovalKey.keyId &&
    plan.ownerSigningKeys.approval.publicKeySpkiBase64 ===
      authority.writeOpenApprovalKey.publicKeySpkiBase64
  if (
    plan.migrationManifestChecksum !== expected.manifestChecksum ||
    plan.strategy.kind !== 'short-write-freeze' ||
    plan.strategy.maximumFreezeMinutes !==
      bundle.cutover.maximumFreezeMinutes ||
    !authorityMatches
  ) {
    throw new MunicipalityPrerequisiteEvidenceError(
      'PREREQUISITE_BUNDLE_MISMATCH',
      `${scope} prerequisite plan differs from the immutable municipality bundle`,
    )
  }
}

const finalEvidenceEntry = (
  scope: PrerequisiteScope,
  entries: readonly CutoverEvidenceEntry[],
): CutoverEvidenceEntry => {
  const finalEntries = entries.filter(
    ({ evidence }) => evidence.step === 'final-migration-reconciled',
  )
  const entry = finalEntries[0]
  if (finalEntries.length !== 1 || !entry) {
    throw new MunicipalityPrerequisiteEvidenceError(
      'PREREQUISITE_EVIDENCE_INCOMPLETE',
      `${scope} prerequisite journal has no unique reconciled completion`,
    )
  }
  return entry
}

const loadArtifactBinding = async (input: {
  readonly scope: PrerequisiteScope
  readonly bundle: MunicipalityFreshTargetBundle
  readonly workspace: MunicipalityPrerequisiteEvidenceWorkspace
}): Promise<
  MunicipalityPrerequisiteEvidenceVerification['artifacts'][PrerequisiteScope]
> => {
  const plan = parseWorkspacePlan(input.scope, input.workspace)
  assertWorkspaceScope({ scope: input.scope, bundle: input.bundle, plan })

  let state: Awaited<ReturnType<typeof loadCutoverEvidence>>
  try {
    state = await loadCutoverEvidence(plan, input.workspace.directory)
  } catch {
    throw new MunicipalityPrerequisiteEvidenceError(
      'PREREQUISITE_ARTIFACT_INVALID',
      `${input.scope} prerequisite journal failed cryptographic verification`,
    )
  }

  const entry = finalEvidenceEntry(input.scope, state.entries)
  if (
    entry.evidence.step !== 'final-migration-reconciled' ||
    !state.latestEvidenceChecksum
  ) {
    throw new MunicipalityPrerequisiteEvidenceError(
      'PREREQUISITE_EVIDENCE_INCOMPLETE',
      `${input.scope} prerequisite journal has no reconciled completion head`,
    )
  }

  const expected = input.bundle[input.scope]
  const derived = {
    manifestChecksum: entry.evidence.facts.migrationManifestChecksum,
    reconciliationChecksum: entry.evidence.facts.reconciliation.reportChecksum,
    completionEvidenceChecksum: entry.evidenceChecksum,
  }
  if (checksumJson(asJson(derived)) !== checksumJson(asJson(expected))) {
    throw new MunicipalityPrerequisiteEvidenceError(
      'PREREQUISITE_BUNDLE_MISMATCH',
      `${input.scope} prerequisite completion differs from the immutable municipality bundle`,
    )
  }

  const artifact = {
    scope: input.scope,
    featureKey: expectedFeatureKey(input.scope),
    municipalityId: input.bundle.municipalityId,
    municipalityKey: input.bundle.municipalityKey,
    bundleChecksum: checksumMunicipalityFreshTargetBundle(input.bundle),
    scopeId: `${input.bundle.municipalityId}/${expectedFeatureKey(input.scope)}`,
    planChecksum: state.planChecksum,
    manifestChecksum: derived.manifestChecksum,
    reconciliationChecksum: derived.reconciliationChecksum,
    completionEvidenceChecksum: derived.completionEvidenceChecksum,
    journalHeadChecksum: state.latestEvidenceChecksum,
    journalEntryCount: state.entries.length,
    evidenceSequence: entry.sequence,
    evidenceRefChecksum: checksumJson(asJson(entry.evidence.evidenceRef)),
    migrationResultChecksum: entry.evidence.facts.migrationResultChecksum,
    finalEvidenceSignerKeyId: plan.ownerSigningKeys.execution.keyId,
    signingKeyIds: {
      execution: plan.ownerSigningKeys.execution.keyId,
      approval: plan.ownerSigningKeys.approval.keyId,
      rollback: plan.ownerSigningKeys.rollback.keyId,
    },
  }
  const checked = {
    ...artifact,
    artifactBindingChecksum: checksumJson(asJson(artifact)),
  }
  return input.scope === 'core'
    ? coreArtifactBindingSchema.parse(checked)
    : identityArtifactBindingSchema.parse(checked)
}

const assertVerificationBindings = (
  verification: MunicipalityPrerequisiteEvidenceVerification,
): void => {
  for (const scope of ['core', 'identity'] as const) {
    const artifact = verification.artifacts[scope]
    const expectedScopeId = `${verification.municipalityId}/${artifact.featureKey}`
    if (
      checksumWithout(artifact, 'artifactBindingChecksum') !==
        artifact.artifactBindingChecksum ||
      artifact.municipalityId !== verification.municipalityId ||
      artifact.municipalityKey !== verification.municipalityKey ||
      artifact.bundleChecksum !== verification.bundleChecksum ||
      artifact.scopeId !== expectedScopeId ||
      checksumJson(asJson(verification.prerequisites[scope])) !==
        checksumJson(
          asJson({
            manifestChecksum: artifact.manifestChecksum,
            reconciliationChecksum: artifact.reconciliationChecksum,
            completionEvidenceChecksum: artifact.completionEvidenceChecksum,
          }),
        )
    ) {
      throw new MunicipalityPrerequisiteEvidenceError(
        'PREREQUISITE_ARTIFACT_INVALID',
        'Municipality prerequisite receipt bindings do not match their checksums',
      )
    }
  }
}

export const parseMunicipalityPrerequisiteEvidenceVerification = (
  input: unknown,
): MunicipalityPrerequisiteEvidenceVerification => {
  let verification: MunicipalityPrerequisiteEvidenceVerification
  try {
    verification =
      municipalityPrerequisiteEvidenceVerificationSchema.parse(input)
  } catch {
    throw new MunicipalityPrerequisiteEvidenceError(
      'PREREQUISITE_ARTIFACT_INVALID',
      'Municipality prerequisite verification is not a strict artifact',
    )
  }
  if (
    checksumWithout(verification, 'verificationChecksum') !==
    verification.verificationChecksum
  ) {
    throw new MunicipalityPrerequisiteEvidenceError(
      'PREREQUISITE_ARTIFACT_INVALID',
      'Municipality prerequisite verification does not match its checksum',
    )
  }
  assertVerificationBindings(verification)
  return verification
}

/**
 * Loads both owner-only journals through the Ed25519 evidence store and emits
 * a path-free receipt binding. Runtime callers never supply prerequisite
 * reconciliation or completion digests directly.
 */
export const loadMunicipalityPrerequisiteEvidence = async (input: {
  readonly bundle: unknown
  readonly core: MunicipalityPrerequisiteEvidenceWorkspace
  readonly identity: MunicipalityPrerequisiteEvidenceWorkspace
}): Promise<MunicipalityPrerequisiteEvidenceVerification> => {
  let bundle: MunicipalityFreshTargetBundle
  try {
    bundle = parseMunicipalityFreshTargetBundle(input.bundle)
  } catch {
    throw new MunicipalityPrerequisiteEvidenceError(
      'PREREQUISITE_ARTIFACT_INVALID',
      'Municipality prerequisite verifier requires a strict immutable bundle',
    )
  }

  const [core, identity] = await Promise.all([
    loadArtifactBinding({ scope: 'core', bundle, workspace: input.core }),
    loadArtifactBinding({
      scope: 'identity',
      bundle,
      workspace: input.identity,
    }),
  ])
  const payload = {
    kind: 'dosvit-municipality-prerequisite-evidence-verification/v1' as const,
    municipalityId: bundle.municipalityId,
    municipalityKey: bundle.municipalityKey,
    bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
    prerequisites: {
      core: {
        manifestChecksum: core.manifestChecksum,
        reconciliationChecksum: core.reconciliationChecksum,
        completionEvidenceChecksum: core.completionEvidenceChecksum,
      },
      identity: {
        manifestChecksum: identity.manifestChecksum,
        reconciliationChecksum: identity.reconciliationChecksum,
        completionEvidenceChecksum: identity.completionEvidenceChecksum,
      },
    },
    artifacts: { core, identity },
  }
  return parseMunicipalityPrerequisiteEvidenceVerification({
    ...payload,
    verificationChecksum: checksumJson(asJson(payload)),
  })
}
