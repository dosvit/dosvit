import {
  eDataSpendingContractRecordSchema,
  eDataSpendingTransactionSchema,
} from '@dosvit/contracts/e-data-spending'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import { convertLegacyStaticPageHtml } from '../static-pages/static-pages-rich-text'
import {
  decimalFromUahMinorUnits,
  isEDataSpendingSourceDecimal,
  normalizeEDataSpendingSourceDecimal,
  sumEDataSpendingSourceDecimals,
} from './e-data-spending-decimal'
import type {
  EDataSpendingExactSum,
  EDataSpendingLegacyContractor,
  EDataSpendingLegacyIssue,
  EDataSpendingLegacyMigrationValue,
  EDataSpendingLegacyOwner,
  EDataSpendingLegacyPlan,
  EDataSpendingLegacyPlanRecord,
} from './e-data-spending-model'
import type { EDataSpendingSourceExport } from './e-data-spending-source'

type TargetIdFor = (identity: LegacyRecordIdentity) => string
type Issues = EDataSpendingLegacyIssue[]
type LegacyTransaction =
  EDataSpendingSourceExport['records']['transactions'][number]
type LegacyDocument = EDataSpendingSourceExport['records']['documents'][number]
type LegacyContractor =
  EDataSpendingSourceExport['records']['contractors'][number]
type OwnerMapping =
  EDataSpendingSourceExport['decisions']['ownerMappings'][number]

const adapterContractVersion = 'legacy-prisma1/0.0.3-beta.7'
const normalizedEdrpouPattern = /^\d{8,12}$/u
const isoDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/u
const sourceMidnightPattern =
  /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.0+)?(?:Z|[+-]\d{2}:\d{2})$/u

const addIssue = (issues: Issues, issue: EDataSpendingLegacyIssue): void => {
  issues.push(issue)
}

const uniqueById = <Record extends { readonly id: string }>(
  entityType: string,
  records: readonly Record[],
  issues: Issues,
): ReadonlyMap<string, Record> => {
  const index = new Map<string, Record>()
  for (const record of records) {
    if (index.has(record.id)) {
      addIssue(issues, {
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

const targetTimestamp = (value: string): string => new Date(value).toISOString()

const validateTimestampOrder = (
  entityType: string,
  legacyId: string,
  createdAt: string,
  updatedAt: string,
  issues: Issues,
): void => {
  if (new Date(updatedAt).valueOf() >= new Date(createdAt).valueOf()) return
  addIssue(issues, {
    severity: 'blocker',
    code: 'invalid-target-value',
    entityType,
    legacyId,
    path: 'updatedAt',
    message: `${entityType} update timestamp precedes its creation timestamp`,
  })
}

const requiredText = (
  raw: string | null,
  maximum: number,
  identity: { readonly entityType: string; readonly legacyId: string },
  path: string,
  issues: Issues,
): string | null => {
  if (raw === null) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      ...identity,
      path,
      message: `${identity.entityType} required target text is absent`,
    })
    return null
  }
  const value = raw.trim()
  if (value.length === 0 || value.length > maximum) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      ...identity,
      path,
      message: `${identity.entityType} text does not satisfy the target bounds`,
    })
    return null
  }
  if (value !== raw) {
    addIssue(issues, {
      severity: 'warning',
      code: 'normalized-value',
      ...identity,
      path,
      message: `${identity.entityType} outer whitespace is normalized`,
    })
  }
  return value
}

const optionalText = (
  raw: string | null,
  maximum: number,
  identity: { readonly entityType: string; readonly legacyId: string },
  path: string,
  issues: Issues,
): string | null => {
  if (raw === null) return null
  const value = raw.trim()
  if (value.length === 0) {
    addIssue(issues, {
      severity: 'warning',
      code: 'normalized-value',
      ...identity,
      path,
      message: `${identity.entityType} blank optional text is normalized to null`,
    })
    return null
  }
  if (value.length > maximum) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      ...identity,
      path,
      message: `${identity.entityType} optional text exceeds the target bound`,
    })
    return null
  }
  if (value !== raw) {
    addIssue(issues, {
      severity: 'warning',
      code: 'normalized-value',
      ...identity,
      path,
      message: `${identity.entityType} outer whitespace is normalized`,
    })
  }
  return value
}

const normalizedEdrpou = (
  raw: string | null,
  identity: { readonly entityType: string; readonly legacyId: string },
  path: string,
  issues: Issues,
): string | null => {
  const value = requiredText(raw, 32, identity, path, issues)
  if (value === null) return null
  if (!normalizedEdrpouPattern.test(value)) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      ...identity,
      path,
      message: `${identity.entityType} organization identifier is not normalized`,
    })
    return null
  }
  return value
}

