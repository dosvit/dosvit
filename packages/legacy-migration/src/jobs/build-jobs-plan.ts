import { createHash } from 'node:crypto'
import { extname } from 'node:path'

import {
  jobAddressSchema,
  jobApplicantSnapshotSchema,
  jobSettingsWriteSchema,
} from '@dosvit/contracts/jobs'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type { VerifiedJobsTransformDecisions } from './jobs-decisions'
import { JobsImportError } from './jobs-error'
import type {
  JobsMigrationValue,
  JobsPlan,
  JobsPlannedObject,
  JobsPlanRecord,
  JobsReferenceRequirement,
} from './jobs-model'
import {
  exactOptionalText,
  exactRequiredText,
  JobsIssues,
  oneRelatedId,
  safeIssueSort,
  sameJson,
  sourceIdentity,
  sourceMap,
  targetIdentity,
  uniqueDecisionMap,
  validateRelationEndpoints,
  validateTimestampOrder,
} from './jobs-plan-support'
import { convertJobsRichText } from './jobs-rich-text'
import type { VerifiedJobsSourceExport } from './jobs-source'
import { selectJobsSourceAdapter } from './jobs-version'

type TargetIdFor = (identity: LegacyRecordIdentity) => string
type SourceRecords = VerifiedJobsSourceExport['source']['records']
type SourceVacancy = SourceRecords['vacancies'][number]
type SourceResume = SourceRecords['resumes'][number]

const sha256 = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

const targetRichTextByteLimit = 1_000_000
const utf8ByteLength = (value: string): number =>
  new TextEncoder().encode(value).byteLength

const vacancyState = {
  ACTIVE: 'published',
  ARCHIVE: 'archived',
  INACTIVE: 'draft',
} as const

const employmentType = {
  FULL_EMPLOYMENT: 'full-time',
  UNDEREMPLOYMENT: 'part-time',
  INTERNSHIP_PRACTICE: 'internship',
  REMOTE_WORK: 'remote',
  PROJECT_WORK: 'project',
} as const

const applicationStatus = {
  NEW: 'new',
  IN_WORK: 'in-work',
  REJECTED: 'rejected',
  PARTICIPATION: 'participation',
  WINNER: 'winner',
} as const

const addressMode = {
  ADDRESS_REGISTRATION: 'registration',
  ADDRESS_LIVING: 'living',
  ANY: 'either',
  BOTH: 'both',
  NONE: 'none',
} as const

const ids = (values: ReadonlyMap<string, unknown>): ReadonlySet<string> =>
  new Set(values.keys())

const increment = (counts: Map<string, number>, key: string): void => {
  counts.set(key, (counts.get(key) ?? 0) + 1)
}

const sortedMap = (
  counts: ReadonlyMap<string, number>,
): Record<string, number> =>
  Object.fromEntries(
    [...counts].sort(([left], [right]) => left.localeCompare(right)),
  )

const sourceIdsAndRelations = (records: SourceRecords, issues: JobsIssues) => {
  const categories = sourceMap(
    records.categories,
    ({ id }) => id,
    'category',
    issues,
  )
  const translations = sourceMap(
    records.categoryTranslations,
    ({ id }) => id,
    'category-translation',
    issues,
  )
  const vacancies = sourceMap(
    records.vacancies,
    ({ id }) => id,
    'vacancy',
    issues,
  )
  const addresses = sourceMap(
    records.addresses,
    ({ id }) => id,
    'geocoding-address',
    issues,
  )
  const resumes = sourceMap(records.resumes, ({ id }) => id, 'resume', issues)
  const users = sourceMap(
    records.users,
    ({ entityId }) => entityId,
    'users-user',
    issues,
  )
  sourceMap(
    records.users,
    ({ externalId }) => externalId,
    'users-user-external-id',
    issues,
  )
  const settings = sourceMap(
    records.settings,
    ({ id }) => id,
    'settings',
    issues,
  )
  const restrictions = sourceMap(
    records.restrictions,
    ({ id }) => id,
    'jobs-restrictions',
    issues,
  )
  const addressRequirements = sourceMap(
    records.addressRequirements,
    ({ id }) => id,
    'jobs-address-requirements',
    issues,
  )
  const userDataRestrictions = sourceMap(
    records.userDataRestrictions,
    ({ id }) => id,
    'jobs-user-data-restrictions',
    issues,
  )
  const territorialUnits = sourceMap(
    records.territorialUnits,
    ({ entityId }) => entityId,
    'municipality-territorial-unit',
    issues,
  )
  sourceMap(
    records.territorialUnits,
    ({ externalId }) => externalId,
    'municipality-territorial-unit-external-id',
    issues,
  )
  const attachments = sourceMap(
    records.attachments,
    ({ id }) => id,
    'attachment',
    issues,
  )
  const files = sourceMap(records.files, ({ id }) => id, 'file', issues)

  const validations = [
    {
      relationName: 'category-translation-relation',
      edges: records.relations.categoryTranslations,
      aIds: ids(categories),
      bIds: ids(translations),
    },
    {
      relationName: 'vacancy-category-relation',
      edges: records.relations.vacancyCategories,
      aIds: ids(categories),
      bIds: ids(vacancies),
    },
    {
      relationName: 'attachment-file-relation',
      edges: records.relations.attachmentFiles,
      aIds: ids(attachments),
      bIds: ids(files),
    },
    {
      relationName: 'resume-user-relation',
      edges: records.relations.resumeUsers,
      aIds: ids(resumes),
      bIds: ids(users),
    },
    {
      relationName: 'resume-vacancy-relation',
      edges: records.relations.resumeVacancies,
      aIds: ids(resumes),
      bIds: ids(vacancies),
    },
    {
      relationName: 'resume-attachment-relation',
      edges: records.relations.resumeAttachments,
      aIds: ids(attachments),
      bIds: ids(resumes),
    },
    {
      relationName: 'restrictions-settings-relation',
      edges: records.relations.restrictionsSettings,
      aIds: ids(restrictions),
      bIds: ids(settings),
    },
    {
      relationName: 'restrictions-address-relation',
      edges: records.relations.restrictionsAddressRequirements,
      aIds: ids(restrictions),
      bIds: ids(addressRequirements),
    },
    {
      relationName: 'restrictions-user-data-relation',
      edges: records.relations.restrictionsUserData,
      aIds: ids(restrictions),
      bIds: ids(userDataRestrictions),
    },
    {
      relationName: 'vacancy-address-relation',
      edges: records.relations.vacancyAddresses,
      aIds: ids(addresses),
      bIds: ids(vacancies),
    },
    {
      relationName: 'vacancy-result-relation',
      edges: records.relations.vacancyCompetitionResults,
      aIds: ids(attachments),
      bIds: ids(vacancies),
    },
    {
      relationName: 'vacancy-territorial-unit-relation',
      edges: records.relations.vacancyTerritorialUnits,
      aIds: ids(territorialUnits),
      bIds: ids(vacancies),
    },
  ] as const
  for (const validation of validations) {
    validateRelationEndpoints({ ...validation, issues })
  }
  for (const [listName, rows] of Object.entries(records.scalarLists)) {
    const positions = new Set<string>()
    for (const row of rows) {
      if (!vacancies.has(row.vacancyId)) {
        issues.add(sourceIdentity(`vacancy-${listName}`, row.vacancyId), {
          severity: 'blocker',
          code: 'orphan-source-row',
          path: 'vacancyId',
          message: 'Legacy Jobs scalar-list row points to a missing Vacancy',
        })
      }
      const key = `${row.vacancyId}\u001f${row.position}`
      if (positions.has(key)) {
        issues.add(sourceIdentity(`vacancy-${listName}`, key), {
          severity: 'blocker',
          code: 'relation-conflict',
          path: 'position',
          message: 'Legacy Jobs scalar list has a duplicate position',
        })
      }
      positions.add(key)
    }
  }
  for (const [entityType, values] of [
    ['category', records.categories],
    ['category-translation', records.categoryTranslations],
    ['vacancy', records.vacancies],
    ['geocoding-address', records.addresses],
    ['resume', records.resumes],
    ['users-user', records.users],
    ['settings', records.settings],
    ['jobs-restrictions', records.restrictions],
    ['jobs-address-requirements', records.addressRequirements],
    ['jobs-user-data-restrictions', records.userDataRestrictions],
    ['municipality-territorial-unit', records.territorialUnits],
    ['attachment', records.attachments],
    ['file', records.files],
  ] as const) {
    for (const value of values) {
      const legacyId = 'id' in value ? value.id : value.entityId
      validateTimestampOrder(
        value,
        sourceIdentity(entityType, legacyId),
        issues,
      )
    }
  }

  return {
    categories,
    translations,
    vacancies,
    addresses,
    resumes,
    users,
    settings,
    restrictions,
    addressRequirements,
    userDataRestrictions,
    territorialUnits,
    attachments,
    files,
  }
}

