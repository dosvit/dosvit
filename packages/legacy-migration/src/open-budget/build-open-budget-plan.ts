import { createOriginalObjectKey } from '@dosvit/storage/object-key'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import {
  isCanonicalOpenBudgetDecimal,
  sumOpenBudgetDecimals,
} from './open-budget-decimal'
import type {
  OpenBudgetExactSum,
  OpenBudgetIssue,
  OpenBudgetPlan,
  OpenBudgetPlannedObject,
  OpenBudgetPlanRecord,
} from './open-budget-model'
import type {
  OpenBudgetSourceExport,
  OpenBudgetSourceRecords,
} from './open-budget-source'

type TargetIdFor = (identity: LegacyRecordIdentity) => string

class PlanIssues {
  readonly values: OpenBudgetIssue[] = []

  add(
    identity: LegacyRecordIdentity,
    issue: Omit<OpenBudgetIssue, 'entityType' | 'legacyId'>,
  ): void {
    this.values.push({ ...issue, ...identity })
  }
}

const asJsonValue = (value: unknown): JsonValue => value as JsonValue

const stableOrder = <
  Record extends {
    readonly id: string
    readonly createdAt: string
  },
>(
  left: Record,
  right: Record,
): number =>
  new Date(left.createdAt).valueOf() - new Date(right.createdAt).valueOf() ||
  left.id.localeCompare(right.id)

const targetTimestamp = (value: string): string => new Date(value).toISOString()

const uniqueIndex = <Record extends { readonly id: string }>(
  entityType: string,
  records: readonly Record[],
  issues: PlanIssues,
): ReadonlyMap<string, Record> => {
  const index = new Map<string, Record>()
  for (const record of records) {
    if (index.has(record.id)) {
      issues.add(
        { entityType, legacyId: record.id },
        {
          severity: 'blocker',
          code: 'duplicate-source-identity',
          path: 'id',
          message: `Legacy ${entityType} identity is duplicated`,
        },
      )
      continue
    }
    index.set(record.id, record)
  }
  return index
}

const exactUkrainianTranslation = <
  Translation extends {
    readonly lang: string
  },
>(
  identity: LegacyRecordIdentity,
  translations: readonly Translation[],
  issues: PlanIssues,
): Translation | null => {
  const ukrainian = translations.filter(({ lang }) => lang === 'uk')
  if (ukrainian.length === 1 && translations.length === 1) {
    return ukrainian[0] ?? null
  }
  issues.add(identity, {
    severity: 'blocker',
    code: 'invalid-ukrainian-translation',
    path: 'translations',
    message: 'Exactly one uk translation and no unreviewed locale are required',
  })
  return ukrainian[0] ?? null
}

const targetText = (
  identity: LegacyRecordIdentity,
  path: string,
  raw: string,
  maximum: number,
  issues: PlanIssues,
): string => {
  const value = raw.trim()
  if (value.length === 0 || value.length > maximum || value !== raw) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path,
      message: `${path} must already be nonblank, trimmed, and within the target limit`,
    })
  }
  return value.length === 0 ? 'Invalid legacy value' : value.slice(0, maximum)
}

const targetNullableText = (
  identity: LegacyRecordIdentity,
  path: string,
  raw: string | null,
  maximum: number,
  issues: PlanIssues,
): string | null => {
  if (raw === null) {
    return null
  }
  const value = raw.trim()
  if (value.length === 0) {
    issues.add(identity, {
      severity: 'warning',
      code: 'nullable-legacy-value-normalized',
      path,
      message: `${path} blank legacy value is normalized to null`,
    })
    return null
  }
  if (value !== raw) {
    issues.add(identity, {
      severity: 'warning',
      code: 'nullable-legacy-value-normalized',
      path,
      message: `${path} surrounding whitespace is removed by the documented mapping`,
    })
  }
  if (value.length > maximum) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path,
      message: `${path} exceeds the target length limit`,
    })
  }
  return value.slice(0, maximum)
}

