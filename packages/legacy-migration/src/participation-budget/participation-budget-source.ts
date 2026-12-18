import { createHash } from 'node:crypto'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { ParticipationBudgetImportError } from './participation-budget-error'
import {
  participationBudgetBeta3BusinessTableNames,
  participationBudgetBeta3SchemaFingerprint,
  participationBudgetBeta3SchemaInventory,
} from './participation-budget-schema-inventory'
import {
  type ParticipationBudgetSourceExport,
  participationBudgetSourceExportSchema,
} from './participation-budget-source-schema'
import { selectParticipationBudgetSourceAdapter } from './participation-budget-version'

const asJson = (value: unknown): JsonValue => value as JsonValue
const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(asJson(left)) === checksumJson(asJson(right))
const instant = (value: string): number => new Date(value).valueOf()

export const checksumParticipationBudgetSourceRecords = (
  records: ParticipationBudgetSourceExport['records'],
): string => checksumJson(asJson(records))

const assertUnique = (
  values: readonly string[],
  code: string,
  message: string,
): void => {
  if (new Set(values).size !== values.length) {
    throw new ParticipationBudgetImportError(code, message)
  }
}

const assertCounts = (source: ParticipationBudgetSourceExport): void => {
  const actual = {
    Link: source.records.links.length,
    LinkChange: source.records.linkChanges.length,
    ProviderSnapshot: source.records.providerSnapshots.length,
    ProviderStage: source.records.providerSnapshots.reduce(
      (sum, snapshot) => sum + snapshot.projection.stages.length,
      0,
    ),
    ProviderProject: source.records.providerSnapshots.reduce(
      (sum, snapshot) => sum + snapshot.projection.projects.length,
      0,
    ),
  }
  if (!sameJson(source.manifest.sourceCounts, actual)) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_SOURCE_COUNT_MISMATCH',
      'Participation Budget source counts do not cover every exported record',
    )
  }
}

const assertHistory = (source: ParticipationBudgetSourceExport): void => {
  const changes = source.records.linkChanges
  const coverage = source.manifest.historyCoverage.linkChanges
  if ((coverage === 'unavailable') !== (changes.length === 0)) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_LINK_HISTORY_COVERAGE_MISMATCH',
      'Participation Budget link-change coverage disagrees with exported records',
    )
  }
  const lastSlugByLink = new Map<string, string>()
  changes.forEach((change, index) => {
    if (change.sequence !== index) {
      throw new ParticipationBudgetImportError(
        'PARTICIPATION_BUDGET_LINK_HISTORY_ORDER_INVALID',
        'Participation Budget link changes must use contiguous canonical sequence numbers',
      )
    }
    const previousSlug = lastSlugByLink.get(change.linkId)
    if (previousSlug !== undefined && previousSlug !== change.previousSlug) {
      throw new ParticipationBudgetImportError(
        'PARTICIPATION_BUDGET_LINK_HISTORY_CHAIN_INVALID',
        'Participation Budget link-change before/after values are not continuous',
      )
    }
    const previous = changes[index - 1]
    if (previous && instant(previous.occurredAt) > instant(change.occurredAt)) {
      throw new ParticipationBudgetImportError(
        'PARTICIPATION_BUDGET_LINK_HISTORY_TIME_ORDER_INVALID',
        'Participation Budget link changes are not in chronological order',
      )
    }
    if (instant(change.occurredAt) > instant(source.manifest.capturedAt)) {
      throw new ParticipationBudgetImportError(
        'PARTICIPATION_BUDGET_LINK_HISTORY_AFTER_EXPORT',
        'Participation Budget link change is later than the source capture',
      )
    }
    if (
      change.appVersion === '0.0.3-beta.4' ||
      change.appVersion === '0.0.3-beta.5'
    ) {
      throw new ParticipationBudgetImportError(
        'PARTICIPATION_BUDGET_LINK_HISTORY_VERSION_INVALID',
        'Participation Budget link history claims an unserved post-beta.3 application version',
      )
    }
    lastSlugByLink.set(change.linkId, change.nextSlug)
  })
  const link =
    source.records.links.length === 1 ? source.records.links[0] : null
  const lastForCurrent = link
    ? [...changes].reverse().find(({ linkId }) => linkId === link.id)
    : undefined
  if (lastForCurrent && lastForCurrent.nextSlug !== link?.slug) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_LINK_HISTORY_CURRENT_MISMATCH',
      'Participation Budget last retained link change disagrees with the full Link snapshot',
    )
  }
}