const createDecisionIndexes = (decisions: VerifiedJobsTransformDecisions) => ({
  organizations: uniqueDecisionMap(
    decisions.organizationReferences,
    ({ vacancyId, role }) => `${vacancyId}:${role}`,
    'vacancy organization reference',
  ),
  territorial: uniqueDecisionMap(
    decisions.territorialReferences,
    ({ vacancyId }) => vacancyId,
    'vacancy territorial reference',
  ),
  addressLabels: uniqueDecisionMap(
    decisions.competitionAddressLabels,
    ({ addressId }) => addressId,
    'competition address label',
  ),
  applicants: uniqueDecisionMap(
    decisions.applicantMappings,
    ({ resumeId }) => resumeId,
    'applicant mapping',
  ),
  adminSubmitters: uniqueDecisionMap(
    decisions.adminSubmitters,
    ({ resumeId }) => resumeId,
    'admin submitter',
  ),
  representations: uniqueDecisionMap(
    decisions.resumeRepresentations,
    ({ resumeId }) => resumeId,
    'resume representation',
  ),
  archivedVacancies: uniqueDecisionMap(
    decisions.archivedVacancies,
    ({ vacancyId }) => vacancyId,
    'archived Vacancy instant',
  ),
  categoryFallbacks: uniqueDecisionMap(
    decisions.civilServiceCategoryFallbacks,
    ({ vacancyId }) => vacancyId,
    'civil-service category fallback',
  ),
  duplicates: uniqueDecisionMap(
    decisions.duplicateApplications,
    ({ vacancyId, targetActorId }) => `${vacancyId}:${targetActorId}`,
    'duplicate application disposition',
  ),
  richText: uniqueDecisionMap(
    decisions.richTextReplacements,
    ({ entityType, legacyId, field }) => `${entityType}:${legacyId}:${field}`,
    'rich-text replacement',
  ),
})

type DecisionIndexes = ReturnType<typeof createDecisionIndexes>

const validateDecisionConsistency = (
  decisions: VerifiedJobsTransformDecisions,
  issues: JobsIssues,
): void => {
  const organizationTargets = new Map<string, string>()
  for (const decision of decisions.organizationReferences) {
    if (!decision.expectedLegacyId || !decision.expectedLegacyType) continue
    const sourceKey = `${decision.expectedLegacyType}:${decision.expectedLegacyId}`
    const targetKey = `${decision.targetKind}:${decision.targetId}`
    const previous = organizationTargets.get(sourceKey)
    if (previous && previous !== targetKey) {
      issues.add(sourceIdentity('reviewed-decision', sourceKey), {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'organizationReferences',
        message: 'One legacy organization maps to multiple target references',
      })
    }
    organizationTargets.set(sourceKey, targetKey)
  }

  const territorialTargets = new Map<string, string>()
  for (const decision of decisions.territorialReferences) {
    const sourceKey =
      decision.expectedEntityId ??
      decision.expectedExternalId ??
      decision.expectedSettlementTemp
    if (!sourceKey) continue
    const previous = territorialTargets.get(sourceKey)
    if (previous && previous !== decision.targetId) {
      issues.add(sourceIdentity('reviewed-decision', sourceKey), {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'territorialReferences',
        message:
          'One legacy territorial unit maps to multiple target references',
      })
    }
    territorialTargets.set(sourceKey, decision.targetId)
  }

  const actorBySource = new Map<string, string>()
  const sourceByActor = new Map<string, string>()
  for (const decision of decisions.applicantMappings) {
    const sourceKey = decision.expectedUserEntityId
      ? `user:${decision.expectedUserEntityId}`
      : decision.expectedUserTemp
        ? `temp:${decision.expectedUserTemp}`
        : `resume:${decision.resumeId}`
    const previousActor = actorBySource.get(sourceKey)
    const previousSource = sourceByActor.get(decision.targetActorId)
    if (
      (previousActor && previousActor !== decision.targetActorId) ||
      (previousSource && previousSource !== sourceKey)
    ) {
      issues.add(sourceIdentity('reviewed-decision', decision.resumeId), {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'applicantMappings',
        message: 'Applicant identity mapping is not one-to-one',
      })
    }
    actorBySource.set(sourceKey, decision.targetActorId)
    sourceByActor.set(decision.targetActorId, sourceKey)
  }
}

type DecisionUsage = {
  readonly organizations: Set<string>
  readonly territorial: Set<string>
  readonly addressLabels: Set<string>
  readonly applicants: Set<string>
  readonly adminSubmitters: Set<string>
  readonly representations: Set<string>
  readonly archivedVacancies: Set<string>
  readonly categoryFallbacks: Set<string>
  readonly duplicates: Set<string>
  readonly richText: Set<string>
}

const createDecisionUsage = (): DecisionUsage => ({
  organizations: new Set(),
  territorial: new Set(),
  addressLabels: new Set(),
  applicants: new Set(),
  adminSubmitters: new Set(),
  representations: new Set(),
  archivedVacancies: new Set(),
  categoryFallbacks: new Set(),
  duplicates: new Set(),
  richText: new Set(),
})

const richText = (
  indexes: DecisionIndexes,
  usage: DecisionUsage,
  issues: JobsIssues,
  input: {
    readonly html: string | null
    readonly entityType: 'vacancy' | 'resume'
    readonly legacyId: string
    readonly field:
      | 'experience'
      | 'legislationKnowledge'
      | 'resumeText'
      | 'comments'
  },
) => {
  const key = `${input.entityType}:${input.legacyId}:${input.field}`
  const replacement = indexes.richText.get(key)
  if (replacement) usage.richText.add(key)
  const converted = convertJobsRichText({
    ...input,
    ...(replacement ? { replacement } : {}),
    addIssue: (issue) =>
      issues.add(sourceIdentity(input.entityType, input.legacyId), issue),
  })
  if (
    utf8ByteLength(converted.html) > targetRichTextByteLimit ||
    utf8ByteLength(converted.text) > targetRichTextByteLimit
  ) {
    issues.add(sourceIdentity(input.entityType, input.legacyId), {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: input.field,
      message: 'Converted Jobs rich text exceeds the target byte limit',
    })
  }
  return converted
}

const buildSettings = (input: {
  readonly source: VerifiedJobsSourceExport['source']
  readonly decisions: VerifiedJobsTransformDecisions
  readonly maps: ReturnType<typeof sourceIdsAndRelations>
  readonly issues: JobsIssues
}): JobsPlanRecord => {
  const { records, manifest } = input.source
  const choice = input.decisions.settings
  const identity = sourceIdentity(
    'settings',
    choice.sourceSettingsId ?? 'reviewed-defaults',
  )
  let createdAt = manifest.capturedAt
  let updatedAt = manifest.capturedAt
  let mapped: typeof choice.target | null = null

  if (choice.sourceSettingsId === null) {
    if (
      choice.mode !== 'reviewed-defaults' ||
      records.settings.length > 0 ||
      records.restrictions.length > 0 ||
      records.addressRequirements.length > 0 ||
      records.userDataRestrictions.length > 0
    ) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-settings',
        path: 'settings',
        message:
          'Reviewed defaults require a completely absent source Settings graph',
      })
    }
    mapped = choice.target
  } else {
    const sourceSettings = input.maps.settings.get(choice.sourceSettingsId)
    if (!sourceSettings || choice.mode !== 'map-source') {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-settings',
        path: 'sourceSettingsId',
        message: 'Reviewed Settings selection does not resolve to a source row',
      })
    } else {
      createdAt = sourceSettings.createdAt
      updatedAt = sourceSettings.updatedAt
      const restrictionId = oneRelatedId({
        edges: records.relations.restrictionsSettings,
        match: 'b',
        id: sourceSettings.id,
        other: 'a',
        required: true,
        identity,
        path: 'jobsRestrictions',
        issues: input.issues,
      })
      const restriction = restrictionId
        ? input.maps.restrictions.get(restrictionId)
        : undefined
      const addressId = restriction
        ? oneRelatedId({
            edges: records.relations.restrictionsAddressRequirements,
            match: 'a',
            id: restriction.id,
            other: 'b',
            required: true,
            identity,
            path: 'jobsRestrictions.address',
            issues: input.issues,
          })
        : null
      const userDataId = restriction
        ? oneRelatedId({
            edges: records.relations.restrictionsUserData,
            match: 'a',
            id: restriction.id,
            other: 'b',
            required: true,
            identity,
            path: 'jobsRestrictions.userData',
            issues: input.issues,
          })
        : null
      const address = addressId
        ? input.maps.addressRequirements.get(addressId)
        : undefined
      const userData = userDataId
        ? input.maps.userDataRestrictions.get(userDataId)
        : undefined
      if (!restriction || !address || !userData || !address.appliesTo) {
        input.issues.add(identity, {
          severity: 'blocker',
          code: 'invalid-settings',
          path: 'jobsRestrictions',
          message: 'Selected Jobs Settings relation graph is incomplete',
        })
      } else {
        mapped = {
          addressMode: addressMode[address.appliesTo],
          addressFields: {
            latitude: address.lat ?? true,
            longitude: address.lon ?? true,
            postcode: address.postcode ?? true,
            country: address.country ?? true,
            countryCode: address.countryCode ?? true,
            locality: address.city ?? true,
            region: address.state ?? true,
            district: address.district ?? false,
            street: address.street ?? false,
            building: address.building ?? false,
            apartment: address.apartment ?? false,
          },
          requireBirthDate: userData.birth ?? false,
          requirePhone: userData.phone ?? false,
          requireEmail: userData.email ?? false,
        }
      }
    }
  }
  if (!mapped || !sameJson(mapped, choice.target)) {
    input.issues.add(identity, {
      severity: 'blocker',
      code: 'decision-conflict',
      path: 'settings.target',
      message:
        'Reviewed target Settings do not match the selected source graph',
    })
  }
  if (!jobSettingsWriteSchema.safeParse(choice.target).success) {
    input.issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'settings.target',
      message: 'Reviewed Jobs Settings do not fit the target contract',
    })
  }
  for (const setting of records.settings) {
    if (setting.id !== choice.sourceSettingsId) {
      input.issues.add(sourceIdentity('settings', setting.id), {
        severity: 'warning',
        code: 'unselected-settings-graph',
        path: 'id',
        message: 'Source Settings graph is not the reviewed singleton winner',
      })
    }
  }
  return {
    identity: targetIdentity(
      'jobs-settings',
      choice.sourceSettingsId ?? 'reviewed-defaults',
    ),
    value: {
      kind: 'settings',
      ...choice.target,
      revision: 0,
      createdAt,
      updatedAt,
    },
  }
}

