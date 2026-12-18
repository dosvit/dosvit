import { extname } from 'node:path'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import { convertLegacyStaticPageHtml } from '../static-pages/static-pages-rich-text'
import type {
  InvestmentProjectsAddressDecision,
  InvestmentProjectsIssue,
  InvestmentProjectsMigrationValue,
  InvestmentProjectsPlan,
  InvestmentProjectsPlannedObject,
  InvestmentProjectsPlanRecord,
} from './invest-projects-model'
import type {
  InvestmentProjectsSourceRecords,
  VerifiedInvestmentProjectsSourceExport,
} from './invest-projects-source'
import { selectInvestmentProjectsSourceAdapter } from './invest-projects-version'

type TargetIdFor = (identity: LegacyRecordIdentity) => string
type SourceIdentity = {
  readonly entityType: string
  readonly legacyId: string
}

class Issues {
  readonly values: InvestmentProjectsIssue[] = []

  add(
    identity: SourceIdentity,
    issue: Omit<InvestmentProjectsIssue, 'entityType' | 'legacyId'>,
  ): void {
    this.values.push({ ...issue, ...identity })
  }
}

const entityIdentity = (
  entityType: string,
  legacyId: string,
): SourceIdentity => ({ entityType, legacyId })

const targetIdentity = (
  entityType: string,
  legacyId: string,
): LegacyRecordIdentity => ({ entityType, legacyId })

const asJson = (value: unknown): JsonValue => value as JsonValue

const exactTargetText = (
  raw: string | null,
  options: {
    readonly identity: SourceIdentity
    readonly path: string
    readonly maximum: number
    readonly required?: boolean
    readonly issues: Issues
  },
): string | null => {
  if (raw === null) {
    if (options.required) {
      options.issues.add(options.identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: options.path,
        message: `${options.path} is required by the target`,
      })
    }
    return null
  }
  if (raw.length === 0 || raw.length > options.maximum || raw.trim() !== raw) {
    options.issues.add(options.identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: options.path,
      message: `${options.path} does not fit the target without coercion`,
    })
  }
  return raw
}

const ukrainianTranslation = <Translation extends { readonly lang: string }>(
  translations: readonly Translation[],
  identity: SourceIdentity,
  issues: Issues,
): Translation | null => {
  const ukrainian = translations.filter(({ lang }) => lang === 'uk')
  if (ukrainian.length !== 1) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-ukrainian-translation',
      path: 'translations',
      message: `Expected exactly one uk translation, found ${ukrainian.length}`,
    })
  }
  return ukrainian[0] ?? null
}

const addDuplicateIdentityIssues = (
  entityType: string,
  ids: readonly string[],
  issues: Issues,
): void => {
  const seen = new Set<string>()
  const reported = new Set<string>()
  for (const legacyId of ids) {
    if (seen.has(legacyId) && !reported.has(legacyId)) {
      reported.add(legacyId)
      issues.add(entityIdentity(entityType, legacyId), {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        path: 'id',
        message: `Legacy ${entityType} ID occurs more than once`,
      })
    }
    seen.add(legacyId)
  }
}

const addDuplicateValueIssues = (
  rows: readonly {
    readonly id: string
    readonly value: string | null
  }[],
  options: {
    readonly entityType: string
    readonly path: string
    readonly normalize: (value: string) => string
    readonly code: 'duplicate-target-name' | 'duplicate-target-slug'
    readonly issues: Issues
  },
): void => {
  const owners = new Map<string, string>()
  for (const row of rows) {
    if (row.value === null) {
      continue
    }
    const key = options.normalize(row.value)
    const previous = owners.get(key)
    if (!previous) {
      owners.set(key, row.id)
      continue
    }
    for (const legacyId of [previous, row.id]) {
      options.issues.add(entityIdentity(options.entityType, legacyId), {
        severity: 'blocker',
        code: options.code,
        path: options.path,
        message: `Multiple legacy rows map to the same target ${options.path}`,
      })
    }
  }
}