const normalizedBoolean = (
  identity: LegacyRecordIdentity,
  path: string,
  value: boolean | null,
  issues: PlanIssues,
): boolean => {
  if (value === null) {
    issues.add(identity, {
      severity: 'warning',
      code: 'nullable-legacy-value-normalized',
      path,
      message: `${path} nullable legacy Boolean is normalized to false`,
    })
  }
  return value === true
}

const validateTimestamps = (
  identity: LegacyRecordIdentity,
  createdAt: string,
  updatedAt: string,
  issues: PlanIssues,
): void => {
  if (new Date(updatedAt).valueOf() < new Date(createdAt).valueOf()) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'updatedAt',
      message: 'Legacy update timestamp precedes its creation timestamp',
    })
  }
}

const targetMoney = (
  identity: LegacyRecordIdentity,
  path: 'plan' | 'fact',
  value: string,
  issues: PlanIssues,
): string => {
  if (!isCanonicalOpenBudgetDecimal(value)) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-money',
      path,
      message:
        'Money must be a canonical non-negative decimal string without sign, exponent, separator, or whitespace',
    })
    return '0'
  }
  return value
}

const decodeQuarter = (
  report: OpenBudgetSourceRecords['reports'][number],
  issues: PlanIssues,
): { readonly year: number; readonly quarter: number } => {
  const identity = { entityType: 'open-budget-report', legacyId: report.id }
  const zeroBased = report.quarterId - 1
  const year = 1970 + Math.floor(zeroBased / 4)
  const quarter = (zeroBased % 4) + 1
  const repacked = (year - 1970) * 4 + quarter
  if (
    report.quarterId < 1 ||
    year < 1970 ||
    year > 2200 ||
    quarter < 1 ||
    quarter > 4 ||
    repacked !== report.quarterId
  ) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-period',
      path: 'quarterId',
      message: 'Packed quarter does not decode to a supported target period',
    })
    return { year: 1970, quarter: 1 }
  }
  return { year, quarter }
}

type ReferenceKind = keyof OpenBudgetSourceRecords['resolvedReferences']

const referenceIndexes = (
  records: OpenBudgetSourceRecords,
  issues: PlanIssues,
): Readonly<Record<ReferenceKind, ReadonlyMap<string, string>>> => {
  const create = (kind: ReferenceKind): ReadonlyMap<string, string> => {
    const index = new Map<string, string>()
    const targetOwners = new Map<string, string>()
    for (const reference of records.resolvedReferences[kind]) {
      const identity = {
        entityType: `resolved-${kind}`,
        legacyId: reference.legacyId,
      }
      if (index.has(reference.legacyId)) {
        issues.add(identity, {
          severity: 'blocker',
          code: 'invalid-reference',
          path: `resolvedReferences.${kind}`,
          message: `Resolved ${kind} source identity is duplicated`,
        })
        continue
      }
      const prior = targetOwners.get(reference.targetId)
      if (prior && prior !== reference.legacyId) {
        issues.add(identity, {
          severity: 'blocker',
          code: 'invalid-reference',
          path: `resolvedReferences.${kind}`,
          message: `One target ${kind} identity is assigned to multiple source identities`,
        })
      }
      index.set(reference.legacyId, reference.targetId)
      targetOwners.set(reference.targetId, reference.legacyId)
    }
    return index
  }
  return {
    documentTags: create('documentTags'),
    communityStructureUnits: create('communityStructureUnits'),
  }
}

const resolveReference = (
  references: ReturnType<typeof referenceIndexes>,
  kind: ReferenceKind,
  legacyId: string | null,
  identity: LegacyRecordIdentity,
  path: string,
  issues: PlanIssues,
): string | null => {
  if (legacyId === null) {
    return null
  }
  const targetId = references[kind].get(legacyId)
  if (targetId) {
    return targetId
  }
  issues.add(identity, {
    severity: 'warning',
    code: 'unresolved-reference',
    path,
    message: `${kind} source identity has no reviewed target mapping and is retained as a migration exception`,
  })
  return null
}

