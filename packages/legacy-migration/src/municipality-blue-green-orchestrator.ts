import { z } from 'zod'

import { checksumJson } from './canonical-json'
import { getRetainedFeatureMigration } from './migration-catalog'
import type { JsonValue } from './migration-model'
import {
  type MunicipalityFreshTargetAdmission,
  parseMunicipalityFreshTargetAdmission,
} from './municipality-blue-green-admission'
import {
  checksumMunicipalityFreshTargetBundle,
  type MunicipalityFreshTargetBundle,
  parseMunicipalityFreshTargetBundle,
  requiredMunicipalityCutoverAuthorities,
  requiredMunicipalityFeatureManifests,
} from './municipality-blue-green-model'
import type { MunicipalityCandidateImportRoleSealReceipt } from './municipality-candidate-import-role-sealer'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const featureKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)

export type MunicipalityFeatureImportInvocation = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly featureKey: string
  readonly catalogCommand: string
  readonly importerVersion: string
  readonly manifestChecksum: string
  readonly candidateDatabaseName: string
  readonly bundleChecksum: string
}

export type MunicipalityFeatureImportResult = {
  readonly featureKey: string
  readonly status: 'completed' | 'failed'
  readonly manifestChecksum: string
  readonly resultChecksum: string
  readonly reconciliationChecksum: string
  readonly reconciliationVerdict: 'matched' | 'mismatched'
}

export type MunicipalityFeatureImporter = {
  readonly run: (
    invocation: MunicipalityFeatureImportInvocation,
  ) => Promise<MunicipalityFeatureImportResult>
}

export type MunicipalityFeatureCutoverEvidence = {
  readonly prepareFinalMigration: (input: {
    readonly bundle: MunicipalityFreshTargetBundle
    readonly featureKey: string
    readonly cutoverPlanChecksum: string
    readonly manifestChecksum: string
  }) => Promise<{
    readonly sourceFrozenAt: string
    readonly evidenceHeadChecksum: string
  }>
  readonly recordFinalMigration: (input: {
    readonly bundle: MunicipalityFreshTargetBundle
    readonly featureKey: string
    readonly cutoverPlanChecksum: string
    readonly manifestChecksum: string
    readonly migrationResultChecksum: string
    readonly reconciliationChecksum: string
  }) => Promise<{ readonly evidenceHeadChecksum: string }>
}

const reconciliationReportSchema = z
  .object({
    kind: z.literal('dosvit-municipality-candidate-reconciliation/v1'),
    bundleChecksum: checksumSchema,
    verdict: z.literal('matched'),
    databaseChecksum: checksumSchema,
    objectNamespaceChecksum: checksumSchema,
    publicRoutesChecksum: checksumSchema,
    checkpointSetChecksum: checksumSchema,
    featureManifests: z.array(
      z
        .object({
          featureKey: featureKeySchema,
          manifestChecksum: checksumSchema,
        })
        .strict(),
    ),
  })
  .strict()

export type MunicipalityCandidateReconciliation = z.infer<
  typeof reconciliationReportSchema
>

export type MunicipalityCandidateImportRoleExpectation =
  | { readonly kind: 'open' }
  | {
      readonly kind: 'sealed'
      readonly sealReceipt: MunicipalityCandidateImportRoleSealReceipt
    }

export type MunicipalityCandidateReconciler = {
  readonly reconcile: (input: {
    readonly bundle: MunicipalityFreshTargetBundle
    readonly bundleChecksum: string
    readonly imports: readonly MunicipalityFeatureImportResult[]
    readonly importRoleExpectation: MunicipalityCandidateImportRoleExpectation
    readonly routeExpectation?:
      | { readonly kind: 'unrouted-source' }
      | {
          readonly kind: 'active-preview'
          readonly routeUpdatedAt: string
        }
  }) => Promise<MunicipalityCandidateReconciliation>
}

export type MunicipalityFreshTargetCompletion = {
  readonly kind: 'dosvit-municipality-fresh-target-completion/v1'
  readonly municipalityId: string
  readonly bundleChecksum: string
  readonly admissionChecksum: string
  readonly sourceFrozenAt: string
  readonly importStartedAt: string
  readonly importCompletedAt: string
  readonly importDurationMs: number
  readonly featureResults: readonly MunicipalityFeatureImportResult[]
  readonly featureEvidenceHeads: readonly {
    readonly featureKey: string
    readonly evidenceHeadChecksum: string
  }[]
  readonly reconciliation: MunicipalityCandidateReconciliation
  readonly completionChecksum: string
}

export type MunicipalityBlueGreenErrorCode =
  | 'BLUE_GREEN_ADMISSION_MISMATCH'
  | 'BLUE_GREEN_EVIDENCE_INVALID'
  | 'BLUE_GREEN_IMPORT_FAILED'
  | 'BLUE_GREEN_IMPORT_RESULT_INVALID'
  | 'BLUE_GREEN_RECONCILIATION_INVALID'
  | 'BLUE_GREEN_FREEZE_WINDOW_EXCEEDED'

