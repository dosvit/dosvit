import {
  communityStructureActivitySchema,
  communityStructureAddressDataSchema,
  communityStructureScheduleEntrySchema,
  communityStructureSlugSchema,
} from '@dosvit/contracts/community-structure'
import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type {
  CommunityStructureElectedTermDecision,
  CommunityStructureTransformDecisions,
} from './community-structure-decisions'
import type {
  CommunityStructureIssue,
  CommunityStructureMigrationValue,
  CommunityStructurePlan,
  CommunityStructurePlanRecord,
  CommunityStructureReferenceRequirement,
} from './community-structure-model'
import type { VerifiedCommunityStructureSourceExport } from './community-structure-source'

type Source = VerifiedCommunityStructureSourceExport['source']
type SourceRecords = Source['records']
type Translation = SourceRecords['unitTranslations'][number]
type Edge = { readonly a: string; readonly b: string }
type ScalarRow = {
  readonly nodeId: string
  readonly position: number
  readonly value: string
}
type TargetIdFor = (identity: LegacyRecordIdentity) => string

const emailSchema = z.string().trim().email().max(254)
const phoneSchema = z.string().trim().min(1).max(40)
const requiredTextSchema = (maximum: number) =>
  z.string().trim().min(1).max(maximum)

const canonicalInstant = (value: string): string => {
  const match = value.match(
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/u,
  )
  const parsed = new Date(value)
  if (!match || Number.isNaN(parsed.valueOf())) return value
  const fraction = (match[2] ?? '').padEnd(6, '0')
  return parsed.toISOString().replace(/\.\d{3}Z$/u, `.${fraction}Z`)
}

const issueSort = (
  left: CommunityStructureIssue,
  right: CommunityStructureIssue,
): number =>
  `${left.entityType}:${left.legacyId}:${left.path}:${left.code}`.localeCompare(
    `${right.entityType}:${right.legacyId}:${right.path}:${right.code}`,
  )

const addIssue = (
  issues: CommunityStructureIssue[],
  issue: CommunityStructureIssue,
): void => {
  issues.push(issue)
}

const exactText = (input: {
  readonly value: string | null
  readonly maximum: number
  readonly required?: boolean
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly issues: CommunityStructureIssue[]
}): string | null => {
  if (input.value === null) {
    if (input.required) {
      addIssue(input.issues, {
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: input.entityType,
        legacyId: input.legacyId,
        path: input.path,
        message: 'Required Community Structure text is null',
      })
    }
    return null
  }
  const parsed = requiredTextSchema(input.maximum).safeParse(input.value)
  if (!parsed.success || parsed.data !== input.value) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      entityType: input.entityType,
      legacyId: input.legacyId,
      path: input.path,
      message:
        'Legacy Community Structure text is not an exact target-safe value',
    })
  }
  return parsed.success ? parsed.data : input.value.trim()
}

const uniqueIndex = <Row extends { readonly id: string }>(
  rows: readonly Row[],
  entityType: string,
  issues: CommunityStructureIssue[],
): ReadonlyMap<string, Row> => {
  const result = new Map<string, Row>()
  for (const row of rows) {
    if (result.has(row.id)) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        entityType,
        legacyId: row.id,
        path: 'id',
        message: `Legacy ${entityType} identity is duplicated`,
      })
      continue
    }
    result.set(row.id, row)
  }
  return result
}

const mirrorIndex = <Row extends { readonly entityId: string }>(
  rows: readonly Row[],
  entityType: string,
  issues: CommunityStructureIssue[],
): ReadonlyMap<string, Row> => {
  const result = new Map<string, Row>()
  const externalIds = new Set<string>()
  for (const row of rows) {
    if (
      result.has(row.entityId) ||
      externalIds.has((row as Row & { id: string }).id)
    ) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        entityType,
        legacyId: row.entityId,
        path: 'entityId/id',
        message: `Legacy ${entityType} local or external identity is duplicated`,
      })
    }
    result.set(row.entityId, row)
    externalIds.add((row as Row & { id: string }).id)
  }
  return result
}

const relationIndex = (input: {
  readonly rows: readonly Edge[]
  readonly relationName: string
  readonly left: ReadonlySet<string>
  readonly right: ReadonlySet<string>
  readonly issues: CommunityStructureIssue[]
}): ReadonlyMap<string, readonly string[]> => {
  const result = new Map<string, string[]>()
  const seen = new Set<string>()
  for (const edge of input.rows) {
    const key = `${edge.a}\u001f${edge.b}`
    if (seen.has(key)) {
      addIssue(input.issues, {
        severity: 'blocker',
        code: 'conflicting-source-relation',
        entityType: input.relationName,
        legacyId: key,
        path: 'A/B',
        message: 'Legacy Community Structure relation row is duplicated',
      })
      continue
    }
    seen.add(key)
    if (!input.left.has(edge.a) || !input.right.has(edge.b)) {
      addIssue(input.issues, {
        severity: 'blocker',
        code: 'invalid-relation',
        entityType: input.relationName,
        legacyId: key,
        path: 'A/B',
        message:
          'Legacy Community Structure relation references a missing endpoint',
      })
      continue
    }
    const values = result.get(edge.a) ?? []
    values.push(edge.b)
    result.set(edge.a, values)
  }
  return result
}

const invert = (
  index: ReadonlyMap<string, readonly string[]>,
): ReadonlyMap<string, readonly string[]> => {
  const result = new Map<string, string[]>()
  for (const [left, rights] of index) {
    for (const right of rights) {
      const values = result.get(right) ?? []
      values.push(left)
      result.set(right, values)
    }
  }
  return result
}

const scalarIndex = (input: {
  readonly rows: readonly ScalarRow[]
  readonly tableName: string
  readonly owners: ReadonlySet<string>
  readonly issues: CommunityStructureIssue[]
}): ReadonlyMap<string, readonly string[]> => {
  const grouped = new Map<string, ScalarRow[]>()
  const seen = new Set<string>()
  for (const row of input.rows) {
    const key = `${row.nodeId}\u001f${row.position}`
    if (seen.has(key)) {
      addIssue(input.issues, {
        severity: 'blocker',
        code: 'conflicting-source-relation',
        entityType: input.tableName,
        legacyId: key,
        path: 'nodeId/position',
        message: 'Legacy scalar-list identity is duplicated',
      })
      continue
    }
    seen.add(key)
    if (!input.owners.has(row.nodeId)) {
      addIssue(input.issues, {
        severity: 'blocker',
        code: 'orphan-source-row',
        entityType: input.tableName,
        legacyId: key,
        path: 'nodeId',
        message: 'Legacy scalar-list row has no owning entity',
      })
      continue
    }
    const values = grouped.get(row.nodeId) ?? []
    values.push(row)
    grouped.set(row.nodeId, values)
  }
  return new Map(
    [...grouped].map(([owner, rows]) => {
      const sorted = [...rows].sort(
        (left, right) => left.position - right.position,
      )
      if (sorted.some(({ position }, index) => position !== index)) {
        addIssue(input.issues, {
          severity: 'blocker',
          code: 'conflicting-source-relation',
          entityType: input.tableName,
          legacyId: owner,
          path: 'position',
          message: 'Legacy scalar-list positions are not contiguous from zero',
        })
      }
      return [owner, sorted.map(({ value }) => value)] as const
    }),
  )
}

const validateTimestampOrder = (
  row: {
    readonly id?: string
    readonly entityId?: string
    readonly createdAt: { readonly instant: string }
    readonly updatedAt: { readonly instant: string }
  },
  entityType: string,
  issues: CommunityStructureIssue[],
): void => {
  if (Date.parse(row.updatedAt.instant) >= Date.parse(row.createdAt.instant))
    return
  addIssue(issues, {
    severity: 'blocker',
    code: 'invalid-timestamp-order',
    entityType,
    legacyId: row.id ?? row.entityId ?? 'unknown',
    path: 'updatedAt',
    message: `Legacy ${entityType} timestamps are not monotonic`,
  })
}

const selectUkrainian = <
  Row extends { readonly id: string; readonly lang: string },
>(input: {
  readonly ownerId: string
  readonly ownerType: string
  readonly translations: ReadonlyMap<string, Row>
  readonly translationIds: readonly string[]
  readonly issues: CommunityStructureIssue[]
}): Row | null => {
  const linked = input.translationIds.flatMap((id) => {
    const row = input.translations.get(id)
    return row ? [row] : []
  })
  const ukrainian = linked.filter(({ lang }) => lang === 'uk')
  for (const translation of linked.filter(({ lang }) => lang !== 'uk')) {
    addIssue(input.issues, {
      severity: 'warning',
      code: 'unselected-locale',
      entityType: `${input.ownerType}Translation`,
      legacyId: translation.id,
      path: 'lang',
      message: `Locale ${translation.lang} remains in immutable migration evidence only`,
    })
  }
  if (ukrainian.length !== 1) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'missing-ukrainian-translation',
      entityType: input.ownerType,
      legacyId: input.ownerId,
      path: 'translations.lang',
      message: `Expected exactly one Ukrainian translation, found ${ukrainian.length}`,
    })
    return null
  }
  return ukrainian[0] ?? null
}

const relationValues = (
  index: ReadonlyMap<string, readonly string[]>,
  key: string,
): readonly string[] => index.get(key) ?? []

const oneRelation = (input: {
  readonly values: readonly string[]
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly issues: CommunityStructureIssue[]
}): string | null => {
  if (input.values.length > 1) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'conflicting-source-relation',
      entityType: input.entityType,
      legacyId: input.legacyId,
      path: input.path,
      message: 'Legacy relation has more than one value for a singular field',
    })
  }
  return input.values[0] ?? null
}

