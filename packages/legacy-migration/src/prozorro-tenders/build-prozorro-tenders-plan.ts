import {
  type ProzorroTenderStatusGroup,
  prozorroTenderAdminSchema,
} from '@dosvit/contracts/prozorro-tenders'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type {
  ProzorroTendersOwnerMappingDecision,
  ProzorroTendersTransformDecisions,
} from './prozorro-tenders-decisions'
import type {
  ProzorroTendersIssue,
  ProzorroTendersMigrationValue,
  ProzorroTendersPlan,
  ProzorroTendersPlanRecord,
  ProzorroTendersReferenceRequirement,
} from './prozorro-tenders-model'
import type { ProzorroTendersSourceExport } from './prozorro-tenders-source'

type TargetIdFor = (identity: LegacyRecordIdentity) => string
type LegacyTender = ProzorroTendersSourceExport['records']['tenders'][number]
type LegacySettings = ProzorroTendersSourceExport['records']['settings'][number]
type TenderValue = Extract<
  ProzorroTendersMigrationValue,
  { readonly kind: 'prozorro-tender' }
>

const activeStatuses = new Set([
  'active.tendering',
  'active.enquiries',
  'active.auction',
  'active.qualification',
  'active.qualification.stand-still',
  'active.awarded',
  'active',
  'active.pre-qualification',
  'active.pre-qualification.stand-still',
])

const classifyStatus = (status: string): ProzorroTenderStatusGroup => {
  if (activeStatuses.has(status)) return 'active'
  if (status === 'complete') return 'completed'
  if (status === 'unsuccessful' || status === 'draft.unsuccessful') {
    return 'unsuccessful'
  }
  if (status === 'cancelled') return 'cancelled'
  return 'other'
}

const ownerDecisionKey = (ownerType: string, ownerId: string): string =>
  `${ownerType}\u001f${ownerId}`

const canonicalTimestamp = (value: string | null): string | null =>
  value === null ? null : new Date(value).toISOString()

const increment = (counts: Map<string, number>, key: string): void => {
  counts.set(key, (counts.get(key) ?? 0) + 1)
}

const mapFromSortedEntries = <Value>(
  values: ReadonlyMap<string, Value>,
): Readonly<Record<string, Value>> =>
  Object.fromEntries(
    [...values.entries()].sort(([left], [right]) => left.localeCompare(right)),
  )

const addDecimal = (left: string, right: string): string => {
  const parts = (value: string): readonly [bigint, number] => {
    const [integer = '0', fraction = ''] = value.split('.')
    return [BigInt(`${integer}${fraction}`), fraction.length]
  }
  const [leftValue, leftScale] = parts(left)
  const [rightValue, rightScale] = parts(right)
  const scale = Math.max(leftScale, rightScale)
  const scaledLeft = leftValue * 10n ** BigInt(scale - leftScale)
  const scaledRight = rightValue * 10n ** BigInt(scale - rightScale)
  const sum = scaledLeft + scaledRight
  if (scale === 0) return sum.toString()
  const padded = sum.toString().padStart(scale + 1, '0')
  const integer = padded.slice(0, -scale)
  const fraction = padded.slice(-scale).replace(/0+$/u, '')
  return fraction ? `${integer}.${fraction}` : integer
}

const assertOrderedTimestamps = (
  entityType: ProzorroTendersIssue['entityType'],
  legacyId: string,
  path: string,
  start: string | null,
  end: string | null,
  issues: ProzorroTendersIssue[],
): void => {
  if (start !== null && end !== null && Date.parse(end) < Date.parse(start)) {
    issues.push({
      severity: 'blocker',
      code: 'invalid-timestamp-order',
      entityType,
      legacyId,
      path,
      message: 'Legacy timestamp range ends before it starts',
    })
  }
}