export class MunicipalityBlueGreenError extends Error {
  readonly code: MunicipalityBlueGreenErrorCode

  constructor(code: MunicipalityBlueGreenErrorCode, message: string) {
    super(message)
    this.name = 'MunicipalityBlueGreenError'
    this.code = code
  }
}

const asJson = (value: unknown): JsonValue => value as JsonValue

const assertAdmission = (
  bundle: MunicipalityFreshTargetBundle,
  rawAdmission: unknown,
): {
  readonly admission: MunicipalityFreshTargetAdmission
  readonly bundleChecksum: string
} => {
  const admission = parseMunicipalityFreshTargetAdmission(rawAdmission)
  const bundleChecksum = checksumMunicipalityFreshTargetBundle(bundle)
  if (
    admission.kind !== 'dosvit-municipality-fresh-target-admission/v1' ||
    admission.municipalityId !== bundle.municipalityId ||
    admission.bundleChecksum !== bundleChecksum
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_ADMISSION_MISMATCH',
      'Candidate admission targets a different immutable municipality bundle',
    )
  }
  return { admission, bundleChecksum }
}

const assertFeatureResult = (
  expected: Pick<
    MunicipalityFreshTargetBundle['featureManifests'][number],
    'featureKey' | 'manifestChecksum'
  >,
  result: MunicipalityFeatureImportResult,
): void => {
  const validChecksums = [
    result.resultChecksum,
    result.reconciliationChecksum,
  ].every((checksum) => checksumSchema.safeParse(checksum).success)
  if (
    result.featureKey !== expected.featureKey ||
    result.manifestChecksum !== expected.manifestChecksum ||
    result.status !== 'completed' ||
    result.reconciliationVerdict !== 'matched' ||
    !validChecksums
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_IMPORT_RESULT_INVALID',
      `Importer ${expected.featureKey} did not complete the reviewed manifest`,
    )
  }
}

const earliestFreeze = (
  prepared: readonly {
    readonly sourceFrozenAt: string
    readonly evidenceHeadChecksum: string
  }[],
  importStartedAt: Date,
): string => {
  const timestamps = prepared.map(({ sourceFrozenAt }) =>
    Date.parse(sourceFrozenAt),
  )
  if (
    timestamps.length === 0 ||
    prepared.some(
      ({ evidenceHeadChecksum }) =>
        !checksumSchema.safeParse(evidenceHeadChecksum).success,
    ) ||
    timestamps.some(
      (timestamp) =>
        !Number.isFinite(timestamp) || timestamp > importStartedAt.getTime(),
    )
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_EVIDENCE_INVALID',
      'Every required feature must have write-freeze evidence before import',
    )
  }
  return new Date(Math.min(...timestamps)).toISOString()
}

const assertMunicipalityReconciliation = (
  bundle: MunicipalityFreshTargetBundle,
  bundleChecksum: string,
  rawReport: unknown,
): MunicipalityCandidateReconciliation => {
  let report: MunicipalityCandidateReconciliation
  try {
    report = reconciliationReportSchema.parse(rawReport)
  } catch {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_RECONCILIATION_INVALID',
      'Municipality candidate reconciliation is not a strict matched report',
    )
  }
  const expected = bundle.featureManifests.map(
    ({ featureKey, manifestChecksum }) => ({ featureKey, manifestChecksum }),
  )
  if (
    report.bundleChecksum !== bundleChecksum ||
    checksumJson(asJson(report.featureManifests)) !==
      checksumJson(asJson(expected))
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_RECONCILIATION_INVALID',
      'Municipality reconciliation targets a changed feature manifest set',
    )
  }
  return report
}

/**
 * Executes one immutable full snapshot per enabled retained feature. Imports
 * remain deliberately sequential because the catalog encodes dependency order.
 */