const normalizedCurrency = (
  raw: string | null,
  identity: { readonly entityType: string; readonly legacyId: string },
  issues: Issues,
): string | null => {
  const value = requiredText(raw, 16, identity, 'currency', issues)
  if (value === null) return null
  const normalized = value.toUpperCase()
  if (!/^[A-Z0-9]{2,16}$/u.test(normalized)) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      ...identity,
      path: 'currency',
      message: `${identity.entityType} currency does not satisfy target syntax`,
    })
    return null
  }
  if (normalized !== value) {
    addIssue(issues, {
      severity: 'warning',
      code: 'normalized-value',
      ...identity,
      path: 'currency',
      message: `${identity.entityType} currency is normalized to uppercase`,
    })
  }
  return normalized
}

const exactMoney = (
  raw: string | null,
  identity: { readonly entityType: string; readonly legacyId: string },
  path: string,
  issues: Issues,
): string | null => {
  if (raw === null || !isEDataSpendingSourceDecimal(raw)) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-money',
      ...identity,
      path,
      message: `${identity.entityType} money is not a canonical non-negative decimal`,
    })
    return null
  }
  const normalized = normalizeEDataSpendingSourceDecimal(raw)
  if (normalized !== raw) {
    addIssue(issues, {
      severity: 'warning',
      code: 'normalized-value',
      ...identity,
      path,
      message: `${identity.entityType} decimal scale is normalized without rounding`,
    })
  }
  return normalized
}

const exactTransactionMoney = (
  transaction: LegacyTransaction,
  currency: string | null,
  issues: Issues,
): string | null => {
  const identity = { entityType: 'Transaction', legacyId: transaction.id }
  const amount = exactMoney(transaction.amount, identity, 'amount', issues)
  if (currency === null || amount === null) return null
  if (currency !== 'UAH') {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-money',
      ...identity,
      path: 'currency',
      message:
        'Legacy transaction currency has no reviewed minor-unit scale policy',
    })
    return null
  }
  const fromMinorUnits =
    transaction.amountMinorUnits === null
      ? null
      : decimalFromUahMinorUnits(transaction.amountMinorUnits)
  if (fromMinorUnits === null) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-money',
      ...identity,
      path: 'amountMinorUnits',
      message: 'Legacy UAH transaction has invalid integral minor units',
    })
    return null
  }
  if (amount !== fromMinorUnits) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'minor-units-mismatch',
      ...identity,
      path: 'amountMinorUnits',
      message: 'Legacy transaction amount and UAH minor units disagree',
    })
    return null
  }
  return fromMinorUnits
}

const validIsoDate = (value: string): boolean => {
  const match = isoDatePattern.exec(value)
  if (!match) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return (
    !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
  )
}

const sourceDate = (
  raw: string | null,
  identity: { readonly entityType: string; readonly legacyId: string },
  path: string,
  issues: Issues,
): string | null => {
  if (raw === null) return null
  const value = raw.trim()
  if (value !== raw || !validIsoDate(value)) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'lossy-date',
      ...identity,
      path,
      message: `${identity.entityType} source date cannot be represented losslessly`,
    })
    return null
  }
  return value
}

const midnightDate = (
  raw: string | null,
  identity: { readonly entityType: string; readonly legacyId: string },
  path: string,
  issues: Issues,
): string | null => {
  if (raw === null) return null
  const date = sourceMidnightPattern.exec(raw)?.[1]
  if (!date || !validIsoDate(date)) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'lossy-date',
      ...identity,
      path,
      message: `${identity.entityType} timestamp contains time information the target date cannot preserve`,
    })
    return null
  }
  return date
}

const ownerKey = (ownerType: string, ownerId: string): string =>
  `${ownerType}\u001f${ownerId}`

type OwnerIndexes = {
  readonly byLegacyReference: ReadonlyMap<string, OwnerMapping>
  readonly ownersByEdrpou: ReadonlyMap<
    string,
    readonly EDataSpendingLegacyOwner[]
  >
}