const resolveOrganization = (input: {
  readonly vacancy: SourceVacancy
  readonly role: 'owner' | 'contact'
  readonly indexes: DecisionIndexes
  readonly usage: DecisionUsage
  readonly issues: JobsIssues
  readonly references: Map<string, JobsReferenceRequirement>
}): {
  readonly kind: 'community-structure-unit' | 'enterprise'
  readonly id: string
} | null => {
  const legacyId =
    input.role === 'owner' ? input.vacancy.unitId : input.vacancy.contactId
  const legacyType =
    input.role === 'owner' ? input.vacancy.unitType : input.vacancy.contactType
  const key = `${input.vacancy.id}:${input.role}`
  const decision = input.indexes.organizations.get(key)
  const identity = sourceIdentity('vacancy', input.vacancy.id)
  if (input.role === 'contact' && legacyId === null && legacyType === null) {
    if (decision) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'contact',
        message: 'Reviewed contact mapping has no corresponding source value',
      })
    }
    return null
  }
  if (!decision) {
    input.issues.add(identity, {
      severity: 'blocker',
      code: 'missing-decision',
      path: input.role,
      message: 'Vacancy organization requires a reviewed target reference',
    })
    return {
      kind: 'community-structure-unit',
      id: '00000000-0000-4000-8000-000000000000',
    }
  }
  input.usage.organizations.add(key)
  if (
    decision.expectedLegacyId !== legacyId ||
    decision.expectedLegacyType !== legacyType
  ) {
    input.issues.add(identity, {
      severity: 'blocker',
      code: 'decision-conflict',
      path: input.role,
      message: 'Reviewed organization reference does not match source fields',
    })
  }
  const expectedKind =
    legacyType === 'EnterprisesRegistryEnterprise'
      ? 'enterprise'
      : legacyType === 'CcStructureUnit'
        ? 'community-structure-unit'
        : null
  if (legacyType !== null && expectedKind !== decision.targetKind) {
    input.issues.add(identity, {
      severity: 'blocker',
      code: 'unresolved-cross-feature-reference',
      path: input.role,
      message:
        'Vacancy organization discriminator is unsupported or mismatched',
    })
  }
  const reference: JobsReferenceRequirement = {
    kind: decision.targetKind,
    targetId: decision.targetId,
  }
  input.references.set(`${reference.kind}:${reference.targetId}`, reference)
  return { kind: decision.targetKind, id: decision.targetId }
}

const resolveTerritorialUnit = (input: {
  readonly vacancy: SourceVacancy
  readonly source: SourceRecords
  readonly maps: ReturnType<typeof sourceIdsAndRelations>
  readonly indexes: DecisionIndexes
  readonly usage: DecisionUsage
  readonly issues: JobsIssues
  readonly references: Map<string, JobsReferenceRequirement>
}): string | null => {
  const entityId = oneRelatedId({
    edges: input.source.relations.vacancyTerritorialUnits,
    match: 'b',
    id: input.vacancy.id,
    other: 'a',
    required: false,
    identity: sourceIdentity('vacancy', input.vacancy.id),
    path: 'settlement',
    issues: input.issues,
  })
  const decision = input.indexes.territorial.get(input.vacancy.id)
  if (entityId === null && input.vacancy.settlementTemp === null) {
    if (decision) {
      input.issues.add(sourceIdentity('vacancy', input.vacancy.id), {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'settlement',
        message:
          'Reviewed territorial mapping has no corresponding source value',
      })
    }
    return null
  }
  if (!decision) {
    input.issues.add(sourceIdentity('vacancy', input.vacancy.id), {
      severity: 'blocker',
      code: 'missing-decision',
      path: 'settlement',
      message: 'Vacancy territorial unit requires a reviewed target reference',
    })
    return null
  }
  input.usage.territorial.add(input.vacancy.id)
  const unit = entityId ? input.maps.territorialUnits.get(entityId) : undefined
  if (
    decision.expectedEntityId !== entityId ||
    decision.expectedExternalId !== (unit?.externalId ?? null) ||
    decision.expectedSettlementTemp !== input.vacancy.settlementTemp
  ) {
    input.issues.add(sourceIdentity('vacancy', input.vacancy.id), {
      severity: 'blocker',
      code: 'decision-conflict',
      path: 'settlement',
      message: 'Reviewed territorial mapping does not match source evidence',
    })
  }
  const reference: JobsReferenceRequirement = {
    kind: 'territorial-unit',
    targetId: decision.targetId,
  }
  input.references.set(`${reference.kind}:${reference.targetId}`, reference)
  return decision.targetId
}

const resolveAddress = (input: {
  readonly vacancy: SourceVacancy
  readonly source: SourceRecords
  readonly maps: ReturnType<typeof sourceIdsAndRelations>
  readonly indexes: DecisionIndexes
  readonly usage: DecisionUsage
  readonly issues: JobsIssues
  readonly usedAddresses: Set<string>
}) => {
  const addressId = oneRelatedId({
    edges: input.source.relations.vacancyAddresses,
    match: 'b',
    id: input.vacancy.id,
    other: 'a',
    required: false,
    identity: sourceIdentity('vacancy', input.vacancy.id),
    path: 'geoAddress',
    issues: input.issues,
  })
  if (addressId === null) return null
  input.usedAddresses.add(addressId)
  const sourceAddress = input.maps.addresses.get(addressId)
  const label = input.indexes.addressLabels.get(addressId)
  if (!sourceAddress || !label) {
    input.issues.add(sourceIdentity('geocoding-address', addressId), {
      severity: 'blocker',
      code: label ? 'orphan-source-row' : 'missing-decision',
      path: label ? 'id' : 'displayLabel',
      message: label
        ? 'Vacancy address relation points to a missing source row'
        : 'Competition address requires a reviewed display label',
    })
    return null
  }
  input.usage.addressLabels.add(addressId)
  const parsed = jobAddressSchema.safeParse({
    displayLabel: label.displayLabel,
    provider: 'manual',
    providerPlaceId: null,
    country: sourceAddress.country,
    countryCode: sourceAddress.countryCode?.toUpperCase() ?? null,
    region: sourceAddress.state,
    district: sourceAddress.district,
    locality: sourceAddress.city,
    street: sourceAddress.street,
    building: sourceAddress.building,
    apartment: sourceAddress.apartment,
    postcode: sourceAddress.postcode,
    latitude: sourceAddress.lat,
    longitude: sourceAddress.lon,
  })
  if (!parsed.success) {
    input.issues.add(sourceIdentity('geocoding-address', addressId), {
      severity: 'blocker',
      code: 'invalid-address',
      path: 'geoAddress',
      message: 'Legacy competition address does not fit the target contract',
    })
    return null
  }
  return parsed.data
}

const buildCategories = (input: {
  readonly records: SourceRecords
  readonly maps: ReturnType<typeof sourceIdsAndRelations>
  readonly targetIdFor: TargetIdFor
  readonly issues: JobsIssues
  readonly usedTranslations: Set<string>
}): readonly JobsPlanRecord[] => {
  const result: JobsPlanRecord[] = [...input.maps.categories.values()]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((category) => {
      const identity = sourceIdentity('category', category.id)
      const translationIds = input.records.relations.categoryTranslations
        .filter(({ a }) => a === category.id)
        .map(({ b }) => b)
      for (const translationId of translationIds) {
        input.usedTranslations.add(translationId)
      }
      const ukrainian = translationIds
        .map((id) => input.maps.translations.get(id))
        .filter(
          (value): value is SourceRecords['categoryTranslations'][number] =>
            value?.lang === 'uk',
        )
      if (ukrainian.length !== 1) {
        input.issues.add(identity, {
          severity: 'blocker',
          code: 'invalid-ukrainian-translation',
          path: 'translations',
          message:
            'Category requires exactly one related Ukrainian translation',
        })
      }
      const sourceName = ukrainian[0]?.name ?? 'Invalid legacy category'
      const name = exactRequiredText(sourceName, {
        identity,
        path: 'translations.name',
        maximum: 200,
        issues: input.issues,
      })
      if (!/^#[0-9a-f]{6}$/u.test(category.color)) {
        input.issues.add(identity, {
          severity: 'blocker',
          code: 'invalid-category',
          path: 'color',
          message:
            'Legacy Category color does not fit the target color contract',
        })
      }
      return {
        identity: targetIdentity('jobs-category', category.id),
        value: {
          kind: 'category',
          name,
          color: category.color,
          isActive: true,
          revision: 0,
          createdAt: category.createdAt,
          updatedAt: category.updatedAt,
        },
      }
    })
  const names = new Map<string, string>()
  for (const record of result) {
    if (record.value.kind !== 'category') continue
    const key = record.value.name.toLocaleLowerCase('uk-UA')
    const previous = names.get(key)
    if (previous) {
      input.issues.add(sourceIdentity('category', record.identity.legacyId), {
        severity: 'blocker',
        code: 'invalid-category',
        path: 'translations.name',
        message: 'Active target Category name is not unique',
      })
    }
    names.set(key, record.identity.legacyId)
  }
  return result
}