const assertProviderState = (source: ParticipationBudgetSourceExport): void => {
  const snapshots = source.records.providerSnapshots
  const coverage = source.manifest.historyCoverage.providerSnapshots
  if ((coverage === 'none') !== (snapshots.length === 0)) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_PROVIDER_HISTORY_COVERAGE_MISMATCH',
      'Participation Budget provider-snapshot coverage disagrees with exported captures',
    )
  }
  const configured = source.records.links.length === 1
  const link = configured ? source.records.links[0] : undefined
  if (
    source.records.links.length <= 1 &&
    (source.manifest.providerState.status === 'unconfigured') === configured
  ) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_PROVIDER_STATE_MISMATCH',
      'Participation Budget provider state disagrees with the complete Link snapshot',
    )
  }
  const selectedId = source.manifest.providerState.selectedSnapshotId
  const selected = selectedId
    ? snapshots.find(({ id }) => id === selectedId)
    : undefined
  if (selectedId && !selected) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_SELECTED_SNAPSHOT_MISSING',
      'Participation Budget selected provider snapshot is absent from the export',
    )
  }
  const state = source.manifest.providerState
  if (
    link &&
    (state.status === 'available' || state.status === 'unavailable') &&
    state.checkedProviderBaseUrl !== link.slug
  ) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_CHECKED_ORIGIN_MISMATCH',
      'Participation Budget provider observation does not describe the current Link value',
    )
  }
  if (
    state.checkedAt !== null &&
    instant(state.checkedAt) > instant(source.manifest.capturedAt)
  ) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_PROVIDER_CHECK_AFTER_EXPORT',
      'Participation Budget provider observation is later than the source capture',
    )
  }
  if (
    state.status === 'available' &&
    (selected?.capturedAt !== state.checkedAt ||
      selected.providerBaseUrl !== state.checkedProviderBaseUrl)
  ) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_AVAILABLE_STATE_MISMATCH',
      'Participation Budget available state must identify the exact successful capture',
    )
  }
  if (
    state.status === 'unavailable' &&
    selected &&
    instant(selected.capturedAt) > instant(state.checkedAt)
  ) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_LAST_GOOD_AFTER_FAILURE',
      'Participation Budget selected last-good capture is later than the failed provider check',
    )
  }
  for (const snapshot of snapshots) {
    if (instant(snapshot.capturedAt) > instant(source.manifest.capturedAt)) {
      throw new ParticipationBudgetImportError(
        'PARTICIPATION_BUDGET_PROVIDER_SNAPSHOT_AFTER_EXPORT',
        'Participation Budget provider snapshot is later than the source capture',
      )
    }
    if (
      snapshot.projection.projectsCount < snapshot.projection.projects.length
    ) {
      throw new ParticipationBudgetImportError(
        'PARTICIPATION_BUDGET_PROVIDER_AGGREGATE_INVALID',
        'Participation Budget project aggregate is smaller than the retained project cards',
      )
    }
    assertUnique(
      snapshot.projection.stages.map(({ name }) => name),
      'PARTICIPATION_BUDGET_PROVIDER_STAGE_DUPLICATE',
      'Participation Budget provider snapshot repeats a stage name',
    )
  }
}

const assertCanonicalOrder = (
  source: ParticipationBudgetSourceExport,
): void => {
  const snapshots = source.records.providerSnapshots
  const ordered = [...snapshots].sort(
    (left, right) =>
      instant(left.capturedAt) - instant(right.capturedAt) ||
      left.id.localeCompare(right.id),
  )
  if (!sameJson(snapshots, ordered)) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_PROVIDER_SNAPSHOT_ORDER_INVALID',
      'Participation Budget provider snapshots are not in canonical capture order',
    )
  }
}

export const parseParticipationBudgetSourceExport = (
  input: unknown,
): ParticipationBudgetSourceExport => {
  const source = participationBudgetSourceExportSchema.parse(input)
  selectParticipationBudgetSourceAdapter(source.manifest.sourceVersion)
  if (
    source.manifest.schemaFingerprint !==
    participationBudgetBeta3SchemaFingerprint
  ) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_SCHEMA_FINGERPRINT_MISMATCH',
      'Participation Budget schema fingerprint is not authoritative beta.3',
    )
  }
  if (
    !sameJson(source.schemaInventory, participationBudgetBeta3SchemaInventory)
  ) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_SCHEMA_INVENTORY_MISMATCH',
      'Participation Budget normalized schema is not authoritative beta.3',
    )
  }
  if (
    !sameJson(
      source.manifest.businessTableNames,
      participationBudgetBeta3BusinessTableNames,
    )
  ) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_TABLE_INVENTORY_MISMATCH',
      'Participation Budget business-table inventory must contain only Link',
    )
  }
  assertUnique(
    source.records.links.map(({ id }) => id),
    'PARTICIPATION_BUDGET_LINK_ID_DUPLICATE',
    'Participation Budget Link identity is duplicated',
  )
  assertUnique(
    source.records.linkChanges.map(({ id }) => id),
    'PARTICIPATION_BUDGET_LINK_CHANGE_ID_DUPLICATE',
    'Participation Budget link-change identity is duplicated',
  )
  assertUnique(
    source.records.providerSnapshots.map(({ id }) => id),
    'PARTICIPATION_BUDGET_PROVIDER_SNAPSHOT_ID_DUPLICATE',
    'Participation Budget provider-snapshot identity is duplicated',
  )
  assertCounts(source)
  assertHistory(source)
  assertProviderState(source)
  assertCanonicalOrder(source)
  if (
    checksumParticipationBudgetSourceRecords(source.records) !==
    source.manifest.recordsChecksum
  ) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_RECORDS_CHECKSUM_MISMATCH',
      'Participation Budget records do not match their embedded checksum',
    )
  }
  return source
}

export type VerifiedParticipationBudgetSourceExport = {
  readonly rawChecksum: string
  readonly source: ParticipationBudgetSourceExport
}

export const parseParticipationBudgetSourceExportJson = (
  rawJson: string,
): VerifiedParticipationBudgetSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_EXPORT_JSON_INVALID',
      'Participation Budget source export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseParticipationBudgetSourceExport(input),
  }
}