const ownerIndexes = (
  source: EDataSpendingSourceExport,
  issues: Issues,
): OwnerIndexes => {
  const byLegacyReference = new Map<string, OwnerMapping>()
  const byEdrpou = new Map<string, Map<string, EDataSpendingLegacyOwner>>()
  const targetSnapshots = new Map<string, EDataSpendingLegacyOwner>()
  for (const mapping of source.decisions.ownerMappings) {
    const identity = {
      entityType: 'OwnerMapping',
      legacyId: ownerKey(mapping.legacyOwnerType, mapping.legacyOwnerId),
    }
    const expectedKind =
      mapping.legacyOwnerType === 'CcStructureUnit'
        ? 'community-structure'
        : 'enterprise'
    if (mapping.targetKind !== expectedKind) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-owner-reference',
        ...identity,
        path: 'targetKind',
        message: 'Reviewed owner mapping crosses incompatible feature kinds',
      })
      continue
    }
    const key = ownerKey(mapping.legacyOwnerType, mapping.legacyOwnerId)
    if (byLegacyReference.has(key)) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        ...identity,
        path: 'decisions.ownerMappings',
        message: 'Legacy owner reference has more than one reviewed mapping',
      })
      continue
    }
    byLegacyReference.set(key, mapping)
    const owner: EDataSpendingLegacyOwner = {
      kind: mapping.targetKind,
      id: mapping.targetId,
      edrpou: mapping.edrpou,
      title: mapping.title,
      publicPath: mapping.publicPath,
    }
    const targetKey = `${owner.kind}:${owner.id}`
    const existingTarget = targetSnapshots.get(targetKey)
    if (
      existingTarget &&
      checksumJson(existingTarget as unknown as JsonValue) !==
        checksumJson(owner as unknown as JsonValue)
    ) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-owner-reference',
        ...identity,
        path: 'decisions.ownerMappings',
        message: 'Target owner snapshot is internally inconsistent',
      })
      continue
    }
    targetSnapshots.set(targetKey, owner)
    const matches = byEdrpou.get(owner.edrpou) ?? new Map()
    matches.set(targetKey, owner)
    byEdrpou.set(owner.edrpou, matches)
  }
  return {
    byLegacyReference,
    ownersByEdrpou: new Map(
      [...byEdrpou.entries()].map(([edrpou, owners]) => [
        edrpou,
        [...owners.values()].sort((left, right) =>
          `${left.kind}:${left.id}`.localeCompare(`${right.kind}:${right.id}`),
        ),
      ]),
    ),
  }
}

const ownersForRecord = (
  entityType: 'Transaction' | 'Document',
  legacyId: string,
  ownerType: string | null,
  ownerId: string | null,
  edrpou: string | null,
  indexes: OwnerIndexes,
  usedMappings: Set<string>,
  issues: Issues,
): readonly EDataSpendingLegacyOwner[] | null => {
  const identity = { entityType, legacyId }
  if (
    ownerType === null ||
    ownerId === null ||
    !['CcStructureUnit', 'EnterprisesRegistryEnterprise'].includes(ownerType)
  ) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-owner-reference',
      ...identity,
      path: 'owner',
      message: `${entityType} has no supported complete legacy owner reference`,
    })
    return null
  }
  const key = ownerKey(ownerType, ownerId)
  const mapping = indexes.byLegacyReference.get(key)
  if (!mapping || edrpou === null || mapping.edrpou !== edrpou) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-owner-reference',
      ...identity,
      path: 'owner',
      message: `${entityType} owner does not match a reviewed migration mapping`,
    })
    return null
  }
  usedMappings.add(key)
  const owners = indexes.ownersByEdrpou.get(edrpou) ?? []
  if (owners.length === 0) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-owner-reference',
      ...identity,
      path: 'owner',
      message: `${entityType} has no target owner projection for its EDRPOU`,
    })
    return null
  }
  return owners
}

const sourceId = (
  raw: string | null,
  entityType: 'Transaction' | 'Document',
  legacyId: string,
  seen: Set<string>,
  issues: Issues,
): string | null => {
  const identity = { entityType, legacyId }
  const value = requiredText(raw, 300, identity, 'sourceId', issues)
  if (value === null) return null
  if (seen.has(value)) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'duplicate-source-identity',
      ...identity,
      path: 'sourceId',
      message: `${entityType} upstream source identity is duplicated`,
    })
    return null
  }
  seen.add(value)
  return value
}