const dateInTimezone = (instant: string, timezone: string): string => {
  const parts = new Intl.DateTimeFormat('en-CA-u-ca-gregory', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(instant))
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${value.year}-${value.month}-${value.day}`
}

const nullableDateInTimezone = (
  instant: string | null,
  timezone: string,
): string | null =>
  instant === null ? null : dateInTimezone(instant, timezone)

const canonicalTimestamp = (instant: string): string =>
  new Date(instant).toISOString()

const canonicalProgress = (
  project: {
    readonly implementationOn: string | null
    readonly completionOn: string | null
  },
  today: string,
): 'NOT_STARTED' | 'IMPLEMENTING' | 'COMPLETED' => {
  if (project.completionOn !== null && project.completionOn <= today) {
    return 'COMPLETED'
  }
  if (
    project.implementationOn !== null &&
    project.implementationOn <= today &&
    (project.completionOn === null || project.completionOn > today)
  ) {
    return 'IMPLEMENTING'
  }
  return 'NOT_STARTED'
}

const convertRichText = (
  raw: string,
  identity: SourceIdentity,
  path: string,
  issues: Issues,
): { readonly document: JsonValue; readonly html: string } => {
  const converted = convertLegacyStaticPageHtml(raw, { ...identity, path })
  for (const issue of converted.issues) {
    issues.add(identity, {
      severity: issue.severity,
      code:
        issue.code === 'unsupported-rich-text' ||
        issue.code === 'inline-asset-evidence-missing'
          ? 'unsupported-rich-text'
          : 'invalid-rich-text',
      path: issue.path,
      message: issue.message,
    })
  }
  return { document: asJson(converted.document), html: converted.html }
}

const record = (
  identity: LegacyRecordIdentity,
  value: InvestmentProjectsMigrationValue,
): InvestmentProjectsPlanRecord => ({ identity, value })

const targetExtension = (
  filename: string,
  identity: SourceIdentity,
  issues: Issues,
): string => {
  const extension = extname(filename).slice(1).toLowerCase()
  if (extension === '') {
    return ''
  }
  if (!/^[a-z0-9]{1,16}$/u.test(extension)) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'filename',
      message: 'Legacy filename has no safe deterministic target extension',
    })
    return ''
  }
  return `.${extension}`
}

const addressComparable = (
  value: InvestmentProjectsSourceRecords['addresses'][number],
): JsonValue =>
  asJson({
    lat: value.lat === null ? null : Number(value.lat),
    lon: value.lon === null ? null : Number(value.lon),
    postcode: value.postcode,
    country: value.country,
    countryCode: value.countryCode,
    city: value.city,
    cityId: value.cityId,
    region: value.region,
    district: value.district,
    street: value.street,
    building: value.building,
    apartment: value.apartment,
  })

const canonicalAddressesForProject = (
  projectId: string,
  addresses: readonly InvestmentProjectsSourceRecords['addresses'][number][],
  issues: Issues,
): {
  readonly addresses: readonly InvestmentProjectsSourceRecords['addresses'][number][]
  readonly decision: InvestmentProjectsAddressDecision
} => {
  const plural = addresses
    .filter(({ pluralProjectId }) => pluralProjectId === projectId)
    .sort(
      (left, right) =>
        left.createdAt.localeCompare(right.createdAt) ||
        left.id.localeCompare(right.id),
    )
  const singular = addresses
    .filter(({ singularProjectId }) => singularProjectId === projectId)
    .sort(
      (left, right) =>
        left.createdAt.localeCompare(right.createdAt) ||
        left.id.localeCompare(right.id),
    )
  const identity = entityIdentity('Project', projectId)
  if (singular.length > 1) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-relation',
      path: 'address',
      message: 'Project has more than one deprecated singular Address relation',
    })
  }
  if (plural.length === 0 && singular.length === 0) {
    return {
      addresses: [],
      decision: {
        projectLegacyId: projectId,
        decision: 'none',
        sourceAddressLegacyIds: [],
        importedAddressLegacyIds: [],
      },
    }
  }
  if (plural.length === 0) {
    const selected = singular.slice(0, 1)
    return {
      addresses: selected,
      decision: {
        projectLegacyId: projectId,
        decision: 'singular-fallback',
        sourceAddressLegacyIds: singular.map(({ id }) => id),
        importedAddressLegacyIds: selected.map(({ id }) => id),
      },
    }
  }
  if (singular.length === 0) {
    return {
      addresses: plural,
      decision: {
        projectLegacyId: projectId,
        decision: 'plural',
        sourceAddressLegacyIds: plural.map(({ id }) => id),
        importedAddressLegacyIds: plural.map(({ id }) => id),
      },
    }
  }
  const singularAddress = singular[0]
  const duplicate = plural.find(
    (candidate) =>
      checksumJson(addressComparable(candidate)) ===
      checksumJson(
        addressComparable(singularAddress as (typeof plural)[number]),
      ),
  )
  if (duplicate) {
    return {
      addresses: plural,
      decision: {
        projectLegacyId: projectId,
        decision: 'singular-equals-plural',
        sourceAddressLegacyIds: [
          ...plural.map(({ id }) => id),
          ...singular.map(({ id }) => id),
        ],
        importedAddressLegacyIds: plural.map(({ id }) => id),
      },
    }
  }
  issues.add(identity, {
    severity: 'blocker',
    code: 'conflicting-address',
    path: 'addresses',
    message:
      'Project has distinct plural and deprecated singular Addresses and needs a reviewed disposition',
  })
  return {
    addresses: plural,
    decision: {
      projectLegacyId: projectId,
      decision: 'conflict',
      sourceAddressLegacyIds: [
        ...plural.map(({ id }) => id),
        ...singular.map(({ id }) => id),
      ],
      importedAddressLegacyIds: plural.map(({ id }) => id),
    },
  }
}

const visibleProject = (
  project: InvestmentProjectsSourceRecords['projects'][number],
  categories: ReadonlyMap<
    string,
    InvestmentProjectsSourceRecords['categories'][number]
  >,
  fundingSources: ReadonlyMap<
    string,
    InvestmentProjectsSourceRecords['fundingSources'][number]
  >,
): boolean => {
  const category = project.categoryId
    ? categories.get(project.categoryId)
    : undefined
  const funding = project.fundingSourceId
    ? fundingSources.get(project.fundingSourceId)
    : undefined
  return (
    project.active === true &&
    category !== undefined &&
    category.display !== 'INACTIVE' &&
    (project.fundingSourceId === null || funding?.display !== 'INACTIVE')
  )
}

export const buildInvestmentProjectsPlan = (
  source: VerifiedInvestmentProjectsSourceExport['source'],
  targetIdFor: TargetIdFor,
): InvestmentProjectsPlan => {
  const { records: sourceRecords } = source
  const issues = new Issues()
  if (source.manifest.abandonedPrefixedTables.length > 0) {
    for (const table of source.manifest.abandonedPrefixedTables) {
      issues.add(entityIdentity('SourceSchema', table), {
        severity: 'blocker',
        code: 'abandoned-migration-residue',
        path: 'manifest.abandonedPrefixedTables',
        message:
          'Abandoned ___/____ v1 migration residue requires a named adapter',
      })
    }
  }

  for (const [entityType, ids] of [
    ['Category', sourceRecords.categories.map(({ id }) => id)],
    ['Funding', sourceRecords.fundingSources.map(({ id }) => id)],
    ['Tag', sourceRecords.tags.map(({ id }) => id)],
    ['Project', sourceRecords.projects.map(({ id }) => id)],
    ['Address', sourceRecords.addresses.map(({ id }) => id)],
    ['Gallery', sourceRecords.galleries.map(({ id }) => id)],
    ['GalleryItem', sourceRecords.galleryItems.map(({ id }) => id)],
    ['Document', sourceRecords.documents.map(({ id }) => id)],
    ['File', sourceRecords.files.map(({ id }) => id)],
  ] as const) {
    addDuplicateIdentityIssues(entityType, ids, issues)
  }

  const categories = new Map(
    sourceRecords.categories.map((row) => [row.id, row]),
  )
  const fundingSources = new Map(
    sourceRecords.fundingSources.map((row) => [row.id, row]),
  )
  const tags = new Map(sourceRecords.tags.map((row) => [row.id, row]))
  const projects = new Map(sourceRecords.projects.map((row) => [row.id, row]))
  const galleries = new Map(sourceRecords.galleries.map((row) => [row.id, row]))
  const galleryItems = new Map(
    sourceRecords.galleryItems.map((row) => [row.id, row]),
  )
  const documents = new Map(sourceRecords.documents.map((row) => [row.id, row]))

  const territorialUnits = new Map<string, string>()
  const seenTerritorialUnitMappings = new Set<string>()
  for (const mapping of sourceRecords.resolvedTerritorialUnits) {
    const previous = territorialUnits.get(mapping.legacyId)
    if (seenTerritorialUnitMappings.has(mapping.legacyId)) {
      issues.add(entityIdentity('TerritorialUnit', mapping.legacyId), {
        severity: 'blocker',
        code: 'unresolved-territorial-unit',
        path: 'resolvedTerritorialUnits',
        message:
          previous === mapping.targetId
            ? 'Legacy territorial unit mapping occurs more than once'
            : 'Legacy territorial unit has conflicting reviewed target UUIDs',
      })
    }
    seenTerritorialUnitMappings.add(mapping.legacyId)
    territorialUnits.set(mapping.legacyId, mapping.targetId)
  }

  const referencedTerritorialUnits = new Set<string>()
  for (const project of sourceRecords.projects) {
    if (!project.territorialUnit) {
      continue
    }
    referencedTerritorialUnits.add(project.territorialUnit)
    if (!territorialUnits.has(project.territorialUnit)) {
      issues.add(entityIdentity('Project', project.id), {
        severity: 'blocker',
        code: 'unresolved-territorial-unit',
        path: 'territorialUnit',
        message: 'Project scalar territorialUnit is non-null but unresolved',
      })
    }
  }
  for (const address of sourceRecords.addresses) {
    if (!address.cityId) {
      continue
    }
    referencedTerritorialUnits.add(address.cityId)
    if (!territorialUnits.has(address.cityId)) {
      issues.add(entityIdentity('Address', address.id), {
        severity: 'blocker',
        code: 'unresolved-territorial-unit',
        path: 'cityId',
        message:
          'Address city_id has no reviewed platform territorial-unit UUID',
      })
    }
  }
  for (const legacyId of territorialUnits.keys()) {
    if (!referencedTerritorialUnits.has(legacyId)) {
      issues.add(entityIdentity('TerritorialUnit', legacyId), {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'resolvedTerritorialUnits',
        message: 'Reviewed territorial-unit mapping has no source reference',
      })
    }
  }

  const categoryRecords: InvestmentProjectsPlanRecord[] = []
  const categoryNames = new Map<string, string | null>()
  for (const category of sourceRecords.categories) {
    const identity = entityIdentity('Category', category.id)
    const translation = ukrainianTranslation(
      category.translations,
      identity,
      issues,
    )
    const name = exactTargetText(translation?.name ?? null, {
      identity,
      path: 'translations[uk].name',
      maximum: 200,
      required: true,
      issues,
    })
    exactTargetText(category.slug, {
      identity,
      path: 'slug',
      maximum: 160,
      required: true,
      issues,
    })
    if (!/^[a-z0-9_-]+$/u.test(category.slug)) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'slug',
        message: 'Category slug does not match the target route-key pattern',
      })
    }
    if (category.color !== null && !/^#[0-9a-f]{6}$/u.test(category.color)) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'color',
        message: 'Category color is not a lowercase six-digit hex token',
      })
    }
    categoryNames.set(category.id, name)
    categoryRecords.push(
      record(targetIdentity('investment-project-category', category.id), {
        kind: 'category',
        slug: category.slug,
        name: name ?? '',
        color: category.color,
        isActive: category.display !== 'INACTIVE',
        revision: 0,
        createdAt: canonicalTimestamp(category.createdAt),
        updatedAt: canonicalTimestamp(category.updatedAt),
      }),
    )
  }

  const fundingRecords: InvestmentProjectsPlanRecord[] = []
  const fundingNames = new Map<string, string | null>()
  for (const funding of sourceRecords.fundingSources) {
    const identity = entityIdentity('Funding', funding.id)
    const translation = ukrainianTranslation(
      funding.translations,
      identity,
      issues,
    )
    const name = exactTargetText(translation?.name ?? null, {
      identity,
      path: 'translations[uk].name',
      maximum: 200,
      required: true,
      issues,
    })
    fundingNames.set(funding.id, name)
    fundingRecords.push(
      record(targetIdentity('investment-project-funding', funding.id), {
        kind: 'funding-source',
        name: name ?? '',
        isActive: funding.display !== 'INACTIVE',
        revision: 0,
        createdAt: canonicalTimestamp(funding.createdAt),
        updatedAt: canonicalTimestamp(funding.updatedAt),
      }),
    )
  }

  const tagRecords: InvestmentProjectsPlanRecord[] = []
  const tagNames = new Map<string, string | null>()
  for (const tag of sourceRecords.tags) {
    const identity = entityIdentity('Tag', tag.id)
    const translation = ukrainianTranslation(tag.translations, identity, issues)
    const name = exactTargetText(translation?.name ?? null, {
      identity,
      path: 'translations[uk].name',
      maximum: 200,
      required: true,
      issues,
    })
    tagNames.set(tag.id, name)
    tagRecords.push(
      record(targetIdentity('investment-project-tag', tag.id), {
        kind: 'tag',
        name: name ?? '',
        revision: 0,
        createdAt: canonicalTimestamp(tag.createdAt),
        updatedAt: canonicalTimestamp(tag.updatedAt),
      }),
    )
  }

  addDuplicateValueIssues(
    sourceRecords.categories.map((row) => ({ id: row.id, value: row.slug })),
    {
      entityType: 'Category',
      path: 'slug',
      normalize: (value) => value,
      code: 'duplicate-target-slug',
      issues,
    },
  )
  addDuplicateValueIssues(
    sourceRecords.projects.map((row) => ({ id: row.id, value: row.slug })),
    {
      entityType: 'Project',
      path: 'slug',
      normalize: (value) => value,
      code: 'duplicate-target-slug',
      issues,
    },
  )
  for (const [entityType, names] of [
    ['Funding', fundingNames],
    ['Tag', tagNames],
  ] as const) {
    addDuplicateValueIssues(
      [...names].map(([id, value]) => ({ id, value })),
      {
        entityType,
        path: 'name',
        normalize: (value) => value.toLocaleLowerCase('uk'),
        code: 'duplicate-target-name',
        issues,
      },
    )
  }

  const connectedFileIds = new Set<string>()
  const coverFilesByProject = new Map<string, typeof sourceRecords.files>()
  const filesByGalleryItem = new Map<string, typeof sourceRecords.files>()
  const filesByDocument = new Map<string, typeof sourceRecords.files>()
  for (const file of sourceRecords.files) {
    for (const [ownerId, ownerMap, ownerType] of [
      [file.projectId, coverFilesByProject, 'Project'],
      [file.galleryItemId, filesByGalleryItem, 'GalleryItem'],
      [file.documentId, filesByDocument, 'Document'],
    ] as const) {
      if (ownerId === null) {
        continue
      }
      const ownerExists =
        ownerType === 'Project'
          ? projects.has(ownerId)
          : ownerType === 'GalleryItem'
            ? galleryItems.has(ownerId)
            : documents.has(ownerId)
      if (!ownerExists) {
        issues.add(entityIdentity('File', file.id), {
          severity: 'blocker',
          code: 'invalid-reference',
          path: `${ownerType[0]?.toLowerCase()}${ownerType.slice(1)}Id`,
          message: `File refers to a missing ${ownerType}`,
        })
      }
      const prior = ownerMap.get(ownerId) ?? []
      ownerMap.set(ownerId, [...prior, file])
    }
    if (
      file.projectId === null &&
      file.galleryItemId === null &&
      file.documentId === null
    ) {
      issues.add(entityIdentity('File', file.id), {
        severity: 'warning',
        code: 'orphan-source-row',
        path: 'relations',
        message:
          'Unreferenced File is retained as source evidence and not copied',
      })
    }
  }

  for (const file of sourceRecords.files) {
    const directProjectConnected =
      file.projectId !== null && projects.has(file.projectId)
    const galleryItem =
      file.galleryItemId === null
        ? undefined
        : galleryItems.get(file.galleryItemId)
    const gallery =
      galleryItem?.galleryId === null || galleryItem?.galleryId === undefined
        ? undefined
        : galleries.get(galleryItem.galleryId)
    const galleryConnected =
      gallery?.projectId !== null &&
      gallery?.projectId !== undefined &&
      projects.has(gallery.projectId)
    const document =
      file.documentId === null ? undefined : documents.get(file.documentId)
    const documentConnected =
      document?.projectId !== null &&
      document?.projectId !== undefined &&
      projects.has(document.projectId)
    if (directProjectConnected || galleryConnected || documentConnected) {
      connectedFileIds.add(file.id)
    } else if (
      file.projectId !== null ||
      file.galleryItemId !== null ||
      file.documentId !== null
    ) {
      issues.add(entityIdentity('File', file.id), {
        severity: 'warning',
        code: 'orphan-source-row',
        path: 'relations',
        message:
          'File relation does not reach a retained Project and remains evidence only',
      })
    }
  }

  const objectRecords: InvestmentProjectsPlanRecord[] = []
  const plannedObjects: InvestmentProjectsPlannedObject[] = []
  const connectedFiles = sourceRecords.files
    .filter(({ id }) => connectedFileIds.has(id))
    .sort((left, right) => left.id.localeCompare(right.id))
  for (const file of connectedFiles) {
    const identity = entityIdentity('File', file.id)
    if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/iu.test(file.mimetype)) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'mimetype',
        message: 'Connected File MIME type does not fit stored-object metadata',
      })
    }
    if (
      (file.projectId !== null || file.galleryItemId !== null) &&
      !file.mimetype.toLowerCase().startsWith('image/')
    ) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'mimetype',
        message: 'Project covers and Gallery items require an image MIME type',
      })
    }
    if (file.filename.trim().length === 0) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'filename',
        message: 'Connected File original filename is blank',
      })
    }
    if (!file.sourceObject) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'sourceObject',
        message: 'Connected File has no verified source-object evidence',
      })
      continue
    }
    if (
      file.legacySize !== null &&
      file.legacySize !== file.sourceObject.byteSize
    ) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'legacySize',
        message:
          'Connected File metadata size disagrees with actual source bytes',
      })
    }
    const objectId = targetIdFor(
      targetIdentity('investment-project-file', file.id),
    )
    const extension = targetExtension(file.filename, identity, issues)
    const objectKey = `originals/${source.manifest.municipalityId}/invest-projects/${objectId}${extension}`
    plannedObjects.push({
      source: file.sourceObject,
      target: {
        municipalityId: source.manifest.municipalityId,
        objectId,
        objectKey,
        mediaType: file.mimetype,
      },
    })
    objectRecords.push(
      record(targetIdentity('investment-project-file', file.id), {
        kind: 'stored-object',
        municipalityId: source.manifest.municipalityId,
        ownerFeature: 'invest-projects',
        objectKey,
        originalName: file.filename,
        mediaType: file.mimetype,
        sizeBytes: file.sourceObject.byteSize,
        sha256: file.sourceObject.sha256,
        state: 'ready',
        createdAt: canonicalTimestamp(file.createdAt),
        readyAt:
          file.updatedAt.localeCompare(file.createdAt) >= 0
            ? canonicalTimestamp(file.updatedAt)
            : canonicalTimestamp(file.createdAt),
      }),
    )
  }

  const projectRecords: InvestmentProjectsPlanRecord[] = []
  const addressRecords: InvestmentProjectsPlanRecord[] = []
  const projectTagRecords: InvestmentProjectsPlanRecord[] = []
  const galleryItemRecords: InvestmentProjectsPlanRecord[] = []
  const documentRecords: InvestmentProjectsPlanRecord[] = []
  const addressDecisions: InvestmentProjectsAddressDecision[] = []
  const today = dateInTimezone(
    source.manifest.capturedAt,
    source.manifest.sourceTimezone,
  )

  const seenProjectTags = new Set<string>()
  for (const relation of sourceRecords.projectTags) {
    const key = `${relation.projectId}\u001f${relation.tagId}`
    if (seenProjectTags.has(key)) {
      issues.add(entityIdentity('ProjectTag', key), {
        severity: 'blocker',
        code: 'invalid-relation',
        path: '_Tags',
        message: 'Project/Tag relation occurs more than once',
      })
    }
    seenProjectTags.add(key)
    if (!projects.has(relation.projectId) || !tags.has(relation.tagId)) {
      issues.add(entityIdentity('ProjectTag', key), {
        severity: 'blocker',
        code: 'invalid-reference',
        path: '_Tags',
        message: 'Project/Tag relation refers to a missing owner',
      })
      continue
    }
    projectTagRecords.push(
      record(targetIdentity('investment-project-tag-link', key), {
        kind: 'project-tag',
        projectId: targetIdFor(
          targetIdentity('investment-project', relation.projectId),
        ),
        tagId: targetIdFor(
          targetIdentity('investment-project-tag', relation.tagId),
        ),
      }),
    )
  }

  for (const address of sourceRecords.addresses) {
    if (
      address.singularProjectId !== null &&
      !projects.has(address.singularProjectId)
    ) {
      issues.add(entityIdentity('Address', address.id), {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'singularProjectId',
        message: 'Address singular relation refers to a missing Project',
      })
    }
    if (
      address.pluralProjectId !== null &&
      !projects.has(address.pluralProjectId)
    ) {
      issues.add(entityIdentity('Address', address.id), {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'pluralProjectId',
        message: 'Address plural relation refers to a missing Project',
      })
    }
    if (
      address.singularProjectId !== null &&
      address.pluralProjectId !== null &&
      address.singularProjectId !== address.pluralProjectId
    ) {
      issues.add(entityIdentity('Address', address.id), {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'project relations',
        message: 'One Address is linked to different singular/plural Projects',
      })
    }
    if (
      address.singularProjectId === null &&
      address.pluralProjectId === null
    ) {
      issues.add(entityIdentity('Address', address.id), {
        severity: 'warning',
        code: 'orphan-source-row',
        path: 'project relations',
        message:
          'Orphan Address is retained as source evidence and not imported',
      })
    }
  }

  for (const project of sourceRecords.projects) {
    const identity = entityIdentity('Project', project.id)
    const translation = ukrainianTranslation(
      project.translations,
      identity,
      issues,
    )
    const category = project.categoryId
      ? categories.get(project.categoryId)
      : undefined
    if (!category) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'categoryId',
        message: 'Project does not resolve exactly one required Category',
      })
    }
    if (
      project.fundingSourceId !== null &&
      !fundingSources.has(project.fundingSourceId)
    ) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'fundingSourceId',
        message: 'Project refers to a missing Funding source',
      })
    }
    exactTargetText(project.slug, {
      identity,
      path: 'slug',
      maximum: 160,
      required: true,
      issues,
    })
    if (!/^[a-z0-9_-]+$/u.test(project.slug)) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'slug',
        message: 'Project slug does not match the target route-key pattern',
      })
    }
    const title = exactTargetText(translation?.title ?? null, {
      identity,
      path: 'translations[uk].title',
      maximum: 100,
      required: true,
      issues,
    })
    const introduction = exactTargetText(translation?.introduction ?? null, {
      identity,
      path: 'translations[uk].introduction',
      maximum: 100,
      issues,
    })
    const projectNumber = exactTargetText(project.no, {
      identity,
      path: 'no',
      maximum: 20,
      issues,
    })
    const author = exactTargetText(project.author, {
      identity,
      path: 'author',
      maximum: 300,
      issues,
    })
    for (const [path, value] of [
      ['budget', project.budget],
      ['profitability', project.profitability],
      ['returnTerm', project.returnTerm],
    ] as const) {
      if (value < 0) {
        issues.add(identity, {
          severity: 'blocker',
          code: 'invalid-target-value',
          path,
          message: `${path} is negative and cannot be copied to the target`,
        })
      }
    }
    const creationOn = nullableDateInTimezone(
      project.creationDate,
      source.manifest.sourceTimezone,
    )
    const implementationOn = nullableDateInTimezone(
      project.implementationDate,
      source.manifest.sourceTimezone,
    )
    const completionOn = nullableDateInTimezone(
      project.completionDate,
      source.manifest.sourceTimezone,
    )
    if (
      (creationOn && implementationOn && creationOn > implementationOn) ||
      (implementationOn && completionOn && implementationOn > completionOn) ||
      (!implementationOn &&
        creationOn &&
        completionOn &&
        creationOn > completionOn)
    ) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-date-order',
        path: 'dates',
        message: 'Project dates violate the target chronological order',
      })
    }
    const progress = canonicalProgress(
      { implementationOn, completionOn },
      today,
    )
    if (project.state !== null && project.state !== progress) {
      issues.add(identity, {
        severity: 'warning',
        code: 'legacy-state-differs',
        path: 'state',
        message: `Stored state ${project.state} differs from canonical ${progress}`,
      })
    }
    const description = convertRichText(
      translation?.description ?? '',
      identity,
      'translations[uk].description',
      issues,
    )
    const keySteps =
      translation?.keySteps === null || translation?.keySteps === undefined
        ? null
        : convertRichText(
            translation.keySteps,
            identity,
            'translations[uk].keySteps',
            issues,
          )
    const covers = [...(coverFilesByProject.get(project.id) ?? [])].sort(
      (left, right) =>
        left.createdAt.localeCompare(right.createdAt) ||
        left.id.localeCompare(right.id),
    )
    if (covers.length > 1) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'mainImage',
        message:
          'Project has more than one File in the singular cover relation',
      })
    }

    projectRecords.push(
      record(targetIdentity('investment-project', project.id), {
        kind: 'project',
        slug: project.slug,
        projectNumber,
        title: title ?? '',
        introduction,
        descriptionJson: description.document,
        descriptionHtml: description.html,
        keyStepsJson: keySteps?.document ?? null,
        keyStepsHtml: keySteps?.html ?? null,
        categoryId: targetIdFor(
          targetIdentity(
            'investment-project-category',
            project.categoryId ?? 'missing',
          ),
        ),
        fundingSourceId:
          project.fundingSourceId === null
            ? null
            : targetIdFor(
                targetIdentity(
                  'investment-project-funding',
                  project.fundingSourceId,
                ),
              ),
        budgetAmount: String(project.budget),
        profitabilityPercent: project.profitability,
        paybackMonths: project.returnTerm,
        author,
        creationOn,
        implementationOn,
        completionOn,
        lifecycle: project.active === true ? 'published' : 'draft',
        coverObjectId:
          covers[0] === undefined
            ? null
            : targetIdFor(
                targetIdentity('investment-project-file', covers[0].id),
              ),
        revision: 0,
        createdAt: canonicalTimestamp(project.createdAt),
        updatedAt: canonicalTimestamp(project.updatedAt),
      }),
    )

    const selectedAddresses = canonicalAddressesForProject(
      project.id,
      sourceRecords.addresses,
      issues,
    )
    addressDecisions.push(selectedAddresses.decision)
    for (const [position, address] of selectedAddresses.addresses.entries()) {
      const addressIdentity = entityIdentity('Address', address.id)
      const latitude = address.lat === null ? null : Number(address.lat)
      const longitude = address.lon === null ? null : Number(address.lon)
      if (
        (latitude === null) !== (longitude === null) ||
        (latitude !== null && (latitude < -90 || latitude > 90)) ||
        (longitude !== null && (longitude < -180 || longitude > 180))
      ) {
        issues.add(addressIdentity, {
          severity: 'blocker',
          code: 'invalid-target-value',
          path: 'coordinates',
          message: 'Address coordinate pair does not fit target constraints',
        })
      }
      if (
        address.countryCode !== null &&
        !/^[A-Z]{2}$/u.test(address.countryCode)
      ) {
        issues.add(addressIdentity, {
          severity: 'blocker',
          code: 'invalid-target-value',
          path: 'countryCode',
          message: 'Address country code must already be uppercase ISO alpha-2',
        })
      }
      const territorialUnitId =
        address.cityId === null
          ? null
          : (territorialUnits.get(address.cityId) ?? null)
      for (const [path, value, maximum] of [
        ['postcode', address.postcode, 40],
        ['country', address.country, 200],
        ['city', address.city, 300],
        ['region', address.region, 300],
        ['district', address.district, 300],
        ['street', address.street, 300],
        ['building', address.building, 80],
        ['apartment', address.apartment, 80],
      ] as const) {
        if (value !== null && value.length > maximum) {
          issues.add(addressIdentity, {
            severity: 'blocker',
            code: 'invalid-target-value',
            path,
            message: `${path} is longer than the target column`,
          })
        }
      }
      addressRecords.push(
        record(targetIdentity('investment-project-address', address.id), {
          kind: 'address',
          projectId: targetIdFor(
            targetIdentity('investment-project', project.id),
          ),
          position,
          postcode: address.postcode,
          country: address.country,
          countryCode: address.countryCode,
          city: address.city,
          territorialUnitId,
          region: address.region,
          district: address.district,
          street: address.street,
          building: address.building,
          apartment: address.apartment,
          latitude,
          longitude,
          revision: 0,
          createdAt: canonicalTimestamp(address.createdAt),
          updatedAt: canonicalTimestamp(address.updatedAt),
        }),
      )
    }
  }

  for (const gallery of sourceRecords.galleries) {
    if (gallery.projectId === null) {
      issues.add(entityIdentity('Gallery', gallery.id), {
        severity: 'warning',
        code: 'orphan-source-row',
        path: 'projectId',
        message:
          'Orphan Gallery is retained as source evidence and not imported',
      })
    } else if (!projects.has(gallery.projectId)) {
      issues.add(entityIdentity('Gallery', gallery.id), {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'projectId',
        message: 'Gallery refers to a missing Project',
      })
    }
  }
  for (const project of sourceRecords.projects) {
    const projectGalleries = sourceRecords.galleries.filter(
      ({ projectId }) => projectId === project.id,
    )
    if (projectGalleries.length > 1) {
      issues.add(entityIdentity('Project', project.id), {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'gallery',
        message: 'Project has more than one singular Gallery relation',
      })
    }
  }

  const orderedGalleryItems = [...sourceRecords.galleryItems].sort(
    (left, right) =>
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
  )
  const galleryPositions = new Map<string, number>()
  for (const item of orderedGalleryItems) {
    const identity = entityIdentity('GalleryItem', item.id)
    const gallery = item.galleryId ? galleries.get(item.galleryId) : undefined
    if (!gallery?.projectId) {
      issues.add(identity, {
        severity: item.galleryId && !gallery ? 'blocker' : 'warning',
        code:
          item.galleryId && !gallery
            ? 'invalid-reference'
            : 'orphan-source-row',
        path: 'galleryId',
        message: 'Gallery item is not connected to a valid Project Gallery',
      })
      continue
    }
    const files = filesByGalleryItem.get(item.id) ?? []
    if (files.length !== 1) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'image',
        message: `Connected Gallery item must resolve one File, found ${files.length}`,
      })
      continue
    }
    const translation = ukrainianTranslation(
      item.translations,
      identity,
      issues,
    )
    const priorPosition = galleryPositions.get(gallery.id) ?? 0
    galleryPositions.set(gallery.id, priorPosition + 1)
    galleryItemRecords.push(
      record(targetIdentity('investment-project-gallery-item', item.id), {
        kind: 'gallery-item',
        projectId: targetIdFor(
          targetIdentity('investment-project', gallery.projectId),
        ),
        objectId: targetIdFor(
          targetIdentity('investment-project-file', files[0]?.id ?? 'missing'),
        ),
        caption: translation?.title ?? null,
        position: priorPosition,
        createdAt: canonicalTimestamp(item.createdAt),
        updatedAt: canonicalTimestamp(item.updatedAt),
      }),
    )
  }

  const orderedDocuments = [...sourceRecords.documents].sort(
    (left, right) =>
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
  )
  const documentPositions = new Map<string, number>()
  for (const document of orderedDocuments) {
    const identity = entityIdentity('Document', document.id)
    if (!document.projectId) {
      issues.add(identity, {
        severity: 'warning',
        code: 'orphan-source-row',
        path: 'projectId',
        message:
          'Orphan Document is retained as source evidence and not imported',
      })
      continue
    }
    if (!projects.has(document.projectId)) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'projectId',
        message: 'Document refers to a missing Project',
      })
      continue
    }
    const files = filesByDocument.get(document.id) ?? []
    if (files.length !== 1) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'file',
        message: `Connected Document must resolve one File, found ${files.length}`,
      })
      continue
    }
    const translation = ukrainianTranslation(
      document.translations,
      identity,
      issues,
    )
    const title = exactTargetText(translation?.title ?? null, {
      identity,
      path: 'translations[uk].title',
      maximum: 300,
      required: true,
      issues,
    })
    const position = documentPositions.get(document.projectId) ?? 0
    documentPositions.set(document.projectId, position + 1)
    documentRecords.push(
      record(targetIdentity('investment-project-document', document.id), {
        kind: 'document',
        projectId: targetIdFor(
          targetIdentity('investment-project', document.projectId),
        ),
        objectId: targetIdFor(
          targetIdentity('investment-project-file', files[0]?.id ?? 'missing'),
        ),
        title: title ?? '',
        position,
        createdAt: canonicalTimestamp(document.createdAt),
        updatedAt: canonicalTimestamp(document.updatedAt),
      }),
    )
  }

  const planRecords = [
    ...categoryRecords,
    ...fundingRecords,
    ...tagRecords,
    ...objectRecords,
    ...projectRecords,
    ...addressRecords,
    ...projectTagRecords,
    ...galleryItemRecords,
    ...documentRecords,
  ]
  const countKinds = [
    'category',
    'funding-source',
    'tag',
    'stored-object',
    'project',
    'address',
    'project-tag',
    'gallery-item',
    'document',
  ] as const
  const counts = Object.fromEntries(
    countKinds.map((kind) => [
      kind,
      planRecords.filter(({ value }) => value.kind === kind).length,
    ]),
  ) as Record<InvestmentProjectsMigrationValue['kind'], number>
  const budgets = sourceRecords.projects.map(({ budget }) => BigInt(budget))
  const minimum =
    budgets.length === 0 ? 0n : budgets.reduce((a, b) => (a < b ? a : b))
  const maximum =
    budgets.length === 0 ? 0n : budgets.reduce((a, b) => (a > b ? a : b))
  const sum = budgets.reduce((total, value) => total + value, 0n)
  const routes = [
    '/invest-projects',
    ...sourceRecords.projects
      .filter((project) => visibleProject(project, categories, fundingSources))
      .map(({ slug }) => `/invest-projects/${slug}`),
  ].sort()

  return {
    sourceVersion: source.manifest.sourceVersion,
    sourceAdapter: selectInvestmentProjectsSourceAdapter(
      source.manifest.sourceVersion,
    ),
    featureEnabled: source.manifest.featureAssignment === 'active',
    records: planRecords,
    objects: plannedObjects,
    issues: issues.values,
    counts,
    routes,
    addressDecisions,
    budget: {
      count: budgets.length,
      minimum: minimum.toString(),
      maximum: maximum.toString(),
      sum: sum.toString(),
    },
    sourceInventoryChecksum: checksumJson({
      sourceCounts: source.manifest.sourceCounts,
      translations: {
        categories: sourceRecords.categories.flatMap((row) => row.translations),
        fundingSources: sourceRecords.fundingSources.flatMap(
          (row) => row.translations,
        ),
        tags: sourceRecords.tags.flatMap((row) => row.translations),
        projects: sourceRecords.projects.flatMap((row) => row.translations),
        galleryItems: sourceRecords.galleryItems.flatMap(
          (row) => row.translations,
        ),
        documents: sourceRecords.documents.flatMap((row) => row.translations),
      },
      projectTags: sourceRecords.projectTags,
      addressDecisions,
      orphanAddressIds: sourceRecords.addresses
        .filter(
          (row) =>
            row.singularProjectId === null && row.pluralProjectId === null,
        )
        .map(({ id }) => id),
      orphanFileIds: sourceRecords.files
        .filter(
          (row) =>
            row.projectId === null &&
            row.galleryItemId === null &&
            row.documentId === null,
        )
        .map(({ id }) => id),
    } as unknown as JsonValue),
  }
}
