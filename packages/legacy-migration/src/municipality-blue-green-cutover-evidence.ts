import { createHash } from 'node:crypto'
import { identityMigrationFeatureKey } from './identity/identity-migration-source'
import {
  type CutoverEvidenceState,
  checksumMigrationCutoverPlan,
} from './migration-cutover-evidence'
import {
  loadCutoverEvidence,
  recordCutoverEvidence,
  signCutoverOwnerDigest,
} from './migration-cutover-evidence-store'
import {
  type MigrationCutoverPlan,
  parseMigrationCutoverPlan,
} from './migration-cutover-plan'
import type {
  MunicipalityFeatureTrafficEvidence,
  MunicipalityFeatureWriteOpenEvidence,
} from './municipality-blue-green-activation'
import {
  checksumMunicipalityFreshTargetBundle,
  type MunicipalityFreshTargetBundle,
  requiredMunicipalityCutoverAuthorities,
} from './municipality-blue-green-model'
import type { MunicipalityFeatureCutoverEvidence } from './municipality-blue-green-orchestrator'

export type MunicipalityFeatureCutoverWorkspace = {
  readonly plan: MigrationCutoverPlan
  readonly directory: string
  readonly executionSigningPrivateKeyPath: string
  readonly approvalSigningPrivateKeyPath: string
}

const stateHead = (state: CutoverEvidenceState): string => {
  if (!state.latestEvidenceChecksum) {
    throw new Error('Feature cutover evidence journal is empty')
  }
  return state.latestEvidenceChecksum
}

const frozenAt = (state: CutoverEvidenceState): string => {
  const evidence = state.entries.find(
    ({ evidence: item }) => item.step === 'source-writes-frozen',
  )?.evidence
  if (!evidence) {
    throw new Error('Feature cutover journal has no source-freeze evidence')
  }
  return evidence.recordedAt
}

const evidenceReference = (kind: 'final' | 'route', checksum: string): string =>
  `municipality-${kind}:${checksum}`

/**
 * Adapts the owner-only, Ed25519-authenticated cutover evidence store to one
 * municipality run. The private key path is never copied into bundle or
 * completion evidence and is revalidated by the store for every append.
 */