const aboutRecord = (
  source: EDataSpendingSourceExport,
  issues: Issues,
): EDataSpendingLegacyPlanRecord | null => {
  if (source.records.abouts.length !== 1) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-about-cardinality',
      entityType: 'About',
      legacyId: 'cardinality',
      path: 'records.abouts',
      message: `Expected exactly one About row, found ${source.records.abouts.length}`,
    })
    return null
  }
  const about = source.records.abouts[0]
  if (!about) return null
  validateTimestampOrder(
    'About',
    about.id,
    about.createdAt,
    about.updatedAt,
    issues,
  )
  const translationById = uniqueById(
    'AboutTranslation',
    source.records.aboutTranslations,
    issues,
  )
  const seenEdges = new Set<string>()
  const linked: EDataSpendingSourceExport['records']['aboutTranslations'] = []
  for (const relation of source.records.aboutRelations) {
    const edge = `${relation.aboutId}\u001f${relation.translationId}`
    if (seenEdges.has(edge)) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'duplicate-relation',
        entityType: 'AboutTranslationRelations',
        legacyId: edge,
        path: 'records.aboutRelations',
        message: 'About-to-translation relation is duplicated',
      })
      continue
    }
    seenEdges.add(edge)
    const translation = translationById.get(relation.translationId)
    if (relation.aboutId !== about.id || !translation) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-relation',
        entityType: 'AboutTranslationRelations',
        legacyId: edge,
        path: 'records.aboutRelations',
        message: 'About-to-translation relation references a missing row',
      })
      continue
    }
    linked.push(translation)
  }
  const linkedIds = new Set(linked.map(({ id }) => id))
  for (const translation of source.records.aboutTranslations) {
    if (linkedIds.has(translation.id)) continue
    addIssue(issues, {
      severity: 'blocker',
      code: 'orphan-source-row',
      entityType: 'AboutTranslation',
      legacyId: translation.id,
      path: 'records.aboutRelations',
      message: 'AboutTranslation has no owning About relation',
    })
  }
  const ukrainian = linked.filter(({ lang }) => lang === 'uk')
  for (const translation of linked.filter(({ lang }) => lang !== 'uk')) {
    addIssue(issues, {
      severity: 'warning',
      code: 'unselected-locale',
      entityType: 'AboutTranslation',
      legacyId: translation.id,
      path: 'lang',
      message:
        'Non-Ukrainian About locale is retained as migration evidence only',
    })
  }
  if (ukrainian.length !== 1) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-ukrainian-translation',
      entityType: 'About',
      legacyId: about.id,
      path: 'translations.lang',
      message: `Expected exactly one Ukrainian About translation, found ${ukrainian.length}`,
    })
    return null
  }
  const translation = ukrainian[0]
  if (!translation) return null
  validateTimestampOrder(
    'AboutTranslation',
    translation.id,
    translation.createdAt,
    translation.updatedAt,
    issues,
  )
  const converted = convertLegacyStaticPageHtml(translation.body, {
    entityType: 'AboutTranslation',
    legacyId: translation.id,
    path: 'body',
  })
  for (const conversionIssue of converted.issues) {
    const normalized = [
      'rich-text-heading-normalized',
      'rich-text-container-normalized',
    ].includes(conversionIssue.code)
    addIssue(issues, {
      severity: normalized ? 'warning' : 'blocker',
      code: normalized ? 'normalized-rich-text' : 'invalid-rich-text',
      entityType: conversionIssue.entityType,
      legacyId: conversionIssue.legacyId,
      path: conversionIssue.path,
      message: conversionIssue.message,
    })
  }
  return {
    identity: { entityType: 'e-data-spending-settings', legacyId: about.id },
    value: {
      kind: 'settings',
      aboutDocument: converted.document as unknown as JsonValue,
      aboutHtml: converted.html,
      revision: 0,
      createdAt: targetTimestamp(about.createdAt),
      updatedAt: targetTimestamp(about.updatedAt),
    },
  }
}

const contractorIndex = (
  source: EDataSpendingSourceExport,
  issues: Issues,
): ReadonlyMap<string, EDataSpendingLegacyContractor> => {
  const contractors = uniqueById(
    'Contractor',
    source.records.contractors,
    issues,
  )
  const dispositions = new Map<
    string,
    'published' | 'beta7-hidden-md5' | 'absent'
  >()
  for (const decision of source.decisions.contractorIdentifiers) {
    if (dispositions.has(decision.contractorId)) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        entityType: 'ContractorIdentifierDecision',
        legacyId: decision.contractorId,
        path: 'decisions.contractorIdentifiers',
        message: 'Contractor has more than one identifier disposition',
      })
      continue
    }
    dispositions.set(decision.contractorId, decision.disposition)
  }
  const output = new Map<string, EDataSpendingLegacyContractor>()
  for (const contractor of contractors.values()) {
    validateTimestampOrder(
      'Contractor',
      contractor.id,
      contractor.createdAt,
      contractor.updatedAt,
      issues,
    )
    const identity = { entityType: 'Contractor', legacyId: contractor.id }
    const name = requiredText(contractor.name, 1_000, identity, 'name', issues)
    const disposition = dispositions.get(contractor.id)
    const identifier = optionalText(
      contractor.identifier,
      200,
      identity,
      'identifier',
      issues,
    )
    const validDisposition =
      (disposition === 'published' && identifier !== null) ||
      (disposition === 'beta7-hidden-md5' &&
        identifier !== null &&
        /^[a-f0-9]{32}$/u.test(identifier)) ||
      (disposition === 'absent' && identifier === null)
    if (!validDisposition) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-contractor-disposition',
        ...identity,
        path: 'decisions.contractorIdentifiers',
        message:
          'Contractor identifier does not match its reviewed disposition',
      })
      continue
    }
    if (name === null || disposition === undefined) continue
    output.set(contractor.id, {
      displayName: name,
      publishedIdentifier: disposition === 'published' ? identifier : null,
      sourceType:
        disposition === 'published'
          ? 'legacy-published'
          : disposition === 'beta7-hidden-md5'
            ? 'legacy-hidden-md5'
            : 'legacy-unidentified',
    })
  }
  for (const contractorId of dispositions.keys()) {
    if (contractors.has(contractorId)) continue
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-contractor-disposition',
      entityType: 'ContractorIdentifierDecision',
      legacyId: contractorId,
      path: 'decisions.contractorIdentifiers',
      message: 'Contractor identifier decision references a missing row',
    })
  }
  return output
}