const fileExtension = (
  filename: string,
  identity: LegacyRecordIdentity,
  issues: PlanIssues,
): string | null => {
  const extension = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase()
  if (filename.lastIndexOf('.') <= 0 || !/^[a-z0-9]{1,10}$/u.test(extension)) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'filename',
      message:
        'Attachment filename must contain a safe one-to-ten character extension',
    })
    return null
  }
  return extension
}

const targetMediaType = (
  raw: string,
  identity: LegacyRecordIdentity,
  issues: PlanIssues,
): string => {
  const value = targetText(identity, 'mimetype', raw, 255, issues)
  if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/iu.test(value)) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'mimetype',
      message: 'Attachment media type is not valid target MIME syntax',
    })
  }
  return value
}

const buildSettings = (
  source: OpenBudgetSourceExport,
  references: ReturnType<typeof referenceIndexes>,
  issues: PlanIssues,
): OpenBudgetPlanRecord => {
  const sorted = [...source.records.settings].sort(stableOrder)
  const setting = sorted[0]
  const identity = {
    entityType: 'open-budget-settings',
    legacyId: setting?.id ?? 'missing',
  }
  if (sorted.length !== 1) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-settings-cardinality',
      path: 'records.settings',
      message: 'Exactly one authoritative Open Budget Settings row is required',
    })
  }
  if (!setting) {
    return {
      identity,
      value: {
        kind: 'settings',
        mode: 'local',
        officialBudgetId: null,
        titleText: null,
        relatedDocumentsTagId: null,
        responsibleUnitId: null,
        showParticipationBudget: false,
        revision: 0,
        createdAt: targetTimestamp(source.manifest.capturedAt),
        updatedAt: targetTimestamp(source.manifest.capturedAt),
      },
    }
  }
  validateTimestamps(identity, setting.createdAt, setting.updatedAt, issues)
  const mode = setting.type === 'NEW' ? 'official' : 'local'
  if (setting.type === null) {
    issues.add(identity, {
      severity: 'warning',
      code: 'nullable-legacy-value-normalized',
      path: 'type',
      message: 'Nullable legacy graph type is normalized to OLD/local mode',
    })
  }
  const officialBudgetId = targetNullableText(
    identity,
    'budgetId',
    setting.budgetId,
    200,
    issues,
  )
  if (mode === 'official' && officialBudgetId === null) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'budgetId',
      message: 'Official mode requires a nonblank budget identifier',
    })
  }
  return {
    identity,
    value: {
      kind: 'settings',
      mode,
      officialBudgetId,
      titleText: targetNullableText(
        identity,
        'titleText',
        setting.titleText,
        200,
        issues,
      ),
      relatedDocumentsTagId: resolveReference(
        references,
        'documentTags',
        setting.documentsTagId,
        identity,
        'documentsTagId',
        issues,
      ),
      responsibleUnitId: resolveReference(
        references,
        'communityStructureUnits',
        setting.responsibleId,
        identity,
        'responsibleId',
        issues,
      ),
      showParticipationBudget: normalizedBoolean(
        identity,
        'showPB',
        setting.showPB,
        issues,
      ),
      revision: 0,
      createdAt: targetTimestamp(setting.createdAt),
      updatedAt: targetTimestamp(setting.updatedAt),
    },
  }
}