const indexUnique = <Record extends { readonly id: string }>(
  entityType: 'Settings' | 'TenderEntry',
  records: readonly Record[],
  issues: ProzorroTendersIssue[],
): ReadonlyMap<string, Record> => {
  const index = new Map<string, Record>()
  for (const record of records) {
    if (index.has(record.id)) {
      issues.push({
        severity: 'blocker',
        code: 'duplicate-source-identity',
        entityType,
        legacyId: record.id,
        path: 'id',
        message: `${entityType} source identity is duplicated`,
      })
      continue
    }
    index.set(record.id, record)
  }
  return index
}

const selectSettings = (
  settings: ReadonlyMap<string, LegacySettings>,
  decisions: ProzorroTendersTransformDecisions,
  capturedAt: string,
  issues: ProzorroTendersIssue[],
): {
  readonly record: ProzorroTendersPlanRecord
  readonly references: readonly ProzorroTendersReferenceRequirement[]
  readonly selected: number
  readonly discarded: number
} => {
  const selectedId = decisions.settings.selectedSourceId
  const discarded = new Set(decisions.settings.discardedSourceIds)
  const partition = new Set([
    ...(selectedId === null ? [] : [selectedId]),
    ...discarded,
  ])
  if (
    partition.size !== settings.size ||
    [...settings.keys()].some((id) => !partition.has(id)) ||
    [...partition].some((id) => !settings.has(id))
  ) {
    issues.push({
      severity: 'blocker',
      code: 'missing-decision',
      entityType: 'Settings',
      legacyId: selectedId ?? 'absent',
      path: 'decisions.settings',
      message:
        'Settings decisions must partition every source row exactly once',
    })
  }
  if (settings.size > 1) {
    issues.push({
      severity: 'warning',
      code: 'multiple-settings-rows',
      entityType: 'Settings',
      legacyId: [...settings.keys()].sort().join(','),
      path: 'records.settings',
      message: 'Multiple Settings rows were resolved by explicit selection',
    })
  }
  const selected = selectedId === null ? undefined : settings.get(selectedId)
  if (selectedId !== null && !selected) {
    issues.push({
      severity: 'blocker',
      code: 'decision-conflict',
      entityType: 'Settings',
      legacyId: selectedId,
      path: 'decisions.settings.selectedSourceId',
      message: 'Selected Settings identity is absent from the source export',
    })
  }
  if (selected) {
    assertOrderedTimestamps(
      'Settings',
      selected.id,
      'createdAt/updatedAt',
      selected.createdAt,
      selected.updatedAt,
      issues,
    )
  }
  const tagDecision = decisions.settings.documentsTag
  let relatedDocumentsTagId: string | null = null
  const references: ProzorroTendersReferenceRequirement[] = []
  if (selected?.documentsTag === null || selected === undefined) {
    if (tagDecision !== null) {
      issues.push({
        severity: 'blocker',
        code: 'decision-conflict',
        entityType: 'Settings',
        legacyId: selected?.id ?? 'absent',
        path: 'decisions.settings.documentsTag',
        message: 'Documents tag decision exists without a selected source tag',
      })
    }
  } else if (
    tagDecision === null ||
    tagDecision.expectedLegacyTagId !== selected.documentsTag
  ) {
    issues.push({
      severity: 'blocker',
      code: 'missing-decision',
      entityType: 'Settings',
      legacyId: selected.id,
      path: 'documentsTag',
      message: 'Selected Documents tag lacks an exact reviewed resolution',
    })
  } else if (tagDecision.resolution === 'mapped') {
    relatedDocumentsTagId = tagDecision.targetTagId
    references.push({
      kind: 'documents-tag',
      targetId: tagDecision.targetTagId,
    })
  }
  const createdAt = canonicalTimestamp(selected?.createdAt ?? capturedAt)
  const updatedAt = canonicalTimestamp(selected?.updatedAt ?? capturedAt)
  if (createdAt === null || updatedAt === null) {
    throw new Error('Settings timestamp normalization cannot produce null')
  }
  return {
    record: {
      identity: {
        entityType: 'prozorro-tenders-settings',
        legacyId: selected?.id ?? 'absent-default',
      },
      value: {
        kind: 'prozorro-tenders-settings',
        legacySettingsId: selected?.id ?? null,
        relatedDocumentsTagId,
        revision: selected ? 1 : 0,
        createdAt,
        updatedAt,
      },
    },
    references,
    selected: selected ? 1 : 0,
    discarded: discarded.size,
  }
}