const contractorRelations = (
  source: EDataSpendingSourceExport,
  documents: ReadonlyMap<string, LegacyDocument>,
  contractors: ReadonlyMap<string, LegacyContractor>,
  issues: Issues,
): ReadonlyMap<string, readonly string[]> => {
  const byDocument = new Map<string, string[]>()
  const referenced = new Set<string>()
  const seen = new Set<string>()
  for (const relation of source.records.documentContractorRelations) {
    const edge = `${relation.documentId}\u001f${relation.contractorId}`
    if (seen.has(edge)) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'duplicate-relation',
        entityType: 'DocumentContractorRelations',
        legacyId: edge,
        path: 'records.documentContractorRelations',
        message: 'Document-to-contractor relation is duplicated',
      })
      continue
    }
    seen.add(edge)
    if (
      !documents.has(relation.documentId) ||
      !contractors.has(relation.contractorId)
    ) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-relation',
        entityType: 'DocumentContractorRelations',
        legacyId: edge,
        path: 'records.documentContractorRelations',
        message: 'Document-to-contractor relation references a missing row',
      })
      continue
    }
    const ids = byDocument.get(relation.documentId) ?? []
    ids.push(relation.contractorId)
    byDocument.set(relation.documentId, ids)
    referenced.add(relation.contractorId)
  }
  for (const contractor of source.records.contractors) {
    if (referenced.has(contractor.id)) continue
    addIssue(issues, {
      severity: 'warning',
      code: 'orphan-source-row',
      entityType: 'Contractor',
      legacyId: contractor.id,
      path: 'records.documentContractorRelations',
      message: 'Unreferenced Contractor is retained as source evidence only',
    })
  }
  return byDocument
}