export const createSignedMunicipalityFeatureCutoverEvidence = (
  rawWorkspaces: readonly MunicipalityFeatureCutoverWorkspace[],
  options: { readonly now?: () => Date } = {},
): MunicipalityFeatureCutoverEvidence &
  MunicipalityFeatureTrafficEvidence &
  MunicipalityFeatureWriteOpenEvidence => {
  const trustedNow = options.now ?? (() => new Date())
  const workspaces = new Map(
    rawWorkspaces.map((workspace) => {
      const plan = parseMigrationCutoverPlan(workspace.plan)
      return [plan.featureKey, { ...workspace, plan }] as const
    }),
  )
  if (workspaces.size !== rawWorkspaces.length) {
    throw new Error(
      'Municipality cutover workspaces contain duplicate features',
    )
  }

  const resolve = (
    bundle: MunicipalityFreshTargetBundle,
    featureKey: string,
    planChecksum: string,
    manifestChecksum: string,
  ) => {
    const workspace = workspaces.get(featureKey)
    const manifest = requiredMunicipalityCutoverAuthorities(bundle).find(
      (item) => item.featureKey === featureKey,
    )
    if (
      !workspace ||
      !manifest ||
      workspace.plan.municipalityId !== bundle.municipalityId ||
      workspace.plan.municipalityKey !== bundle.municipalityKey ||
      workspace.plan.migrationManifestChecksum !== manifestChecksum ||
      checksumMigrationCutoverPlan(workspace.plan) !== planChecksum ||
      workspace.plan.strategy.kind !== 'short-write-freeze' ||
      workspace.plan.strategy.maximumFreezeMinutes !==
        bundle.cutover.maximumFreezeMinutes ||
      workspace.plan.ownerSigningKeys.approval.keyId !==
        manifest.writeOpenApprovalKey.keyId ||
      workspace.plan.ownerSigningKeys.approval.publicKeySpkiBase64 !==
        manifest.writeOpenApprovalKey.publicKeySpkiBase64
    ) {
      throw new Error(
        `Feature ${featureKey} cutover workspace differs from the municipality bundle`,
      )
    }
    return workspace
  }

  return {
    prepareFinalMigration: async (input) => {
      const workspace = resolve(
        input.bundle,
        input.featureKey,
        input.cutoverPlanChecksum,
        input.manifestChecksum,
      )
      const state = await loadCutoverEvidence(
        workspace.plan,
        workspace.directory,
      )
      const isPrecompletedPrerequisite = [
        'core-shell',
        identityMigrationFeatureKey,
      ].includes(input.featureKey)
      const readyForFinalMigration = isPrecompletedPrerequisite
        ? state.progress.nextStep === 'traffic-switched'
        : state.progress.nextStep === 'final-migration-reconciled' ||
          state.progress.nextStep === 'traffic-switched'
      if (!readyForFinalMigration) {
        throw new Error(
          isPrecompletedPrerequisite
            ? `Prerequisite ${input.featureKey} cutover journal has no signed final migration under the active mutation freeze`
            : `Feature ${input.featureKey} cutover journal is not ready for final import`,
        )
      }
      return {
        sourceFrozenAt: frozenAt(state),
        evidenceHeadChecksum: stateHead(state),
      }
    },
    recordFinalMigration: async (input) => {
      const workspace = resolve(
        input.bundle,
        input.featureKey,
        input.cutoverPlanChecksum,
        input.manifestChecksum,
      )
      const now = trustedNow()
      const recorded = await recordCutoverEvidence(
        workspace.plan,
        workspace.directory,
        {
          version: 1,
          planChecksum: input.cutoverPlanChecksum,
          municipalityKey: input.bundle.municipalityKey,
          featureKey: input.featureKey,
          step: 'final-migration-reconciled',
          evidenceRef: evidenceReference(
            'final',
            input.migrationResultChecksum,
          ),
          recordedAt: now.toISOString(),
          recordedBy: workspace.plan.owners.execution,
          facts: {
            migrationManifestChecksum: input.manifestChecksum,
            migrationResultChecksum: input.migrationResultChecksum,
            reconciliation: {
              verdict: 'matched',
              reportChecksum: input.reconciliationChecksum,
            },
          },
        },
        {
          signingPrivateKeyPath: workspace.executionSigningPrivateKeyPath,
          now,
        },
      )
      if (recorded.state.progress.nextStep !== 'traffic-switched') {
        throw new Error(
          `Feature ${input.featureKey} final evidence did not reach route readiness`,
        )
      }
      return { evidenceHeadChecksum: stateHead(recorded.state) }
    },
    recordTrafficSwitched: async (input) => {
      const manifest = requiredMunicipalityCutoverAuthorities(
        input.bundle,
      ).find(({ featureKey }) => featureKey === input.featureKey)
      if (!manifest) {
        throw new Error(`Feature ${input.featureKey} is absent from the bundle`)
      }
      const workspace = resolve(
        input.bundle,
        input.featureKey,
        input.cutoverPlanChecksum,
        manifest.manifestChecksum,
      )
      const before = await loadCutoverEvidence(
        workspace.plan,
        workspace.directory,
      )
      const trafficEntry = before.entries.find(
        ({ evidence }) => evidence.step === 'traffic-switched',
      )
      const readyForTraffic =
        before.progress.nextStep === 'traffic-switched' &&
        stateHead(before) === input.expectedEvidenceHeadChecksum
      const replayingTraffic =
        before.progress.nextStep === 'smoke-passed' &&
        trafficEntry?.previousEvidenceChecksum ===
          input.expectedEvidenceHeadChecksum &&
        trafficEntry.evidence.step === 'traffic-switched' &&
        trafficEntry.evidence.facts.routingEvidenceChecksum ===
          input.routingEvidenceChecksum
      if (!readyForTraffic && !replayingTraffic) {
        throw new Error(
          `Feature ${input.featureKey} evidence changed before route activation`,
        )
      }
      const now = trustedNow()
      const recorded = await recordCutoverEvidence(
        workspace.plan,
        workspace.directory,
        {
          version: 1,
          planChecksum: input.cutoverPlanChecksum,
          municipalityKey: input.bundle.municipalityKey,
          featureKey: input.featureKey,
          step: 'traffic-switched',
          evidenceRef: evidenceReference(
            'route',
            input.routingEvidenceChecksum,
          ),
          recordedAt: input.recordedAt,
          recordedBy: workspace.plan.owners.execution,
          facts: {
            routingEvidenceChecksum: input.routingEvidenceChecksum,
            routingVerification: 'passed',
          },
        },
        {
          signingPrivateKeyPath: workspace.executionSigningPrivateKeyPath,
          now,
        },
      )
      if (recorded.state.progress.nextStep !== 'smoke-passed') {
        throw new Error(
          `Feature ${input.featureKey} traffic evidence did not preserve closed writes`,
        )
      }
      return { evidenceHeadChecksum: stateHead(recorded.state) }
    },
    prepareWriteOpenApproval: async (input) => {
      const manifest = requiredMunicipalityCutoverAuthorities(
        input.bundle,
      ).find(({ featureKey }) => featureKey === input.featureKey)
      if (!manifest) {
        throw new Error(`Feature ${input.featureKey} is absent from the bundle`)
      }
      const workspace = resolve(
        input.bundle,
        input.featureKey,
        input.cutoverPlanChecksum,
        manifest.manifestChecksum,
      )
      const before = await loadCutoverEvidence(
        workspace.plan,
        workspace.directory,
      )
      const smokeEntry = before.entries.find(
        ({ evidence }) => evidence.step === 'smoke-passed',
      )
      if (
        before.progress.nextStep === 'smoke-passed' &&
        stateHead(before) !== input.expectedTrafficEvidenceHeadChecksum
      ) {
        throw new Error(
          `Feature ${input.featureKey} evidence changed before smoke approval`,
        )
      }
      if (
        ![
          'smoke-passed',
          'target-writes-opened',
          'observation-completed',
        ].includes(before.progress.nextStep ?? '')
      ) {
        throw new Error(
          `Feature ${input.featureKey} cutover journal cannot approve write opening`,
        )
      }
      const now = trustedNow()
      const recorded = await recordCutoverEvidence(
        workspace.plan,
        workspace.directory,
        {
          version: 1,
          planChecksum: input.cutoverPlanChecksum,
          municipalityKey: input.bundle.municipalityKey,
          featureKey: input.featureKey,
          step: 'smoke-passed',
          evidenceRef: evidenceReference('final', input.smokeReportChecksum),
          recordedAt: now.toISOString(),
          recordedBy: workspace.plan.owners.execution,
          facts: {
            smokeReportChecksum: input.smokeReportChecksum,
            checks: [...input.checks],
          },
        },
        {
          signingPrivateKeyPath: workspace.executionSigningPrivateKeyPath,
          now,
        },
      )
      const state = recorded.state
      if (
        !['target-writes-opened', 'observation-completed'].includes(
          state.progress.nextStep ?? '',
        )
      ) {
        throw new Error(
          `Feature ${input.featureKey} smoke evidence did not reach write approval`,
        )
      }
      const recordedSmoke =
        state.entries.find(
          ({ evidence }) => evidence.step === 'smoke-passed',
        ) ?? smokeEntry
      if (!recordedSmoke) {
        throw new Error(`Feature ${input.featureKey} smoke evidence is absent`)
      }
      const smokeEvidenceHeadChecksum = recordedSmoke.evidenceChecksum
      const payload = {
        kind: 'dosvit-municipality-write-open-approval/v1' as const,
        municipalityId: input.bundle.municipalityId,
        featureKey: input.featureKey,
        bundleChecksum: checksumMunicipalityFreshTargetBundle(input.bundle),
        activationEvidenceDigest: input.activationEvidenceDigest,
        candidateRouteUpdatedAt: input.candidateRouteUpdatedAt,
        smokeEvidenceHeadChecksum,
        writeReadinessChecksum: input.writeReadinessChecksum,
        approvedAt: recordedSmoke.evidence.recordedAt,
      }
      const signed = await signCutoverOwnerDigest({
        plan: workspace.plan,
        ownerRole: 'approval',
        signingPrivateKeyPath: workspace.approvalSigningPrivateKeyPath,
        digest: createHash('sha256')
          .update(JSON.stringify(payload))
          .digest('hex'),
      })
      return { smokeEvidenceHeadChecksum, approval: { payload, ...signed } }
    },
    recordTargetWritesOpened: async (input) => {
      const manifest = requiredMunicipalityCutoverAuthorities(
        input.bundle,
      ).find(({ featureKey }) => featureKey === input.featureKey)
      if (!manifest) {
        throw new Error(`Feature ${input.featureKey} is absent from the bundle`)
      }
      const workspace = resolve(
        input.bundle,
        input.featureKey,
        input.cutoverPlanChecksum,
        manifest.manifestChecksum,
      )
      const before = await loadCutoverEvidence(
        workspace.plan,
        workspace.directory,
      )
      const openedEntry = before.entries.find(
        ({ evidence }) => evidence.step === 'target-writes-opened',
      )
      const ready =
        before.progress.nextStep === 'target-writes-opened' &&
        stateHead(before) === input.expectedSmokeEvidenceHeadChecksum
      const replay =
        before.progress.nextStep === 'observation-completed' &&
        openedEntry?.previousEvidenceChecksum ===
          input.expectedSmokeEvidenceHeadChecksum &&
        openedEntry.evidence.step === 'target-writes-opened' &&
        openedEntry.evidence.facts.writeVerificationChecksum ===
          input.writeVerificationChecksum
      if (!ready && !replay) {
        throw new Error(
          `Feature ${input.featureKey} evidence changed before writes opened`,
        )
      }
      const now = trustedNow()
      const recorded = await recordCutoverEvidence(
        workspace.plan,
        workspace.directory,
        {
          version: 1,
          planChecksum: input.cutoverPlanChecksum,
          municipalityKey: input.bundle.municipalityKey,
          featureKey: input.featureKey,
          step: 'target-writes-opened',
          evidenceRef: evidenceReference(
            'route',
            input.writeVerificationChecksum,
          ),
          recordedAt: input.recordedAt,
          recordedBy: workspace.plan.owners.approval,
          facts: {
            writeVerificationChecksum: input.writeVerificationChecksum,
            writesAccepted: true,
          },
        },
        {
          signingPrivateKeyPath: workspace.approvalSigningPrivateKeyPath,
          now,
        },
      )
      if (recorded.state.progress.nextStep !== 'observation-completed') {
        throw new Error(
          `Feature ${input.featureKey} write evidence did not close rollback`,
        )
      }
      return { evidenceHeadChecksum: stateHead(recorded.state) }
    },
  }
}