export const runMunicipalityFreshTargetImports = async (options: {
  readonly bundle: unknown
  readonly admission: MunicipalityFreshTargetAdmission
  readonly importer: MunicipalityFeatureImporter
  readonly evidence: MunicipalityFeatureCutoverEvidence
  readonly reconciler: MunicipalityCandidateReconciler
  readonly now?: () => Date
}): Promise<MunicipalityFreshTargetCompletion> => {
  const bundle = parseMunicipalityFreshTargetBundle(options.bundle)
  const { admission, bundleChecksum } = assertAdmission(
    bundle,
    options.admission,
  )
  const manifests = requiredMunicipalityFeatureManifests(bundle)
  const authorities = requiredMunicipalityCutoverAuthorities(bundle)
  const now = options.now ?? (() => new Date())
  const prepared = await Promise.all(
    authorities.map(async (authority) => ({
      authority,
      evidence: await options.evidence.prepareFinalMigration({
        bundle,
        featureKey: authority.featureKey,
        cutoverPlanChecksum: authority.cutoverPlanChecksum,
        manifestChecksum: authority.manifestChecksum,
      }),
    })),
  )
  const importStarted = now()
  const sourceFrozenAt = earliestFreeze(
    prepared.map(({ evidence }) => evidence),
    importStarted,
  )
  const results: MunicipalityFeatureImportResult[] = []
  const importedFeatureEvidenceHeads: {
    readonly featureKey: string
    readonly evidenceHeadChecksum: string
  }[] = []

  for (const manifest of manifests) {
    const catalog = getRetainedFeatureMigration(manifest.featureKey)
    let result: MunicipalityFeatureImportResult
    try {
      result = await options.importer.run({
        municipalityId: bundle.municipalityId,
        municipalityKey: bundle.municipalityKey,
        featureKey: manifest.featureKey,
        catalogCommand: catalog.importer.command,
        importerVersion: catalog.importer.version,
        manifestChecksum: manifest.manifestChecksum,
        candidateDatabaseName: bundle.candidateRoute.databaseName,
        bundleChecksum,
      })
    } catch {
      throw new MunicipalityBlueGreenError(
        'BLUE_GREEN_IMPORT_FAILED',
        `Importer ${manifest.featureKey} failed; later importers were not invoked`,
      )
    }
    assertFeatureResult(manifest, result)
    results.push(result)
    const evidence = await options.evidence.recordFinalMigration({
      bundle,
      featureKey: manifest.featureKey,
      cutoverPlanChecksum: manifest.cutoverPlanChecksum,
      manifestChecksum: manifest.manifestChecksum,
      migrationResultChecksum: result.resultChecksum,
      reconciliationChecksum: result.reconciliationChecksum,
    })
    if (!checksumSchema.safeParse(evidence.evidenceHeadChecksum).success) {
      throw new MunicipalityBlueGreenError(
        'BLUE_GREEN_EVIDENCE_INVALID',
        `Importer ${manifest.featureKey} returned invalid immutable evidence`,
      )
    }
    importedFeatureEvidenceHeads.push({
      featureKey: manifest.featureKey,
      evidenceHeadChecksum: evidence.evidenceHeadChecksum,
    })
  }

  const reconciliation = assertMunicipalityReconciliation(
    bundle,
    bundleChecksum,
    await options.reconciler.reconcile({
      bundle,
      bundleChecksum,
      imports: results,
      importRoleExpectation: { kind: 'open' },
    }),
  )
  const municipalityEvidence = prepared.find(
    ({ authority }) =>
      authority.featureKey === bundle.municipalityAuthority.featureKey,
  )?.evidence
  if (
    !municipalityEvidence ||
    !checksumSchema.safeParse(municipalityEvidence.evidenceHeadChecksum).success
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_EVIDENCE_INVALID',
      'Municipality authority returned invalid immutable evidence',
    )
  }
  const identityEvidence = prepared.find(
    ({ authority }) =>
      authority.featureKey === bundle.identityAuthority.featureKey,
  )?.evidence
  if (
    !identityEvidence ||
    !checksumSchema.safeParse(identityEvidence.evidenceHeadChecksum).success
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_EVIDENCE_INVALID',
      'Identity authority returned invalid immutable completion evidence',
    )
  }
  const importCompleted = now()
  const importDurationMs = importCompleted.getTime() - importStarted.getTime()
  const freezeDurationMs =
    importCompleted.getTime() - Date.parse(sourceFrozenAt)
  if (
    importDurationMs < 0 ||
    freezeDurationMs < 0 ||
    freezeDurationMs > bundle.cutover.maximumFreezeMinutes * 60_000
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_FREEZE_WINDOW_EXCEEDED',
      'Full municipality import did not fit the reviewed write-freeze window',
    )
  }
  const completion = {
    kind: 'dosvit-municipality-fresh-target-completion/v1' as const,
    municipalityId: bundle.municipalityId,
    bundleChecksum,
    admissionChecksum: admission.admissionChecksum,
    sourceFrozenAt,
    importStartedAt: importStarted.toISOString(),
    importCompletedAt: importCompleted.toISOString(),
    importDurationMs,
    featureResults: results,
    featureEvidenceHeads: [
      {
        featureKey: bundle.municipalityAuthority.featureKey,
        evidenceHeadChecksum: municipalityEvidence.evidenceHeadChecksum,
      },
      {
        featureKey: bundle.identityAuthority.featureKey,
        evidenceHeadChecksum: identityEvidence.evidenceHeadChecksum,
      },
      ...importedFeatureEvidenceHeads,
    ],
    reconciliation,
  }
  return {
    ...completion,
    completionChecksum: checksumJson(asJson(completion)),
  }
}
