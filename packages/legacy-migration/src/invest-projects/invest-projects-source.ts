import { createHash } from 'node:crypto'

import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { InvestmentProjectsImportError } from './invest-projects-error'
import { selectInvestmentProjectsSourceAdapter } from './invest-projects-version'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/)
const legacyId = z.string().min(1).max(200)
const nullableLegacyId = legacyId.nullable()
const timestamp = z.string().datetime({ offset: true })
const nullableText = (maximum: number) => z.string().max(maximum).nullable()
const coordinate = z
  .union([z.number().finite(), z.string().regex(/^-?(?:\d+)(?:\.\d+)?$/)])
  .nullable()
const timestamps = { createdAt: timestamp, updatedAt: timestamp } as const

const translationBase = z
  .object({ id: legacyId, lang: z.string().min(1).max(20), ...timestamps })
  .strict()

const namedTranslation = translationBase
  .extend({ name: z.string().min(1).max(10_000) })
  .strict()

const category = z
  .object({
    id: legacyId,
    slug: z.string().min(1).max(500),
    color: nullableText(500),
    display: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    translations: z.array(namedTranslation).max(20),
    ...timestamps,
  })
  .strict()

const fundingSource = z
  .object({
    id: legacyId,
    display: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    translations: z.array(namedTranslation).max(20),
    ...timestamps,
  })
  .strict()

const tag = z
  .object({
    id: legacyId,
    translations: z.array(namedTranslation).max(20),
    ...timestamps,
  })
  .strict()

const projectTranslation = translationBase
  .extend({
    title: z.string().min(1).max(100_000),
    description: z.string().max(2_000_000),
    introduction: nullableText(100_000),
    keySteps: nullableText(2_000_000),
  })
  .strict()

const project = z
  .object({
    id: legacyId,
    no: nullableText(10_000),
    creationDate: timestamp.nullable(),
    implementationDate: timestamp.nullable(),
    completionDate: timestamp.nullable(),
    slug: z.string().min(1).max(500),
    categoryId: nullableLegacyId,
    fundingSourceId: nullableLegacyId,
    budget: z.number().int().safe(),
    profitability: z.number().int().safe(),
    returnTerm: z.number().int().safe(),
    author: nullableText(10_000),
    territorialUnit: nullableLegacyId,
    active: z.boolean().nullable(),
    state: z.enum(['NOT_STARTED', 'IMPLEMENTING', 'COMPLETED']).nullable(),
    translations: z.array(projectTranslation).max(20),
    ...timestamps,
  })
  .strict()

const address = z
  .object({
    id: legacyId,
    lat: coordinate,
    lon: coordinate,
    postcode: nullableText(10_000),
    country: nullableText(10_000),
    countryCode: nullableText(10_000),
    city: nullableText(10_000),
    cityId: nullableLegacyId,
    region: nullableText(10_000),
    district: nullableText(10_000),
    street: nullableText(10_000),
    building: nullableText(10_000),
    apartment: nullableText(10_000),
    singularProjectId: nullableLegacyId,
    pluralProjectId: nullableLegacyId,
    ...timestamps,
  })
  .strict()

const gallery = z
  .object({ id: legacyId, projectId: nullableLegacyId, ...timestamps })
  .strict()

const galleryItemTranslation = translationBase
  .extend({ title: nullableText(10_000) })
  .strict()

const galleryItem = z
  .object({
    id: legacyId,
    galleryId: nullableLegacyId,
    translations: z.array(galleryItemTranslation).max(20),
    ...timestamps,
  })
  .strict()

const documentTranslation = translationBase
  .extend({ title: z.string().min(1).max(10_000) })
  .strict()

const document = z
  .object({
    id: legacyId,
    projectId: nullableLegacyId,
    translations: z.array(documentTranslation).max(20),
    ...timestamps,
  })
  .strict()

const sourceObject = z
  .object({
    storageArea: z.string().min(1).max(200),
    objectKey: z.string().min(1).max(4_096),
    byteSize: z
      .number()
      .int()
      .positive()
      .max(100 * 1024 * 1024),
    sha256: checksumSchema,
  })
  .strict()