const transactionRecord = (
  transaction: LegacyTransaction,
  runId: string,
  indexes: OwnerIndexes,
  usedMappings: Set<string>,
  seenSourceIds: Set<string>,
  targetIdFor: TargetIdFor,
  issues: Issues,
): EDataSpendingLegacyPlanRecord | null => {
  const identity = { entityType: 'Transaction', legacyId: transaction.id }
  validateTimestampOrder(
    identity.entityType,
    identity.legacyId,
    transaction.createdAt,
    transaction.updatedAt,
    issues,
  )
  const id = sourceId(
    transaction.transactionId,
    'Transaction',
    transaction.id,
    seenSourceIds,
    issues,
  )
  const payerEdrpou = normalizedEdrpou(
    transaction.payerEdrpou,
    identity,
    'payerEdrpou',
    issues,
  )
  const recipientEdrpou = normalizedEdrpou(
    transaction.recipientEdrpou,
    identity,
    'recipientEdrpou',
    issues,
  )
  const owners = ownersForRecord(
    'Transaction',
    transaction.id,
    transaction.ownerType,
    transaction.ownerId,
    payerEdrpou,
    indexes,
    usedMappings,
    issues,
  )
  const currency = normalizedCurrency(transaction.currency, identity, issues)
  const amount = exactTransactionMoney(transaction, currency, issues)
  const transactionDate = transaction.transactionDate
    ? targetTimestamp(transaction.transactionDate)
    : null
  if (transactionDate === null) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      ...identity,
      path: 'transactionDate',
      message: 'Transaction date is required by the target',
    })
  }
  const documentNumber = optionalText(
    transaction.documentNumber,
    500,
    identity,
    'documentNumber',
    issues,
  )
  const documentDate = midnightDate(
    transaction.documentDate,
    identity,
    'documentDate',
    issues,
  )
  const paymentType = optionalText(
    transaction.paymentType,
    200,
    identity,
    'paymentType',
    issues,
  )
  const sourceName = optionalText(
    transaction.sourceName,
    500,
    identity,
    'sourceName',
    issues,
  )
  const payerName = requiredText(
    transaction.payerName,
    1_000,
    identity,
    'payerName',
    issues,
  )
  const recipientName = requiredText(
    transaction.recipientName,
    1_000,
    identity,
    'recipientName',
    issues,
  )
  const paymentDetails = requiredText(
    transaction.paymentDetails,
    20_000,
    identity,
    'paymentDetails',
    issues,
  )
  const additionalDetails = optionalText(
    transaction.additionalDetails,
    20_000,
    identity,
    'additionalDetails',
    issues,
  )
  if (
    id === null ||
    payerEdrpou === null ||
    recipientEdrpou === null ||
    owners === null ||
    currency === null ||
    amount === null ||
    transactionDate === null ||
    payerName === null ||
    recipientName === null ||
    paymentDetails === null
  ) {
    return null
  }
  const migrationIdentity = {
    entityType: 'e-data-spending-transaction',
    legacyId: transaction.id,
  }
  const publicRecord = {
    id: targetIdFor(migrationIdentity),
    documentNumber,
    documentDate,
    transactionDate,
    paymentType,
    sourceName,
    amount: { amount, currency },
    payer: { edrpou: payerEdrpou, name: payerName },
    recipient: { edrpou: recipientEdrpou, name: recipientName },
    paymentDetails,
    additionalDetails,
    owners,
    externalUrl: null,
  }
  const parsed = eDataSpendingTransactionSchema.safeParse(publicRecord)
  if (!parsed.success) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      ...identity,
      path: 'target',
      message: 'Transaction does not satisfy the target contract',
    })
    return null
  }
  const { id: _targetId, owners: _owners, ...selectedFields } = parsed.data
  return {
    identity: migrationIdentity,
    value: {
      kind: 'transaction',
      sourceId: id,
      documentNumber: parsed.data.documentNumber,
      documentDate: parsed.data.documentDate,
      transactionDate: parsed.data.transactionDate,
      paymentType: parsed.data.paymentType,
      sourceName: parsed.data.sourceName,
      amount: parsed.data.amount.amount,
      currency: parsed.data.amount.currency,
      payerEdrpou: parsed.data.payer.edrpou,
      payerName: parsed.data.payer.name,
      recipientEdrpou: parsed.data.recipient.edrpou,
      recipientName: parsed.data.recipient.name,
      paymentDetails: parsed.data.paymentDetails,
      additionalDetails: parsed.data.additionalDetails,
      owners: parsed.data.owners,
      externalUrl: null,
      sourceHash: checksumJson(selectedFields as unknown as JsonValue),
      adapterContractVersion,
      firstFetchedAt: targetTimestamp(transaction.createdAt),
      lastSeenAt: targetTimestamp(transaction.updatedAt),
      lastImportRunId: runId,
      isCurrent: true,
    },
  }
}

