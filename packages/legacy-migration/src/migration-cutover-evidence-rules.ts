import { CutoverEvidenceError } from './migration-cutover-evidence-error'
import type { CutoverEvidenceManifest } from './migration-cutover-evidence-schema'
import type {
  CutoverStep,
  MigrationCutoverPlan,
} from './migration-cutover-plan'

export type CutoverEvidenceOwnerRole = 'execution' | 'approval' | 'rollback'

export const cutoverEvidenceOwnerRoleForStep = (
  step: CutoverStep,
): CutoverEvidenceOwnerRole =>
  [
    'rehearsal-approved',
    'target-writes-opened',
    'observation-completed',
  ].includes(step)
    ? 'approval'
    : 'execution'

const ownerForStep = (plan: MigrationCutoverPlan, step: CutoverStep): string =>
  plan.owners[cutoverEvidenceOwnerRoleForStep(step)]

export const assertCutoverEvidenceManifestMatchesPlan = (
  plan: MigrationCutoverPlan,
  planChecksum: string,
  evidence: CutoverEvidenceManifest,
): void => {
  if (evidence.planChecksum !== planChecksum) {
    throw new CutoverEvidenceError(
      'CUTOVER_EVIDENCE_PLAN_MISMATCH',
      'Cutover evidence targets a different reviewed plan',
    )
  }
  if (
    evidence.municipalityKey !== plan.municipalityKey ||
    evidence.featureKey !== plan.featureKey
  ) {
    throw new CutoverEvidenceError(
      'CUTOVER_EVIDENCE_SCOPE_MISMATCH',
      'Cutover evidence targets a different municipality or feature',
    )
  }
  if (evidence.recordedBy !== ownerForStep(plan, evidence.step)) {
    throw new CutoverEvidenceError(
      'CUTOVER_EVIDENCE_OWNER_INVALID',
      'Cutover evidence was not recorded by the plan owner for this step',
    )
  }
  if (
    evidence.step === 'final-migration-reconciled' &&
    evidence.facts.migrationManifestChecksum !== plan.migrationManifestChecksum
  ) {
    throw new CutoverEvidenceError(
      'CUTOVER_EVIDENCE_MANIFEST_MISMATCH',
      'Final migration evidence targets a different reviewed manifest',
    )
  }
  if (
    evidence.step === 'active-processes-drained' &&
    (plan.strategy.kind !== 'process-drain' ||
      evidence.facts.processKinds.join('\u0000') !==
        plan.strategy.processKinds.join('\u0000'))
  ) {
    throw new CutoverEvidenceError(
      'CUTOVER_EVIDENCE_STRATEGY_FACTS_INVALID',
      'Process-drain evidence does not match the reviewed strategy',
    )
  }
  if (
    evidence.step === 'dual-write-consistency-passed' &&
    plan.strategy.kind !== 'temporary-dual-write'
  ) {
    throw new CutoverEvidenceError(
      'CUTOVER_EVIDENCE_STRATEGY_FACTS_INVALID',
      'Dual-write evidence does not match the reviewed strategy',
    )
  }
  if (
    evidence.step === 'bulk-copy-reconciled' &&
    plan.strategy.kind !== 'bulk-plus-delta'
  ) {
    throw new CutoverEvidenceError(
      'CUTOVER_EVIDENCE_STRATEGY_FACTS_INVALID',
      'Bulk-copy evidence does not match the reviewed strategy',
    )
  }
}

const millisecondsBetween = (earlier: string, later: string): number =>
  Date.parse(later) - Date.parse(earlier)

export const assertCutoverEvidenceRecordingTime = (
  evidence: CutoverEvidenceManifest,
  now: Date,
  maximumFutureClockSkewMilliseconds = 30_000,
): void => {
  const nowMilliseconds = now.getTime()
  const evidenceMilliseconds = Date.parse(evidence.recordedAt)
  if (
    !Number.isFinite(nowMilliseconds) ||
    !Number.isSafeInteger(maximumFutureClockSkewMilliseconds) ||
    maximumFutureClockSkewMilliseconds < 0 ||
    evidenceMilliseconds > nowMilliseconds + maximumFutureClockSkewMilliseconds
  ) {
    throw new CutoverEvidenceError(
      'CUTOVER_EVIDENCE_CLOCK_INVALID',
      'Cutover evidence timestamp is ahead of the trusted recording clock',
    )
  }
}

const maximumFreezeMinutes = (plan: MigrationCutoverPlan): number =>
  plan.strategy.kind === 'short-write-freeze'
    ? plan.strategy.maximumFreezeMinutes
    : plan.strategy.maximumFinalFreezeMinutes

export const assertCutoverEvidenceTimeline = (
  plan: MigrationCutoverPlan,
  evidence: readonly CutoverEvidenceManifest[],
): void => {
  for (let index = 1; index < evidence.length; index += 1) {
    const previous = evidence[index - 1]
    const current = evidence[index]
    if (
      previous &&
      current &&
      millisecondsBetween(previous.recordedAt, current.recordedAt) < 0
    ) {
      throw new CutoverEvidenceError(
        'CUTOVER_EVIDENCE_TIMELINE_INVALID',
        'Cutover evidence timestamps move backwards',
      )
    }
  }

  const frozen = evidence.find(({ step }) => step === 'source-writes-frozen')
  const writesOpened = evidence.find(
    ({ step }) => step === 'target-writes-opened',
  )
  if (frozen && writesOpened) {
    const freezeMilliseconds = millisecondsBetween(
      frozen.recordedAt,
      writesOpened.recordedAt,
    )
    if (freezeMilliseconds > maximumFreezeMinutes(plan) * 60_000) {
      throw new CutoverEvidenceError(
        'CUTOVER_EVIDENCE_FREEZE_EXCEEDED',
        'Final write freeze exceeded the reviewed maximum',
      )
    }
  }

  const observation = evidence.find(
    ({ step }) => step === 'observation-completed',
  )
  if (!writesOpened || !observation) return
  const observedMilliseconds = millisecondsBetween(
    writesOpened.recordedAt,
    observation.recordedAt,
  )
  const requiredMilliseconds =
    plan.rollback.legacyReadOnlyObservationHours * 60 * 60_000
  if (observedMilliseconds < requiredMilliseconds) {
    throw new CutoverEvidenceError(
      'CUTOVER_EVIDENCE_OBSERVATION_INCOMPLETE',
      'Legacy read-only observation period is incomplete',
    )
  }
}