const file = z
  .object({
    id: legacyId,
    path: z.string().min(1).max(4_096),
    filename: z.string().min(1).max(1_024),
    mimetype: z.string().min(1).max(255),
    encoding: z.string().min(1).max(100),
    legacySize: z.number().int().nonnegative().nullable(),
    documentId: nullableLegacyId,
    galleryItemId: nullableLegacyId,
    projectId: nullableLegacyId,
    sourceObject: sourceObject.nullable(),
    ...timestamps,
  })
  .strict()

const projectTag = z.object({ projectId: legacyId, tagId: legacyId }).strict()

const territorialUnitMapping = z
  .object({ legacyId, targetId: z.string().uuid() })
  .strict()

const recordsSchema = z
  .object({
    categories: z.array(category).max(100_000),
    fundingSources: z.array(fundingSource).max(100_000),
    tags: z.array(tag).max(100_000),
    projects: z.array(project).max(1_000_000),
    addresses: z.array(address).max(2_000_000),
    projectTags: z.array(projectTag).max(5_000_000),
    galleries: z.array(gallery).max(1_000_000),
    galleryItems: z.array(galleryItem).max(5_000_000),
    documents: z.array(document).max(5_000_000),
    files: z.array(file).max(10_000_000),
    resolvedTerritorialUnits: z.array(territorialUnitMapping).max(1_000_000),
  })
  .strict()

const sourceCountsSchema = z
  .object({
    Address: z.number().int().nonnegative(),
    Category: z.number().int().nonnegative(),
    CategoryTranslation: z.number().int().nonnegative(),
    Document: z.number().int().nonnegative(),
    DocumentTranslation: z.number().int().nonnegative(),
    File: z.number().int().nonnegative(),
    Funding: z.number().int().nonnegative(),
    FundingTranslation: z.number().int().nonnegative(),
    Gallery: z.number().int().nonnegative(),
    GalleryItem: z.number().int().nonnegative(),
    GalleryItemTranslation: z.number().int().nonnegative(),
    Project: z.number().int().nonnegative(),
    ProjectTranslation: z.number().int().nonnegative(),
    Tag: z.number().int().nonnegative(),
    TagTranslation: z.number().int().nonnegative(),
    _Tags: z.number().int().nonnegative(),
  })
  .strict()

const sourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-invest-projects-export/v1'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.string().min(1).max(120),
        capturedAt: timestamp,
        sourceTimezone: z.string().min(1).max(100),
        schemaFingerprint: checksumSchema,
        tableNames: z.array(z.string().min(1).max(200)).max(100),
        abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(100),
        sourceCounts: sourceCountsSchema,
        recordsChecksum: checksumSchema,
        objectsChecksum: checksumSchema,
      })
      .strict(),
    records: recordsSchema,
  })
  .strict()

export type InvestmentProjectsSourceExport = z.infer<typeof sourceExportSchema>
export type InvestmentProjectsSourceRecords =
  InvestmentProjectsSourceExport['records']
export type VerifiedInvestmentProjectsSourceExport = {
  readonly rawChecksum: string
  readonly source: InvestmentProjectsSourceExport & {
    readonly manifest: InvestmentProjectsSourceExport['manifest'] & {
      readonly sourceVersion: '2.1.2-beta.5' | '2.1.2-beta.7'
    }
  }
}

const toJson = (value: unknown): JsonValue => value as JsonValue

/**
 * Canonicalized from the Prisma 1.34 beta.5/beta.7 models and the checked-in
 * v1 branch's generated physical-table migrations. A real collector must
 * fingerprint these exact columns, nullability, keys, enums, and relation
 * orientation before producing an export.
 */
