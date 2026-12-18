import { createHash } from 'node:crypto'

import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { ServicesImportError } from './services-error'
import { selectServicesSourceAdapter } from './services-version'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/)
const legacyIdSchema = z.string().min(1).max(200)
const timestampSchema = z.string().datetime({ offset: true })
const nullableLegacyIdSchema = legacyIdSchema.nullable()
const nullableText = (maximum: number) => z.string().max(maximum).nullable()

const timestamps = {
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

const translationBaseSchema = z
  .object({
    id: legacyIdSchema,
    lang: z.string().min(1).max(20),
    ...timestamps,
  })
  .strict()

const aboutTranslationSchema = translationBaseSchema
  .extend({ body: z.string().max(2_000_000) })
  .strict()

const sectionTranslationSchema = translationBaseSchema
  .extend({
    title: z.string().min(1).max(10_000),
    welcome: nullableText(2_000_000),
  })
  .strict()

const aboutSchema = z
  .object({
    id: legacyIdSchema,
    translations: z.array(aboutTranslationSchema).max(20),
    ...timestamps,
  })
  .strict()

const sectionSchema = z
  .object({
    id: legacyIdSchema,
    status: z.enum(['ACTIVE', 'INACTIVE']),
    slug: nullableText(500),
    icon: nullableText(500),
    sort: z.number().int().nullable(),
    parentId: nullableLegacyIdSchema,
    responsibleType: nullableText(200),
    responsibleId: nullableLegacyIdSchema,
    documentsTagId: nullableLegacyIdSchema,
    newsTagId: nullableLegacyIdSchema,
    translations: z.array(sectionTranslationSchema).max(20),
    ...timestamps,
  })
  .strict()

const externalItemSchema = z
  .object({
    id: legacyIdSchema,
    title: z.string().min(1).max(10_000),
    url: z.string().min(1).max(10_000),
    ...timestamps,
  })
  .strict()

const rateSchema = z
  .object({
    id: legacyIdSchema,
    title: z.string().min(1).max(10_000),
    unit: z.string().min(1).max(10_000),
    rate: z.string().min(1).max(10_000),
    note: nullableText(10_000),
    ...timestamps,
  })
  .strict()

const attachmentSchema = z
  .object({
    id: legacyIdSchema,
    title: nullableText(10_000),
    fileId: nullableLegacyIdSchema,
    ...timestamps,
  })
  .strict()

const fileSchema = z
  .object({
    id: legacyIdSchema,
    path: z.string().min(1).max(4_096),
    filename: z.string().min(1).max(1_024),
    mimetype: z.string().min(1).max(255),
    encoding: z.string().min(1).max(100),
    legacySize: z.number().int().nonnegative().nullable(),
    attachmentId: nullableLegacyIdSchema,
    sourceObject: z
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
      .strict(),
    ...timestamps,
  })
  .strict()

const mirrorSchema = z
  .object({
    entityId: legacyIdSchema,
    id: legacyIdSchema,
    ...timestamps,
  })
  .strict()

const relationIdsSchema = z.array(legacyIdSchema).max(100_000)

const serviceSchema = z
  .object({
    id: legacyIdSchema,
    slug: nullableText(500),
    status: z.enum(['ACTIVE', 'INACTIVE']),
    type: z.enum(['INTERNAL', 'EXTERNAL']),
    sectionId: nullableLegacyIdSchema,
    title: z.string().min(1).max(10_000),
    body: nullableText(2_000_000),
    howToGet: nullableText(2_000_000),
    externalUrl: nullableText(10_000),
    serviceTerm: nullableText(10_000),
    refusalGrounds: nullableText(2_000_000),
    results: nullableText(10_000),
    map: nullableText(10_000),
    onlineLinkIds: relationIdsSchema,
    regulatoryLinkIds: relationIdsSchema,
    rateIds: relationIdsSchema,
    templateIds: relationIdsSchema,
    providerMirrorEntityIds: relationIdsSchema,
    relatedDocumentMirrorEntityIds: relationIdsSchema,
    rateRegulationDocumentMirrorEntityIds: relationIdsSchema,
    ...timestamps,
  })
  .strict()

const resolvedReferenceSchema = z
  .object({
    legacyId: legacyIdSchema,
    targetId: z.string().uuid(),
  })
  .strict()

const resolvedReferencesSchema = z
  .object({
    communityStructureUnits: z.array(resolvedReferenceSchema).max(100_000),
    enterprises: z.array(resolvedReferenceSchema).max(100_000),
    newsTags: z.array(resolvedReferenceSchema).max(100_000),
    documentTags: z.array(resolvedReferenceSchema).max(100_000),
    documents: z.array(resolvedReferenceSchema).max(1_000_000),
  })
  .strict()

const servicesSourceRecordsSchema = z
  .object({
    abouts: z.array(aboutSchema).max(100),
    sections: z.array(sectionSchema).max(100_000),
    services: z.array(serviceSchema).max(1_000_000),
    externalItems: z.array(externalItemSchema).max(2_000_000),
    rates: z.array(rateSchema).max(1_000_000),
    attachments: z.array(attachmentSchema).max(1_000_000),
    files: z.array(fileSchema).max(1_000_000),
    documentMirrors: z.array(mirrorSchema).max(1_000_000),
    enterpriseMirrors: z.array(mirrorSchema).max(1_000_000),
    resolvedReferences: resolvedReferencesSchema,
  })
  .strict()

const sourceCountsSchema = z
  .object({
    About: z.number().int().nonnegative(),
    AboutTranslation: z.number().int().nonnegative(),
    Section: z.number().int().nonnegative(),
    SectionTranslation: z.number().int().nonnegative(),
    Service: z.number().int().nonnegative(),
    ExternalItem: z.number().int().nonnegative(),
    RateItem: z.number().int().nonnegative(),
    Attachment: z.number().int().nonnegative(),
    File: z.number().int().nonnegative(),
    DocumentsDocument: z.number().int().nonnegative(),
    EnterprisesRegistryEnterprise: z.number().int().nonnegative(),
    ServiceToEnterprisesRegistryEnterprise: z.number().int().nonnegative(),
    RegulatedServiceToDocumentsDocument: z.number().int().nonnegative(),
    ServiceToDocumentsDocument: z.number().int().nonnegative(),
  })
  .strict()

const manifestBaseSchema = z
  .object({
    format: z.literal('dosvit-services-export/v1'),
    snapshotKind: z.literal('full'),
    municipalityId: z.string().uuid(),
    featureAssignment: z.enum(['active', 'inactive']),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion: z.string().min(1).max(120),
    capturedAt: timestampSchema,
    sourceTimezone: z.string().min(1).max(100),
    schemaFingerprint: checksumSchema,
    tableNames: z.array(z.string().min(1).max(200)).max(100),
    abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(100),
    sourceCounts: sourceCountsSchema,
    recordsChecksum: checksumSchema,
    objectsChecksum: checksumSchema,
  })
  .strict()

const servicesSourceExportSchema = z
  .object({
    manifest: manifestBaseSchema,
    records: servicesSourceRecordsSchema,
  })
  .strict()

export type ServicesSourceExport = z.infer<typeof servicesSourceExportSchema>
export type ServicesSourceRecords = ServicesSourceExport['records']
export type VerifiedServicesSourceExport = {
  readonly rawChecksum: string
  readonly source: ServicesSourceExport & {
    readonly manifest: ServicesSourceExport['manifest'] & {
      readonly sourceVersion: '0.0.1-beta.18'
    }
  }
}

const toJsonValue = (value: unknown): JsonValue => value as JsonValue

/**
 * Canonicalized from the beta.18 Prisma schema and the inspected v1 migration
 * table metadata. A collector must fingerprint this exact physical shape.
 */
export const servicesBeta18SchemaInventory = {
  tables: {
    About: ['id', 'createdAt', 'updatedAt'],
    AboutTranslation: [
      'id',
      'lang',
      'body',
      'createdAt',
      'updatedAt',
      'aboutId',
    ],
    Attachment: ['id', 'title', 'createdAt', 'updatedAt', 'serviceId'],
    DocumentsDocument: ['id', 'createdAt', 'updatedAt', 'entityId'],
    EnterprisesRegistryEnterprise: ['id', 'createdAt', 'updatedAt', 'entityId'],
    ExternalItem: [
      'id',
      'title',
      'url',
      'createdAt',
      'updatedAt',
      'serviceId',
      'serviceOfServiceRegulationsId',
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
      'attachmentId',
    ],
    RateItem: [
      'id',
      'title',
      'unit',
      'rate',
      'note',
      'createdAt',
      'updatedAt',
      'serviceId',
    ],
    Section: [
      'id',
      'status',
      'slug',
      'icon',
      'sort',
      'responsibleType',
      'responsible',
      'documentsTagId',
      'newsTagId',
      'createdAt',
      'updatedAt',
      'parentId',
    ],
    SectionTranslation: [
      'id',
      'lang',
      'title',
      'welcome',
      'createdAt',
      'updatedAt',
      'sectionId',
    ],
    Service: [
      'id',
      'slug',
      'status',
      'type',
      'title',
      'body',
      'howToGet',
      'externalUrl',
      'serviceTerm',
      'refusalGrounds',
      'results',
      'map',
      'createdAt',
      'updatedAt',
      'sectionId',
    ],
    _RegulatedServiceToDocumentsDocument: ['A', 'B'],
    _ServiceToDocumentsDocument: ['A', 'B'],
    _ServiceToEnterprisesRegistryEnterprise: ['A', 'B'],
  },
  enums: {
    SERVICE_TYPE: ['EXTERNAL', 'INTERNAL'],
    STATUS: ['ACTIVE', 'INACTIVE'],
  },
  nullableColumns: {
    Attachment: ['title', 'serviceId'],
    DocumentsDocument: [],
    EnterprisesRegistryEnterprise: [],
    ExternalItem: ['serviceId', 'serviceOfServiceRegulationsId'],
    File: ['size', 'attachmentId'],
    RateItem: ['note', 'serviceId'],
    Section: [
      'slug',
      'icon',
      'sort',
      'responsibleType',
      'responsible',
      'documentsTagId',
      'newsTagId',
      'parentId',
    ],
    Service: [
      'slug',
      'sectionId',
      'body',
      'howToGet',
      'externalUrl',
      'serviceTerm',
      'refusalGrounds',
      'results',
      'map',
    ],
  },
  uniqueIndexes: [
    ['About', 'id'],
    ['AboutTranslation', 'id'],
    ['Attachment', 'id'],
    ['DocumentsDocument', 'entityId'],
    ['DocumentsDocument', 'id'],
    ['EnterprisesRegistryEnterprise', 'entityId'],
    ['EnterprisesRegistryEnterprise', 'id'],
    ['ExternalItem', 'id'],
    ['File', 'id'],
    ['RateItem', 'id'],
    ['Section', 'id'],
    ['Section', 'slug'],
    ['SectionTranslation', 'id'],
    ['Service', 'id'],
    ['Service', 'slug'],
  ],
  relationOrientation: {
    _RegulatedServiceToDocumentsDocument: {
      A: 'DocumentsDocument.entityId',
      B: 'Service.id',
    },
    _ServiceToDocumentsDocument: {
      A: 'DocumentsDocument.entityId',
      B: 'Service.id',
    },
    _ServiceToEnterprisesRegistryEnterprise: {
      A: 'EnterprisesRegistryEnterprise.entityId',
      B: 'Service.id',
    },
  },
} as const

export const servicesBeta18SchemaFingerprint = checksumJson(
  toJsonValue(servicesBeta18SchemaInventory),
)

export const servicesBeta18TableNames = Object.keys(
  servicesBeta18SchemaInventory.tables,
).sort()

export const checksumServicesSourceRecords = (
  records: ServicesSourceRecords,
): string => checksumJson(toJsonValue(records))

export const checksumServicesSourceObjects = (
  records: ServicesSourceRecords,
): string =>
  checksumJson(
    toJsonValue(
      records.files
        .map((file) => ({
          legacyId: file.id,
          storageArea: file.sourceObject.storageArea,
          objectKey: file.sourceObject.objectKey,
          byteSize: file.sourceObject.byteSize,
          sha256: file.sourceObject.sha256,
        }))
        .sort((left, right) => left.legacyId.localeCompare(right.legacyId)),
    ),
  )

const expectedSourceCounts = (
  records: ServicesSourceRecords,
): ServicesSourceExport['manifest']['sourceCounts'] => ({
  About: records.abouts.length,
  AboutTranslation: records.abouts.reduce(
    (count, about) => count + about.translations.length,
    0,
  ),
  Section: records.sections.length,
  SectionTranslation: records.sections.reduce(
    (count, section) => count + section.translations.length,
    0,
  ),
  Service: records.services.length,
  ExternalItem: records.externalItems.length,
  RateItem: records.rates.length,
  Attachment: records.attachments.length,
  File: records.files.length,
  DocumentsDocument: records.documentMirrors.length,
  EnterprisesRegistryEnterprise: records.enterpriseMirrors.length,
  ServiceToEnterprisesRegistryEnterprise: records.services.reduce(
    (count, service) => count + service.providerMirrorEntityIds.length,
    0,
  ),
  RegulatedServiceToDocumentsDocument: records.services.reduce(
    (count, service) =>
      count + service.rateRegulationDocumentMirrorEntityIds.length,
    0,
  ),
  ServiceToDocumentsDocument: records.services.reduce(
    (count, service) => count + service.relatedDocumentMirrorEntityIds.length,
    0,
  ),
})

const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(toJsonValue(left)) === checksumJson(toJsonValue(right))

export const parseServicesSourceExport = (
  input: unknown,
): VerifiedServicesSourceExport['source'] => {
  const source = servicesSourceExportSchema.parse(input)
  const sourceVersion = selectServicesSourceAdapter(
    source.manifest.sourceVersion,
  )
  if (source.manifest.schemaFingerprint !== servicesBeta18SchemaFingerprint) {
    throw new ServicesImportError(
      'SERVICES_SCHEMA_FINGERPRINT_MISMATCH',
      'Services source schema does not match the reviewed beta.18 fingerprint',
    )
  }
  if (
    !sameJson([...source.manifest.tableNames].sort(), servicesBeta18TableNames)
  ) {
    throw new ServicesImportError(
      'SERVICES_SCHEMA_TABLE_INVENTORY_MISMATCH',
      'Services source table inventory does not match the reviewed beta.18 tables',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      expectedSourceCounts(source.records),
    )
  ) {
    throw new ServicesImportError(
      'SERVICES_SOURCE_COUNT_MISMATCH',
      'Services source counts do not match the complete exported record graph',
    )
  }
  if (
    checksumServicesSourceRecords(source.records) !==
    source.manifest.recordsChecksum
  ) {
    throw new ServicesImportError(
      'SERVICES_RECORDS_CHECKSUM_MISMATCH',
      'Services source records do not match their embedded checksum',
    )
  }
  if (
    checksumServicesSourceObjects(source.records) !==
    source.manifest.objectsChecksum
  ) {
    throw new ServicesImportError(
      'SERVICES_OBJECTS_CHECKSUM_MISMATCH',
      'Services source object inventory does not match its embedded checksum',
    )
  }

  return {
    ...source,
    manifest: { ...source.manifest, sourceVersion },
  }
}

export const parseServicesSourceExportJson = (
  rawJson: string,
): VerifiedServicesSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new ServicesImportError(
      'SERVICES_EXPORT_JSON_INVALID',
      'Services source export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseServicesSourceExport(input),
  }
}