const mapMoney = (
  tender: LegacyTender,
  issues: ProzorroTendersIssue[],
): TenderValue['value'] => {
  const amount = tender.valueAmount
  const currency = tender.valueCurrency
  if (amount === null && currency === null) return null
  if (amount === null || currency === null || currency.trim() === '') {
    issues.push({
      severity: 'blocker',
      code: 'invalid-money-group',
      entityType: 'TenderEntry',
      legacyId: tender.id,
      path: 'valueAmount/valueCurrency',
      message: 'Legacy procurement value has a partial amount/currency group',
    })
    return null
  }
  return {
    amount,
    currency: currency.trim(),
    valueAddedTaxIncluded: tender.valueValueAddedTaxIncluded,
  }
}

const mapOwner = (
  tender: LegacyTender,
  ownerDecisions: ReadonlyMap<string, ProzorroTendersOwnerMappingDecision>,
  usedOwnerDecisions: Set<string>,
  issues: ProzorroTendersIssue[],
): {
  readonly owners: TenderValue['owners']
  readonly references: readonly ProzorroTendersReferenceRequirement[]
  readonly outcome: 'mapped' | 'edrpou-only' | 'ownerless'
} => {
  if (tender.owner_id === null && tender.owner_type === null) {
    return { owners: [], references: [], outcome: 'ownerless' }
  }
  if (tender.owner_id === null || tender.owner_type === null) {
    issues.push({
      severity: 'blocker',
      code: 'partial-owner-reference',
      entityType: 'TenderEntry',
      legacyId: tender.id,
      path: 'owner_id/owner_type',
      message: 'Legacy owner reference is only partially populated',
    })
    return { owners: [], references: [], outcome: 'ownerless' }
  }
  const key = ownerDecisionKey(tender.owner_type, tender.owner_id)
  const decision = ownerDecisions.get(key)
  if (!decision) {
    issues.push({
      severity: 'blocker',
      code: 'missing-decision',
      entityType: 'TenderEntry',
      legacyId: tender.id,
      path: 'owner_id/owner_type',
      message:
        'Legacy owner identity lacks an explicit reviewed mapping decision',
    })
    return { owners: [], references: [], outcome: 'ownerless' }
  }
  usedOwnerDecisions.add(key)
  if (decision.expectedEdrpou !== tender.procuringEntityEDR) {
    issues.push({
      severity: 'blocker',
      code: 'decision-conflict',
      entityType: 'TenderEntry',
      legacyId: tender.id,
      path: 'procuringEntityEDR',
      message: 'Owner decision EDRPOU differs from the source tender EDRPOU',
    })
  }
  if (decision.resolution === 'edrpou-only') {
    issues.push({
      severity: 'warning',
      code: 'owner-retained-by-edrpou',
      entityType: 'TenderEntry',
      legacyId: tender.id,
      path: 'owner_id',
      message:
        'Reviewed owner could not be projected; EDRPOU remains searchable',
    })
    return { owners: [], references: [], outcome: 'edrpou-only' }
  }
  const expectedKind =
    tender.owner_type === 'CcStructureUnit'
      ? 'community-structure'
      : tender.owner_type === 'EnterprisesRegistryEnterprise'
        ? 'enterprise'
        : null
  if (expectedKind !== null && decision.targetKind !== expectedKind) {
    issues.push({
      severity: 'blocker',
      code: 'invalid-owner-kind',
      entityType: 'TenderEntry',
      legacyId: tender.id,
      path: 'owner_type',
      message: 'Reviewed target owner kind contradicts the legacy owner family',
    })
  }
  const owner = {
    kind: decision.targetKind,
    id: decision.targetOwnerId,
    edrpou: decision.expectedEdrpou,
    title: decision.targetTitle.trim(),
    publicPath: decision.targetPublicPath,
  }
  return {
    owners: [owner],
    references: [
      {
        kind: decision.targetKind,
        targetId: decision.targetOwnerId,
        expectedEdrpou: decision.expectedEdrpou,
        expectedTitle: decision.targetTitle.trim(),
        expectedPublicPath: decision.targetPublicPath,
      },
    ],
    outcome: 'mapped',
  }
}

