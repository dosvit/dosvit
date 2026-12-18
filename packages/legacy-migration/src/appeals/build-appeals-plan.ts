import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type { VerifiedAppealsTransformDecisions } from './appeals-decisions'
import { AppealsImportError } from './appeals-error'
import type {
  AppealsMigrationValue,
  AppealsPlan,
  AppealsPlanRecord,
} from './appeals-model'
import { buildAppealsDictionaries } from './appeals-plan-dictionaries'
import { createAppealsFilesPlanner } from './appeals-plan-files'
import {
  AppealsIssues,
  addAppealsDuplicateIdentityIssues,
  appealsIdentity,
} from './appeals-plan-issues'
import { buildAppealsRecords } from './appeals-plan-records'
import { createAppealsReferenceResolver } from './appeals-plan-references'
import { buildAppealsSettings } from './appeals-plan-settings'
import type { VerifiedAppealsSourceExport } from './appeals-source'
import { selectAppealsSourceAdapter } from './appeals-version'

type TargetIdFor = (identity: LegacyRecordIdentity) => string

const targetIdentity = (
  entityType: string,
  legacyId: string,
): LegacyRecordIdentity => ({ entityType, legacyId })

const addDuplicateKeyIssues = (
  input: {
    readonly entityType: string
    readonly values: readonly { readonly key: string }[]
  },
  issues: AppealsIssues,
): void => {
  const seen = new Set<string>()
  for (const { key } of input.values) {
    if (seen.has(key)) {
      issues.add(appealsIdentity(input.entityType, key), {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        path: 'identity',
        message: 'Appeals source key appears more than once',
      })
    }
    seen.add(key)
  }
}

const countRecords = (
  records: readonly AppealsPlanRecord[],
): Readonly<Record<AppealsMigrationValue['kind'], number>> => {
  const kinds = [
    'settings',
    'settings-document',
    'state',
    'topic',
    'status',
    'transition',
    'stored-object',
    'appeal',
    'file',
    'status-event',
  ] as const satisfies readonly AppealsMigrationValue['kind'][]
  return Object.fromEntries(
    kinds.map((kind) => [
      kind,
      records.filter(({ value }) => value.kind === kind).length,
    ]),
  ) as Record<AppealsMigrationValue['kind'], number>
}

export const buildAppealsPlan = (
  verified: VerifiedAppealsSourceExport,
  decisions: VerifiedAppealsTransformDecisions,
  targetIdFor: TargetIdFor,
): AppealsPlan => {
  const source = verified.source
  if (decisions.sourceVersion !== source.manifest.sourceVersion) {
    throw new AppealsImportError(
      'APPEALS_DECISIONS_VERSION_MISMATCH',
      'Appeals reviewed decisions belong to another serving version',
    )
  }
  const selected = selectAppealsSourceAdapter(source.manifest.sourceVersion)
  const issues = new AppealsIssues()
  const records = source.records
  addAppealsDuplicateIdentityIssues(
    [
      { entityType: 'settings', values: records.settings },
      { entityType: 'restrictions', values: records.restrictions },
      {
        entityType: 'address-restrictions',
        values: records.addressRequirements,
      },
      {
        entityType: 'user-data-restrictions',
        values: records.userDataRestrictions,
      },
      { entityType: 'topic', values: records.topics },
      { entityType: 'topic-translation', values: records.topicTranslations },
      { entityType: 'status', values: records.statuses },
      { entityType: 'status-translation', values: records.statusTranslations },
      {
        entityType: 'user',
        values: records.users.map(({ entityId }) => ({ id: entityId })),
      },
      { entityType: 'appeal', values: records.appeals },
      { entityType: 'address', values: records.addresses },
      { entityType: 'history', values: records.histories },
      { entityType: 'file', values: records.files },
      { entityType: 'attachment', values: records.attachments },
    ],
    issues,
  )
  addDuplicateKeyIssues(
    {
      entityType: 'user-external-id',
      values: records.users.map(({ externalId }) => ({ key: externalId })),
    },
    issues,
  )
  addDuplicateKeyIssues(
    {
      entityType: 'actor-mapping',
      values: records.actorMappings.map(({ userEntityId, externalId }) => ({
        key: `${userEntityId}\u001f${externalId}`,
      })),
    },
    issues,
  )
  for (const table of source.manifest.abandonedPrefixedTables) {
    issues.add(appealsIdentity('source-table', table), {
      severity: 'blocker',
      code: 'abandoned-migration-residue',
      path: 'manifest.abandonedPrefixedTables',
      message: 'Abandoned Appeals v1 table-prefix residue blocks promotion',
    })
  }

  const settingsRecords = buildAppealsSettings({ records, decisions, issues })
  const dictionaries = buildAppealsDictionaries({
    records,
    decisions,
    targetIdFor,
    issues,
  })
  const references = createAppealsReferenceResolver({
    records,
    decisions,
    issues,
  })
  const files = createAppealsFilesPlanner({
    records,
    municipalityId: source.manifest.municipalityId,
    targetIdFor,
    issues,
  })
  const appealPlan = buildAppealsRecords({
    source,
    decisions,
    targetIdFor,
    dictionaries,
    references,
    files,
    issues,
  })
  references.addOrphanIssues()
  files.finalize()

  const plannedRecords: AppealsPlanRecord[] = [
    ...settingsRecords,
    {
      identity: targetIdentity('appeal-state', 'singleton'),
      value: {
        kind: 'state',
        numberSequence: decisions.numberSequence,
        workflowRevision: decisions.workflowRevision,
      },
    },
    ...dictionaries.records,
    ...files.objectRecords,
    ...appealPlan.appealRecords,
    ...files.fileRecords,
    ...appealPlan.eventRecords,
  ]
  const orderedIssues = [...issues.values].sort(
    (left, right) =>
      left.severity.localeCompare(right.severity) ||
      left.code.localeCompare(right.code) ||
      left.entityType.localeCompare(right.entityType) ||
      left.legacyId.localeCompare(right.legacyId) ||
      left.path.localeCompare(right.path),
  )
  return {
    sourceVersion: source.manifest.sourceVersion,
    sourceAdapter: selected.adapter,
    featureEnabled: source.manifest.featureAssignment === 'active',
    records: plannedRecords,
    objects: files.objects,
    issues: orderedIssues,
    counts: countRecords(plannedRecords),
    dimensionCounts: appealPlan.dimensionCounts,
    contentEvidence: appealPlan.contentEvidence,
    sourceInventoryChecksum: checksumJson({
      sourceCounts: source.manifest.sourceCounts,
      recordsChecksum: source.manifest.recordsChecksum,
      objectsChecksum: source.manifest.objectsChecksum,
    } as unknown as JsonValue),
    publicRoutes: appealPlan.publicRoutes,
    legacyRedirects: appealPlan.legacyRedirects,
  }
}