const dayLabels: Readonly<Record<string, string>> = {
  MONDAY: 'Понеділок',
  TUESDAY: 'Вівторок',
  WEDNESDAY: 'Середа',
  THURSDAY: 'Четвер',
  FRIDAY: 'Пʼятниця',
  SATURDAY: 'Субота',
  SUNDAY: 'Неділя',
}

const buildPlan = (
  source: Source,
  decisions: CommunityStructureTransformDecisions,
  targetIdFor: TargetIdFor,
): CommunityStructurePlan => {
  const issues: CommunityStructureIssue[] = []
  const references: CommunityStructureReferenceRequirement[] = []
  const records = source.records

  const units = uniqueIndex(records.units, 'Unit', issues)
  const unitTranslations = uniqueIndex(
    records.unitTranslations,
    'UnitTranslation',
    issues,
  )
  const schedules = uniqueIndex(records.schedules, 'Schedule', issues)
  const activities = uniqueIndex(records.activities, 'Activity', issues)
  const activityTranslations = uniqueIndex(
    records.activityTranslations,
    'ActivityTranslation',
    issues,
  )
  const authorities = uniqueIndex(records.authorities, 'Authority', issues)
  const authorityTranslations = uniqueIndex(
    records.authorityTranslations,
    'AuthorityTranslation',
    issues,
  )
  const addresses = uniqueIndex(
    records.geocodingAddresses,
    'GeocodingAddress',
    issues,
  )
  const districts = uniqueIndex(records.districts, 'District', issues)
  const districtAddresses = uniqueIndex(
    records.districtAddresses,
    'DistrictAddress',
    issues,
  )
  const districtAddressTranslations = uniqueIndex(
    records.districtAddressTranslations,
    'DistrictAddressTranslation',
    issues,
  )
  const parties = uniqueIndex(records.parties, 'Party', issues)
  const commissions = uniqueIndex(records.commissions, 'Commission', issues)
  const documentsConvocations = mirrorIndex(
    records.documentsConvocations,
    'DocumentsConvocation',
    issues,
  )
  const documentsDocuments = mirrorIndex(
    records.documentsDocuments,
    'DocumentsDocument',
    issues,
  )
  const files = uniqueIndex(records.files, 'File', issues)
  const unitAttachments = uniqueIndex(
    records.unitAttachments,
    'UnitAttachment',
    issues,
  )
  const attachments = uniqueIndex(records.attachments, 'Attachment', issues)
  const reports = uniqueIndex(records.reports, 'Report', issues)
  const reportItems = uniqueIndex(records.reportItems, 'ReportItem', issues)
  const reportItemTranslations = uniqueIndex(
    records.reportItemTranslations,
    'ReportItemTranslation',
    issues,
  )

  const allTimestamped = [
    ['Unit', records.units],
    ['UnitTranslation', records.unitTranslations],
    ['Schedule', records.schedules],
    ['Activity', records.activities],
    ['ActivityTranslation', records.activityTranslations],
    ['Authority', records.authorities],
    ['AuthorityTranslation', records.authorityTranslations],
    ['GeocodingAddress', records.geocodingAddresses],
    ['District', records.districts],
    ['DistrictAddress', records.districtAddresses],
    ['DistrictAddressTranslation', records.districtAddressTranslations],
    ['Party', records.parties],
    ['Commission', records.commissions],
    ['DocumentsConvocation', records.documentsConvocations],
    ['DocumentsDocument', records.documentsDocuments],
    ['File', records.files],
    ['UnitAttachment', records.unitAttachments],
    ['Attachment', records.attachments],
    ['Report', records.reports],
    ['ReportItem', records.reportItems],
    ['ReportItemTranslation', records.reportItemTranslations],
  ] as const
  for (const [entityType, rows] of allTimestamped) {
    for (const row of rows) validateTimestampOrder(row, entityType, issues)
  }

  const sets = {
    unit: new Set(units.keys()),
    translation: new Set(unitTranslations.keys()),
    schedule: new Set(schedules.keys()),
    activity: new Set(activities.keys()),
    activityTranslation: new Set(activityTranslations.keys()),
    authority: new Set(authorities.keys()),
    authorityTranslation: new Set(authorityTranslations.keys()),
    address: new Set(addresses.keys()),
    district: new Set(districts.keys()),
    districtAddress: new Set(districtAddresses.keys()),
    districtAddressTranslation: new Set(districtAddressTranslations.keys()),
    party: new Set(parties.keys()),
    commission: new Set(commissions.keys()),
    documentsConvocation: new Set(documentsConvocations.keys()),
    documentsDocument: new Set(documentsDocuments.keys()),
    file: new Set(files.keys()),
    unitAttachment: new Set(unitAttachments.keys()),
    attachment: new Set(attachments.keys()),
    report: new Set(reports.keys()),
    reportItem: new Set(reportItems.keys()),
    reportItemTranslation: new Set(reportItemTranslations.keys()),
  }

  const rel = records.relations
  const unitActivities = relationIndex({
    rows: rel.unitActivities,
    relationName: '_ActivityToUnit',
    left: sets.activity,
    right: sets.unit,
    issues,
  })
  const activityTranslationLinks = relationIndex({
    rows: rel.activityTranslations,
    relationName: '_ActivityTranslation',
    left: sets.activity,
    right: sets.activityTranslation,
    issues,
  })
  const unitReportAttachments = relationIndex({
    rows: rel.unitReportAttachments,
    relationName: '_UnitReportAttachments',
    left: sets.attachment,
    right: sets.unit,
    issues,
  })
  const attachmentFileLinks = relationIndex({
    rows: rel.attachmentFiles,
    relationName: '_AttachmentFile',
    left: sets.attachment,
    right: sets.file,
    issues,
  })
  const unitAuthorities = relationIndex({
    rows: rel.unitAuthorities,
    relationName: '_AuthorityToUnit',
    left: sets.authority,
    right: sets.unit,
    issues,
  })
  const authorityTranslationLinks = relationIndex({
    rows: rel.authorityTranslations,
    relationName: '_AuthorityTranslation',
    left: sets.authority,
    right: sets.authorityTranslation,
    issues,
  })
  const singularDistricts = relationIndex({
    rows: rel.unitDistrict,
    relationName: '_District',
    left: sets.district,
    right: sets.unit,
    issues,
  })
  const pluralDistricts = relationIndex({
    rows: rel.unitDistricts,
    relationName: '_Dostricts',
    left: sets.district,
    right: sets.unit,
    issues,
  })
  const districtAddressLinks = relationIndex({
    rows: rel.districtAddresses,
    relationName: '_DistrictToDistrictAddress',
    left: sets.district,
    right: sets.districtAddress,
    issues,
  })
  const districtAddressTranslationLinks = relationIndex({
    rows: rel.districtAddressTranslations,
    relationName: '_DistrictAddressTranslation',
    left: sets.districtAddress,
    right: sets.districtAddressTranslation,
    issues,
  })
  const unitPhotos = relationIndex({
    rows: rel.unitPhotos,
    relationName: '_UnitPhoto',
    left: sets.file,
    right: sets.unit,
    issues,
  })
  const unitAttachmentFileLinks = relationIndex({
    rows: rel.unitAttachmentFiles,
    relationName: '_FileToUnitAttachment',
    left: sets.file,
    right: sets.unitAttachment,
    issues,
  })
  const unitAddresses = relationIndex({
    rows: rel.unitAddresses,
    relationName: '_UnitGeoPoint',
    left: sets.address,
    right: sets.unit,
    issues,
  })
  const unitSchedules = relationIndex({
    rows: rel.unitSchedules,
    relationName: '_ScheduleToUnit',
    left: sets.schedule,
    right: sets.unit,
    issues,
  })
  const unitManagers = relationIndex({
    rows: rel.unitManagers,
    relationName: '_Manage',
    left: sets.unit,
    right: sets.unit,
    issues,
  })
  const departmentManagers = relationIndex({
    rows: rel.departmentManagers,
    relationName: '_DepartmentManager',
    left: sets.unit,
    right: sets.unit,
    issues,
  })
  const unitDocuments = relationIndex({
    rows: rel.unitDocuments,
    relationName: '_UnitToDocumentsDocument',
    left: sets.documentsDocument,
    right: sets.unit,
    issues,
  })
  const unitTranslationLinks = relationIndex({
    rows: rel.unitTranslations,
    relationName: '_UnitTranslation',
    left: sets.unit,
    right: sets.translation,
    issues,
  })
  const unitAttachmentLinks = relationIndex({
    rows: rel.unitAttachments,
    relationName: '_UnitAttachments',
    left: sets.unit,
    right: sets.unitAttachment,
    issues,
  })
  const reportItemsByReport = relationIndex({
    rows: rel.reportsItems,
    relationName: '_ReportItem',
    left: sets.report,
    right: sets.reportItem,
    issues,
  })
  const unitReports = relationIndex({
    rows: rel.unitReports,
    relationName: '_UnitReport',
    left: sets.report,
    right: sets.unit,
    issues,
  })
  const reportItemFileLinks = relationIndex({
    rows: rel.reportItemFiles,
    relationName: '_FileToReportItem',
    left: sets.file,
    right: sets.reportItem,
    issues,
  })
  const reportItemTranslationLinks = relationIndex({
    rows: rel.reportItemTranslations,
    relationName: '_ReportItemTranslation',
    left: sets.reportItem,
    right: sets.reportItemTranslation,
    issues,
  })
  const unitParties = relationIndex({
    rows: rel.unitParties,
    relationName: '_UnitParty',
    left: sets.party,
    right: sets.unit,
    issues,
  })
  const unitCommissions = relationIndex({
    rows: rel.unitCommissions,
    relationName: '_UnitCommission',
    left: sets.commission,
    right: sets.unit,
    issues,
  })
  const unitDocumentsConvocations = relationIndex({
    rows: rel.unitDocumentsConvocations,
    relationName: '_UnitToDocumentsConvocation',
    left: sets.documentsConvocation,
    right: sets.unit,
    issues,
  })
  const unitsDocumentsConvocations = relationIndex({
    rows: rel.unitsDocumentsConvocations,
    relationName: '_UnitsToDocumentsConvocation',
    left: sets.documentsConvocation,
    right: sets.unit,
    issues,
  })

  const byUnit = {
    activities: invert(unitActivities),
    authorities: invert(unitAuthorities),
    translations: unitTranslationLinks,
    addresses: invert(unitAddresses),
    schedules: invert(unitSchedules),
    singularDistricts: invert(singularDistricts),
    pluralDistricts: invert(pluralDistricts),
    parties: invert(unitParties),
    commissions: invert(unitCommissions),
    documentsConvocations: invert(unitDocumentsConvocations),
    retainedDocumentsConvocations: invert(unitsDocumentsConvocations),
    parents: unitManagers,
    departmentManagers,
  }

  for (const [childId, parentIds] of byUnit.parents) {
    const child = units.get(childId)
    if (child?.type !== 'PERSON') {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-relation',
        entityType: '_Manage',
        legacyId: childId,
        path: 'A',
        message: 'Only person units may use the legacy managedBy relation',
      })
    }
    oneRelation({
      values: parentIds,
      entityType: 'Unit',
      legacyId: childId,
      path: 'managedBy',
      issues,
    })
  }
  for (const [departmentId, managerIds] of departmentManagers) {
    const department = units.get(departmentId)
    if (
      department?.type !== 'DEPARTMENT' ||
      managerIds.some((id) => units.get(id)?.type !== 'PERSON')
    ) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-relation',
        entityType: '_DepartmentManager',
        legacyId: departmentId,
        path: 'A/B',
        message:
          'Department manager relation must connect a department to a person',
      })
    }
    oneRelation({
      values: managerIds,
      entityType: 'Unit',
      legacyId: departmentId,
      path: 'manager',
      issues,
    })
  }

  const phones = scalarIndex({
    rows: records.scalarLists.unitPhones,
    tableName: 'Unit_phones',
    owners: sets.unit,
    issues,
  })
  const emails = scalarIndex({
    rows: records.scalarLists.unitEmails,
    tableName: 'Unit_emails',
    owners: sets.unit,
    issues,
  })
  const convocations = scalarIndex({
    rows: records.scalarLists.unitConvocations,
    tableName: 'Unit_convocation',
    owners: sets.unit,
    issues,
  })
  const workingTimes = scalarIndex({
    rows: records.scalarLists.scheduleWorkingTime,
    tableName: 'Schedule_workingTime',
    owners: sets.schedule,
    issues,
  })

  const photosByUnit = invert(unitPhotos)
  const attachmentsByUnit = invert(unitReportAttachments)
  const unitsByUnitAttachment = invert(unitAttachmentLinks)
  const filesByUnitAttachment = invert(unitAttachmentFileLinks)
  const filesByAttachment = attachmentFileLinks
  const reportsByUnit = invert(unitReports)
  const reportsByReportItem = invert(reportItemsByReport)
  const filesByReportItem = invert(reportItemFileLinks)
  const reportItemsByTranslation = invert(reportItemTranslationLinks)
  const documentsByUnit = invert(unitDocuments)

  const requireSingularOwner = (input: {
    readonly entityType: string
    readonly legacyId: string
    readonly path: string
    readonly values: readonly string[]
  }): string | null => {
    if (input.values.length !== 1) {
      addIssue(issues, {
        severity: 'blocker',
        code:
          input.values.length === 0
            ? 'orphan-source-row'
            : 'conflicting-source-relation',
        entityType: input.entityType,
        legacyId: input.legacyId,
        path: input.path,
        message: `Expected exactly one owning relation, found ${input.values.length}`,
      })
    }
    return input.values[0] ?? null
  }

  for (const attachment of unitAttachments.values()) {
    requireSingularOwner({
      entityType: 'UnitAttachment',
      legacyId: attachment.id,
      path: 'unit',
      values: relationValues(unitsByUnitAttachment, attachment.id),
    })
    requireSingularOwner({
      entityType: 'UnitAttachment',
      legacyId: attachment.id,
      path: 'file',
      values: relationValues(filesByUnitAttachment, attachment.id),
    })
  }
  for (const attachment of attachments.values()) {
    requireSingularOwner({
      entityType: 'Attachment',
      legacyId: attachment.id,
      path: 'unit',
      values: relationValues(unitReportAttachments, attachment.id),
    })
    requireSingularOwner({
      entityType: 'Attachment',
      legacyId: attachment.id,
      path: 'file',
      values: relationValues(filesByAttachment, attachment.id),
    })
  }
  for (const report of reports.values()) {
    requireSingularOwner({
      entityType: 'Report',
      legacyId: report.id,
      path: 'unit',
      values: relationValues(unitReports, report.id),
    })
    if (relationValues(reportItemsByReport, report.id).length === 0) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'orphan-source-row',
        entityType: 'Report',
        legacyId: report.id,
        path: 'items',
        message: 'Legacy Report has no ReportItem that can be retained',
      })
    }
  }
  for (const item of reportItems.values()) {
    requireSingularOwner({
      entityType: 'ReportItem',
      legacyId: item.id,
      path: 'report',
      values: relationValues(reportsByReportItem, item.id),
    })
    requireSingularOwner({
      entityType: 'ReportItem',
      legacyId: item.id,
      path: 'file',
      values: relationValues(filesByReportItem, item.id),
    })
  }
  for (const translation of reportItemTranslations.values()) {
    requireSingularOwner({
      entityType: 'ReportItemTranslation',
      legacyId: translation.id,
      path: 'reportItem',
      values: relationValues(reportItemsByTranslation, translation.id),
    })
  }
  for (const mirror of documentsDocuments.values()) {
    if (relationValues(unitDocuments, mirror.entityId).length === 0) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'orphan-source-row',
        entityType: 'DocumentsDocument',
        legacyId: mirror.entityId,
        path: 'units',
        message: 'Documents Document mirror has no owning Unit link',
      })
    }
  }
  for (const mirror of documentsConvocations.values()) {
    if (
      relationValues(unitDocumentsConvocations, mirror.entityId).length === 0 &&
      relationValues(unitsDocumentsConvocations, mirror.entityId).length === 0
    ) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'orphan-source-row',
        entityType: 'DocumentsConvocation',
        legacyId: mirror.entityId,
        path: 'units',
        message: 'Documents Convocation mirror has no owning Unit link',
      })
    }
  }
  for (const [unitId, reportIds] of reportsByUnit) {
    if (reportIds.length > 1) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'conflicting-source-relation',
        entityType: 'Unit',
        legacyId: unitId,
        path: 'legacyReports',
        message:
          'Multiple old Report containers for one Unit cannot be flattened losslessly',
      })
    }
  }

  const slugDecisions = new Map(
    decisions.slugResolutions.map((value) => [value.unitId, value]),
  )
  const cityDecisions = new Map(
    decisions.cityDispositions.map((value) => [value.unitId, value]),
  )
  const descriptionDecisions = new Map(
    decisions.departmentDescriptionResolutions.map((value) => [
      value.unitId,
      value,
    ]),
  )
  const scheduleDecisions = new Map(
    decisions.scheduleResolutions.map((value) => [value.scheduleId, value]),
  )
  const termDecisions = new Map<
    string,
    CommunityStructureElectedTermDecision[]
  >()
  for (const decision of decisions.electedTerms) {
    const values = termDecisions.get(decision.personId) ?? []
    values.push(decision)
    termDecisions.set(decision.personId, values)
  }
  const convocationMappings = new Map(
    decisions.documentsConvocationMappings.map((value) => [
      value.sourceEntityId,
      value,
    ]),
  )
  const documentMappings = new Map(
    decisions.documentsDocumentMappings.map((value) => [
      value.sourceEntityId,
      value,
    ]),
  )
  const fileDispositions = new Map(
    decisions.fileDispositions.map((value) => [value.fileId, value]),
  )

  type MediaRole = NonNullable<
    SourceRecords['files'][number]['sourceObject']
  >['roles'][number]
  const mediaRoles = new Map<string, Set<MediaRole>>()
  const addMediaRole = (fileId: string, role: MediaRole): void => {
    const roles = mediaRoles.get(fileId) ?? new Set<MediaRole>()
    roles.add(role)
    mediaRoles.set(fileId, roles)
  }
  for (const fileId of unitPhotos.keys()) addMediaRole(fileId, 'photo')
  for (const fileId of unitAttachmentFileLinks.keys())
    addMediaRole(fileId, 'file')
  for (const fileIds of attachmentFileLinks.values())
    for (const fileId of fileIds) addMediaRole(fileId, 'report')
  for (const fileId of reportItemFileLinks.keys())
    addMediaRole(fileId, 'report-item')

  const targetExtension = (filename: string): string => {
    const suffix = filename.toLowerCase().match(/\.([a-z0-9]{1,10})$/u)?.[1]
    return suffix ?? 'bin'
  }
  const objectRecords: CommunityStructurePlanRecord[] = []
  const objects: CommunityStructurePlan['objects'][number][] = []
  const objectIds = new Map<string, string>()
  for (const file of files.values()) {
    const roles = [...(mediaRoles.get(file.id) ?? [])].sort()
    const disposition = fileDispositions.get(file.id)
    const evidence = file.sourceObject
    if (
      evidence &&
      (checksumJson(evidence.roles as unknown as JsonValue) !==
        checksumJson(roles as unknown as JsonValue) ||
        evidence.sourcePath !== file.path ||
        evidence.mediaType !== file.mimetype ||
        (file.size !== null && file.size !== evidence.byteSize) ||
        file.filename.trim().length === 0 ||
        file.filename.length > 1_024 ||
        !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/iu.test(evidence.mediaType))
    ) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-object-evidence',
        entityType: 'File',
        legacyId: file.id,
        path: 'sourceObject',
        message:
          'File metadata, path, byte size, MIME, or manifested roles disagree',
      })
    }
    if (roles.length === 0) {
      if (
        !disposition ||
        disposition.expectedSourceObjectSha256 !==
          (file.sourceObject?.sha256 ?? null)
      ) {
        addIssue(issues, {
          severity: 'blocker',
          code: 'missing-decision',
          entityType: 'File',
          legacyId: file.id,
          path: 'fileDispositions',
          message:
            'Unreferenced File requires an exact reviewed source-evidence disposition',
        })
      }
      continue
    }
    if (disposition) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'unused-decision',
        entityType: 'File',
        legacyId: file.id,
        path: 'fileDispositions',
        message: 'Referenced File cannot use an unreferenced-file disposition',
      })
    }
    if (!evidence) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'missing-object-evidence',
        entityType: 'File',
        legacyId: file.id,
        path: 'sourceObject',
        message: 'Referenced File has no checksummed source object evidence',
      })
      continue
    }
    const identity = {
      entityType: 'community-structure-file-object',
      legacyId: file.id,
    }
    const objectId = targetIdFor(identity)
    const objectKey = `originals/${source.manifest.municipalityId}/community-structure/${objectId}.${targetExtension(file.filename)}`
    objectIds.set(file.id, objectId)
    objects.push({
      source: {
        storageArea: evidence.storageArea,
        objectKey: evidence.objectKey,
        sourcePath: evidence.sourcePath,
        byteSize: evidence.byteSize,
        sha256: evidence.sha256,
        mediaType: evidence.mediaType,
      },
      target: {
        municipalityId: source.manifest.municipalityId,
        objectId,
        objectKey,
        mediaType: evidence.mediaType,
      },
      roles,
    })
    objectRecords.push({
      identity,
      value: {
        kind: 'community-structure-stored-object',
        sourceKind: 'file',
        originalName: file.filename,
        mediaType: evidence.mediaType,
        sizeBytes: evidence.byteSize,
        sha256: evidence.sha256,
        objectKey,
        createdAt: canonicalInstant(file.createdAt.instant),
        readyAt: canonicalInstant(file.updatedAt.instant),
      },
    })
  }
  for (const fileId of fileDispositions.keys()) {
    if (!files.has(fileId)) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'unused-decision',
        entityType: 'File',
        legacyId: fileId,
        path: 'fileDispositions',
        message: 'File disposition references no source File',
      })
    }
  }

  const sourceSlugs = new Map<string, string[]>()
  for (const unit of units.values()) {
    if (unit.slug !== null)
      sourceSlugs.set(unit.slug, [
        ...(sourceSlugs.get(unit.slug) ?? []),
        unit.id,
      ])
  }
  const targetSlugByUnit = new Map<string, string>()
  for (const unit of units.values()) {
    const parsed =
      unit.slug === null
        ? null
        : communityStructureSlugSchema.safeParse(unit.slug)
    const ambiguous =
      unit.slug !== null && (sourceSlugs.get(unit.slug)?.length ?? 0) > 1
    const decision = slugDecisions.get(unit.id)
    if (parsed?.success && parsed.data === unit.slug && !ambiguous) {
      targetSlugByUnit.set(unit.id, unit.slug)
      if (decision)
        addIssue(issues, {
          severity: 'blocker',
          code: 'unused-decision',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'slugResolutions',
          message:
            'Reviewed slug resolution is unnecessary for an exact unique source slug',
        })
      continue
    }
    if (!decision) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'missing-decision',
        entityType: 'Unit',
        legacyId: unit.id,
        path: 'slug',
        message:
          'Missing, invalid, or colliding source slug requires an exact reviewed resolution',
      })
      targetSlugByUnit.set(unit.id, `blocked-${unit.id}`.slice(0, 120))
    } else if (decision.expectedSourceSlug !== unit.slug) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'missing-decision',
        entityType: 'Unit',
        legacyId: unit.id,
        path: 'slugResolutions',
        message: 'Reviewed slug resolution does not bind the exact source slug',
      })
      targetSlugByUnit.set(unit.id, decision.targetSlug)
    } else targetSlugByUnit.set(unit.id, decision.targetSlug)
  }
  const resolvedSlugs = [...targetSlugByUnit.values()]
  if (new Set(resolvedSlugs).size !== resolvedSlugs.length) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'duplicate-target-slug',
      entityType: 'Unit',
      legacyId: 'all',
      path: 'slug',
      message: 'Resolved target slugs are not globally unique',
    })
  }

  const scheduleFor = (unitId: string) => {
    const scheduleIds = [...relationValues(byUnit.schedules, unitId)].sort()
    if (scheduleIds.length > 1)
      addIssue(issues, {
        severity: 'warning',
        code: 'relation-order-fallback',
        entityType: 'Unit',
        legacyId: unitId,
        path: 'schedule',
        message: 'Unordered schedules use stable source-ID ordering',
      })
    return scheduleIds.map((scheduleId) => {
      const schedule = schedules.get(scheduleId)
      if (!schedule) return { label: 'Невідомо', hours: 'Невідомо' }
      const values = relationValues(workingTimes, scheduleId)
      const decision = scheduleDecisions.get(scheduleId)
      let hours = values[0] ?? ''
      if (values.length !== 1) {
        if (!decision)
          addIssue(issues, {
            severity: 'blocker',
            code: 'missing-decision',
            entityType: 'Schedule',
            legacyId: scheduleId,
            path: 'workingTime',
            message:
              'Zero or multiple working-time values need a reviewed target rendering',
          })
        else if (
          checksumJson(decision.expectedWorkingTime as unknown as JsonValue) !==
          checksumJson(values as unknown as JsonValue)
        )
          addIssue(issues, {
            severity: 'blocker',
            code: 'missing-decision',
            entityType: 'Schedule',
            legacyId: scheduleId,
            path: 'scheduleResolutions',
            message:
              'Schedule resolution does not bind exact ordered source values',
          })
        else hours = decision.targetHours
      } else if (decision)
        addIssue(issues, {
          severity: 'blocker',
          code: 'unused-decision',
          entityType: 'Schedule',
          legacyId: scheduleId,
          path: 'scheduleResolutions',
          message:
            'Schedule resolution is unnecessary for one exact working-time value',
        })
      const label =
        schedule.workingDays ??
        (schedule.dayOfWeek ? dayLabels[schedule.dayOfWeek] : undefined) ??
        ''
      const candidate = { label, hours }
      if (!communityStructureScheduleEntrySchema.safeParse(candidate).success)
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-schedule',
          entityType: 'Schedule',
          legacyId: scheduleId,
          path: 'label/hours',
          message: 'Resolved schedule does not satisfy the target contract',
        })
      return candidate
    })
  }

  const addressFor = (unitId: string) => {
    const ids = relationValues(byUnit.addresses, unitId)
    const id = oneRelation({
      values: ids,
      entityType: 'Unit',
      legacyId: unitId,
      path: 'geoAddress',
      issues,
    })
    if (!id) return { address: null, addressData: null }
    const row = addresses.get(id)
    if (!row) return { address: null, addressData: null }
    const nullable = (value: string | null, maximum: number, path: string) =>
      exactText({
        value,
        maximum,
        entityType: 'GeocodingAddress',
        legacyId: id,
        path,
        issues,
      })
    const latitude = row.lat === null ? null : Number(row.lat)
    const longitude = row.lon === null ? null : Number(row.lon)
    const addressData = {
      latitude,
      longitude,
      postcode: nullable(row.postcode, 20, 'postcode'),
      country: nullable(row.country, 120, 'country'),
      countryCode: nullable(row.countryCode, 8, 'countryCode'),
      region: nullable(row.state, 200, 'state'),
      district: nullable(row.district, 200, 'district'),
      city: nullable(row.city, 200, 'city'),
      street: nullable(row.street, 300, 'street'),
      building: nullable(row.building, 80, 'building'),
      apartment: nullable(row.apartment, 80, 'apartment'),
    }
    if (!communityStructureAddressDataSchema.safeParse(addressData).success)
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-address',
        entityType: 'GeocodingAddress',
        legacyId: id,
        path: 'addressData',
        message: 'Legacy address does not satisfy target bounds or lengths',
      })
    const street = [addressData.street, addressData.building]
      .filter(Boolean)
      .join(' ')
    const display = [
      addressData.city,
      street || null,
      addressData.apartment ? `кв. ${addressData.apartment}` : null,
      addressData.postcode,
    ]
      .filter((value): value is string => value !== null)
      .join(', ')
    if (display.length > 500)
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-address',
        entityType: 'GeocodingAddress',
        legacyId: id,
        path: 'address',
        message: 'Rendered legacy address exceeds target length',
      })
    return { address: display || null, addressData }
  }

  const selectedUnitTranslation = (unitId: string): Translation | null =>
    selectUkrainian({
      ownerId: unitId,
      ownerType: 'Unit',
      translations: unitTranslations,
      translationIds: relationValues(unitTranslationLinks, unitId),
      issues,
    })

  const activitiesFor = (unitId: string) => {
    const ids = [...relationValues(byUnit.activities, unitId)].sort()
    if (ids.length > 1)
      addIssue(issues, {
        severity: 'warning',
        code: 'relation-order-fallback',
        entityType: 'Unit',
        legacyId: unitId,
        path: 'activities',
        message: 'Unordered activities use stable source-ID ordering',
      })
    return ids.flatMap((id) => {
      const selected = selectUkrainian({
        ownerId: id,
        ownerType: 'Activity',
        translations: activityTranslations,
        translationIds: relationValues(activityTranslationLinks, id),
        issues,
      })
      if (!selected) return []
      const candidate = {
        title: selected.name,
        description: selected.description,
      }
      if (!communityStructureActivitySchema.safeParse(candidate).success)
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-target-value',
          entityType: 'ActivityTranslation',
          legacyId: selected.id,
          path: 'name/description',
          message: 'Activity translation does not satisfy target limits',
        })
      return [candidate]
    })
  }

  const authoritiesFor = (unitId: string) => {
    const ids = [...relationValues(byUnit.authorities, unitId)].sort(
      (left, right) =>
        (authorities.get(left)?.order ?? 0) -
          (authorities.get(right)?.order ?? 0) || left.localeCompare(right),
    )
    return ids.flatMap((id) => {
      const selected = selectUkrainian({
        ownerId: id,
        ownerType: 'Authority',
        translations: authorityTranslations,
        translationIds: relationValues(authorityTranslationLinks, id),
        issues,
      })
      if (!selected) return []
      const value = [selected.name, selected.description]
        .filter((part): part is string => part !== null && part.length > 0)
        .join(' ')
      const exact = exactText({
        value,
        maximum: 10_000,
        required: true,
        entityType: 'AuthorityTranslation',
        legacyId: selected.id,
        path: 'name/description',
        issues,
      })
      return exact ? [exact] : []
    })
  }

  const unitRecords: CommunityStructurePlanRecord[] = []
  for (const unit of [...units.values()].sort((left, right) =>
    left.id.localeCompare(right.id),
  )) {
    const translation = selectedUnitTranslation(unit.id)
    const unitPhones = relationValues(phones, unit.id)
    const unitEmails = relationValues(emails, unit.id)
    if (
      unitPhones.length > 20 ||
      unitPhones.some(
        (value) =>
          !phoneSchema.safeParse(value).success || value.trim() !== value,
      )
    )
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-contact',
        entityType: 'Unit',
        legacyId: unit.id,
        path: 'phones',
        message: 'Legacy phone list does not satisfy exact target constraints',
      })
    if (
      unitEmails.length > 20 ||
      unitEmails.some(
        (value) =>
          !emailSchema.safeParse(value).success || value.trim() !== value,
      )
    )
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-contact',
        entityType: 'Unit',
        legacyId: unit.id,
        path: 'emails',
        message: 'Legacy email list does not satisfy exact target constraints',
      })
    if (unit.order < 0 || unit.order > 1_000_000)
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: 'Unit',
        legacyId: unit.id,
        path: 'order',
        message: 'Legacy order is outside target bounds',
      })
    const cityDecision = cityDecisions.get(unit.id)
    if (unit.cityId !== null) {
      if (!cityDecision)
        addIssue(issues, {
          severity: 'blocker',
          code: 'missing-decision',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'city',
          message:
            'Opaque Core city ID has no target field and needs an exact reviewed disposition',
        })
      else if (cityDecision.expectedCityId !== unit.cityId)
        addIssue(issues, {
          severity: 'blocker',
          code: 'missing-decision',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'cityDispositions',
          message: 'City disposition does not bind the exact source ID',
        })
      else
        addIssue(issues, {
          severity: 'warning',
          code: 'legacy-city-id-not-retained',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'city',
          message:
            'Reviewed opaque Core city ID remains in immutable evidence only',
        })
    } else if (cityDecision)
      addIssue(issues, {
        severity: 'blocker',
        code: 'unused-decision',
        entityType: 'Unit',
        legacyId: unit.id,
        path: 'cityDispositions',
        message: 'City disposition is unnecessary for a null source city',
      })
    const address = addressFor(unit.id)
    const photoFileId = oneRelation({
      values: relationValues(photosByUnit, unit.id),
      entityType: 'Unit',
      legacyId: unit.id,
      path: 'photo',
      issues,
    })
    const common = {
      kind: 'community-structure-unit' as const,
      legacyUnitId: unit.id,
      slug: targetSlugByUnit.get(unit.id) ?? `blocked-${unit.id}`.slice(0, 120),
      status:
        unit.status === 'ACTIVE' ? ('active' as const) : ('inactive' as const),
      displayInStructure: unit.displayInTree === true,
      sortOrder: Math.max(0, unit.order),
      photoObjectId: photoFileId ? (objectIds.get(photoFileId) ?? null) : null,
      phones: unitPhones,
      emails: unitEmails,
      websites: [] as const,
      ...address,
      schedule: scheduleFor(unit.id),
      createdAt: canonicalInstant(unit.createdAt.instant),
      updatedAt: canonicalInstant(unit.updatedAt.instant),
    }
    let value: CommunityStructureMigrationValue
    if (unit.type === 'PERSON') {
      if (
        translation &&
        [
          translation.title,
          translation.staffLabel,
          translation.description,
          translation.activity,
        ].some((part) => part !== null)
      )
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-target-value',
          entityType: 'UnitTranslation',
          legacyId: translation.id,
          path: 'department-only/person-unmapped-fields',
          message:
            'Person translation contains populated fields without a lossless target home',
        })
      if (unit.edrpou !== null)
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-target-value',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'edrpou',
          message: 'Person contains department-only EDRPOU',
        })
      value = {
        ...common,
        unitKind: 'person',
        familyName:
          exactText({
            value: translation?.surname ?? null,
            maximum: 100,
            required: true,
            entityType: 'UnitTranslation',
            legacyId: translation?.id ?? unit.id,
            path: 'surname',
            issues,
          }) ?? '',
        givenName:
          exactText({
            value: translation?.name ?? null,
            maximum: 100,
            required: true,
            entityType: 'UnitTranslation',
            legacyId: translation?.id ?? unit.id,
            path: 'name',
            issues,
          }) ?? '',
        patronymic: exactText({
          value: translation?.patronymic ?? null,
          maximum: 100,
          entityType: 'UnitTranslation',
          legacyId: translation?.id ?? unit.id,
          path: 'patronymic',
          issues,
        }),
        position:
          exactText({
            value: translation?.position ?? null,
            maximum: 300,
            required: true,
            entityType: 'UnitTranslation',
            legacyId: translation?.id ?? unit.id,
            path: 'position',
            issues,
          }) ?? '',
        officeStatus: unit.resigned === true ? 'former' : 'current',
        departedOn: null,
        displayAfterDeparture:
          unit.resigned === true && unit.displayIfResigned === true,
        education: exactText({
          value: translation?.education ?? null,
          maximum: 10_000,
          entityType: 'UnitTranslation',
          legacyId: translation?.id ?? unit.id,
          path: 'education',
          issues,
        }),
        birthDate: unit.birthDate?.raw.slice(0, 10) ?? null,
        showBirthDate: false,
        activities: activitiesFor(unit.id),
        authorities: authoritiesFor(unit.id),
      }
    } else {
      if (
        translation &&
        [
          translation.name,
          translation.surname,
          translation.patronymic,
          translation.education,
          translation.position,
          translation.activity,
        ].some((part) => part !== null)
      )
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-target-value',
          entityType: 'UnitTranslation',
          legacyId: translation.id,
          path: 'person-only/department-unmapped-fields',
          message:
            'Department translation contains person-only or unmapped fields',
        })
      if (
        unit.isManager === true ||
        unit.isDeputat === true ||
        unit.birthDate !== null
      )
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-elected-term',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'person-only-fields',
          message: 'Department contains populated person-only fields',
        })
      if (
        relationValues(byUnit.activities, unit.id).length > 0 ||
        relationValues(byUnit.authorities, unit.id).length > 0
      )
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-target-value',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'activities/authorities',
          message: 'Department has person-only related content',
        })
      const sourceDescription = translation?.description ?? null
      const descriptionDecision = descriptionDecisions.get(unit.id)
      const needsDescriptionDecision =
        sourceDescription !== null &&
        (!requiredTextSchema(100_000).safeParse(sourceDescription).success ||
          sourceDescription.trim() !== sourceDescription ||
          /<\/?[a-z][\s\S]*>/iu.test(sourceDescription))
      let description = sourceDescription
      if (needsDescriptionDecision) {
        if (!descriptionDecision)
          addIssue(issues, {
            severity: 'blocker',
            code: 'missing-decision',
            entityType: 'UnitTranslation',
            legacyId: translation?.id ?? unit.id,
            path: 'description',
            message:
              'HTML or non-target-safe department description needs an exact reviewed plain-text resolution',
          })
        else if (
          descriptionDecision.expectedSourceDescription !== sourceDescription
        )
          addIssue(issues, {
            severity: 'blocker',
            code: 'missing-decision',
            entityType: 'Unit',
            legacyId: unit.id,
            path: 'departmentDescriptionResolutions',
            message:
              'Description resolution does not bind exact source HTML/text',
          })
        else description = descriptionDecision.targetPlainText
      } else if (descriptionDecision)
        addIssue(issues, {
          severity: 'blocker',
          code: 'unused-decision',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'departmentDescriptionResolutions',
          message:
            'Description resolution is unnecessary for exact target-safe source text',
        })
      value = {
        ...common,
        unitKind: 'department',
        title:
          exactText({
            value: translation?.title ?? null,
            maximum: 300,
            required: true,
            entityType: 'UnitTranslation',
            legacyId: translation?.id ?? unit.id,
            path: 'title',
            issues,
          }) ?? '',
        description,
        staffLabel: exactText({
          value: translation?.staffLabel ?? null,
          maximum: 200,
          entityType: 'UnitTranslation',
          legacyId: translation?.id ?? unit.id,
          path: 'staffLabel',
          issues,
        }),
        edrpou: unit.edrpou,
      }
      if (unit.edrpou !== null && !/^\d{8}$/u.test(unit.edrpou))
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-target-value',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'edrpou',
          message: 'Legacy EDRPOU does not satisfy target format',
        })
    }
    unitRecords.push({
      identity: { entityType: 'community-structure-unit', legacyId: unit.id },
      value,
    })
  }

  for (const id of slugDecisions.keys())
    if (!units.has(id))
      addIssue(issues, {
        severity: 'blocker',
        code: 'unused-decision',
        entityType: 'Unit',
        legacyId: id,
        path: 'slugResolutions',
        message: 'Slug decision references no source Unit',
      })
  for (const id of cityDecisions.keys())
    if (!units.has(id))
      addIssue(issues, {
        severity: 'blocker',
        code: 'unused-decision',
        entityType: 'Unit',
        legacyId: id,
        path: 'cityDispositions',
        message: 'City disposition references no source Unit',
      })
  for (const id of scheduleDecisions.keys())
    if (!schedules.has(id))
      addIssue(issues, {
        severity: 'blocker',
        code: 'unused-decision',
        entityType: 'Schedule',
        legacyId: id,
        path: 'scheduleResolutions',
        message: 'Schedule decision references no source Schedule',
      })

  const parentByUnit = new Map<string, string | null>()
  const managerByUnit = new Map<string, string | null>()
  for (const unit of units.values()) {
    const managedParent = oneRelation({
      values: relationValues(byUnit.parents, unit.id),
      entityType: 'Unit',
      legacyId: unit.id,
      path: 'managedBy',
      issues,
    })
    const manager = oneRelation({
      values: relationValues(departmentManagers, unit.id),
      entityType: 'Unit',
      legacyId: unit.id,
      path: 'manager',
      issues,
    })
    if (unit.type === 'PERSON' && manager !== null)
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-relation',
        entityType: 'Unit',
        legacyId: unit.id,
        path: 'manager',
        message: 'Person cannot own a department-manager relation',
      })
    if (unit.type === 'DEPARTMENT' && managedParent !== null)
      addIssue(issues, {
        severity: 'blocker',
        code: 'conflicting-source-relation',
        entityType: 'Unit',
        legacyId: unit.id,
        path: 'managedBy/manager',
        message: 'Department hierarchy must come from its manager relation',
      })
    const parent = unit.type === 'DEPARTMENT' ? manager : managedParent
    if (parent === unit.id || manager === unit.id)
      addIssue(issues, {
        severity: 'blocker',
        code: 'hierarchy-cycle',
        entityType: 'Unit',
        legacyId: unit.id,
        path: 'parent/manager',
        message: 'Unit points to itself in the hierarchy',
      })
    parentByUnit.set(unit.id, parent)
    managerByUnit.set(unit.id, unit.type === 'DEPARTMENT' ? manager : null)
    if (parent) {
      const parentUnit = units.get(parent)
      if (unit.status === 'ACTIVE' && parentUnit?.status !== 'ACTIVE')
        addIssue(issues, {
          severity: 'blocker',
          code: 'inactive-hierarchy-conflict',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'parent',
          message: 'Active unit is nested below an inactive unit',
        })
    }
    if (manager) {
      const managerUnit = units.get(manager)
      if (
        unit.status === 'ACTIVE' &&
        (managerUnit?.status !== 'ACTIVE' || managerUnit.resigned === true)
      )
        addIssue(issues, {
          severity: 'blocker',
          code: 'inactive-hierarchy-conflict',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'manager',
          message: 'Active department has an inactive or former manager',
        })
    }
  }
  let maximumDepth = 0
  for (const id of units.keys()) {
    const seen = new Set<string>()
    let cursor: string | null = id
    let depth = 0
    while (cursor) {
      if (seen.has(cursor)) {
        addIssue(issues, {
          severity: 'blocker',
          code: 'hierarchy-cycle',
          entityType: 'Unit',
          legacyId: id,
          path: 'parent',
          message: 'Legacy hierarchy contains a cycle',
        })
        break
      }
      seen.add(cursor)
      cursor = parentByUnit.get(cursor) ?? null
      if (cursor) depth += 1
    }
    maximumDepth = Math.max(maximumDepth, depth)
  }
  const hierarchyRecords: CommunityStructurePlanRecord[] = [...units.keys()]
    .sort()
    .map((legacyUnitId) => ({
      identity: {
        entityType: 'community-structure-hierarchy',
        legacyId: legacyUnitId,
      },
      value: {
        kind: 'community-structure-hierarchy',
        legacyUnitId,
        unitId: targetIdFor({
          entityType: 'community-structure-unit',
          legacyId: legacyUnitId,
        }),
        parentId: parentByUnit.get(legacyUnitId)
          ? targetIdFor({
              entityType: 'community-structure-unit',
              legacyId: parentByUnit.get(legacyUnitId) as string,
            })
          : null,
        managerId: managerByUnit.get(legacyUnitId)
          ? targetIdFor({
              entityType: 'community-structure-unit',
              legacyId: managerByUnit.get(legacyUnitId) as string,
            })
          : null,
      },
    }))

  const districtAddressesFor = (districtId: string): readonly string[] => {
    const ids = [...relationValues(districtAddressLinks, districtId)].sort()
    if (ids.length > 1)
      addIssue(issues, {
        severity: 'warning',
        code: 'relation-order-fallback',
        entityType: 'District',
        legacyId: districtId,
        path: 'addresses',
        message: 'Unordered district addresses use stable source-ID ordering',
      })
    return ids.flatMap((id) => {
      const selected = selectUkrainian({
        ownerId: id,
        ownerType: 'DistrictAddress',
        translations: districtAddressTranslations,
        translationIds: relationValues(districtAddressTranslationLinks, id),
        issues,
      })
      if (!selected) return []
      const value = exactText({
        value: selected.address,
        maximum: 500,
        required: true,
        entityType: 'DistrictAddressTranslation',
        legacyId: selected.id,
        path: 'address',
        issues,
      })
      return value ? [value] : []
    })
  }

  const termRecords: CommunityStructurePlanRecord[] = []
  const consumedConvocationMappings = new Set<string>()
  for (const unit of units.values()) {
    const reviewed = termDecisions.get(unit.id) ?? []
    const expectedRoles = [
      unit.isManager === true ? ('community-head' as const) : null,
      unit.isDeputat === true ? ('deputy' as const) : null,
    ].filter((value): value is 'community-head' | 'deputy' => value !== null)
    for (const role of expectedRoles)
      if (!reviewed.some((decision) => decision.role === role))
        addIssue(issues, {
          severity: 'blocker',
          code: 'missing-decision',
          entityType: 'Unit',
          legacyId: unit.id,
          path: `electedTerms.${role}`,
          message:
            'Legacy elected-role signal needs at least one exact reviewed term decision',
        })
    for (const decision of reviewed) {
      if (
        unit.type !== 'PERSON' ||
        !expectedRoles.includes(decision.role) ||
        decision.expectedSourceResigned !== unit.resigned ||
        decision.expectedDisplayIfResigned !== unit.displayIfResigned
      )
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-elected-term',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'electedTerms',
          message:
            'Reviewed term does not bind exact person role/resignation evidence',
        })
      const scalarEvidence = relationValues(convocations, unit.id)
      const documentEvidence = [
        ...relationValues(byUnit.documentsConvocations, unit.id),
        ...relationValues(byUnit.retainedDocumentsConvocations, unit.id),
      ]
      const singularEvidence = relationValues(byUnit.singularDistricts, unit.id)
      const pluralEvidence = relationValues(byUnit.pluralDistricts, unit.id)
      const partyEvidence = relationValues(byUnit.parties, unit.id)
      const commissionEvidence = relationValues(byUnit.commissions, unit.id)
      const selections: readonly [
        readonly string[],
        readonly string[],
        string,
      ][] = [
        [
          decision.sourceConvocationValues,
          scalarEvidence,
          'sourceConvocationValues',
        ],
        [
          decision.sourceDocumentsConvocationEntityIds,
          documentEvidence,
          'sourceDocumentsConvocationEntityIds',
        ],
        [
          decision.sourceSingularDistrictIds,
          singularEvidence,
          'sourceSingularDistrictIds',
        ],
        [
          decision.sourcePluralDistrictIds,
          pluralEvidence,
          'sourcePluralDistrictIds',
        ],
        [decision.sourcePartyIds, partyEvidence, 'sourcePartyIds'],
        [
          decision.sourceCommissionIds,
          commissionEvidence,
          'sourceCommissionIds',
        ],
      ]
      for (const [selected, available, path] of selections)
        if (selected.some((value) => !available.includes(value)))
          addIssue(issues, {
            severity: 'blocker',
            code: 'invalid-elected-term',
            entityType: 'Unit',
            legacyId: unit.id,
            path,
            message:
              'Reviewed term selects evidence not connected to this person',
          })
      let convocation: string | null =
        decision.sourceConvocationValues[0] ?? null
      const documentEntityId = decision.sourceDocumentsConvocationEntityIds[0]
      if (convocation !== null && documentEntityId !== undefined)
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-elected-term',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'convocation',
          message:
            'One target term cannot select both scalar and Documents convocation evidence',
        })
      if (documentEntityId) {
        const mirror = documentsConvocations.get(documentEntityId)
        const mapping = convocationMappings.get(documentEntityId)
        if (!mirror || !mapping || mapping.expectedLocalId !== mirror.id)
          addIssue(issues, {
            severity: 'blocker',
            code: 'missing-decision',
            entityType: 'DocumentsConvocation',
            legacyId: documentEntityId,
            path: 'documentsConvocationMappings',
            message:
              'Documents convocation needs an exact reviewed target reference mapping',
          })
        else {
          convocation = mapping.targetTitle
          references.push({
            kind: 'documents-convocation',
            sourceEntityId: documentEntityId,
            owningLegacyId: mirror.id,
            targetConvocationId: mapping.targetConvocationId,
            targetTitle: mapping.targetTitle,
          })
          consumedConvocationMappings.add(documentEntityId)
        }
      }
      const districtIds = [
        ...decision.sourceSingularDistrictIds,
        ...decision.sourcePluralDistrictIds,
      ]
      const selectedDistricts = districtIds.flatMap((id) =>
        districts.get(id)
          ? [districts.get(id) as NonNullable<ReturnType<typeof districts.get>>]
          : [],
      )
      const districtNumbers = [
        ...new Set(selectedDistricts.map(({ number }) => number)),
      ]
      if (districtNumbers.length > 1)
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-elected-term',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'district',
          message:
            'Selected singular/plural district evidence disagrees on number',
        })
      const districtAddressesValue = [
        ...new Set(districtIds.flatMap(districtAddressesFor)),
      ].sort()
      const partyName = decision.sourcePartyIds[0]
        ? (parties.get(decision.sourcePartyIds[0])?.title ?? null)
        : null
      const commissionName = decision.sourceCommissionIds[0]
        ? (commissions.get(decision.sourceCommissionIds[0])?.title ?? null)
        : null
      const legacyId = `${unit.id}:${decision.role}:${decision.termKey}`
      termRecords.push({
        identity: { entityType: 'community-structure-elected-term', legacyId },
        value: {
          kind: 'community-structure-elected-term',
          legacyPersonId: unit.id,
          personId: targetIdFor({
            entityType: 'community-structure-unit',
            legacyId: unit.id,
          }),
          role: decision.role,
          title: decision.targetTitle,
          officeStatus: unit.resigned === true ? 'former' : 'current',
          startsOn: null,
          endsOn: null,
          displayAfterEnd: decision.displayAfterEnd,
          convocation,
          districtNumber: districtNumbers[0] ?? null,
          districtAddresses: districtAddressesValue,
          partyName: exactText({
            value: partyName,
            maximum: 200,
            entityType: 'Party',
            legacyId: decision.sourcePartyIds[0] ?? unit.id,
            path: 'title',
            issues,
          }),
          commissionName: exactText({
            value: commissionName,
            maximum: 300,
            entityType: 'Commission',
            legacyId: decision.sourceCommissionIds[0] ?? unit.id,
            path: 'title',
            issues,
          }),
          createdAt: canonicalInstant(unit.createdAt.instant),
          updatedAt: canonicalInstant(unit.updatedAt.instant),
        },
      })
    }
    const allSelected = (
      key: keyof Pick<
        CommunityStructureElectedTermDecision,
        | 'sourceConvocationValues'
        | 'sourceDocumentsConvocationEntityIds'
        | 'sourceSingularDistrictIds'
        | 'sourcePluralDistrictIds'
        | 'sourcePartyIds'
        | 'sourceCommissionIds'
      >,
    ) => reviewed.flatMap((decision) => decision[key])
    const evidenceChecks: readonly [
      readonly string[],
      readonly string[],
      string,
    ][] = [
      [
        allSelected('sourceConvocationValues'),
        relationValues(convocations, unit.id),
        'convocations',
      ],
      [
        allSelected('sourceDocumentsConvocationEntityIds'),
        [
          ...relationValues(byUnit.documentsConvocations, unit.id),
          ...relationValues(byUnit.retainedDocumentsConvocations, unit.id),
        ],
        'documentsConvocations',
      ],
      [
        allSelected('sourceSingularDistrictIds'),
        relationValues(byUnit.singularDistricts, unit.id),
        'singularDistrict',
      ],
      [
        allSelected('sourcePluralDistrictIds'),
        relationValues(byUnit.pluralDistricts, unit.id),
        'pluralDistricts',
      ],
      [
        allSelected('sourcePartyIds'),
        relationValues(byUnit.parties, unit.id),
        'party',
      ],
      [
        allSelected('sourceCommissionIds'),
        relationValues(byUnit.commissions, unit.id),
        'commission',
      ],
    ]
    for (const [selected, available, path] of evidenceChecks)
      if (
        checksumJson([...selected].sort() as unknown as JsonValue) !==
        checksumJson([...available].sort() as unknown as JsonValue)
      )
        addIssue(issues, {
          severity: 'blocker',
          code: 'invalid-elected-term',
          entityType: 'Unit',
          legacyId: unit.id,
          path,
          message:
            'Reviewed term grouping does not consume every connected source value exactly once',
        })
  }
  for (const [personId] of termDecisions)
    if (!units.has(personId))
      addIssue(issues, {
        severity: 'blocker',
        code: 'unused-decision',
        entityType: 'Unit',
        legacyId: personId,
        path: 'electedTerms',
        message: 'Term decision references no source Unit',
      })
  for (const entityId of convocationMappings.keys())
    if (!consumedConvocationMappings.has(entityId))
      addIssue(issues, {
        severity: 'blocker',
        code: 'unused-decision',
        entityType: 'DocumentsConvocation',
        legacyId: entityId,
        path: 'documentsConvocationMappings',
        message:
          'Documents convocation mapping is not consumed by a reviewed term',
      })

  const fileRecords: CommunityStructurePlanRecord[] = []
  const reportRecords: CommunityStructurePlanRecord[] = []
  const documentRecords: CommunityStructurePlanRecord[] = []
  const consumedDocumentMappings = new Set<string>()
  const byCreatedAtThenId = <
    Row extends {
      readonly id: string
      readonly createdAt: { readonly instant: string }
    },
  >(
    left: Row,
    right: Row,
  ): number =>
    left.createdAt.instant.localeCompare(right.createdAt.instant) ||
    left.id.localeCompare(right.id)

  for (const unit of units.values()) {
    const unitId = targetIdFor({
      entityType: 'community-structure-unit',
      legacyId: unit.id,
    })
    const ordinary = relationValues(unitAttachmentLinks, unit.id)
      .flatMap((id) => {
        const attachment = unitAttachments.get(id)
        return attachment ? [attachment] : []
      })
      .sort(byCreatedAtThenId)
    if (ordinary.length > 1) {
      addIssue(issues, {
        severity: 'warning',
        code: 'relation-order-fallback',
        entityType: 'Unit',
        legacyId: unit.id,
        path: 'files',
        message:
          'Unordered UnitAttachment rows use reviewed child-created-at then child-ID ordering',
      })
    }
    const ordinaryObjects = new Set<string>()
    for (const [sortOrder, attachment] of ordinary.entries()) {
      const fileId = relationValues(filesByUnitAttachment, attachment.id)[0]
      const objectId = fileId ? objectIds.get(fileId) : undefined
      if (!objectId) continue
      if (ordinaryObjects.has(objectId)) {
        addIssue(issues, {
          severity: 'blocker',
          code: 'conflicting-source-relation',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'files.objectId',
          message:
            'Multiple UnitAttachment rows normalize to the same unit object',
        })
      }
      ordinaryObjects.add(objectId)
      fileRecords.push({
        identity: {
          entityType: 'community-structure-unit-file',
          legacyId: attachment.id,
        },
        value: {
          kind: 'community-structure-unit-file',
          unitId,
          objectId,
          title: null,
          sortOrder,
          createdAt: canonicalInstant(attachment.createdAt.instant),
          updatedAt: canonicalInstant(attachment.updatedAt.instant),
        },
      })
    }

    type ReportCandidate = {
      readonly sourceKind: 'attachment' | 'report-item'
      readonly id: string
      readonly objectId: string
      readonly title: string | null
      readonly createdAt: string
      readonly updatedAt: string
    }
    const reportCandidates: ReportCandidate[] = []
    for (const attachmentId of relationValues(attachmentsByUnit, unit.id)) {
      const attachment = attachments.get(attachmentId)
      const fileId = relationValues(filesByAttachment, attachmentId)[0]
      const objectId = fileId ? objectIds.get(fileId) : undefined
      if (!attachment || !objectId) continue
      reportCandidates.push({
        sourceKind: 'attachment',
        id: attachment.id,
        objectId,
        title: exactText({
          value: attachment.title,
          maximum: 300,
          entityType: 'Attachment',
          legacyId: attachment.id,
          path: 'title',
          issues,
        }),
        createdAt: canonicalInstant(attachment.createdAt.instant),
        updatedAt: canonicalInstant(attachment.updatedAt.instant),
      })
    }
    for (const reportId of relationValues(reportsByUnit, unit.id)) {
      for (const itemId of relationValues(reportItemsByReport, reportId)) {
        const item = reportItems.get(itemId)
        const fileId = relationValues(filesByReportItem, itemId)[0]
        const objectId = fileId ? objectIds.get(fileId) : undefined
        if (!item || !objectId) continue
        const selected = selectUkrainian({
          ownerId: item.id,
          ownerType: 'ReportItem',
          translations: reportItemTranslations,
          translationIds: relationValues(reportItemTranslationLinks, item.id),
          issues,
        })
        reportCandidates.push({
          sourceKind: 'report-item',
          id: item.id,
          objectId,
          title: exactText({
            value: selected?.title ?? null,
            maximum: 300,
            required: true,
            entityType: 'ReportItemTranslation',
            legacyId: selected?.id ?? item.id,
            path: 'title',
            issues,
          }),
          createdAt: canonicalInstant(item.createdAt.instant),
          updatedAt: canonicalInstant(item.updatedAt.instant),
        })
      }
    }
    reportCandidates.sort(
      (left, right) =>
        left.createdAt.localeCompare(right.createdAt) ||
        left.sourceKind.localeCompare(right.sourceKind) ||
        left.id.localeCompare(right.id),
    )
    if (reportCandidates.length > 1) {
      addIssue(issues, {
        severity: 'warning',
        code: 'relation-order-fallback',
        entityType: 'Unit',
        legacyId: unit.id,
        path: 'reports',
        message:
          'Modern attachments and old ReportItems use reviewed created-at, source-kind, then child-ID ordering',
      })
    }
    const reportObjects = new Set<string>()
    for (const [sortOrder, candidate] of reportCandidates.entries()) {
      if (reportObjects.has(candidate.objectId)) {
        addIssue(issues, {
          severity: 'blocker',
          code: 'conflicting-source-relation',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'reports.objectId',
          message: 'Multiple report rows normalize to the same unit object',
        })
      }
      reportObjects.add(candidate.objectId)
      reportRecords.push({
        identity: {
          entityType:
            candidate.sourceKind === 'attachment'
              ? 'community-structure-report-attachment'
              : 'community-structure-report-item',
          legacyId: candidate.id,
        },
        value: {
          kind: 'community-structure-unit-report',
          unitId,
          objectId: candidate.objectId,
          title: candidate.title,
          sortOrder,
          createdAt: candidate.createdAt,
          updatedAt: candidate.updatedAt,
        },
      })
    }

    const documentMirrors = relationValues(documentsByUnit, unit.id)
      .flatMap((entityId) => {
        const mirror = documentsDocuments.get(entityId)
        return mirror ? [mirror] : []
      })
      .sort(
        (left, right) =>
          left.createdAt.instant.localeCompare(right.createdAt.instant) ||
          left.entityId.localeCompare(right.entityId),
      )
    if (documentMirrors.length > 1) {
      addIssue(issues, {
        severity: 'warning',
        code: 'relation-order-fallback',
        entityType: 'Unit',
        legacyId: unit.id,
        path: 'documents',
        message:
          'Unordered Documents mirrors use reviewed created-at then entity-ID ordering',
      })
    }
    const targetDocuments = new Set<string>()
    for (const [sortOrder, mirror] of documentMirrors.entries()) {
      const mapping = documentMappings.get(mirror.entityId)
      if (!mapping || mapping.expectedLocalId !== mirror.id) {
        addIssue(issues, {
          severity: 'blocker',
          code: 'missing-reference-mapping',
          entityType: 'DocumentsDocument',
          legacyId: mirror.entityId,
          path: 'documentsDocumentMappings',
          message:
            'Documents mirror needs an exact reviewed owning-feature identity mapping',
        })
        continue
      }
      if (targetDocuments.has(mapping.targetDocumentId)) {
        addIssue(issues, {
          severity: 'blocker',
          code: 'conflicting-source-relation',
          entityType: 'Unit',
          legacyId: unit.id,
          path: 'documents.documentId',
          message:
            'Multiple source mirrors normalize to the same authoritative Document',
        })
      }
      targetDocuments.add(mapping.targetDocumentId)
      consumedDocumentMappings.add(mirror.entityId)
      references.push({
        kind: 'document',
        sourceEntityId: mirror.entityId,
        owningLegacyId: mirror.id,
        targetDocumentId: mapping.targetDocumentId,
      })
      documentRecords.push({
        identity: {
          entityType: 'community-structure-unit-document',
          legacyId: `${unit.id}:${mirror.entityId}`,
        },
        value: {
          kind: 'community-structure-unit-document',
          unitId,
          documentId: mapping.targetDocumentId,
          sortOrder,
        },
      })
    }
  }
  for (const entityId of documentMappings.keys()) {
    if (!consumedDocumentMappings.has(entityId)) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'unused-decision',
        entityType: 'DocumentsDocument',
        legacyId: entityId,
        path: 'documentsDocumentMappings',
        message: 'Documents Document mapping is not consumed by a Unit link',
      })
    }
  }

  const planRecords = [
    ...objectRecords.sort((left, right) =>
      left.identity.legacyId.localeCompare(right.identity.legacyId),
    ),
    ...unitRecords,
    ...hierarchyRecords,
    ...termRecords.sort((left, right) =>
      left.identity.legacyId.localeCompare(right.identity.legacyId),
    ),
    ...fileRecords.sort((left, right) =>
      left.identity.legacyId.localeCompare(right.identity.legacyId),
    ),
    ...reportRecords.sort((left, right) =>
      left.identity.legacyId.localeCompare(right.identity.legacyId),
    ),
    ...documentRecords.sort((left, right) =>
      left.identity.legacyId.localeCompare(right.identity.legacyId),
    ),
  ]
  const countKind = (kind: CommunityStructureMigrationValue['kind']) =>
    planRecords.filter(({ value }) => value.kind === kind).length
  const personValues = unitRecords.flatMap(({ value }) =>
    value.kind === 'community-structure-unit' && value.unitKind === 'person'
      ? [value]
      : [],
  )
  return {
    sourceAdapter: {
      version: source.manifest.sourceVersion,
      commit: source.manifest.sourceCommit,
      rootTree: source.manifest.sourceRootTree,
      datamodelTree: source.manifest.datamodelTreeFingerprint,
      schemaFamily: source.manifest.schemaFamily,
      applicationVersionId: source.manifest.coreAssignment.applicationVersionId,
      applicationRegistrationId:
        source.manifest.coreAssignment.applicationRegistrationId,
    } as CommunityStructurePlan['sourceAdapter'],
    coreAssignment: {
      ...source.manifest.coreAssignment,
      sourceVersion: source.manifest.sourceVersion,
      sourceCommit: source.manifest.sourceCommit,
    } as CommunityStructurePlan['coreAssignment'],
    featureEnabled: source.manifest.featureAssignment === 'active',
    records: planRecords,
    objects: objects.sort((left, right) =>
      left.target.objectId.localeCompare(right.target.objectId),
    ),
    references: [
      ...new Map(
        references.map((value) => [
          `${value.kind}:${value.sourceEntityId}`,
          value,
        ]),
      ).values(),
    ].sort(
      (left, right) =>
        left.kind.localeCompare(right.kind) ||
        left.sourceEntityId.localeCompare(right.sourceEntityId),
    ),
    issues: issues.sort(issueSort),
    counts: {
      'community-structure-stored-object': countKind(
        'community-structure-stored-object',
      ),
      'community-structure-unit': countKind('community-structure-unit'),
      'community-structure-hierarchy': countKind(
        'community-structure-hierarchy',
      ),
      'community-structure-elected-term': countKind(
        'community-structure-elected-term',
      ),
      'community-structure-unit-file': countKind(
        'community-structure-unit-file',
      ),
      'community-structure-unit-report': countKind(
        'community-structure-unit-report',
      ),
      'community-structure-unit-document': countKind(
        'community-structure-unit-document',
      ),
    },
    sourceCounts: source.manifest.sourceCounts,
    kindCounts: {
      person: records.units.filter(({ type }) => type === 'PERSON').length,
      department: records.units.filter(({ type }) => type === 'DEPARTMENT')
        .length,
    },
    statusCounts: {
      active: records.units.filter(({ status }) => status === 'ACTIVE').length,
      inactive: records.units.filter(({ status }) => status === 'INACTIVE')
        .length,
    },
    officeCounts: {
      current: personValues.filter(
        ({ officeStatus }) => officeStatus === 'current',
      ).length,
      former: personValues.filter(
        ({ officeStatus }) => officeStatus === 'former',
      ).length,
    },
    electedRoleCounts: {
      communityHead: termRecords.filter(
        ({ value }) =>
          value.kind === 'community-structure-elected-term' &&
          value.role === 'community-head',
      ).length,
      deputy: termRecords.filter(
        ({ value }) =>
          value.kind === 'community-structure-elected-term' &&
          value.role === 'deputy',
      ).length,
    },
    hierarchy: {
      roots: [...parentByUnit.values()].filter((value) => value === null)
        .length,
      parentEdges: [...parentByUnit.values()].filter((value) => value !== null)
        .length,
      managerEdges: [...managerByUnit.values()].filter(
        (value) => value !== null,
      ).length,
      maximumDepth,
    },
    mediaCounts: {
      photos: [...photosByUnit.values()].filter((values) => values.length > 0)
        .length,
      files: fileRecords.length,
      reports: reportRecords.length,
      documents: documentRecords.length,
      distinctObjects: objects.length,
    },
    publicRoutes:
      source.manifest.featureAssignment === 'active'
        ? ['/cc-structure', '/cc-structure/unit/:unitSlug']
        : [],
    sourceInventoryChecksum: checksumJson({
      sourceVersion: source.manifest.sourceVersion,
      sourceCommit: source.manifest.sourceCommit,
      schemaFingerprint: source.manifest.schemaFingerprint,
      physicalDatabaseFingerprint: source.manifest.physicalDatabaseFingerprint,
      sourceCounts: source.manifest.sourceCounts,
      sourceTableChecksums: source.manifest.sourceTableChecksums,
      recordsChecksum: source.manifest.recordsChecksum,
      objectsChecksum: source.manifest.objectsChecksum,
    } as unknown as JsonValue),
  }
}

export const buildCommunityStructurePlan = (
  source: VerifiedCommunityStructureSourceExport,
  decisions: CommunityStructureTransformDecisions,
  targetIdFor: TargetIdFor,
): CommunityStructurePlan => buildPlan(source.source, decisions, targetIdFor)