const buildTender = (
  tender: LegacyTender,
  targetIdFor: TargetIdFor,
  importRunId: string,
  capturedAt: string,
  decisions: ProzorroTendersTransformDecisions,
  ownerDecisions: ReadonlyMap<string, ProzorroTendersOwnerMappingDecision>,
  usedOwnerDecisions: Set<string>,
  issues: ProzorroTendersIssue[],
): {
  readonly record: ProzorroTendersPlanRecord | null
  readonly references: readonly ProzorroTendersReferenceRequirement[]
  readonly ownerOutcome: 'mapped' | 'edrpou-only' | 'ownerless'
} => {
  assertOrderedTimestamps(
    'TenderEntry',
    tender.id,
    'createdAt/updatedAt',
    tender.createdAt,
    tender.updatedAt,
    issues,
  )
  for (const [path, start, end] of [
    [
      'enquiryPeriodStartDate/enquiryPeriodEndDate',
      tender.enquiryPeriodStartDate,
      tender.enquiryPeriodEndDate,
    ],
    [
      'tenderPeriodStartDate/tenderPeriodEndDate',
      tender.tenderPeriodStartDate,
      tender.tenderPeriodEndDate,
    ],
    [
      'complaintPeriodStartDate/complaintPeriodEndDate',
      tender.complaintPeriodStartDate,
      tender.complaintPeriodEndDate,
    ],
    [
      'awardPeriodStartDate/awardPeriodEndDate',
      tender.awardPeriodStartDate,
      tender.awardPeriodEndDate,
    ],
    [
      'auctionPeriodStartDate/auctionPeriodEndDate',
      tender.auctionPeriodStartDate,
      tender.auctionPeriodEndDate,
    ],
  ] as const) {
    assertOrderedTimestamps('TenderEntry', tender.id, path, start, end, issues)
  }
  const mappedOwner = mapOwner(
    tender,
    ownerDecisions,
    usedOwnerDecisions,
    issues,
  )
  const identity = { entityType: 'prozorro-tender', legacyId: tender.id }
  const targetId = targetIdFor(identity)
  const externalUrl = decisions.externalUrlPolicy.template.replace(
    '{tenderId}',
    encodeURIComponent(tender.tenderID.trim()),
  )
  const candidate = prozorroTenderAdminSchema.safeParse({
    id: targetId,
    sourceId: tender.prozorroId.trim(),
    tenderId: tender.tenderID.trim(),
    title: tender.title.trim(),
    description: tender.description,
    procuringEntityEdrpou: tender.procuringEntityEDR.trim(),
    owners: mappedOwner.owners,
    status: tender.status.trim(),
    statusGroup: classifyStatus(tender.status.trim()),
    procurementMethod: tender.procurementMethod.trim(),
    procurementMethodType: tender.procurementMethodType.trim(),
    numberOfBids: tender.numberOfBids,
    publishedAt: canonicalTimestamp(tender.date),
    sourceModifiedAt: canonicalTimestamp(tender.dateModified),
    enquiryPeriod: {
      startAt: canonicalTimestamp(tender.enquiryPeriodStartDate),
      endAt: canonicalTimestamp(tender.enquiryPeriodEndDate),
    },
    tenderPeriod: {
      startAt: canonicalTimestamp(tender.tenderPeriodStartDate),
      endAt: canonicalTimestamp(tender.tenderPeriodEndDate),
    },
    value: mapMoney(tender, issues),
    externalUrl,
    sourcePayloadSha256: checksumJson(tender as unknown as JsonValue),
    lastSeenImportRunId: importRunId,
    lastSeenAt: canonicalTimestamp(capturedAt),
    isCurrent: true,
  })
  if (!candidate.success) {
    issues.push({
      severity: 'blocker',
      code: 'invalid-target-value',
      entityType: 'TenderEntry',
      legacyId: tender.id,
      path: 'target',
      message:
        'Legacy TenderEntry does not satisfy the target procurement contract',
    })
    return {
      record: null,
      references: mappedOwner.references,
      ownerOutcome: mappedOwner.outcome,
    }
  }
  const { id: _targetId, ...target } = candidate.data
  return {
    record: {
      identity,
      value: {
        kind: 'prozorro-tender',
        legacyTenderEntryId: tender.id,
        ...target,
        isCurrent: true,
      },
    },
    references: mappedOwner.references,
    ownerOutcome: mappedOwner.outcome,
  }
}

