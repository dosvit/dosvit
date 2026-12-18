import { extname } from 'node:path'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type { EnterprisesRegistryTransformDecisions } from './enterprises-registry-decisions'
import type {
  EnterprisesRegistryIssue,
  EnterprisesRegistryMigrationValue,
  EnterprisesRegistryPlan,
  EnterprisesRegistryPlannedObject,
  EnterprisesRegistryPlanRecord,
  EnterprisesRegistryReferenceRequirement,
} from './enterprises-registry-model'
import type {
  EnterprisesRegistrySourceExport,
  EnterprisesRegistrySourceRecords,
} from './enterprises-registry-source'
import { selectEnterprisesRegistrySourceAdapter } from './enterprises-registry-version'

type TargetIdFor = (identity: LegacyRecordIdentity) => string
type SourceIdentity = {
  readonly entityType: string
  readonly legacyId: string
}

class Issues {
  readonly values: EnterprisesRegistryIssue[] = []

  add(
    identity: SourceIdentity,
    issue: Omit<EnterprisesRegistryIssue, 'entityType' | 'legacyId'>,
  ): void {
    this.values.push({ ...identity, ...issue })
  }
}

const identity = (entityType: string, legacyId: string): SourceIdentity => ({
  entityType,
  legacyId,
})

const targetIdentity = (
  entityType: string,
  legacyId: string,
): LegacyRecordIdentity => ({ entityType, legacyId })

const record = (
  rowIdentity: LegacyRecordIdentity,
  value: EnterprisesRegistryMigrationValue,
): EnterprisesRegistryPlanRecord => ({ identity: rowIdentity, value })

const canonicalTimestamp = (value: string): string =>
  new Date(value).toISOString()

const nullableTargetText = (
  value: string | null,
  maximum: number,
  rowIdentity: SourceIdentity,
  path: string,
  issues: Issues,
): string | null => {
  if (value === null) return null
  if (value.length === 0 || value.trim() !== value || value.length > maximum) {
    issues.add(rowIdentity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path,
      message: `${path} does not fit the target without lossy coercion`,
    })
  }
  return value
}

const requiredTargetText = (
  value: string | null,
  maximum: number,
  rowIdentity: SourceIdentity,
  path: string,
  issues: Issues,
): string => {
  if (value === null) {
    issues.add(rowIdentity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path,
      message: `${path} is required by the target`,
    })
    return ''
  }
  nullableTargetText(value, maximum, rowIdentity, path, issues)
  return value
}

const timestampOrder = (
  createdAt: string,
  updatedAt: string,
  rowIdentity: SourceIdentity,
  issues: Issues,
): void => {
  if (updatedAt < createdAt) {
    issues.add(rowIdentity, {
      severity: 'blocker',
      code: 'invalid-timestamp-order',
      path: 'updatedAt',
      message: 'updatedAt precedes createdAt',
    })
  }
}

const ukrainianTranslation = <T extends { readonly lang: string }>(
  translations: readonly T[],
  rowIdentity: SourceIdentity,
  issues: Issues,
): T | null => {
  const selected = translations.filter(({ lang }) => lang === 'uk')
  if (selected.length !== 1) {
    issues.add(rowIdentity, {
      severity: 'blocker',
      code: 'invalid-ukrainian-translation',
      path: 'translations',
      message: `Expected exactly one Ukrainian translation, found ${selected.length}`,
    })
  }
  return selected[0] ?? null
}

const duplicateIdentityIssues = (
  entityType: string,
  ids: readonly string[],
  issues: Issues,
): void => {
  const seen = new Set<string>()
  const reported = new Set<string>()
  for (const legacyId of ids) {
    if (seen.has(legacyId) && !reported.has(legacyId)) {
      reported.add(legacyId)
      issues.add(identity(entityType, legacyId), {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        path: 'id',
        message: `Legacy ${entityType} ID occurs more than once`,
      })
    }
    seen.add(legacyId)
  }
}

const duplicateValueIssues = (
  rows: readonly { readonly id: string; readonly value: string | null }[],
  kind: 'slug' | 'title',
  issues: Issues,
): void => {
  const owners = new Map<string, string>()
  for (const row of rows) {
    if (row.value === null) continue
    const key = row.value.toLocaleLowerCase('uk-UA')
    const previous = owners.get(key)
    if (!previous) {
      owners.set(key, row.id)
      continue
    }
    for (const legacyId of [previous, row.id]) {
      issues.add(
        identity(kind === 'slug' ? 'Enterprise' : 'Dictionary', legacyId),
        {
          severity: 'blocker',
          code:
            kind === 'slug'
              ? 'duplicate-target-slug'
              : 'duplicate-target-title',
          path: kind,
          message: `Multiple source rows map to the same target ${kind}`,
        },
      )
    }
  }
}

