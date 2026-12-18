import { checksumJson } from './canonical-json'
import { CutoverEvidenceError } from './migration-cutover-evidence-error'

export {
  CutoverEvidenceError,
  type CutoverEvidenceErrorCode,
} from './migration-cutover-evidence-error'

import {
  assertCutoverEvidenceManifestMatchesPlan,
  assertCutoverEvidenceTimeline,
} from './migration-cutover-evidence-rules'
import {
  type CutoverEvidenceEntry,
  type CutoverEvidenceManifest,
  cutoverEvidenceEntrySchema,
  cutoverEvidenceManifestSchema,
} from './migration-cutover-evidence-schema'

export type {
  CutoverEvidenceEntry,
  CutoverEvidenceManifest,
} from './migration-cutover-evidence-schema'
export {
  cutoverEvidenceEntrySchema,
  cutoverEvidenceManifestSchema,
} from './migration-cutover-evidence-schema'

import {
  buildCutoverProgress,
  type CutoverProgress,
  type MigrationCutoverPlan,
  migrationCutoverScope,
  requiredCutoverSteps,
} from './migration-cutover-plan'
import type { JsonValue } from './migration-model'

export type CutoverEvidenceState = {
  readonly planChecksum: string
  readonly entries: readonly CutoverEvidenceEntry[]
  readonly progress: CutoverProgress
  readonly latestEvidenceChecksum: string | null
}

const asJson = (value: unknown): JsonValue => value as JsonValue

export const checksumMigrationCutoverPlan = (
  plan: MigrationCutoverPlan,
): string => checksumJson(asJson(plan))

const entryPayload = (
  entry: Omit<CutoverEvidenceEntry, 'evidenceChecksum'>,
): JsonValue => asJson(entry)

export const checksumCutoverEvidenceEntry = (
  entry: Omit<CutoverEvidenceEntry, 'evidenceChecksum'>,
): string => checksumJson(entryPayload(entry))

export const parseCutoverEvidenceManifest = (
  input: unknown,
): CutoverEvidenceManifest => cutoverEvidenceManifestSchema.parse(input)

export const parseCutoverEvidenceEntry = (
  input: unknown,
): CutoverEvidenceEntry => {
  const entry = cutoverEvidenceEntrySchema.parse(input)
  const payload = {
    kind: entry.kind,
    sequence: entry.sequence,
    planChecksum: entry.planChecksum,
    previousEvidenceChecksum: entry.previousEvidenceChecksum,
    evidence: entry.evidence,
  } satisfies Omit<CutoverEvidenceEntry, 'evidenceChecksum'>
  if (checksumCutoverEvidenceEntry(payload) !== entry.evidenceChecksum) {
    throw new CutoverEvidenceError(
      'CUTOVER_EVIDENCE_CHECKSUM_INVALID',
      'Cutover evidence entry does not match its checksum',
    )
  }
  return entry
}

export const buildCutoverEvidenceState = (
  plan: MigrationCutoverPlan,
  rawEntries: readonly unknown[],
): CutoverEvidenceState => {
  const planChecksum = checksumMigrationCutoverPlan(plan)
  const entries = rawEntries.map(parseCutoverEvidenceEntry)
  let previousEvidenceChecksum: string | null = null
  for (const [index, entry] of entries.entries()) {
    if (
      entry.sequence !== index + 1 ||
      entry.planChecksum !== planChecksum ||
      entry.previousEvidenceChecksum !== previousEvidenceChecksum
    ) {
      throw new CutoverEvidenceError(
        'CUTOVER_EVIDENCE_CHAIN_INVALID',
        'Cutover evidence sequence or checksum chain is invalid',
      )
    }
    assertCutoverEvidenceManifestMatchesPlan(plan, planChecksum, entry.evidence)
    previousEvidenceChecksum = entry.evidenceChecksum
  }

  const evidence = entries.map(({ evidence: item }) => item)
  let progress: CutoverProgress
  try {
    progress = buildCutoverProgress(
      plan,
      evidence.map(({ step, evidenceRef, recordedAt, recordedBy }) => ({
        step,
        evidenceRef,
        recordedAt,
        recordedBy,
      })),
    )
  } catch {
    throw new CutoverEvidenceError(
      'CUTOVER_EVIDENCE_STEP_INVALID',
      `Cutover ${migrationCutoverScope(plan)} evidence is out of order`,
    )
  }
  assertCutoverEvidenceTimeline(plan, evidence)
  return {
    planChecksum,
    entries,
    progress,
    latestEvidenceChecksum: previousEvidenceChecksum,
  }
}

export type AppendCutoverEvidenceResult =
  | {
      readonly outcome: 'already-recorded'
      readonly state: CutoverEvidenceState
      readonly entry: CutoverEvidenceEntry
    }
  | {
      readonly outcome: 'append'
      readonly state: CutoverEvidenceState
      readonly entry: CutoverEvidenceEntry
    }

export const appendCutoverEvidence = (
  plan: MigrationCutoverPlan,
  state: CutoverEvidenceState,
  rawManifest: unknown,
): AppendCutoverEvidenceResult => {
  const evidence = parseCutoverEvidenceManifest(rawManifest)
  assertCutoverEvidenceManifestMatchesPlan(plan, state.planChecksum, evidence)
  const requiredSteps = requiredCutoverSteps(plan)
  const sequence = requiredSteps.indexOf(evidence.step) + 1
  if (sequence === 0 || sequence > state.entries.length + 1) {
    throw new CutoverEvidenceError(
      'CUTOVER_EVIDENCE_STEP_INVALID',
      `Cutover ${migrationCutoverScope(plan)} requires ${state.progress.nextStep ?? 'no further action'}`,
    )
  }

  const existing = state.entries[sequence - 1]
  if (existing) {
    if (
      checksumJson(asJson(existing.evidence)) === checksumJson(asJson(evidence))
    ) {
      return { outcome: 'already-recorded', state, entry: existing }
    }
    throw new CutoverEvidenceError(
      'CUTOVER_EVIDENCE_CONTRADICTION',
      'Cutover evidence contradicts an immutable recorded step',
    )
  }

  const payload = {
    kind: 'dosvit-migration-cutover-evidence/v1' as const,
    sequence,
    planChecksum: state.planChecksum,
    previousEvidenceChecksum: state.latestEvidenceChecksum,
    evidence,
  }
  const entry = {
    ...payload,
    evidenceChecksum: checksumCutoverEvidenceEntry(payload),
  } satisfies CutoverEvidenceEntry
  const nextState = buildCutoverEvidenceState(plan, [...state.entries, entry])
  return { outcome: 'append', state: nextState, entry }
}