const assertUniqueTenderKeys = (
  tenders: readonly LegacyTender[],
  issues: ProzorroTendersIssue[],
): void => {
  for (const [path, values] of [
    ['prozorroId', tenders.map(({ prozorroId }) => prozorroId)],
    ['tenderID', tenders.map(({ tenderID }) => tenderID)],
  ] as const) {
    const seen = new Set<string>()
    for (const value of values) {
      if (seen.has(value)) {
        issues.push({
          severity: 'blocker',
          code: 'duplicate-source-identity',
          entityType: 'TenderEntry',
          legacyId: value,
          path,
          message: `TenderEntry ${path} must be unique in the full snapshot`,
        })
      }
      seen.add(value)
    }
  }
}

export const buildProzorroTendersPlan = (
  source: ProzorroTendersSourceExport & {
    readonly manifest: ProzorroTendersSourceExport['manifest'] & {
      readonly sourceVersion: '1.0.3-beta.2' | '1.0.3-beta.3'
    }
  },
  decisions: ProzorroTendersTransformDecisions,
  targetIdFor: TargetIdFor,
): ProzorroTendersPlan => {
  const issues: ProzorroTendersIssue[] = []
  const settings = indexUnique('Settings', source.records.settings, issues)
  const tenders = indexUnique('TenderEntry', source.records.tenders, issues)
  assertUniqueTenderKeys([...tenders.values()], issues)
  const selectedSettings = selectSettings(
    settings,
    decisions,
    source.manifest.capturedAt,
    issues,
  )
  const ownerDecisions = new Map(
    decisions.ownerMappings.map((decision) => [
      ownerDecisionKey(decision.legacyOwnerType, decision.legacyOwnerId),
      decision,
    ]),
  )
  const usedOwnerDecisions = new Set<string>()
  const importRunIdentity = {
    entityType: 'prozorro-tenders-import-run',
    legacyId: 'legacy-full-snapshot',
  }
  const importRunId = targetIdFor(importRunIdentity)
  const importRun: ProzorroTendersPlanRecord = {
    identity: importRunIdentity,
    value: {
      kind: 'prozorro-tenders-import-run',
      id: importRunId,
      idempotencyKey: `legacy:${source.manifest.sourceDatabase}:${source.manifest.sourceVersion}:${source.manifest.recordsChecksum.slice(0, 24)}`,
      state: 'succeeded',
      startedAt: new Date(source.manifest.capturedAt).toISOString(),
      finishedAt: new Date(source.manifest.capturedAt).toISOString(),
      discovered: tenders.size,
      fetched: tenders.size,
      created: tenders.size,
      updated: 0,
      unchanged: 0,
      rejected: 0,
      retired: 0,
      failureCode: null,
    },
  }
  const references: ProzorroTendersReferenceRequirement[] = [
    ...selectedSettings.references,
  ]
  const mappedTenders: ProzorroTendersPlanRecord[] = []
  const outcomes = { mapped: 0, 'edrpou-only': 0, ownerless: 0 }
  for (const tender of [...tenders.values()].sort((left, right) =>
    left.id.localeCompare(right.id),
  )) {
    const mapped = buildTender(
      tender,
      targetIdFor,
      importRunId,
      source.manifest.capturedAt,
      decisions,
      ownerDecisions,
      usedOwnerDecisions,
      issues,
    )
    outcomes[mapped.ownerOutcome] += 1
    references.push(...mapped.references)
    if (mapped.record) mappedTenders.push(mapped.record)
  }
  for (const [key, decision] of ownerDecisions) {
    if (!usedOwnerDecisions.has(key)) {
      issues.push({
        severity: 'blocker',
        code: 'unused-decision',
        entityType: 'OwnerDecision',
        legacyId: `${decision.legacyOwnerType}:${decision.legacyOwnerId}`,
        path: 'decisions.ownerMappings',
        message: 'Reviewed owner decision is not referenced by this export',
      })
    }
  }
  const uniqueReferences = [
    ...new Map(
      references.map((reference) => [
        `${reference.kind}:${reference.targetId}`,
        reference,
      ]),
    ).values(),
  ].sort((left, right) =>
    `${left.kind}:${left.targetId}`.localeCompare(
      `${right.kind}:${right.targetId}`,
    ),
  )
  const statusCounts = new Map<string, number>()
  const edrpouCounts = new Map<string, number>()
  const exactValueSums = new Map<string, string>()
  for (const record of mappedTenders) {
    if (record.value.kind !== 'prozorro-tender') continue
    increment(statusCounts, record.value.status)
    increment(edrpouCounts, record.value.procuringEntityEdrpou)
    if (record.value.value) {
      const key = `${record.value.statusGroup}:${record.value.value.currency}`
      exactValueSums.set(
        key,
        addDecimal(exactValueSums.get(key) ?? '0', record.value.value.amount),
      )
    }
  }
  const records = [selectedSettings.record, importRun, ...mappedTenders]
  const core = source.manifest.coreAssignment
  return {
    sourceVersion: source.manifest.sourceVersion,
    sourceCommit: source.manifest.sourceCommit,
    coreAssignment: {
      ...core,
      sourceVersion: source.manifest.sourceVersion,
      sourceCommit: source.manifest.sourceCommit,
    },
    featureEnabled: source.manifest.featureAssignment === 'active',
    records,
    references: uniqueReferences,
    issues,
    counts: {
      sourceSettings: settings.size,
      selectedSettings: selectedSettings.selected,
      discardedSettings: selectedSettings.discarded,
      sourceTenders: tenders.size,
      mappedTenders: mappedTenders.length,
      sourceUpdaters: source.records.updaters.length,
      mappedOwners: outcomes.mapped,
      edrpouOnlyOwners: outcomes['edrpou-only'],
      ownerlessTenders: outcomes.ownerless,
      targetRecords: records.length,
    },
    statusCounts: mapFromSortedEntries(statusCounts),
    edrpouCounts: mapFromSortedEntries(edrpouCounts),
    exactValueSums: mapFromSortedEntries(exactValueSums),
    publicRoutes:
      source.manifest.featureAssignment === 'active'
        ? [
            '/prozorro-tenders',
            '/prozorro-tenders/statistics',
            '/prozorro-tenders/information',
          ]
        : [],
    sourceInventoryChecksum: checksumJson({
      sourceVersion: source.manifest.sourceVersion,
      sourceCommit: source.manifest.sourceCommit,
      coreAssignment: source.manifest.coreAssignment,
      datamodelTreeFingerprint: source.manifest.datamodelTreeFingerprint,
      schemaFingerprint: source.manifest.schemaFingerprint,
      physicalDatabaseFingerprint: source.manifest.physicalDatabaseFingerprint,
      sourceCounts: source.manifest.sourceCounts,
      recordsChecksum: source.manifest.recordsChecksum,
    } as unknown as JsonValue),
  }
}