export const investmentProjectsServingSchemaInventory = {
  tables: {
    Address: [
      'id',
      'lat',
      'lon',
      'postcode',
      'country',
      'country_code',
      'city',
      'city_id',
      'state',
      'district',
      'street',
      'building',
      'apartment',
      'createdAt',
      'updatedAt',
      'projectId',
      'projectOfProjectAddressesId',
    ],
    Category: ['id', 'slug', 'color', 'display', 'createdAt', 'updatedAt'],
    CategoryTranslation: [
      'id',
      'lang',
      'name',
      'createdAt',
      'updatedAt',
      'categoryId',
    ],
    Document: ['id', 'createdAt', 'updatedAt', 'projectId'],
    DocumentTranslation: [
      'id',
      'lang',
      'title',
      'createdAt',
      'updatedAt',
      'documentId',
    ],
    File: [
      'id',
      'path',
      'filename',
      'mimetype',
      'encoding',
      'size',
      'createdAt',
      'updatedAt',
      'documentId',
      'galleryItemId',
      'projectId',
    ],
    Funding: ['id', 'display', 'createdAt', 'updatedAt'],
    FundingTranslation: [
      'id',
      'lang',
      'name',
      'createdAt',
      'updatedAt',
      'fundingId',
    ],
    Gallery: ['id', 'createdAt', 'updatedAt', 'projectId'],
    GalleryItem: ['id', 'createdAt', 'updatedAt', 'galleryId'],
    GalleryItemTranslation: [
      'id',
      'lang',
      'title',
      'createdAt',
      'updatedAt',
      'galleryItemId',
    ],
    Project: [
      'id',
      'no',
      'createdAt',
      'updatedAt',
      'creationDate',
      'implementationDate',
      'completionDate',
      'slug',
      'budget',
      'profitability',
      'returnTerm',
      'author',
      'territorialUnit',
      'active',
      'state',
      'categoryId',
      'fundingSourceId',
    ],
    ProjectTranslation: [
      'id',
      'lang',
      'title',
      'description',
      'introduction',
      'keySteps',
      'createdAt',
      'updatedAt',
      'projectId',
    ],
    Tag: ['id', 'createdAt', 'updatedAt'],
    TagTranslation: ['id', 'lang', 'name', 'createdAt', 'updatedAt', 'tagId'],
    _Tags: ['A', 'B'],
  },
  enums: {
    DISPLAY_STATUS: ['ACTIVE', 'INACTIVE'],
    ProjectState: ['COMPLETED', 'IMPLEMENTING', 'NOT_STARTED'],
  },
  nullableColumns: {
    Address: [
      'lat',
      'lon',
      'postcode',
      'country',
      'country_code',
      'city',
      'city_id',
      'state',
      'district',
      'street',
      'building',
      'apartment',
      'projectId',
      'projectOfProjectAddressesId',
    ],
    Category: ['color', 'display'],
    Document: ['projectId'],
    File: ['size', 'documentId', 'galleryItemId', 'projectId'],
    Funding: ['display'],
    Gallery: ['projectId'],
    GalleryItem: ['galleryId'],
    GalleryItemTranslation: ['title'],
    Project: [
      'no',
      'creationDate',
      'implementationDate',
      'completionDate',
      'author',
      'territorialUnit',
      'active',
      'state',
      'fundingSourceId',
    ],
    ProjectTranslation: ['introduction', 'keySteps', 'projectId'],
  },
  uniqueIndexes: [
    ['Address', 'id'],
    ['Category', 'id'],
    ['Category', 'slug'],
    ['CategoryTranslation', 'id'],
    ['Document', 'id'],
    ['DocumentTranslation', 'id'],
    ['File', 'id'],
    ['Funding', 'id'],
    ['FundingTranslation', 'id'],
    ['Gallery', 'id'],
    ['GalleryItem', 'id'],
    ['GalleryItemTranslation', 'id'],
    ['Project', 'id'],
    ['Project', 'slug'],
    ['ProjectTranslation', 'id'],
    ['Tag', 'id'],
    ['TagTranslation', 'id'],
  ],
  relationOrientation: {
    'Address.projectId': 'Project.address',
    'Address.projectOfProjectAddressesId': 'Project.addresses',
    'Document.projectId': 'Project.documents',
    'File.documentId': 'Document.file',
    'File.galleryItemId': 'GalleryItem.image',
    'File.projectId': 'Project.mainImage',
    'Gallery.projectId': 'Project.gallery',
    'GalleryItem.galleryId': 'Gallery.items',
    '_Tags.A': 'Project.id',
    '_Tags.B': 'Tag.id',
  },
} as const

export const investmentProjectsServingSchemaFingerprint = checksumJson(
  toJson(investmentProjectsServingSchemaInventory),
)

export const investmentProjectsSchemaFingerprints = {
  '2.1.2-beta.5': investmentProjectsServingSchemaFingerprint,
  '2.1.2-beta.7': investmentProjectsServingSchemaFingerprint,
} as const