const buildDictionaryRecords = (
  source: OpenBudgetSourceExport,
  targetIdFor: TargetIdFor,
  issues: PlanIssues,
): {
  readonly records: readonly OpenBudgetPlanRecord[]
  readonly classifiers: ReadonlyMap<
    string,
    OpenBudgetSourceRecords['classifiers'][number]
  >
  readonly entries: ReadonlyMap<
    string,
    OpenBudgetSourceRecords['entries'][number]
  >
  readonly classifierTypes: ReadonlyMap<string, 'income' | 'expenditure'>
} => {
  const classifierIndex = uniqueIndex(
    'open-budget-classifier',
    source.records.classifiers,
    issues,
  )
  const groupIndex = uniqueIndex(
    'open-budget-entry-group',
    source.records.entryGroups,
    issues,
  )
  const entryIndex = uniqueIndex(
    'open-budget-entry',
    source.records.entries,
    issues,
  )
  const records: OpenBudgetPlanRecord[] = []
  const classifierTypes = new Map<string, 'income' | 'expenditure'>()
  const classifiers = [...classifierIndex.values()].sort(stableOrder)
  const entriesByClassifier = new Map<
    string,
    OpenBudgetSourceRecords['entries'][number][]
  >()
  const referencedGroupIds = new Set<string>()
  for (const entry of entryIndex.values()) {
    const entries = entriesByClassifier.get(entry.classifierId) ?? []
    entries.push(entry)
    entriesByClassifier.set(entry.classifierId, entries)
    if (entry.groupId) {
      referencedGroupIds.add(entry.groupId)
    }
  }
  for (const [sortOrder, classifier] of classifiers.entries()) {
    const identity = {
      entityType: 'open-budget-classifier',
      legacyId: classifier.id,
    }
    const translation = exactUkrainianTranslation(
      identity,
      classifier.translations,
      issues,
    )
    const type = classifier.type === 'INCOME' ? 'income' : 'expenditure'
    classifierTypes.set(classifier.id, type)
    validateTimestamps(
      identity,
      classifier.createdAt,
      classifier.updatedAt,
      issues,
    )
    records.push({
      identity,
      value: {
        kind: 'classifier',
        type,
        code: null,
        name: translation
          ? targetText(identity, 'name', translation.name, 500, issues)
          : 'Missing Ukrainian classifier',
        alias: translation
          ? targetNullableText(
              identity,
              'alias',
              translation.alias,
              500,
              issues,
            )
          : null,
        isDefault: normalizedBoolean(
          identity,
          'isDefault',
          classifier.isDefault,
          issues,
        ),
        isTotal: normalizedBoolean(
          identity,
          'isTotalClassifier',
          classifier.isTotalClassifier,
          issues,
        ),
        isProfitable: normalizedBoolean(
          identity,
          'isProfitable',
          classifier.isProfitable,
          issues,
        ),
        sortOrder,
        createdAt: targetTimestamp(classifier.createdAt),
        updatedAt: targetTimestamp(classifier.updatedAt),
      },
    })
  }

  for (const classifier of classifiers) {
    const classifierId = targetIdFor({
      entityType: 'open-budget-classifier',
      legacyId: classifier.id,
    })
    const entries = [...(entriesByClassifier.get(classifier.id) ?? [])].sort(
      stableOrder,
    )
    for (const [sortOrder, entry] of entries.entries()) {
      const identity = {
        entityType: 'open-budget-entry',
        legacyId: entry.id,
      }
      const translation = exactUkrainianTranslation(
        identity,
        entry.translations,
        issues,
      )
      const group = entry.groupId ? groupIndex.get(entry.groupId) : undefined
      if (entry.groupId && !group) {
        issues.add(identity, {
          severity: 'blocker',
          code: 'invalid-reference',
          path: 'groupId',
          message: 'Entry references a missing EntryGroup',
        })
      }
      const groupIdentity = group
        ? { entityType: 'open-budget-entry-group', legacyId: group.id }
        : null
      const groupTranslation = groupIdentity
        ? exactUkrainianTranslation(
            groupIdentity,
            group?.translations ?? [],
            issues,
          )
        : null
      validateTimestamps(identity, entry.createdAt, entry.updatedAt, issues)
      records.push({
        identity,
        value: {
          kind: 'entry',
          classifierId,
          code: targetNullableText(identity, 'code', entry.code, 100, issues),
          name: translation
            ? targetText(identity, 'name', translation.name, 500, issues)
            : 'Missing Ukrainian entry',
          groupCode: group
            ? targetText(
                groupIdentity ?? identity,
                'code',
                group.code,
                100,
                issues,
              )
            : null,
          groupName: groupTranslation
            ? targetText(
                groupIdentity ?? identity,
                'name',
                groupTranslation.name,
                500,
                issues,
              )
            : null,
          isTransfer: group
            ? normalizedBoolean(
                groupIdentity ?? identity,
                'isTransfer',
                group.isTransfer,
                issues,
              )
            : false,
          sortOrder,
          createdAt: targetTimestamp(entry.createdAt),
          updatedAt: targetTimestamp(entry.updatedAt),
        },
      })
    }
  }

  for (const entry of entryIndex.values()) {
    if (!classifierIndex.has(entry.classifierId)) {
      issues.add(
        { entityType: 'open-budget-entry', legacyId: entry.id },
        {
          severity: 'blocker',
          code: 'invalid-reference',
          path: 'classifierId',
          message: 'Entry references a missing Classifier',
        },
      )
    }
  }
  for (const group of groupIndex.values()) {
    if (!referencedGroupIds.has(group.id)) {
      issues.add(
        { entityType: 'open-budget-entry-group', legacyId: group.id },
        {
          severity: 'warning',
          code: 'orphan-source-row',
          path: 'entries',
          message:
            'EntryGroup is not referenced by an Entry and has no target row',
        },
      )
    }
  }
  return {
    records,
    classifiers: classifierIndex,
    entries: entryIndex,
    classifierTypes,
  }
}