const requirementRecords = (input: {
  readonly vacancy: SourceVacancy
  readonly records: SourceRecords
  readonly targetIdFor: TargetIdFor
  readonly issues: JobsIssues
}): readonly JobsPlanRecord[] => {
  const vacancyId = input.targetIdFor(
    targetIdentity('jobs-vacancy', input.vacancy.id),
  )
  const groups = [
    {
      rows: input.records.scalarLists.additionalRequirements,
      kind: 'additional-requirement',
    },
    {
      rows: input.records.scalarLists.jobResponsibilities,
      kind: 'responsibility',
    },
    {
      rows: input.records.scalarLists.documents,
      kind: 'required-document',
    },
  ] as const
  const result: JobsPlanRecord[] = []
  for (const group of groups) {
    const rows = group.rows
      .filter(
        ({ vacancyId: sourceVacancyId }) =>
          sourceVacancyId === input.vacancy.id,
      )
      .map((row, sourceOrdinal) => ({ ...row, sourceOrdinal }))
      .sort(
        (left, right) =>
          left.position - right.position ||
          left.value.localeCompare(right.value) ||
          left.sourceOrdinal - right.sourceOrdinal,
      )
    if (rows.length > 500) {
      input.issues.add(sourceIdentity('vacancy', input.vacancy.id), {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: group.kind,
        message: 'Legacy Jobs requirement count exceeds the target limit',
      })
    }
    for (const [ordinal, row] of rows.entries()) {
      const identity = sourceIdentity('vacancy', input.vacancy.id)
      if (row.position > 1_000_000) {
        input.issues.add(identity, {
          severity: 'blocker',
          code: 'invalid-target-value',
          path: `${group.kind}.position`,
          message: 'Legacy Jobs requirement position exceeds the target limit',
        })
      }
      const text = exactRequiredText(row.value, {
        identity,
        path: group.kind,
        maximum: 500,
        issues: input.issues,
      })
      result.push({
        identity: targetIdentity(
          'jobs-vacancy-requirement',
          `${input.vacancy.id}:${group.kind}:${row.position}:${ordinal}`,
        ),
        value: {
          kind: 'requirement',
          vacancyId,
          requirementKind: group.kind,
          text,
          position: row.position,
        },
      })
    }
  }
  if (
    result.filter(
      ({ value }) =>
        value.kind === 'requirement' &&
        value.requirementKind === 'responsibility',
    ).length === 0
  ) {
    input.issues.add(sourceIdentity('vacancy', input.vacancy.id), {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'jobResponsibilities',
      message: 'Target Vacancy requires at least one responsibility',
    })
  }
  return result
}

const resolveCivilServiceCategory = (input: {
  readonly vacancy: SourceVacancy
  readonly indexes: DecisionIndexes
  readonly usage: DecisionUsage
  readonly issues: JobsIssues
}): 'a' | 'b' | 'c' | 'other' => {
  if (input.vacancy.jobCategory) {
    if (input.indexes.categoryFallbacks.has(input.vacancy.id)) {
      input.issues.add(sourceIdentity('vacancy', input.vacancy.id), {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'jobCategory',
        message: 'Category fallback exists for a non-null source category',
      })
    }
    return input.vacancy.jobCategory.toLowerCase() as 'a' | 'b' | 'c' | 'other'
  }
  const fallback = input.indexes.categoryFallbacks.get(input.vacancy.id)
  if (!fallback) {
    input.issues.add(sourceIdentity('vacancy', input.vacancy.id), {
      severity: 'blocker',
      code: 'missing-decision',
      path: 'jobCategory',
      message: 'Null civil-service category requires a reviewed fallback',
    })
    return 'other'
  }
  input.usage.categoryFallbacks.add(input.vacancy.id)
  return fallback.target
}

const resolveArchivedAt = (input: {
  readonly vacancy: SourceVacancy
  readonly capturedAt: string
  readonly indexes: DecisionIndexes
  readonly usage: DecisionUsage
  readonly issues: JobsIssues
}): string | null => {
  const decision = input.indexes.archivedVacancies.get(input.vacancy.id)
  if (input.vacancy.status !== 'ARCHIVE') {
    if (decision) {
      input.issues.add(sourceIdentity('vacancy', input.vacancy.id), {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'archivedAt',
        message: 'Archive instant exists for a non-archived Vacancy',
      })
    }
    return null
  }
  if (!decision) {
    input.issues.add(sourceIdentity('vacancy', input.vacancy.id), {
      severity: 'blocker',
      code: 'missing-decision',
      path: 'archivedAt',
      message: 'Archived Vacancy requires a reviewed archive instant',
    })
    return input.vacancy.updatedAt
  }
  input.usage.archivedVacancies.add(input.vacancy.id)
  if (
    Date.parse(decision.archivedAt) < Date.parse(input.vacancy.createdAt) ||
    Date.parse(decision.archivedAt) > Date.parse(input.capturedAt)
  ) {
    input.issues.add(sourceIdentity('vacancy', input.vacancy.id), {
      severity: 'blocker',
      code: 'invalid-timestamp-order',
      path: 'archivedAt',
      message: 'Reviewed archive instant is outside the source lifetime',
    })
  }
  return decision.archivedAt
}

const buildVacancies = (input: {
  readonly source: VerifiedJobsSourceExport['source']
  readonly maps: ReturnType<typeof sourceIdsAndRelations>
  readonly indexes: DecisionIndexes
  readonly usage: DecisionUsage
  readonly targetIdFor: TargetIdFor
  readonly issues: JobsIssues
  readonly references: Map<string, JobsReferenceRequirement>
  readonly usedAddresses: Set<string>
}): readonly JobsPlanRecord[] => {
  const result: JobsPlanRecord[] = []
  for (const vacancy of [...input.maps.vacancies.values()].sort((left, right) =>
    left.id.localeCompare(right.id),
  )) {
    const identity = sourceIdentity('vacancy', vacancy.id)
    const categoryLegacyId = oneRelatedId({
      edges: input.source.records.relations.vacancyCategories,
      match: 'b',
      id: vacancy.id,
      other: 'a',
      required: true,
      identity,
      path: 'category',
      issues: input.issues,
    })
    const categoryId = input.targetIdFor(
      targetIdentity('jobs-category', categoryLegacyId ?? 'missing-category'),
    )
    const owner = resolveOrganization({
      vacancy,
      role: 'owner',
      indexes: input.indexes,
      usage: input.usage,
      issues: input.issues,
      references: input.references,
    })
    const contact = resolveOrganization({
      vacancy,
      role: 'contact',
      indexes: input.indexes,
      usage: input.usage,
      issues: input.issues,
      references: input.references,
    })
    const territorialUnitId = resolveTerritorialUnit({
      vacancy,
      source: input.source.records,
      maps: input.maps,
      indexes: input.indexes,
      usage: input.usage,
      issues: input.issues,
      references: input.references,
    })
    const competitionAddress = resolveAddress({
      vacancy,
      source: input.source.records,
      maps: input.maps,
      indexes: input.indexes,
      usage: input.usage,
      issues: input.issues,
      usedAddresses: input.usedAddresses,
    })
    const experience = richText(input.indexes, input.usage, input.issues, {
      html: vacancy.experience,
      entityType: 'vacancy',
      legacyId: vacancy.id,
      field: 'experience',
    })
    const legislation = richText(input.indexes, input.usage, input.issues, {
      html: vacancy.legislationKnowledge,
      entityType: 'vacancy',
      legacyId: vacancy.id,
      field: 'legislationKnowledge',
    })
    if (
      vacancy.documentsDeadline !== null &&
      vacancy.competitionDateTime !== null &&
      Date.parse(vacancy.competitionDateTime) <
        Date.parse(vacancy.documentsDeadline)
    ) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-timestamp-order',
        path: 'competitionDateTime',
        message: 'Competition starts before the application deadline',
      })
    }
    if (vacancy.salary <= 0) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'salary',
        message: 'Legacy salary is not a positive target amount',
      })
    }
    result.push({
      identity: targetIdentity('jobs-vacancy', vacancy.id),
      value: {
        kind: 'vacancy',
        legacyId: vacancy.id,
        title: exactRequiredText(vacancy.title, {
          identity,
          path: 'title',
          maximum: 300,
          issues: input.issues,
        }),
        state: vacancyState[vacancy.status],
        categoryId,
        owner: owner ?? {
          kind: 'community-structure-unit',
          id: '00000000-0000-4000-8000-000000000000',
        },
        contact,
        territorialUnitId,
        education: exactOptionalText(vacancy.education, {
          identity,
          path: 'education',
          maximum: 300,
          issues: input.issues,
        }),
        experience: experience.document,
        experienceHtml: experience.html,
        experienceText: experience.text,
        languageProficiency: exactOptionalText(vacancy.languageProficiency, {
          identity,
          path: 'languageProficiency',
          maximum: 300,
          issues: input.issues,
        }),
        appointmentType:
          vacancy.expirationType === 'URGENT' ? 'fixed-term' : 'indefinite',
        appointmentNote: exactOptionalText(vacancy.expirationNote, {
          identity,
          path: 'expirationNote',
          maximum: 200,
          issues: input.issues,
        }),
        legislationKnowledge: legislation.document,
        legislationKnowledgeHtml: legislation.html,
        legislationKnowledgeText: legislation.text,
        employmentType: employmentType[vacancy.employmentType],
        civilServiceCategory: resolveCivilServiceCategory({
          vacancy,
          indexes: input.indexes,
          usage: input.usage,
          issues: input.issues,
        }),
        salaryAmount: String(vacancy.salary),
        salaryNote: exactOptionalText(vacancy.salaryNote, {
          identity,
          path: 'salaryNote',
          maximum: 300,
          issues: input.issues,
        }),
        applicationsCloseAt: vacancy.documentsDeadline,
        competitionAt: vacancy.competitionDateTime,
        competitionAddress,
        revision: 0,
        archivedAt: resolveArchivedAt({
          vacancy,
          capturedAt: input.source.manifest.capturedAt,
          indexes: input.indexes,
          usage: input.usage,
          issues: input.issues,
        }),
        createdAt: vacancy.createdAt,
        updatedAt: vacancy.updatedAt,
      },
    })
    result.push(
      ...requirementRecords({
        vacancy,
        records: input.source.records,
        targetIdFor: input.targetIdFor,
        issues: input.issues,
      }),
    )
  }
  return result
}