export const investmentProjectsServingTableNames = Object.keys(
  investmentProjectsServingSchemaInventory.tables,
).sort()

export const checksumInvestmentProjectsSourceRecords = (
  records: InvestmentProjectsSourceRecords,
): string => checksumJson(toJson(records))

export const checksumInvestmentProjectsSourceObjects = (
  records: InvestmentProjectsSourceRecords,
): string =>
  checksumJson(
    toJson(
      records.files
        .filter((file) => file.sourceObject !== null)
        .map((file) => ({ legacyId: file.id, ...file.sourceObject }))
        .sort((left, right) => left.legacyId.localeCompare(right.legacyId)),
    ),
  )

const expectedCounts = (
  records: InvestmentProjectsSourceRecords,
): InvestmentProjectsSourceExport['manifest']['sourceCounts'] => ({
  Address: records.addresses.length,
  Category: records.categories.length,
  CategoryTranslation: records.categories.reduce(
    (count, row) => count + row.translations.length,
    0,
  ),
  Document: records.documents.length,
  DocumentTranslation: records.documents.reduce(
    (count, row) => count + row.translations.length,
    0,
  ),
  File: records.files.length,
  Funding: records.fundingSources.length,
  FundingTranslation: records.fundingSources.reduce(
    (count, row) => count + row.translations.length,
    0,
  ),
  Gallery: records.galleries.length,
  GalleryItem: records.galleryItems.length,
  GalleryItemTranslation: records.galleryItems.reduce(
    (count, row) => count + row.translations.length,
    0,
  ),
  Project: records.projects.length,
  ProjectTranslation: records.projects.reduce(
    (count, row) => count + row.translations.length,
    0,
  ),
  Tag: records.tags.length,
  TagTranslation: records.tags.reduce(
    (count, row) => count + row.translations.length,
    0,
  ),
  _Tags: records.projectTags.length,
})

const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(toJson(left)) === checksumJson(toJson(right))

const assertTimezone = (timezone: string): void => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0))
  } catch {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_SOURCE_TIMEZONE_INVALID',
      'Investment Projects source timezone is not a supported IANA zone',
    )
  }
}

export const parseInvestmentProjectsSourceExport = (
  input: unknown,
): VerifiedInvestmentProjectsSourceExport['source'] => {
  const source = sourceExportSchema.parse(input)
  selectInvestmentProjectsSourceAdapter(source.manifest.sourceVersion)
  const sourceVersion = source.manifest.sourceVersion as
    | '2.1.2-beta.5'
    | '2.1.2-beta.7'
  const expectedFingerprint =
    investmentProjectsSchemaFingerprints[sourceVersion]
  if (source.manifest.schemaFingerprint !== expectedFingerprint) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_SCHEMA_FINGERPRINT_MISMATCH',
      'Investment Projects source schema does not match the reviewed serving fingerprint',
    )
  }
  if (
    !sameJson(
      [...source.manifest.tableNames].sort(),
      investmentProjectsServingTableNames,
    )
  ) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_SCHEMA_TABLE_INVENTORY_MISMATCH',
      'Investment Projects source table inventory has missing or unknown business tables',
    )
  }
  if (!sameJson(source.manifest.sourceCounts, expectedCounts(source.records))) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_SOURCE_COUNT_MISMATCH',
      'Investment Projects source counts do not match the complete exported graph',
    )
  }
  if (
    checksumInvestmentProjectsSourceRecords(source.records) !==
    source.manifest.recordsChecksum
  ) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_RECORDS_CHECKSUM_MISMATCH',
      'Investment Projects records do not match their embedded checksum',
    )
  }
  if (
    checksumInvestmentProjectsSourceObjects(source.records) !==
    source.manifest.objectsChecksum
  ) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_OBJECTS_CHECKSUM_MISMATCH',
      'Investment Projects object inventory does not match its embedded checksum',
    )
  }
  assertTimezone(source.manifest.sourceTimezone)
  return {
    ...source,
    manifest: { ...source.manifest, sourceVersion },
  }
}

export const parseInvestmentProjectsSourceExportJson = (
  rawJson: string,
): VerifiedInvestmentProjectsSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_EXPORT_JSON_INVALID',
      'Investment Projects source export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseInvestmentProjectsSourceExport(input),
  }
}