const contractRecord = (
  document: LegacyDocument,
  contractorIds: readonly string[],
  contractorRows: ReadonlyMap<string, LegacyContractor>,
  targetContractors: ReadonlyMap<string, EDataSpendingLegacyContractor>,
  runId: string,
  indexes: OwnerIndexes,
  usedMappings: Set<string>,
  seenSourceIds: Set<string>,
  targetIdFor: TargetIdFor,
  issues: Issues,
): EDataSpendingLegacyPlanRecord | null => {
  const identity = { entityType: 'Document', legacyId: document.id }
  validateTimestampOrder(
    identity.entityType,
    identity.legacyId,
    document.createdAt,
    document.updatedAt,
    issues,
  )
  const id = sourceId(
    document.documentId,
    'Document',
    document.id,
    seenSourceIds,
    issues,
  )
  const disposerEdrpou = normalizedEdrpou(
    document.edrpou,
    identity,
    'edrpou',
    issues,
  )
  const owners = ownersForRecord(
    'Document',
    document.id,
    document.ownerType,
    document.ownerId,
    disposerEdrpou,
    indexes,
    usedMappings,
    issues,
  )
  const documentNumber = requiredText(
    document.documentNumber,
    500,
    identity,
    'documentNumber',
    issues,
  )
  const documentDate = sourceDate(
    document.documentDate,
    identity,
    'documentDate',
    issues,
  )
  const signedDate = midnightDate(
    document.signDate,
    identity,
    'signDate',
    issues,
  )
  const subject = requiredText(
    document.subject,
    20_000,
    identity,
    'subject',
    issues,
  )
  const reason = optionalText(
    document.reason,
    20_000,
    identity,
    'reason',
    issues,
  )
  const currency = normalizedCurrency(document.currency, identity, issues)
  const amount = exactMoney(document.amount, identity, 'amount', issues)
  const contractors = contractorIds
    .map((contractorId) => ({
      row: contractorRows.get(contractorId),
      target: targetContractors.get(contractorId),
    }))
    .filter(
      (
        item,
      ): item is {
        readonly row: LegacyContractor
        readonly target: EDataSpendingLegacyContractor
      } => item.row !== undefined && item.target !== undefined,
    )
    .sort(
      (left, right) =>
        new Date(left.row.createdAt).valueOf() -
          new Date(right.row.createdAt).valueOf() ||
        left.row.id.localeCompare(right.row.id),
    )
    .map(({ target }) => target)
  if (contractors.length !== contractorIds.length) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-contractor-disposition',
      ...identity,
      path: 'contractors',
      message: 'Document has a contractor that cannot be represented safely',
    })
  }
  if (
    id === null ||
    disposerEdrpou === null ||
    owners === null ||
    documentNumber === null ||
    subject === null ||
    currency === null ||
    amount === null ||
    contractors.length !== contractorIds.length
  ) {
    return null
  }
  const migrationIdentity = {
    entityType: 'e-data-spending-contract',
    legacyId: document.id,
  }
  const publicRecord = {
    id: targetIdFor(migrationIdentity),
    disposerEdrpou,
    documentNumber,
    documentDate,
    signedDate,
    subject,
    reason,
    amount: { amount, currency },
    contractors,
    owners,
    externalUrl: null,
  }
  const parsed = eDataSpendingContractRecordSchema.safeParse(publicRecord)
  if (!parsed.success) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      ...identity,
      path: 'target',
      message: 'Contract does not satisfy the target contract',
    })
    return null
  }
  const { id: _targetId, owners: _owners, ...selectedFields } = parsed.data
  return {
    identity: migrationIdentity,
    value: {
      kind: 'contract',
      sourceId: id,
      disposerEdrpou: parsed.data.disposerEdrpou,
      documentNumber: parsed.data.documentNumber,
      documentDate: parsed.data.documentDate,
      signedDate: parsed.data.signedDate,
      subject: parsed.data.subject,
      reason: parsed.data.reason,
      amount: parsed.data.amount.amount,
      currency: parsed.data.amount.currency,
      contractors,
      owners: parsed.data.owners,
      externalUrl: null,
      sourceHash: checksumJson(selectedFields as unknown as JsonValue),
      adapterContractVersion,
      firstFetchedAt: targetTimestamp(document.createdAt),
      lastSeenAt: targetTimestamp(document.updatedAt),
      lastImportRunId: runId,
      isCurrent: true,
    },
  }
}

const exactSums = (
  records: readonly EDataSpendingLegacyPlanRecord[],
): readonly EDataSpendingExactSum[] => {
  const values = new Map<string, string[]>()
  for (const record of records) {
    if (
      record.value.kind !== 'transaction' &&
      record.value.kind !== 'contract'
    ) {
      continue
    }
    const sourceKind = record.value.kind
    const key = `${sourceKind}\u001f${record.value.currency}`
    const amounts = values.get(key) ?? []
    amounts.push(record.value.amount)
    values.set(key, amounts)
  }
  return [...values.entries()]
    .map(([key, amounts]) => {
      const [sourceKind, currency] = key.split('\u001f') as [
        'transaction' | 'contract',
        string,
      ]
      return {
        sourceKind,
        currency,
        amount: sumEDataSpendingSourceDecimals(amounts),
      }
    })
    .sort(
      (left, right) =>
        left.sourceKind.localeCompare(right.sourceKind) ||
        left.currency.localeCompare(right.currency),
    )
}