type PlannedFileLink = {
  readonly objectId: string
  readonly originalName: string
  readonly byteSize: number
}

const createFilePlanner = (input: {
  readonly source: VerifiedJobsSourceExport['source']
  readonly maps: ReturnType<typeof sourceIdsAndRelations>
  readonly targetIdFor: TargetIdFor
  readonly issues: JobsIssues
  readonly records: JobsPlanRecord[]
  readonly objects: JobsPlannedObject[]
  readonly usedAttachments: Set<string>
  readonly usedFiles: Set<string>
}) => {
  const planned = new Map<string, PlannedFileLink>()
  const attachmentOwners = new Map<string, string>()
  const fileOwners = new Map<string, string>()

  return (attachmentId: string, ownerKey: string): PlannedFileLink | null => {
    input.usedAttachments.add(attachmentId)
    const ownerIdentity = sourceIdentity('attachment', attachmentId)
    const previousAttachmentOwner = attachmentOwners.get(attachmentId)
    if (previousAttachmentOwner && previousAttachmentOwner !== ownerKey) {
      input.issues.add(ownerIdentity, {
        severity: 'blocker',
        code: 'invalid-file-relation',
        path: 'owner',
        message: 'Legacy Attachment is connected to multiple Jobs owners',
      })
    }
    attachmentOwners.set(attachmentId, ownerKey)
    const attachment = input.maps.attachments.get(attachmentId)
    if (!attachment) {
      input.issues.add(ownerIdentity, {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'id',
        message: 'Connected Jobs Attachment row is missing',
      })
      return null
    }
    const fileId = oneRelatedId({
      edges: input.source.records.relations.attachmentFiles,
      match: 'a',
      id: attachmentId,
      other: 'b',
      required: true,
      identity: ownerIdentity,
      path: 'file',
      issues: input.issues,
    })
    if (!fileId) return null
    input.usedFiles.add(fileId)
    const file = input.maps.files.get(fileId)
    if (!file) return null
    const previousFileOwner = fileOwners.get(fileId)
    if (previousFileOwner && previousFileOwner !== ownerKey) {
      input.issues.add(sourceIdentity('file', fileId), {
        severity: 'blocker',
        code: 'invalid-file-relation',
        path: 'owner',
        message: 'Legacy File is connected to multiple Jobs owners',
      })
    }
    fileOwners.set(fileId, ownerKey)

    const existing = planned.get(fileId)
    if (existing) return existing
    const sourceObject = file.sourceObject
    if (!sourceObject) {
      input.issues.add(sourceIdentity('file', file.id), {
        severity: 'blocker',
        code: 'missing-object-evidence',
        path: 'sourceObject',
        message:
          'Connected Jobs File has no checksummed source-object evidence',
      })
      return null
    }
    const validPolicy =
      file.mimetype === 'application/pdf' &&
      extname(file.filename).toLowerCase() === '.pdf' &&
      file.filename.trim() === file.filename &&
      file.filename.length > 0 &&
      sourceObject.byteSize > 0 &&
      sourceObject.byteSize <= 10 * 1024 * 1024 &&
      (file.legacySize === null || file.legacySize === sourceObject.byteSize)
    if (!validPolicy) {
      input.issues.add(sourceIdentity('file', file.id), {
        severity: 'blocker',
        code: 'invalid-file-policy',
        path: 'file',
        message: 'Legacy Jobs File does not satisfy the reviewed PDF policy',
      })
      return null
    }
    if (
      Date.parse(input.source.manifest.capturedAt) < Date.parse(file.createdAt)
    ) {
      input.issues.add(sourceIdentity('file', file.id), {
        severity: 'blocker',
        code: 'invalid-timestamp-order',
        path: 'createdAt',
        message: 'Legacy File was created after the source snapshot',
      })
    }
    const objectIdentity = targetIdentity('jobs-stored-object', file.id)
    const objectId = input.targetIdFor(objectIdentity)
    const objectKey = `originals/${input.source.manifest.municipalityId}/jobs/${objectId}.pdf`
    const link: PlannedFileLink = {
      objectId,
      originalName: file.filename,
      byteSize: sourceObject.byteSize,
    }
    planned.set(fileId, link)
    input.objects.push({
      source: {
        legacyFileId: file.id,
        legacyPath: file.path,
        storageArea: sourceObject.storageArea,
        objectKey: sourceObject.objectKey,
        byteSize: sourceObject.byteSize,
        sha256: sourceObject.sha256,
      },
      target: {
        municipalityId: input.source.manifest.municipalityId,
        objectId,
        objectKey,
        mediaType: 'application/pdf',
      },
    })
    input.records.push({
      identity: objectIdentity,
      value: {
        kind: 'stored-object',
        municipalityId: input.source.manifest.municipalityId,
        ownerFeature: 'jobs',
        objectKey,
        originalName: file.filename,
        mediaType: 'application/pdf',
        sizeBytes: sourceObject.byteSize,
        sha256: sourceObject.sha256,
        state: 'ready',
        hasPdfSignature: true,
        createdAt: file.createdAt,
        readyAt: input.source.manifest.capturedAt,
      },
    })
    return link
  }
}

const buildCompetitionResults = (input: {
  readonly source: VerifiedJobsSourceExport['source']
  readonly maps: ReturnType<typeof sourceIdsAndRelations>
  readonly targetIdFor: TargetIdFor
  readonly issues: JobsIssues
  readonly planFile: (
    attachmentId: string,
    ownerKey: string,
  ) => PlannedFileLink | null
}): readonly JobsPlanRecord[] => {
  const result: JobsPlanRecord[] = []
  for (const vacancy of [...input.maps.vacancies.values()].sort((left, right) =>
    left.id.localeCompare(right.id),
  )) {
    const attachmentId = oneRelatedId({
      edges: input.source.records.relations.vacancyCompetitionResults,
      match: 'b',
      id: vacancy.id,
      other: 'a',
      required: false,
      identity: sourceIdentity('vacancy', vacancy.id),
      path: 'competitionResults',
      issues: input.issues,
    })
    if (!attachmentId) continue
    const file = input.planFile(
      attachmentId,
      `vacancy-competition-result:${vacancy.id}`,
    )
    if (!file) continue
    result.push({
      identity: targetIdentity('jobs-competition-result', attachmentId),
      value: {
        kind: 'competition-result',
        vacancyId: input.targetIdFor(
          targetIdentity('jobs-vacancy', vacancy.id),
        ),
        objectId: file.objectId,
        originalName: file.originalName,
        mediaType: 'application/pdf',
        byteSize: file.byteSize,
      },
    })
  }
  return result
}

type ResumeContext = {
  readonly resume: SourceResume
  readonly vacancyLegacyId: string
  readonly targetActorId: string
  readonly attachmentId: string | null
  readonly representation: VerifiedJobsTransformDecisions['resumeRepresentations'][number]
}