const buildPeriodsAndValues = (
  source: OpenBudgetSourceExport,
  targetIdFor: TargetIdFor,
  dictionary: ReturnType<typeof buildDictionaryRecords>,
  issues: PlanIssues,
): readonly OpenBudgetPlanRecord[] => {
  const reportIndex = uniqueIndex(
    'open-budget-report',
    source.records.reports,
    issues,
  )
  const documentIndex = uniqueIndex(
    'open-budget-document',
    source.records.documents,
    issues,
  )
  const documentEntryIndex = uniqueIndex(
    'open-budget-document-entry',
    source.records.documentEntries,
    issues,
  )
  const periods = [...reportIndex.values()]
    .map((report) => ({ report, period: decodeQuarter(report, issues) }))
    .sort(
      (left, right) =>
        left.period.year - right.period.year ||
        left.period.quarter - right.period.quarter ||
        left.report.id.localeCompare(right.report.id),
    )
  const periodOwners = new Map<string, string>()
  const records: OpenBudgetPlanRecord[] = []
  for (const { report, period } of periods) {
    const identity = { entityType: 'open-budget-period', legacyId: report.id }
    const periodKey = `${period.year}/${period.quarter}`
    if (periodOwners.has(periodKey)) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-period',
        path: 'quarterId',
        message: 'Multiple Reports decode to the same target period',
      })
    }
    periodOwners.set(periodKey, report.id)
    validateTimestamps(identity, report.createdAt, report.updatedAt, issues)
    records.push({
      identity,
      value: {
        kind: 'period',
        ...period,
        revision: 0,
        createdAt: targetTimestamp(report.createdAt),
        updatedAt: targetTimestamp(report.updatedAt),
      },
    })
  }

  const documentPairs = new Set<string>()
  for (const document of documentIndex.values()) {
    const identity = {
      entityType: 'open-budget-document',
      legacyId: document.id,
    }
    if (!reportIndex.has(document.reportId)) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'reportId',
        message: 'Document references a missing Report',
      })
    }
    if (!dictionary.classifiers.has(document.classifierId)) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'classifierId',
        message: 'Document references a missing Classifier',
      })
    }
    const pair = `${document.reportId}\u0000${document.classifierId}`
    if (documentPairs.has(pair)) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'classifierId',
        message: 'Report has multiple Documents for one Classifier',
      })
    }
    documentPairs.add(pair)
  }

  const valuePairs = new Set<string>()
  const values: OpenBudgetPlanRecord[] = []
  for (const documentEntry of [...documentEntryIndex.values()].sort(
    stableOrder,
  )) {
    const identity = {
      entityType: 'open-budget-value',
      legacyId: documentEntry.id,
    }
    const plan = targetMoney(identity, 'plan', documentEntry.plan, issues)
    const fact = targetMoney(identity, 'fact', documentEntry.fact, issues)
    const document = documentIndex.get(documentEntry.documentId)
    const entry = dictionary.entries.get(documentEntry.entryId)
    if (!document || !entry) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: !document ? 'documentId' : 'entryId',
        message: !document
          ? 'DocumentEntry references a missing Document'
          : 'DocumentEntry references a missing Entry',
      })
      continue
    }
    const report = reportIndex.get(document.reportId)
    const classifierType = dictionary.classifierTypes.get(document.classifierId)
    if (!report || !classifierType) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: !report ? 'document.reportId' : 'document.classifierId',
        message: 'DocumentEntry owning relationship is incomplete',
      })
      continue
    }
    if (entry.classifierId !== document.classifierId) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'entryId',
        message: 'DocumentEntry Entry belongs to a different Classifier',
      })
    }
    const pair = `${report.id}\u0000${entry.id}`
    if (valuePairs.has(pair)) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'entryId',
        message: 'Report has multiple values for one Entry',
      })
    }
    valuePairs.add(pair)
    const period = decodeQuarter(report, issues)
    values.push({
      identity,
      value: {
        kind: 'value',
        periodId: targetIdFor({
          entityType: 'open-budget-period',
          legacyId: report.id,
        }),
        entryId: targetIdFor({
          entityType: 'open-budget-entry',
          legacyId: entry.id,
        }),
        classifierType,
        ...period,
        plan,
        fact,
      },
    })
  }

  const documentIdsWithEntries = new Set(
    [...documentEntryIndex.values()].map(({ documentId }) => documentId),
  )
  for (const document of documentIndex.values()) {
    if (!documentIdsWithEntries.has(document.id)) {
      issues.add(
        { entityType: 'open-budget-document', legacyId: document.id },
        {
          severity: 'warning',
          code: 'orphan-source-row',
          path: 'entries',
          message: 'Document has no DocumentEntry rows',
        },
      )
    }
  }
  return [...records, ...values]
}