export const buildEDataSpendingLegacyPlan = (
  source: EDataSpendingSourceExport & {
    readonly manifest: EDataSpendingSourceExport['manifest'] & {
      readonly sourceVersion: '0.0.3-beta.7'
    }
  },
  targetIdFor: TargetIdFor,
): EDataSpendingLegacyPlan => {
  const issues: Issues = source.manifest.abandonedPrefixedTables.map(
    (table) => ({
      severity: 'blocker',
      code: 'abandoned-migration-residue',
      entityType: 'SourceTable',
      legacyId: table,
      path: 'manifest.abandonedPrefixedTables',
      message:
        'Abandoned v1-prefixed tables require an authoritative-source decision',
    }),
  )
  uniqueById('About', source.records.abouts, issues)
  const transactions = uniqueById(
    'Transaction',
    source.records.transactions,
    issues,
  )
  const documents = uniqueById('Document', source.records.documents, issues)
  const contractorRows = uniqueById(
    'Contractor',
    source.records.contractors,
    issues,
  )
  const targetContractors = contractorIndex(source, issues)
  const relations = contractorRelations(
    source,
    documents,
    contractorRows,
    issues,
  )
  const indexes = ownerIndexes(source, issues)
  const usedMappings = new Set<string>()
  const transactionRunIdentity = {
    entityType: 'e-data-spending-import-run',
    legacyId: 'transactions',
  }
  const contractRunIdentity = {
    entityType: 'e-data-spending-import-run',
    legacyId: 'contracts',
  }
  const transactionRunId = targetIdFor(transactionRunIdentity)
  const contractRunId = targetIdFor(contractRunIdentity)
  const capturedAt = targetTimestamp(source.manifest.capturedAt)
  const ownerScopeFingerprint = checksumJson(
    source.decisions.ownerMappings as unknown as JsonValue,
  )
  const records: EDataSpendingLegacyPlanRecord[] = []
  const settings = aboutRecord(source, issues)
  if (settings) records.push(settings)
  records.push(
    {
      identity: transactionRunIdentity,
      value: {
        kind: 'import-run',
        sourceKind: 'transaction',
        idempotencyKey: `legacy:e-data-spending:transaction:${source.manifest.recordsChecksum}`,
        scopeFingerprint: ownerScopeFingerprint,
        startedAt: capturedAt,
        finishedAt: capturedAt,
        fetched: source.records.transactions.length,
        accepted: source.records.transactions.length,
        adapterContractVersion,
      },
    },
    {
      identity: contractRunIdentity,
      value: {
        kind: 'import-run',
        sourceKind: 'contract',
        idempotencyKey: `legacy:e-data-spending:contract:${source.manifest.recordsChecksum}`,
        scopeFingerprint: ownerScopeFingerprint,
        startedAt: capturedAt,
        finishedAt: capturedAt,
        fetched: source.records.documents.length,
        accepted: source.records.documents.length,
        adapterContractVersion,
      },
    },
  )
  const transactionSourceIds = new Set<string>()
  for (const transaction of [...transactions.values()].sort(
    (left, right) =>
      new Date(left.createdAt).valueOf() -
        new Date(right.createdAt).valueOf() || left.id.localeCompare(right.id),
  )) {
    const planned = transactionRecord(
      transaction,
      transactionRunId,
      indexes,
      usedMappings,
      transactionSourceIds,
      targetIdFor,
      issues,
    )
    if (planned) records.push(planned)
  }
  const contractSourceIds = new Set<string>()
  for (const document of [...documents.values()].sort(
    (left, right) =>
      new Date(left.createdAt).valueOf() -
        new Date(right.createdAt).valueOf() || left.id.localeCompare(right.id),
  )) {
    const planned = contractRecord(
      document,
      relations.get(document.id) ?? [],
      contractorRows,
      targetContractors,
      contractRunId,
      indexes,
      usedMappings,
      contractSourceIds,
      targetIdFor,
      issues,
    )
    if (planned) records.push(planned)
  }
  for (const mapping of source.decisions.ownerMappings) {
    const key = ownerKey(mapping.legacyOwnerType, mapping.legacyOwnerId)
    if (usedMappings.has(key)) continue
    addIssue(issues, {
      severity: 'warning',
      code: 'unused-owner-mapping',
      entityType: 'OwnerMapping',
      legacyId: key,
      path: 'decisions.ownerMappings',
      message: 'Reviewed owner mapping is not referenced by a source record',
    })
  }
  const transactionOwnerCount = records
    .filter(
      (
        record,
      ): record is EDataSpendingLegacyPlanRecord & {
        readonly value: Extract<
          EDataSpendingLegacyMigrationValue,
          { kind: 'transaction' }
        >
      } => record.value.kind === 'transaction',
    )
    .reduce((count, record) => count + record.value.owners.length, 0)
  const contractOwnerCount = records
    .filter(
      (
        record,
      ): record is EDataSpendingLegacyPlanRecord & {
        readonly value: Extract<
          EDataSpendingLegacyMigrationValue,
          { kind: 'contract' }
        >
      } => record.value.kind === 'contract',
    )
    .reduce((count, record) => count + record.value.owners.length, 0)
  return {
    sourceVersion: source.manifest.sourceVersion,
    featureEnabled: source.manifest.featureAssignment === 'active',
    records,
    issues,
    counts: {
      abouts: source.records.abouts.length,
      aboutTranslations: source.records.aboutTranslations.length,
      transactions: source.records.transactions.length,
      contracts: source.records.documents.length,
      contractors: source.records.contractors.length,
      transactionOwners: transactionOwnerCount,
      contractOwners: contractOwnerCount,
      targetRecords: records.length,
    },
    exactSums: exactSums(records),
    sourceInventoryChecksum: checksumJson({
      sourceVersion: source.manifest.sourceVersion,
      schemaFingerprint: source.manifest.schemaFingerprint,
      sourceCounts: source.manifest.sourceCounts,
      recordsChecksum: source.manifest.recordsChecksum,
      decisionsChecksum: source.manifest.decisionsChecksum,
      abandonedPrefixedTables: source.manifest.abandonedPrefixedTables,
    } as unknown as JsonValue),
  }
}