const buildResumeContexts = (input: {
  readonly source: VerifiedJobsSourceExport['source']
  readonly maps: ReturnType<typeof sourceIdsAndRelations>
  readonly indexes: DecisionIndexes
  readonly usage: DecisionUsage
  readonly issues: JobsIssues
  readonly references: Map<string, JobsReferenceRequirement>
}): readonly ResumeContext[] => {
  const result: ResumeContext[] = []
  for (const resume of [...input.maps.resumes.values()].sort((left, right) =>
    left.id.localeCompare(right.id),
  )) {
    const identity = sourceIdentity('resume', resume.id)
    const vacancyLegacyId = oneRelatedId({
      edges: input.source.records.relations.resumeVacancies,
      match: 'a',
      id: resume.id,
      other: 'b',
      required: true,
      identity,
      path: 'vacancy',
      issues: input.issues,
    })
    const userEntityId = oneRelatedId({
      edges: input.source.records.relations.resumeUsers,
      match: 'a',
      id: resume.id,
      other: 'b',
      required: false,
      identity,
      path: 'user',
      issues: input.issues,
    })
    const attachmentId = oneRelatedId({
      edges: input.source.records.relations.resumeAttachments,
      match: 'b',
      id: resume.id,
      other: 'a',
      required: false,
      identity,
      path: 'resumeFile',
      issues: input.issues,
    })
    const applicant = input.indexes.applicants.get(resume.id)
    const representation = input.indexes.representations.get(resume.id)
    if (!applicant || !representation || !vacancyLegacyId) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'missing-decision',
        path: !applicant ? 'applicant' : 'resumeRepresentation',
        message:
          'Resume requires reviewed applicant and representation decisions',
      })
      continue
    }
    input.usage.applicants.add(resume.id)
    input.usage.representations.add(resume.id)
    const sourceUser = userEntityId
      ? input.maps.users.get(userEntityId)
      : undefined
    if (
      applicant.expectedUserEntityId !== userEntityId ||
      applicant.expectedExternalUserId !== (sourceUser?.externalId ?? null) ||
      applicant.expectedUserTemp !== resume.userTemp ||
      applicant.expectedFullNameSha256 !== sha256(resume.fullName ?? '') ||
      applicant.expectedAge !== resume.age ||
      applicant.targetActorId !== applicant.snapshot.actorId ||
      (sourceUser
        ? applicant.resolution !== 'mapped-user'
        : applicant.resolution !== 'reviewed-orphan')
    ) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'applicant',
        message:
          'Reviewed applicant mapping does not match source identity evidence',
      })
    }
    if (!jobApplicantSnapshotSchema.safeParse(applicant.snapshot).success) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'applicantSnapshot',
        message: 'Reviewed applicant snapshot does not fit the target contract',
      })
    }
    if (
      representation.expectedTextSha256 !== sha256(resume.resumeText) ||
      representation.expectedAttachmentId !== attachmentId ||
      (representation.kind === 'file' && attachmentId === null)
    ) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'resumeRepresentation',
        message:
          'Reviewed resume representation does not match source evidence',
      })
    }
    const reference: JobsReferenceRequirement = {
      kind: 'actor',
      targetId: applicant.targetActorId,
    }
    input.references.set(`${reference.kind}:${reference.targetId}`, reference)
    if (resume.source === 'ADMIN') {
      const submitter = input.indexes.adminSubmitters.get(resume.id)
      if (!submitter) {
        input.issues.add(identity, {
          severity: 'blocker',
          code: 'missing-decision',
          path: 'submittedByActorId',
          message: 'Admin-created Resume requires a reviewed submitter actor',
        })
      } else {
        input.usage.adminSubmitters.add(resume.id)
        const submitterReference: JobsReferenceRequirement = {
          kind: 'actor',
          targetId: submitter.targetActorId,
        }
        input.references.set(
          `${submitterReference.kind}:${submitterReference.targetId}`,
          submitterReference,
        )
      }
    } else if (input.indexes.adminSubmitters.has(resume.id)) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'submittedByActorId',
        message: 'Citizen Resume must not have an admin submitter decision',
      })
    }
    result.push({
      resume,
      vacancyLegacyId,
      targetActorId: applicant.targetActorId,
      attachmentId,
      representation,
    })
  }
  return result
}

const selectRetainedResumes = (input: {
  readonly contexts: readonly ResumeContext[]
  readonly indexes: DecisionIndexes
  readonly usage: DecisionUsage
  readonly issues: JobsIssues
  readonly dispositionCounts: Map<string, number>
}): {
  readonly retained: readonly ResumeContext[]
  readonly discarded: readonly ResumeContext[]
} => {
  const groups = new Map<string, ResumeContext[]>()
  for (const context of input.contexts) {
    const key = `${context.vacancyLegacyId}:${context.targetActorId}`
    const group = groups.get(key) ?? []
    group.push(context)
    groups.set(key, group)
  }
  const retained: ResumeContext[] = []
  const discarded: ResumeContext[] = []
  for (const [key, group] of [...groups].sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    group.sort((left, right) => left.resume.id.localeCompare(right.resume.id))
    if (group.length === 1) {
      const only = group[0]
      if (only) retained.push(only)
      continue
    }
    const decision = input.indexes.duplicates.get(key)
    if (!decision) {
      for (const context of group) {
        input.issues.add(sourceIdentity('resume', context.resume.id), {
          severity: 'blocker',
          code: 'duplicate-applicant-vacancy',
          path: 'vacancy.user',
          message:
            'Duplicate applicant/Vacancy pair has no reviewed disposition',
        })
      }
      increment(input.dispositionCounts, 'source.resume.unresolved-duplicate')
      input.dispositionCounts.set(
        'source.resume.unresolved-duplicate',
        (input.dispositionCounts.get('source.resume.unresolved-duplicate') ??
          0) +
          group.length -
          1,
      )
      continue
    }
    input.usage.duplicates.add(key)
    const retainedContext = group.find(
      ({ resume }) => resume.id === decision.retainedResumeId,
    )
    const expectedDiscarded = group
      .filter(({ resume }) => resume.id !== decision.retainedResumeId)
      .map(({ resume }) => resume.id)
      .sort()
    const reviewedDiscarded = [...decision.discardedResumeIds].sort()
    if (!retainedContext || !sameJson(expectedDiscarded, reviewedDiscarded)) {
      input.issues.add(sourceIdentity('duplicate-application', key), {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'discardedResumeIds',
        message: 'Duplicate application disposition is not an exact partition',
      })
      continue
    }
    retained.push(retainedContext)
    for (const context of group) {
      if (context !== retainedContext) discarded.push(context)
    }
  }
  input.dispositionCounts.set('source.resume.imported', retained.length)
  input.dispositionCounts.set(
    'source.resume.discarded-duplicate',
    discarded.length,
  )
  return { retained, discarded }
}

const disposeAttachment = (input: {
  readonly attachmentId: string | null
  readonly source: SourceRecords
  readonly disposedAttachments: Set<string>
  readonly disposedFiles: Set<string>
}): void => {
  if (!input.attachmentId) return
  input.disposedAttachments.add(input.attachmentId)
  for (const edge of input.source.relations.attachmentFiles) {
    if (edge.a === input.attachmentId) input.disposedFiles.add(edge.b)
  }
}

const validateApplicantPrivacy = (input: {
  readonly resume: SourceResume
  readonly decisions: VerifiedJobsTransformDecisions
  readonly indexes: DecisionIndexes
  readonly issues: JobsIssues
}): void => {
  const mapping = input.indexes.applicants.get(input.resume.id)
  if (!mapping) return
  const identity = sourceIdentity('resume', input.resume.id)
  const retained = new Set(
    input.decisions.personalDataPolicy.retainedApplicantFields,
  )
  if (
    retained.size !==
    input.decisions.personalDataPolicy.retainedApplicantFields.length
  ) {
    throw new JobsImportError(
      'JOBS_PERSONAL_DATA_POLICY_DUPLICATE_FIELD',
      'Jobs personal-data policy lists a retained field more than once',
    )
  }
  if (!retained.has('display-name')) {
    input.issues.add(identity, {
      severity: 'blocker',
      code: 'decision-conflict',
      path: 'personalDataPolicy.retainedApplicantFields',
      message: 'Applicant display name is required by the target snapshot',
    })
  }
  const protectedValues = [
    ['birth-date', mapping.snapshot.birthDate],
    ['age-at-submission', mapping.snapshot.ageAtSubmission],
    ['email', mapping.snapshot.email],
    ['phone', mapping.snapshot.phone],
    ['registration-address', mapping.snapshot.registrationAddress],
    ['living-address', mapping.snapshot.livingAddress],
  ] as const
  for (const [field, value] of protectedValues) {
    if (value !== null && !retained.has(field)) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'decision-conflict',
        path: `applicantSnapshot.${field}`,
        message:
          'Applicant snapshot contains a field excluded by reviewed policy',
      })
    }
  }
  if (
    input.resume.fullName !== null &&
    mapping.snapshot.displayName !== input.resume.fullName
  ) {
    input.issues.add(identity, {
      severity: 'blocker',
      code: 'decision-conflict',
      path: 'applicantSnapshot.displayName',
      message: 'Applicant display name does not preserve the legacy snapshot',
    })
  }
  if (
    input.resume.age !== null &&
    mapping.snapshot.ageAtSubmission !== input.resume.age
  ) {
    input.issues.add(identity, {
      severity: 'blocker',
      code: 'decision-conflict',
      path: 'applicantSnapshot.ageAtSubmission',
      message: 'Applicant age does not preserve the legacy submission snapshot',
    })
  }
}