const targetExtension = (
  filename: string,
  rowIdentity: SourceIdentity,
  issues: Issues,
): string => {
  const extension = extname(filename).slice(1).toLowerCase()
  if (!/^[a-z0-9]{1,10}$/u.test(extension)) {
    issues.add(rowIdentity, {
      severity: 'blocker',
      code: 'invalid-object-evidence',
      path: 'filename',
      message: 'Referenced file has no safe deterministic target extension',
    })
    return '.bin'
  }
  return `.${extension}`
}

const dayLabels: Readonly<Record<string, string>> = {
  MONDAY: 'Понеділок',
  TUESDAY: 'Вівторок',
  WEDNESDAY: 'Середа',
  THURSDAY: 'Четвер',
  FRIDAY: 'П’ятниця',
  SATURDAY: 'Субота',
  SUNDAY: 'Неділя',
}

const normalizeSchedule = (
  source: EnterprisesRegistrySourceRecords['schedules'][number],
  rowIdentity: SourceIdentity,
  issues: Issues,
): {
  readonly label: string
  readonly workingHours: string
  readonly breakHours: string | null
} => {
  if (source.workingTime.length < 1 || source.workingTime.length > 2) {
    issues.add(rowIdentity, {
      severity: 'blocker',
      code: 'invalid-schedule',
      path: 'workingTime',
      message:
        'Legacy workingTime must contain working hours and optional break hours',
    })
  }
  const label = source.workingDays ?? dayLabels[source.dayOfWeek ?? ''] ?? ''
  const workingHours = source.workingTime[0] ?? ''
  const breakValue = source.workingTime[1] ?? ''
  requiredTargetText(label, 80, rowIdentity, 'label', issues)
  requiredTargetText(workingHours, 120, rowIdentity, 'workingHours', issues)
  if (breakValue.length > 120 || breakValue.trim() !== breakValue) {
    issues.add(rowIdentity, {
      severity: 'blocker',
      code: 'invalid-schedule',
      path: 'workingTime[1]',
      message: 'Legacy break hours do not fit the target',
    })
  }
  return {
    label,
    workingHours,
    // Legacy admin deliberately persisted an empty second scalar-list value.
    breakHours: breakValue === '' ? null : breakValue,
  }
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u
const slugPattern = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u

export const buildEnterprisesRegistryPlan = (
  source: EnterprisesRegistrySourceExport,
  decisions: EnterprisesRegistryTransformDecisions,
  targetIdFor: TargetIdFor,
): EnterprisesRegistryPlan => {
  const issues = new Issues()
  const records = source.records
  const adapter = selectEnterprisesRegistrySourceAdapter(
    source.manifest.sourceVersion,
  )

  const identityGroups: readonly [string, readonly string[]][] = [
    ['Branch', records.branches.map(({ id }) => id)],
    ['BranchTranslation', records.branchTranslations.map(({ id }) => id)],
    ['OwnType', records.ownershipTypes.map(({ id }) => id)],
    [
      'OwnTypeTranslation',
      records.ownershipTypeTranslations.map(({ id }) => id),
    ],
    ['GeocodingAddress', records.addresses.map(({ id }) => id)],
    ['Enterprise', records.enterprises.map(({ id }) => id)],
    [
      'EnterpriseTranslation',
      records.enterpriseTranslations.map(({ id }) => id),
    ],
    ['Schedule', records.schedules.map(({ id }) => id)],
    ['Product', records.products.map(({ id }) => id)],
    ['ProductTranslation', records.productTranslations.map(({ id }) => id)],
    ['File', records.files.map(({ id }) => id)],
    ['EnterpriseAttachment', records.attachments.map(({ id }) => id)],
    ['GalleryItem', records.galleryItems.map(({ id }) => id)],
    ['GalleryItemTranslation', records.galleryTranslations.map(({ id }) => id)],
    ['DocumentsDocument', records.documentMirrors.map(({ id }) => id)],
  ]
  for (const [entityType, ids] of identityGroups) {
    duplicateIdentityIssues(entityType, ids, issues)
  }

  const branchTranslations = new Map<
    string,
    typeof records.branchTranslations
  >()
  for (const translation of records.branchTranslations) {
    const values = branchTranslations.get(translation.ownerId) ?? []
    branchTranslations.set(translation.ownerId, [...values, translation])
  }
  const ownershipTranslations = new Map<
    string,
    typeof records.ownershipTypeTranslations
  >()
  for (const translation of records.ownershipTypeTranslations) {
    const values = ownershipTranslations.get(translation.ownerId) ?? []
    ownershipTranslations.set(translation.ownerId, [...values, translation])
  }
  const enterpriseTranslations = new Map<
    string,
    typeof records.enterpriseTranslations
  >()
  for (const translation of records.enterpriseTranslations) {
    const values = enterpriseTranslations.get(translation.enterpriseId) ?? []
    enterpriseTranslations.set(translation.enterpriseId, [
      ...values,
      translation,
    ])
  }
  const productTranslations = new Map<
    string,
    typeof records.productTranslations
  >()
  for (const translation of records.productTranslations) {
    const values = productTranslations.get(translation.productId) ?? []
    productTranslations.set(translation.productId, [...values, translation])
  }
  const galleryTranslations = new Map<
    string,
    typeof records.galleryTranslations
  >()
  for (const translation of records.galleryTranslations) {
    const values = galleryTranslations.get(translation.galleryItemId) ?? []
    galleryTranslations.set(translation.galleryItemId, [...values, translation])
  }

  const targetRecords: EnterprisesRegistryPlanRecord[] = []
  const branchIds = new Map<string, string>()
  const branchTitles: { id: string; value: string | null }[] = []
  const orderedBranches = [...records.branches].sort(
    (left, right) =>
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
  )
  orderedBranches.forEach((branchRecord, sortOrder) => {
    const rowIdentity = identity('Branch', branchRecord.id)
    timestampOrder(
      branchRecord.createdAt,
      branchRecord.updatedAt,
      rowIdentity,
      issues,
    )
    const translated = ukrainianTranslation(
      branchTranslations.get(branchRecord.id) ?? [],
      rowIdentity,
      issues,
    )
    const title = requiredTargetText(
      translated?.title ?? null,
      200,
      rowIdentity,
      'title',
      issues,
    )
    if (branchRecord.display === null) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'display',
        message: 'Branch display state is null and cannot be inferred',
      })
    }
    const color = nullableTargetText(
      branchRecord.color,
      7,
      rowIdentity,
      'color',
      issues,
    )
    if (color !== null && !/^#[0-9a-f]{6}$/iu.test(color)) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'color',
        message: 'Branch color is not an exact six-digit hexadecimal value',
      })
    }
    const targetId = targetIdFor(
      targetIdentity('enterprise-sector', branchRecord.id),
    )
    branchIds.set(branchRecord.id, targetId)
    branchTitles.push({ id: branchRecord.id, value: title })
    targetRecords.push(
      record(targetIdentity('enterprise-sector', branchRecord.id), {
        kind: 'sector',
        title,
        color,
        isActive: branchRecord.display === 'ACTIVE',
        sortOrder,
        createdAt: canonicalTimestamp(branchRecord.createdAt),
        updatedAt: canonicalTimestamp(branchRecord.updatedAt),
      }),
    )
  })

  const ownershipIds = new Map<string, string>()
  const ownershipTitles: { id: string; value: string | null }[] = []
  const orderedOwnership = [...records.ownershipTypes].sort(
    (left, right) =>
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
  )
  orderedOwnership.forEach((ownershipRecord, sortOrder) => {
    const rowIdentity = identity('OwnType', ownershipRecord.id)
    timestampOrder(
      ownershipRecord.createdAt,
      ownershipRecord.updatedAt,
      rowIdentity,
      issues,
    )
    const translated = ukrainianTranslation(
      ownershipTranslations.get(ownershipRecord.id) ?? [],
      rowIdentity,
      issues,
    )
    const title = requiredTargetText(
      translated?.title ?? null,
      200,
      rowIdentity,
      'title',
      issues,
    )
    if (ownershipRecord.display === null) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'display',
        message: 'OwnType display state is null and cannot be inferred',
      })
    }
    const targetId = targetIdFor(
      targetIdentity('enterprise-ownership-type', ownershipRecord.id),
    )
    ownershipIds.set(ownershipRecord.id, targetId)
    ownershipTitles.push({ id: ownershipRecord.id, value: title })
    targetRecords.push(
      record(targetIdentity('enterprise-ownership-type', ownershipRecord.id), {
        kind: 'ownership-type',
        title,
        isActive: ownershipRecord.display === 'ACTIVE',
        sortOrder,
        createdAt: canonicalTimestamp(ownershipRecord.createdAt),
        updatedAt: canonicalTimestamp(ownershipRecord.updatedAt),
      }),
    )
  })
  duplicateValueIssues([...branchTitles, ...ownershipTitles], 'title', issues)

  const territorialMappings = new Map(
    decisions.territorialUnitMappings.map((mapping) => [
      mapping.legacyId,
      mapping.targetId,
    ]),
  )
  const documentMappings = new Map(
    decisions.documentMappings.map((mapping) => [
      mapping.legacyId,
      mapping.targetId,
    ]),
  )
  const references: EnterprisesRegistryReferenceRequirement[] = []
  const referencedTerritorialIds = new Set<string>()
  const referencedDocumentIds = new Set<string>()
  const addresses = new Map(records.addresses.map((value) => [value.id, value]))
  const enterpriseIds = new Map(
    records.enterprises.map(({ id }) => [
      id,
      targetIdFor(targetIdentity('enterprise', id)),
    ]),
  )
  const enterpriseSlugs: { id: string; value: string | null }[] = []

  for (const enterpriseRecord of records.enterprises) {
    const rowIdentity = identity('Enterprise', enterpriseRecord.id)
    timestampOrder(
      enterpriseRecord.createdAt,
      enterpriseRecord.updatedAt,
      rowIdentity,
      issues,
    )
    const translated = ukrainianTranslation(
      enterpriseTranslations.get(enterpriseRecord.id) ?? [],
      rowIdentity,
      issues,
    )
    const slug = requiredTargetText(
      enterpriseRecord.slug,
      120,
      rowIdentity,
      'slug',
      issues,
    )
    if (!slugPattern.test(slug)) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'slug',
        message: 'Enterprise slug does not fit the target route contract',
      })
    }
    enterpriseSlugs.push({ id: enterpriseRecord.id, value: slug })
    const title = requiredTargetText(
      translated?.title ?? null,
      300,
      rowIdentity,
      'title',
      issues,
    )
    const managerName = nullableTargetText(
      translated?.manager ?? null,
      300,
      rowIdentity,
      'managerName',
      issues,
    )
    const descriptionSource = translated?.description ?? null
    const description =
      descriptionSource === ''
        ? null
        : nullableTargetText(
            descriptionSource,
            100_000,
            rowIdentity,
            'description',
            issues,
          )
    const sectorId =
      enterpriseRecord.branchId === null
        ? undefined
        : branchIds.get(enterpriseRecord.branchId)
    if (!sectorId) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'branchId',
        message: 'Enterprise branch is missing or unresolved',
      })
    }
    const ownershipTypeId =
      enterpriseRecord.ownTypeId === null
        ? undefined
        : ownershipIds.get(enterpriseRecord.ownTypeId)
    if (!ownershipTypeId) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'ownTypeId',
        message:
          'Enterprise municipality-defined ownership type is missing or unresolved',
      })
    }
    const addressRecord =
      enterpriseRecord.addressId === null
        ? undefined
        : addresses.get(enterpriseRecord.addressId)
    if (!addressRecord) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'addressId',
        message: 'Enterprise address is missing or unresolved',
      })
    }
    const territorialUnitId = territorialMappings.get(enterpriseRecord.cityId)
    if (!territorialUnitId) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'unresolved-territorial-unit',
        path: 'cityId',
        message: 'Legacy Core territorial-unit ID has no reviewed mapping',
      })
    } else if (!referencedTerritorialIds.has(territorialUnitId)) {
      referencedTerritorialIds.add(territorialUnitId)
      references.push({
        kind: 'territorial-unit',
        legacyId: enterpriseRecord.cityId,
        targetId: territorialUnitId,
      })
    }
    if (
      enterpriseRecord.status === null ||
      enterpriseRecord.propertyType === null
    ) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: enterpriseRecord.status === null ? 'status' : 'propertyType',
        message:
          'Enterprise lifecycle and fixed property classification must be explicit',
      })
    }
    if (
      enterpriseRecord.employees !== null &&
      (enterpriseRecord.employees < 0 ||
        enterpriseRecord.employees > 10_000_000)
    ) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'employees',
        message: 'Enterprise employee count is outside the target range',
      })
    }
    if (
      enterpriseRecord.edrpou !== null &&
      !/^\d{8}$/u.test(enterpriseRecord.edrpou)
    ) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'edrpou',
        message: 'Enterprise EDRPOU must be exactly eight digits',
      })
    }
    const phones = enterpriseRecord.phones
    const emails = enterpriseRecord.emails
    if (
      phones.length > 20 ||
      phones.some(
        (value) =>
          value.length === 0 || value.length > 40 || value.trim() !== value,
      )
    ) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'phones',
        message: 'Enterprise phone list does not fit the target contract',
      })
    }
    if (
      emails.length > 20 ||
      emails.some(
        (value) =>
          value.length === 0 ||
          value.length > 254 ||
          value.trim() !== value ||
          !emailPattern.test(value),
      )
    ) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'emails',
        message: 'Enterprise email list does not fit the target contract',
      })
    }
    const website = nullableTargetText(
      enterpriseRecord.site,
      2_048,
      rowIdentity,
      'website',
      issues,
    )
    if (website !== null) {
      try {
        new URL(website)
      } catch {
        issues.add(rowIdentity, {
          severity: 'blocker',
          code: 'invalid-target-value',
          path: 'website',
          message: 'Enterprise website is not an absolute URL',
        })
      }
    }
    const latitude = Number(addressRecord?.latitude ?? Number.NaN)
    const longitude = Number(addressRecord?.longitude ?? Number.NaN)
    if (
      !Number.isFinite(latitude) ||
      latitude < -90 ||
      latitude > 90 ||
      !Number.isFinite(longitude) ||
      longitude < -180 ||
      longitude > 180
    ) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'address.coordinates',
        message: 'Enterprise coordinates are missing or outside valid ranges',
      })
    }
    const statusValue =
      enterpriseRecord.status === 'ACTIVE' ? 'active' : 'inactive'
    const propertyType = enterpriseRecord.propertyType?.toLowerCase() as
      | 'communal'
      | 'municipal'
      | 'private'
      | 'cooperative'
      | undefined
    targetRecords.push(
      record(targetIdentity('enterprise', enterpriseRecord.id), {
        kind: 'enterprise',
        slug,
        status: statusValue,
        sectorId: sectorId ?? '00000000-0000-0000-0000-000000000000',
        ownershipTypeId:
          ownershipTypeId ?? '00000000-0000-0000-0000-000000000000',
        propertyType: propertyType ?? 'communal',
        edrpou: enterpriseRecord.edrpou,
        employeeCount: enterpriseRecord.employees,
        title,
        managerName,
        description,
        phones,
        emails,
        website,
        territorialUnitId:
          territorialUnitId ?? '00000000-0000-0000-0000-000000000000',
        addressLocality: requiredTargetText(
          addressRecord?.city ?? null,
          200,
          rowIdentity,
          'address.city',
          issues,
        ),
        addressStreet: requiredTargetText(
          addressRecord?.street ?? null,
          300,
          rowIdentity,
          'address.street',
          issues,
        ),
        addressBuilding: requiredTargetText(
          addressRecord?.building ?? null,
          80,
          rowIdentity,
          'address.building',
          issues,
        ),
        addressPostcode: nullableTargetText(
          addressRecord?.postcode ?? null,
          20,
          rowIdentity,
          'address.postcode',
          issues,
        ),
        latitude,
        longitude,
        createdAt: canonicalTimestamp(enterpriseRecord.createdAt),
        updatedAt: canonicalTimestamp(enterpriseRecord.updatedAt),
        publishedAt:
          statusValue === 'active'
            ? canonicalTimestamp(enterpriseRecord.createdAt)
            : null,
        archivedAt: null,
      }),
    )
  }
  duplicateValueIssues(enterpriseSlugs, 'slug', issues)

  const orderedSchedules = [...records.schedules].sort(
    (left, right) =>
      (left.enterpriseId ?? '').localeCompare(right.enterpriseId ?? '') ||
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
  )
  const schedulePosition = new Map<string, number>()
  for (const scheduleRecord of orderedSchedules) {
    const rowIdentity = identity('Schedule', scheduleRecord.id)
    timestampOrder(
      scheduleRecord.createdAt,
      scheduleRecord.updatedAt,
      rowIdentity,
      issues,
    )
    const enterpriseId =
      scheduleRecord.enterpriseId === null
        ? undefined
        : enterpriseIds.get(scheduleRecord.enterpriseId)
    if (!enterpriseId) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'enterpriseId',
        message: 'Schedule does not belong to a known enterprise',
      })
    }
    const normalized = normalizeSchedule(scheduleRecord, rowIdentity, issues)
    const ownerKey = scheduleRecord.enterpriseId ?? ''
    const sortOrder = schedulePosition.get(ownerKey) ?? 0
    schedulePosition.set(ownerKey, sortOrder + 1)
    targetRecords.push(
      record(targetIdentity('enterprise-schedule-entry', scheduleRecord.id), {
        kind: 'schedule-entry',
        enterpriseId: enterpriseId ?? '00000000-0000-0000-0000-000000000000',
        ...normalized,
        sortOrder,
      }),
    )
  }

  const orderedProducts = [...records.products].sort(
    (left, right) =>
      (left.enterpriseId ?? '').localeCompare(right.enterpriseId ?? '') ||
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
  )
  const offeringPosition = new Map<string, number>()
  for (const productRecord of orderedProducts) {
    const rowIdentity = identity('Product', productRecord.id)
    timestampOrder(
      productRecord.createdAt,
      productRecord.updatedAt,
      rowIdentity,
      issues,
    )
    const translated = ukrainianTranslation(
      productTranslations.get(productRecord.id) ?? [],
      rowIdentity,
      issues,
    )
    const enterpriseId =
      productRecord.enterpriseId === null
        ? undefined
        : enterpriseIds.get(productRecord.enterpriseId)
    if (!enterpriseId) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'enterpriseId',
        message: 'Product does not belong to a known enterprise',
      })
    }
    if (productRecord.type === null || productRecord.status === null) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: productRecord.type === null ? 'type' : 'status',
        message: 'Product type and status must be explicit',
      })
    }
    const ownerKey = productRecord.enterpriseId ?? ''
    const sortOrder = offeringPosition.get(ownerKey) ?? 0
    offeringPosition.set(ownerKey, sortOrder + 1)
    const rawDescription = translated?.description ?? null
    targetRecords.push(
      record(targetIdentity('enterprise-offering', productRecord.id), {
        kind: 'offering',
        enterpriseId: enterpriseId ?? '00000000-0000-0000-0000-000000000000',
        offeringKind: productRecord.type === 'SERVICE' ? 'service' : 'product',
        status: productRecord.status === 'ACTIVE' ? 'active' : 'inactive',
        title: requiredTargetText(
          translated?.title ?? null,
          300,
          rowIdentity,
          'title',
          issues,
        ),
        description:
          rawDescription === ''
            ? null
            : nullableTargetText(
                rawDescription,
                20_000,
                rowIdentity,
                'description',
                issues,
              ),
        sortOrder,
        createdAt: canonicalTimestamp(productRecord.createdAt),
        updatedAt: canonicalTimestamp(productRecord.updatedAt),
      }),
    )
  }

  const files = new Map(records.files.map((value) => [value.id, value]))
  const fileUsage = new Map<
    string,
    {
      readonly relationLegacyId: string
      readonly enterpriseLegacyId: string
      readonly role: 'main-image' | 'gallery' | 'attachment'
      readonly caption: string | null
      readonly createdAt: string
      readonly updatedAt: string
    }[]
  >()
  const addUsage = (
    fileId: string,
    value: typeof fileUsage extends Map<string, (infer Item)[]> ? Item : never,
  ): void => {
    fileUsage.set(fileId, [...(fileUsage.get(fileId) ?? []), value])
  }
  for (const enterpriseRecord of records.enterprises) {
    if (enterpriseRecord.photoFileId !== null) {
      addUsage(enterpriseRecord.photoFileId, {
        relationLegacyId: `photo:${enterpriseRecord.id}`,
        enterpriseLegacyId: enterpriseRecord.id,
        role: 'main-image',
        caption: null,
        createdAt: enterpriseRecord.createdAt,
        updatedAt: enterpriseRecord.updatedAt,
      })
    }
  }
  for (const attachmentRecord of records.attachments) {
    if (
      attachmentRecord.fileId === null ||
      attachmentRecord.enterpriseId === null
    ) {
      issues.add(identity('EnterpriseAttachment', attachmentRecord.id), {
        severity: 'blocker',
        code: 'invalid-relation',
        path: attachmentRecord.fileId === null ? 'fileId' : 'enterpriseId',
        message: 'Enterprise attachment relation is incomplete',
      })
      continue
    }
    addUsage(attachmentRecord.fileId, {
      relationLegacyId: attachmentRecord.id,
      enterpriseLegacyId: attachmentRecord.enterpriseId,
      role: 'attachment',
      caption: null,
      createdAt: attachmentRecord.createdAt,
      updatedAt: attachmentRecord.updatedAt,
    })
  }
  for (const galleryRecord of records.galleryItems) {
    const rowIdentity = identity('GalleryItem', galleryRecord.id)
    const translated = ukrainianTranslation(
      galleryTranslations.get(galleryRecord.id) ?? [],
      rowIdentity,
      issues,
    )
    if (galleryRecord.fileId === null || galleryRecord.enterpriseId === null) {
      issues.add(rowIdentity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: galleryRecord.fileId === null ? 'fileId' : 'enterpriseId',
        message: 'Gallery item relation is incomplete',
      })
      continue
    }
    addUsage(galleryRecord.fileId, {
      relationLegacyId: galleryRecord.id,
      enterpriseLegacyId: galleryRecord.enterpriseId,
      role: 'gallery',
      caption:
        translated?.description === ''
          ? null
          : (translated?.description ?? null),
      createdAt: galleryRecord.createdAt,
      updatedAt: galleryRecord.updatedAt,
    })
  }

  const objects: EnterprisesRegistryPlannedObject[] = []
  const assetPositions = new Map<string, number>()
  for (const [fileId, usages] of [...fileUsage.entries()].sort(
    ([left], [right]) => left.localeCompare(right),
  )) {
    const fileRecord = files.get(fileId)
    if (!fileRecord) {
      for (const usage of usages) {
        issues.add(identity('File', fileId), {
          severity: 'blocker',
          code: 'invalid-relation',
          path: usage.role,
          message: 'File relation points to a missing File row',
        })
      }
      continue
    }
    timestampOrder(
      fileRecord.createdAt,
      fileRecord.updatedAt,
      identity('File', fileId),
      issues,
    )
    const evidence = fileRecord.sourceObject
    if (!evidence) {
      issues.add(identity('File', fileId), {
        severity: 'blocker',
        code: 'missing-object-evidence',
        path: 'sourceObject',
        message: 'Referenced File has no immutable object-byte evidence',
      })
      continue
    }
    if (
      evidence.mediaType.toLowerCase() !== fileRecord.mimetype.toLowerCase() ||
      (fileRecord.legacySize !== null &&
        fileRecord.legacySize !== evidence.byteSize)
    ) {
      issues.add(identity('File', fileId), {
        severity: 'blocker',
        code: 'invalid-object-evidence',
        path: 'sourceObject',
        message:
          'File metadata disagrees with sniffed immutable object evidence',
      })
    }
    if (
      usages.some(({ role }) => role === 'main-image' || role === 'gallery') &&
      (!evidence.imageVerified || !evidence.mediaType.startsWith('image/'))
    ) {
      issues.add(identity('File', fileId), {
        severity: 'blocker',
        code: 'invalid-object-evidence',
        path: 'sourceObject.imageVerified',
        message: 'Image relation does not point to verified image bytes',
      })
    }
    const objectId = targetIdFor(
      targetIdentity('enterprise-stored-object', fileId),
    )
    const objectKey = `originals/${source.manifest.municipalityId}/enterprises-registry/${objectId}${targetExtension(fileRecord.filename, identity('File', fileId), issues)}`
    targetRecords.push(
      record(targetIdentity('enterprise-stored-object', fileId), {
        kind: 'stored-object',
        municipalityId: source.manifest.municipalityId,
        ownerFeature: 'enterprises-registry',
        objectKey,
        originalName: fileRecord.filename,
        mediaType: evidence.mediaType,
        sizeBytes: evidence.byteSize,
        sha256: evidence.sha256,
        state: 'ready',
        createdAt: canonicalTimestamp(fileRecord.createdAt),
        readyAt: canonicalTimestamp(fileRecord.updatedAt),
      }),
    )
    objects.push({
      source: {
        legacyFileId: fileId,
        storageArea: evidence.storageArea,
        objectKey: evidence.objectKey,
        byteSize: evidence.byteSize,
        sha256: evidence.sha256,
      },
      target: {
        municipalityId: source.manifest.municipalityId,
        objectId,
        objectKey,
        mediaType: evidence.mediaType,
      },
    })
    for (const usage of usages.sort((left, right) =>
      left.relationLegacyId.localeCompare(right.relationLegacyId),
    )) {
      const enterpriseId = enterpriseIds.get(usage.enterpriseLegacyId)
      if (!enterpriseId) {
        issues.add(identity('AssetRelation', usage.relationLegacyId), {
          severity: 'blocker',
          code: 'orphan-source-row',
          path: 'enterpriseId',
          message: 'Asset relation points to a missing enterprise',
        })
      }
      const positionKey = `${usage.enterpriseLegacyId}:${usage.role}`
      const sortOrder = assetPositions.get(positionKey) ?? 0
      assetPositions.set(positionKey, sortOrder + 1)
      targetRecords.push(
        record(
          targetIdentity('enterprise-asset-link', usage.relationLegacyId),
          {
            kind: 'asset-link',
            enterpriseId:
              enterpriseId ?? '00000000-0000-0000-0000-000000000000',
            objectId,
            role: usage.role,
            caption: nullableTargetText(
              usage.caption,
              20_000,
              identity('AssetRelation', usage.relationLegacyId),
              'caption',
              issues,
            ),
            sortOrder,
            createdAt: canonicalTimestamp(usage.createdAt),
            updatedAt: canonicalTimestamp(usage.updatedAt),
          },
        ),
      )
    }
  }
  for (const fileRecord of records.files) {
    if (!fileUsage.has(fileRecord.id)) {
      issues.add(identity('File', fileRecord.id), {
        severity: 'warning',
        code: 'orphan-source-row',
        path: 'id',
        message:
          'Unreferenced legacy File remains in immutable source evidence only',
      })
    }
  }

  const mirrors = new Map(
    records.documentMirrors.map((value) => [value.id, value]),
  )
  const edgesByEnterprise = new Map<string, string[]>()
  for (const edge of records.documentEdges) {
    const mirror = mirrors.get(edge.documentMirrorId)
    if (!mirror || !enterpriseIds.has(edge.enterpriseId)) {
      issues.add(
        identity(
          'DocumentsDocumentEdge',
          `${edge.enterpriseId}:${edge.documentMirrorId}`,
        ),
        {
          severity: 'blocker',
          code: 'invalid-relation',
          path: !mirror ? 'documentMirrorId' : 'enterpriseId',
          message: 'Enterprise document edge is dangling',
        },
      )
      continue
    }
    edgesByEnterprise.set(edge.enterpriseId, [
      ...(edgesByEnterprise.get(edge.enterpriseId) ?? []),
      mirror.documentId,
    ])
  }
  for (const enterpriseRecord of records.enterprises) {
    const edgeIds = edgesByEnterprise.get(enterpriseRecord.id) ?? []
    const tempIds = enterpriseRecord.documentTempIds
    if (
      new Set(edgeIds).size !== edgeIds.length ||
      new Set(tempIds).size !== tempIds.length ||
      checksumJson([...edgeIds].sort() as unknown as JsonValue) !==
        checksumJson([...tempIds].sort() as unknown as JsonValue)
    ) {
      issues.add(identity('Enterprise', enterpriseRecord.id), {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'documents',
        message:
          'Documents mirror relation and ordered documents_temp list disagree',
      })
    }
    tempIds.forEach((legacyDocumentId, sortOrder) => {
      const targetDocumentId = documentMappings.get(legacyDocumentId)
      if (!targetDocumentId) {
        issues.add(identity('Enterprise', enterpriseRecord.id), {
          severity: 'blocker',
          code: 'unresolved-document-reference',
          path: `documentTempIds[${sortOrder}]`,
          message: 'Legacy Documents ID has no reviewed target mapping',
        })
        return
      }
      if (!referencedDocumentIds.has(targetDocumentId)) {
        referencedDocumentIds.add(targetDocumentId)
        references.push({
          kind: 'document',
          legacyId: legacyDocumentId,
          targetId: targetDocumentId,
        })
      }
      targetRecords.push(
        record(
          targetIdentity(
            'enterprise-document-link',
            `${enterpriseRecord.id}:${legacyDocumentId}`,
          ),
          {
            kind: 'document-link',
            enterpriseId:
              enterpriseIds.get(enterpriseRecord.id) ??
              '00000000-0000-0000-0000-000000000000',
            documentId: targetDocumentId,
            sortOrder,
            createdAt: canonicalTimestamp(enterpriseRecord.updatedAt),
          },
        ),
      )
    })
  }

  const counts = {
    sector: 0,
    'ownership-type': 0,
    'stored-object': 0,
    enterprise: 0,
    'schedule-entry': 0,
    offering: 0,
    'asset-link': 0,
    'document-link': 0,
  } satisfies Record<EnterprisesRegistryMigrationValue['kind'], number>
  for (const targetRecord of targetRecords) counts[targetRecord.value.kind] += 1

  const sortedIssues = issues.values.sort(
    (left, right) =>
      left.entityType.localeCompare(right.entityType) ||
      left.legacyId.localeCompare(right.legacyId) ||
      left.path.localeCompare(right.path) ||
      left.code.localeCompare(right.code),
  )
  const featureEnabled = source.manifest.featureAssignment === 'active'
  return {
    sourceVersion: adapter.version,
    sourceCommit: adapter.sourceCommit,
    sourceAdapter: adapter.adapter,
    coreAssignment: {
      assignmentId: source.manifest.coreAssignment.assignmentId,
      applicationVersionId: 1197,
      status: source.manifest.coreAssignment.status as 'active' | 'inactive',
    },
    featureEnabled,
    records: targetRecords,
    objects,
    references,
    issues: sortedIssues,
    counts,
    sourceCounts: source.manifest.sourceCounts,
    publicRoutes: featureEnabled
      ? records.enterprises
          .filter(
            ({ status: sourceStatus, slug }) =>
              sourceStatus === 'ACTIVE' && slug !== null,
          )
          .map(({ slug }) => `/enterprises-registry/${slug}`)
          .sort()
      : [],
    sourceInventoryChecksum: checksumJson({
      sourceCounts: source.manifest.sourceCounts,
      recordsChecksum: source.manifest.recordsChecksum,
      objectsChecksum: source.manifest.objectsChecksum,
      records: targetRecords,
      objects,
      references,
      issues: sortedIssues,
    } as unknown as JsonValue),
  }
}