const buildAttachments = (
  source: OpenBudgetSourceExport,
  targetIdFor: TargetIdFor,
  issues: PlanIssues,
): {
  readonly records: readonly OpenBudgetPlanRecord[]
  readonly objects: readonly OpenBudgetPlannedObject[]
  readonly attachmentCount: number
} => {
  const attachmentIndex = uniqueIndex(
    'open-budget-attachment',
    source.records.attachments,
    issues,
  )
  const fileIndex = uniqueIndex(
    'open-budget-file',
    source.records.files,
    issues,
  )
  const orderedAttachmentIds = source.records.settings.flatMap(
    ({ attachmentIds }) => attachmentIds,
  )
  if (orderedAttachmentIds.length > 10) {
    issues.add(
      {
        entityType: 'open-budget-settings',
        legacyId: source.records.settings[0]?.id ?? 'missing',
      },
      {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'attachmentIds',
        message:
          'Settings contains more than the target maximum of ten attachments',
      },
    )
  }
  if (new Set(orderedAttachmentIds).size !== orderedAttachmentIds.length) {
    issues.add(
      {
        entityType: 'open-budget-settings',
        legacyId: source.records.settings[0]?.id ?? 'missing',
      },
      {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'attachmentIds',
        message: 'Settings relates the same Attachment more than once',
      },
    )
  }
  const referencedIds = new Set(orderedAttachmentIds)
  const attachmentSort = new Map(
    orderedAttachmentIds.map((attachmentId, sort) => [attachmentId, sort]),
  )
  const records: OpenBudgetPlanRecord[] = []
  const objects: OpenBudgetPlannedObject[] = []
  for (const attachmentId of referencedIds) {
    if (!attachmentIndex.has(attachmentId)) {
      issues.add(
        { entityType: 'open-budget-attachment', legacyId: attachmentId },
        {
          severity: 'blocker',
          code: 'invalid-reference',
          path: 'settings.attachmentIds',
          message: 'Settings references a missing Attachment',
        },
      )
    }
  }
  const attachments = [...attachmentIndex.values()]
    .filter(({ id }) => referencedIds.has(id))
    .sort(
      (left, right) =>
        (attachmentSort.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
          (attachmentSort.get(right.id) ?? Number.MAX_SAFE_INTEGER) ||
        stableOrder(left, right),
    )
  for (const attachment of attachments) {
    const identity = {
      entityType: 'open-budget-attachment',
      legacyId: attachment.id,
    }
    const translation = exactUkrainianTranslation(
      identity,
      attachment.translations,
      issues,
    )
    if (!attachment.fileId) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'fileId',
        message: 'Referenced Attachment has no File',
      })
      continue
    }
    const file = fileIndex.get(attachment.fileId)
    if (!file) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'fileId',
        message: 'Referenced Attachment points to a missing File',
      })
      continue
    }
    if (file.attachmentId !== attachment.id) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'fileId',
        message: 'Attachment and File relation evidence disagrees',
      })
    }
    const title = translation
      ? targetText(identity, 'title', translation.title, 1_024, issues)
      : file.filename
    const filename = targetText(
      identity,
      'filename',
      file.filename,
      1_024,
      issues,
    )
    if (title !== filename) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'attachment-metadata-conflict',
        path: 'translations.title',
        message:
          'Attachment title and File filename differ, but the current target has one lossless display-name field',
      })
    }
    if (
      file.legacySize !== null &&
      file.legacySize !== file.sourceObject.byteSize
    ) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'file.size',
        message: 'Legacy File size disagrees with reviewed source-object bytes',
      })
    }
    const extension = fileExtension(filename, identity, issues)
    if (!extension) {
      continue
    }
    validateTimestamps(identity, file.createdAt, file.updatedAt, issues)
    const objectId = targetIdFor(identity)
    const mediaType = targetMediaType(file.mimetype, identity, issues)
    const objectKey = createOriginalObjectKey({
      municipalityId: source.manifest.municipalityId,
      featureKey: 'open-budget',
      objectId,
      extension,
    })
    records.push({
      identity,
      value: {
        kind: 'stored-object',
        municipalityId: source.manifest.municipalityId,
        ownerFeature: 'open-budget',
        objectKey,
        originalName: title,
        mediaType,
        sizeBytes: file.sourceObject.byteSize,
        sha256: file.sourceObject.sha256,
        state: 'ready',
        sort: attachmentSort.get(attachment.id) ?? 0,
        createdAt: targetTimestamp(file.createdAt),
        readyAt: targetTimestamp(file.updatedAt),
      },
    })
    objects.push({
      source: { ...file.sourceObject },
      target: {
        municipalityId: source.manifest.municipalityId,
        objectId,
        objectKey,
        mediaType,
      },
    })
  }
  for (const attachment of attachmentIndex.values()) {
    if (!referencedIds.has(attachment.id)) {
      issues.add(
        { entityType: 'open-budget-attachment', legacyId: attachment.id },
        {
          severity: 'warning',
          code: 'orphan-source-row',
          path: 'settings',
          message: 'Attachment is not related to Settings and is not imported',
        },
      )
    }
  }
  const usedFiles = new Set(attachments.map(({ fileId }) => fileId))
  for (const file of fileIndex.values()) {
    if (!usedFiles.has(file.id)) {
      issues.add(
        { entityType: 'open-budget-file', legacyId: file.id },
        {
          severity: 'warning',
          code: 'orphan-source-row',
          path: 'attachmentId',
          message:
            'File is not related to a Settings Attachment and is not imported',
        },
      )
    }
  }
  return { records, objects, attachmentCount: attachments.length }
}