const buildApplications = (input: {
  readonly source: VerifiedJobsSourceExport['source']
  readonly decisions: VerifiedJobsTransformDecisions
  readonly retained: readonly ResumeContext[]
  readonly discarded: readonly ResumeContext[]
  readonly indexes: DecisionIndexes
  readonly usage: DecisionUsage
  readonly targetIdFor: TargetIdFor
  readonly issues: JobsIssues
  readonly planFile: (
    attachmentId: string,
    ownerKey: string,
  ) => PlannedFileLink | null
  readonly disposedAttachments: Set<string>
  readonly disposedFiles: Set<string>
  readonly dispositionCounts: Map<string, number>
}): readonly JobsPlanRecord[] => {
  const result: JobsPlanRecord[] = []
  for (const context of input.discarded) {
    disposeAttachment({
      attachmentId: context.attachmentId,
      source: input.source.records,
      disposedAttachments: input.disposedAttachments,
      disposedFiles: input.disposedFiles,
    })
  }
  for (const context of input.retained) {
    const { resume, representation } = context
    const identity = sourceIdentity('resume', resume.id)
    const applicant = input.indexes.applicants.get(resume.id)
    if (!applicant) continue
    validateApplicantPrivacy({
      resume,
      decisions: input.decisions,
      indexes: input.indexes,
      issues: input.issues,
    })
    const notes = richText(input.indexes, input.usage, input.issues, {
      html: resume.comments,
      entityType: 'resume',
      legacyId: resume.id,
      field: 'comments',
    })
    let resumeDocument: JsonValue | null = null
    let resumeHtml: string | null = null
    let resumeTextValue: string | null = null
    let fileLink: PlannedFileLink | null = null
    if (representation.kind === 'text') {
      const converted = richText(input.indexes, input.usage, input.issues, {
        html: resume.resumeText,
        entityType: 'resume',
        legacyId: resume.id,
        field: 'resumeText',
      })
      resumeDocument = converted.document
      resumeHtml = converted.html
      resumeTextValue = converted.text
      if (converted.text.length === 0) {
        input.issues.add(identity, {
          severity: 'blocker',
          code: 'invalid-target-value',
          path: 'resumeText',
          message: 'Text Resume representation is empty after safe conversion',
        })
      }
      if (context.attachmentId) {
        disposeAttachment({
          attachmentId: context.attachmentId,
          source: input.source.records,
          disposedAttachments: input.disposedAttachments,
          disposedFiles: input.disposedFiles,
        })
        increment(
          input.dispositionCounts,
          'source.attachment.discarded-unselected-resume-file',
        )
      }
    } else if (context.attachmentId) {
      fileLink = input.planFile(
        context.attachmentId,
        `application-resume-file:${resume.id}`,
      )
    }
    const adminSubmitter = input.indexes.adminSubmitters.get(resume.id)
    const submittedByActorId =
      resume.source === 'CLIENT'
        ? applicant.targetActorId
        : (adminSubmitter?.targetActorId ?? applicant.targetActorId)
    const applicationIdentity = targetIdentity('jobs-application', resume.id)
    const applicationId = input.targetIdFor(applicationIdentity)
    const accompanyingText = exactOptionalText(resume.accompanyingText, {
      identity,
      path: 'accompanyingText',
      maximum: 1_000,
      issues: input.issues,
    })
    result.push({
      identity: applicationIdentity,
      value: {
        kind: 'application',
        legacyId: resume.id,
        vacancyId: input.targetIdFor(
          targetIdentity('jobs-vacancy', context.vacancyLegacyId),
        ),
        applicantActorId: applicant.targetActorId,
        applicantSnapshot: applicant.snapshot,
        submittedByActorId,
        source: resume.source === 'CLIENT' ? 'citizen' : 'admin',
        status: applicationStatus[resume.status],
        resumeKind: representation.kind,
        resumeDocument,
        resumeHtml,
        resumeText: resumeTextValue,
        accompanyingText,
        internalNotes: notes.document,
        internalNotesHtml: notes.html,
        anonymizedAt: null,
        revision: 0,
        submittedAt: resume.createdAt,
        updatedAt: resume.updatedAt,
      },
    })
    if (representation.kind === 'file') {
      if (!fileLink) {
        input.issues.add(identity, {
          severity: 'blocker',
          code: 'invalid-file-relation',
          path: 'resumeFile',
          message: 'File Resume has no importable PDF relation',
        })
      } else {
        result.push({
          identity: targetIdentity('jobs-resume-file', resume.id),
          value: {
            kind: 'resume-file',
            applicationId,
            objectId: fileLink.objectId,
            originalName: fileLink.originalName,
            mediaType: 'application/pdf',
            byteSize: fileLink.byteSize,
          },
        })
      }
    }
  }
  return result
}

const addOrphanIssues = (input: {
  readonly source: SourceRecords
  readonly usedTranslations: ReadonlySet<string>
  readonly usedAddresses: ReadonlySet<string>
  readonly usedAttachments: ReadonlySet<string>
  readonly usedFiles: ReadonlySet<string>
  readonly disposedAttachments: ReadonlySet<string>
  readonly disposedFiles: ReadonlySet<string>
  readonly issues: JobsIssues
}): void => {
  const referencedUsers = new Set(
    input.source.relations.resumeUsers.map(({ b }) => b),
  )
  const referencedTerritorialUnits = new Set(
    input.source.relations.vacancyTerritorialUnits.map(({ a }) => a),
  )
  const referencedRestrictions = new Set(
    input.source.relations.restrictionsSettings.map(({ a }) => a),
  )
  const referencedAddressRequirements = new Set(
    input.source.relations.restrictionsAddressRequirements.map(({ b }) => b),
  )
  const referencedUserData = new Set(
    input.source.relations.restrictionsUserData.map(({ b }) => b),
  )
  const checks = [
    {
      entityType: 'settings',
      values: input.source.settings.map(({ id }) => id),
      accepted: new Set(
        input.source.relations.restrictionsSettings.map(({ b }) => b),
      ),
    },
    {
      entityType: 'category-translation',
      values: input.source.categoryTranslations.map(({ id }) => id),
      accepted: input.usedTranslations,
    },
    {
      entityType: 'geocoding-address',
      values: input.source.addresses.map(({ id }) => id),
      accepted: input.usedAddresses,
    },
    {
      entityType: 'users-user',
      values: input.source.users.map(({ entityId }) => entityId),
      accepted: referencedUsers,
    },
    {
      entityType: 'municipality-territorial-unit',
      values: input.source.territorialUnits.map(({ entityId }) => entityId),
      accepted: referencedTerritorialUnits,
    },
    {
      entityType: 'jobs-restrictions',
      values: input.source.restrictions.map(({ id }) => id),
      accepted: referencedRestrictions,
    },
    {
      entityType: 'jobs-address-requirements',
      values: input.source.addressRequirements.map(({ id }) => id),
      accepted: referencedAddressRequirements,
    },
    {
      entityType: 'jobs-user-data-restrictions',
      values: input.source.userDataRestrictions.map(({ id }) => id),
      accepted: referencedUserData,
    },
  ] as const
  for (const check of checks) {
    for (const value of check.values) {
      if (!check.accepted.has(value)) {
        input.issues.add(sourceIdentity(check.entityType, value), {
          severity: 'blocker',
          code: 'orphan-source-row',
          path: 'relation',
          message:
            'Legacy Jobs row has no complete reviewed relation disposition',
        })
      }
    }
  }
  for (const attachment of input.source.attachments) {
    const used = input.usedAttachments.has(attachment.id)
    const disposed = input.disposedAttachments.has(attachment.id)
    if (used && disposed) {
      input.issues.add(sourceIdentity('attachment', attachment.id), {
        severity: 'blocker',
        code: 'relation-conflict',
        path: 'owner',
        message: 'Legacy Attachment is both retained and discarded',
      })
    } else if (!used && !disposed) {
      input.issues.add(sourceIdentity('attachment', attachment.id), {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'owner',
        message:
          'Legacy Attachment has no reviewed target or discard disposition',
      })
    }
  }
  for (const file of input.source.files) {
    const used = input.usedFiles.has(file.id)
    const disposed = input.disposedFiles.has(file.id)
    if (used && disposed) {
      input.issues.add(sourceIdentity('file', file.id), {
        severity: 'blocker',
        code: 'relation-conflict',
        path: 'owner',
        message: 'Legacy File is both retained and discarded',
      })
    } else if (!used && !disposed) {
      input.issues.add(sourceIdentity('file', file.id), {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'owner',
        message: 'Legacy File has no reviewed target or discard disposition',
      })
    }
  }
}

const addUnusedDecisionIssues = (
  indexes: DecisionIndexes,
  usage: DecisionUsage,
  issues: JobsIssues,
): void => {
  const groups = [
    ['organization-reference', indexes.organizations, usage.organizations],
    ['territorial-reference', indexes.territorial, usage.territorial],
    ['address-label', indexes.addressLabels, usage.addressLabels],
    ['applicant-mapping', indexes.applicants, usage.applicants],
    ['admin-submitter', indexes.adminSubmitters, usage.adminSubmitters],
    ['resume-representation', indexes.representations, usage.representations],
    ['archived-vacancy', indexes.archivedVacancies, usage.archivedVacancies],
    ['category-fallback', indexes.categoryFallbacks, usage.categoryFallbacks],
    ['duplicate-application', indexes.duplicates, usage.duplicates],
    ['rich-text-replacement', indexes.richText, usage.richText],
  ] as const
  for (const [label, decisions, used] of groups) {
    for (const key of decisions.keys()) {
      if (!used.has(key)) {
        issues.add(sourceIdentity('reviewed-decision', key), {
          severity: 'blocker',
          code: 'decision-conflict',
          path: label,
          message:
            'Reviewed Jobs decision does not match any consumed source value',
        })
      }
    }
  }
}

const recordKindOrder: Readonly<Record<JobsMigrationValue['kind'], number>> = {
  settings: 0,
  category: 1,
  'stored-object': 2,
  vacancy: 3,
  requirement: 4,
  'competition-result': 5,
  application: 6,
  'resume-file': 7,
}

const sortRecords = (
  records: readonly JobsPlanRecord[],
): readonly JobsPlanRecord[] =>
  [...records].sort(
    (left, right) =>
      recordKindOrder[left.value.kind] - recordKindOrder[right.value.kind] ||
      left.identity.legacyId.localeCompare(right.identity.legacyId),
  )

const countRecordKinds = (
  records: readonly JobsPlanRecord[],
): Readonly<Record<JobsMigrationValue['kind'], number>> => {
  const result: Record<JobsMigrationValue['kind'], number> = {
    settings: 0,
    category: 0,
    vacancy: 0,
    requirement: 0,
    'stored-object': 0,
    'competition-result': 0,
    application: 0,
    'resume-file': 0,
  }
  for (const record of records) result[record.value.kind] += 1
  return result
}

const buildDimensions = (input: {
  readonly source: VerifiedJobsSourceExport['source']
  readonly records: readonly JobsPlanRecord[]
}): Readonly<Record<string, number>> => {
  const counts = new Map<string, number>()
  for (const vacancy of input.source.records.vacancies) {
    increment(counts, `source.vacancy.state.${vacancy.status}`)
  }
  for (const resume of input.source.records.resumes) {
    increment(counts, `source.application.source.${resume.source}`)
    increment(counts, `source.application.status.${resume.status}`)
  }
  for (const { value } of input.records) {
    if (value.kind === 'vacancy') {
      increment(counts, `target.vacancy.state.${value.state}`)
    }
    if (value.kind === 'application') {
      increment(counts, `target.application.source.${value.source}`)
      increment(counts, `target.application.status.${value.status}`)
      increment(counts, `target.application.resume-kind.${value.resumeKind}`)
    }
  }
  return sortedMap(counts)
}

const buildResumeCountEvidence = (input: {
  readonly source: VerifiedJobsSourceExport['source']
  readonly retained: readonly ResumeContext[]
  readonly issues: JobsIssues
}) =>
  [...input.source.records.vacancies]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((vacancy) => {
      const authoritativeCount = input.retained.filter(
        ({ vacancyLegacyId }) => vacancyLegacyId === vacancy.id,
      ).length
      const matches = vacancy.resumeCount === authoritativeCount
      if (!matches) {
        input.issues.add(sourceIdentity('vacancy', vacancy.id), {
          severity: 'warning',
          code: 'resume-count-discrepancy',
          path: 'resumeCount',
          message:
            'Stored resumeCount differs from authoritative retained applications',
        })
      }
      return {
        vacancyLegacyId: vacancy.id,
        sourceStoredCount: vacancy.resumeCount,
        authoritativeCount,
        matches,
      }
    })

/**
 * Builds a complete deterministic target plan. It never reaches into another
 * service or infers a production identity: every cross-feature/actor choice
 * must be present in the source-bound reviewed decision manifest.
 */
export const buildJobsPlan = (
  verified: VerifiedJobsSourceExport,
  decisions: VerifiedJobsTransformDecisions,
  targetIdFor: TargetIdFor,
): JobsPlan => {
  const source = verified.source
  const issues = new JobsIssues()
  const maps = sourceIdsAndRelations(source.records, issues)
  const indexes = createDecisionIndexes(decisions)
  validateDecisionConsistency(decisions, issues)
  const usage = createDecisionUsage()
  const references = new Map<string, JobsReferenceRequirement>()
  const usedTranslations = new Set<string>()
  const usedAddresses = new Set<string>()
  const usedAttachments = new Set<string>()
  const usedFiles = new Set<string>()
  const disposedAttachments = new Set<string>()
  const disposedFiles = new Set<string>()
  const dispositionCounts = new Map<string, number>()

  const baseRecords: JobsPlanRecord[] = [
    buildSettings({ source, decisions, maps, issues }),
    ...buildCategories({
      records: source.records,
      maps,
      targetIdFor,
      issues,
      usedTranslations,
    }),
    ...buildVacancies({
      source,
      maps,
      indexes,
      usage,
      targetIdFor,
      issues,
      references,
      usedAddresses,
    }),
  ]
  const objectRecords: JobsPlanRecord[] = []
  const objects: JobsPlannedObject[] = []
  const planFile = createFilePlanner({
    source,
    maps,
    targetIdFor,
    issues,
    records: objectRecords,
    objects,
    usedAttachments,
    usedFiles,
  })
  const competitionRecords = buildCompetitionResults({
    source,
    maps,
    targetIdFor,
    issues,
    planFile,
  })
  const contexts = buildResumeContexts({
    source,
    maps,
    indexes,
    usage,
    issues,
    references,
  })
  const selection = selectRetainedResumes({
    contexts,
    indexes,
    usage,
    issues,
    dispositionCounts,
  })
  const applicationRecords = buildApplications({
    source,
    decisions,
    retained: selection.retained,
    discarded: selection.discarded,
    indexes,
    usage,
    targetIdFor,
    issues,
    planFile,
    disposedAttachments,
    disposedFiles,
    dispositionCounts,
  })

  addOrphanIssues({
    source: source.records,
    usedTranslations,
    usedAddresses,
    usedAttachments,
    usedFiles,
    disposedAttachments,
    disposedFiles,
    issues,
  })
  addUnusedDecisionIssues(indexes, usage, issues)

  dispositionCounts.set(
    'source.category.imported',
    source.records.categories.length,
  )
  dispositionCounts.set(
    'source.category-translation.evidence-only',
    source.records.categoryTranslations.length,
  )
  dispositionCounts.set(
    'source.vacancy.imported',
    source.records.vacancies.length,
  )
  dispositionCounts.set(
    'source.resume.unresolved',
    source.records.resumes.length -
      selection.retained.length -
      selection.discarded.length,
  )
  dispositionCounts.set('source.attachment.imported', usedAttachments.size)
  dispositionCounts.set('source.attachment.discarded', disposedAttachments.size)
  dispositionCounts.set('source.file.imported', usedFiles.size)
  dispositionCounts.set('source.file.discarded', disposedFiles.size)
  dispositionCounts.set(
    'source.settings.selected',
    decisions.settings.sourceSettingsId === null ? 0 : 1,
  )
  dispositionCounts.set(
    'source.settings.unselected',
    source.records.settings.length -
      (decisions.settings.sourceSettingsId === null ? 0 : 1),
  )

  const records = sortRecords([
    ...baseRecords,
    ...objectRecords,
    ...competitionRecords,
    ...applicationRecords,
  ])
  const resumeCountEvidence = buildResumeCountEvidence({
    source,
    retained: selection.retained,
    issues,
  })
  const featureEnabled = source.manifest.featureAssignment === 'active'
  const publicRoutes = featureEnabled
    ? [
        '/jobs',
        ...source.records.vacancies
          .filter(({ status }) => status !== 'INACTIVE')
          .map(({ id }) => `/jobs/show/${encodeURIComponent(id)}`),
      ].sort()
    : []
  const sourceInventoryChecksum = checksumJson({
    sourceVersion: source.manifest.sourceVersion,
    sourceCommit: source.manifest.sourceCommit,
    datamodelTreeFingerprint: source.manifest.datamodelTreeFingerprint,
    schemaFingerprint: source.manifest.schemaFingerprint,
    physicalDatabaseFingerprint: source.manifest.physicalDatabaseFingerprint,
    sourceCounts: source.manifest.sourceCounts,
    recordsChecksum: source.manifest.recordsChecksum,
    objectsChecksum: source.manifest.objectsChecksum,
  } as unknown as JsonValue)

  return {
    sourceVersion: source.manifest.sourceVersion,
    sourceCommit: source.manifest.sourceCommit,
    sourceAdapter: selectJobsSourceAdapter(source.manifest.sourceVersion)
      .adapter,
    rolloutHistory: source.manifest.rolloutHistory,
    featureEnabled,
    records,
    objects: [...objects].sort((left, right) =>
      left.target.objectId.localeCompare(right.target.objectId),
    ),
    references: [...references.values()].sort((left, right) =>
      `${left.kind}:${left.targetId}`.localeCompare(
        `${right.kind}:${right.targetId}`,
      ),
    ),
    issues: [...issues.values].sort(safeIssueSort),
    counts: countRecordKinds(records),
    dimensionCounts: buildDimensions({ source, records }),
    dispositionCounts: sortedMap(dispositionCounts),
    sourceCounts: source.manifest.sourceCounts,
    resumeCountEvidence,
    sourceInventoryChecksum,
    publicRoutes,
  }
}