const exactSums = (
  records: readonly OpenBudgetPlanRecord[],
): readonly OpenBudgetExactSum[] => {
  const groups = new Map<
    string,
    {
      classifierType: 'income' | 'expenditure'
      year: number
      quarter: number
      plan: string[]
      fact: string[]
    }
  >()
  for (const record of records) {
    if (record.value.kind !== 'value') {
      continue
    }
    const key = `${record.value.year}/${record.value.quarter}/${record.value.classifierType}`
    const group = groups.get(key) ?? {
      classifierType: record.value.classifierType,
      year: record.value.year,
      quarter: record.value.quarter,
      plan: [],
      fact: [],
    }
    group.plan.push(record.value.plan)
    group.fact.push(record.value.fact)
    groups.set(key, group)
  }
  return [...groups.values()]
    .map((group) => ({
      classifierType: group.classifierType,
      year: group.year,
      quarter: group.quarter,
      plan: sumOpenBudgetDecimals(group.plan),
      fact: sumOpenBudgetDecimals(group.fact),
    }))
    .sort(
      (left, right) =>
        left.year - right.year ||
        left.quarter - right.quarter ||
        (left.classifierType === right.classifierType
          ? 0
          : left.classifierType === 'income'
            ? -1
            : 1),
    )
}

export const buildOpenBudgetPlan = (
  source: OpenBudgetSourceExport & {
    readonly manifest: OpenBudgetSourceExport['manifest'] & {
      readonly sourceVersion: '1.1.0-beta.6'
    }
  },
  targetIdFor: TargetIdFor,
): OpenBudgetPlan => {
  const issues = new PlanIssues()
  for (const table of source.manifest.abandonedPrefixedTables) {
    issues.add(
      { entityType: 'open-budget-schema-residue', legacyId: table },
      {
        severity: 'blocker',
        code: 'abandoned-migration-residue',
        path: 'manifest.abandonedPrefixedTables',
        message: 'An abandoned prefixed table requires explicit source review',
      },
    )
  }
  const references = referenceIndexes(source.records, issues)
  const settings = buildSettings(source, references, issues)
  const dictionary = buildDictionaryRecords(source, targetIdFor, issues)
  const periodsAndValues = buildPeriodsAndValues(
    source,
    targetIdFor,
    dictionary,
    issues,
  )
  const attachments = buildAttachments(source, targetIdFor, issues)
  const records = [
    settings,
    ...dictionary.records.filter(({ value }) => value.kind === 'classifier'),
    ...dictionary.records.filter(({ value }) => value.kind === 'entry'),
    ...periodsAndValues.filter(({ value }) => value.kind === 'period'),
    ...periodsAndValues.filter(({ value }) => value.kind === 'value'),
    ...attachments.records,
  ]
  return {
    sourceVersion: source.manifest.sourceVersion,
    featureEnabled: source.manifest.featureAssignment === 'active',
    records,
    objects: attachments.objects,
    issues: issues.values,
    counts: {
      settings: records.filter(({ value }) => value.kind === 'settings').length,
      classifiers: records.filter(({ value }) => value.kind === 'classifier')
        .length,
      entries: records.filter(({ value }) => value.kind === 'entry').length,
      periods: records.filter(({ value }) => value.kind === 'period').length,
      values: records.filter(({ value }) => value.kind === 'value').length,
      attachments: attachments.attachmentCount,
      storedObjects: attachments.records.length,
    },
    exactSums: exactSums(records),
    sourceInventoryChecksum: checksumJson(
      asJsonValue({
        sourceCounts: source.manifest.sourceCounts,
        recordsChecksum: source.manifest.recordsChecksum,
        objectsChecksum: source.manifest.objectsChecksum,
        abandonedPrefixedTables: source.manifest.abandonedPrefixedTables,
      }),
    ),
  }
}
