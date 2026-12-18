import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { EnterprisesRegistryImportError } from './enterprises-registry-error'
import {
  type EnterprisesRegistrySourceVersion,
  enterprisesRegistryServingCommit,
  enterprisesRegistryServingDatamodelBlobs,
  enterprisesRegistryServingDatamodelTree,
  enterprisesRegistryServingRootTree,
  selectEnterprisesRegistrySourceAdapter,
} from './enterprises-registry-version'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const gitObject = z.string().regex(/^[a-f0-9]{40}$/u)
const legacyId = z.string().min(1).max(500)
const timestamp = z.string().datetime({ offset: true })
const nullableText = (maximum: number) => z.string().max(maximum).nullable()
const display = z.enum(['ACTIVE', 'INACTIVE']).nullable()
const status = z.enum(['ACTIVE', 'INACTIVE']).nullable()
const timestamps = { createdAt: timestamp, updatedAt: timestamp } as const

const translation = z
  .object({
    id: legacyId,
    ownerId: legacyId,
    lang: z.string().min(1).max(20),
    title: z.string().max(100_000),
    ...timestamps,
  })
  .strict()

const branch = z
  .object({
    id: legacyId,
    color: nullableText(500),
    display,
    ...timestamps,
  })
  .strict()

const ownershipType = z
  .object({ id: legacyId, display, ...timestamps })
  .strict()

const address = z
  .object({
    id: legacyId,
    latitude: z
      .string()
      .regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u)
      .nullable(),
    longitude: z
      .string()
      .regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u)
      .nullable(),
    postcode: nullableText(10_000),
    country: nullableText(10_000),
    countryCode: nullableText(10_000),
    city: nullableText(10_000),
    state: nullableText(10_000),
    district: nullableText(10_000),
    street: nullableText(10_000),
    building: nullableText(10_000),
    apartment: nullableText(10_000),
    ...timestamps,
  })
  .strict()

const enterprise = z
  .object({
    id: legacyId,
    slug: nullableText(500),
    status,
    branchId: legacyId.nullable(),
    employees: z.number().int().safe().nullable(),
    phones: z.array(z.string().max(10_000)).max(1_000),
    emails: z.array(z.string().max(10_000)).max(1_000),
    site: nullableText(10_000),
    edrpou: nullableText(10_000),
    propertyType: z
      .enum(['COMMUNAL', 'MUNICIPAL', 'PRIVATE', 'COOPERATIVE'])
      .nullable(),
    ownTypeId: legacyId.nullable(),
    cityId: legacyId,
    addressId: legacyId.nullable(),
    photoFileId: legacyId.nullable(),
    documentTempIds: z.array(legacyId).max(100_000),
    ...timestamps,
  })
  .strict()

const enterpriseTranslation = translation
  .omit({ ownerId: true })
  .extend({
    enterpriseId: legacyId,
    manager: nullableText(100_000),
    description: z.string().max(2_000_000),
  })
  .strict()

const schedule = z
  .object({
    id: legacyId,
    enterpriseId: legacyId.nullable(),
    dayOfWeek: z
      .enum([
        'MONDAY',
        'TUESDAY',
        'WEDNESDAY',
        'THURSDAY',
        'FRIDAY',
        'SATURDAY',
        'SUNDAY',
      ])
      .nullable(),
    workingDays: nullableText(10_000),
    workingTime: z.array(z.string().max(10_000)).max(100),
    ...timestamps,
  })
  .strict()

const product = z
  .object({
    id: legacyId,
    enterpriseId: legacyId.nullable(),
    type: z.enum(['PRODUCT', 'SERVICE']).nullable(),
    status,
    ...timestamps,
  })
  .strict()

const productTranslation = translation
  .omit({ ownerId: true })
  .extend({
    productId: legacyId,
    description: z.string().max(2_000_000),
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
      .max(500 * 1024 * 1024),
    sha256: checksum,
    mediaType: z
      .string()
      .min(3)
      .max(255)
      .regex(/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/iu),
    imageVerified: z.boolean(),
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
    sourceObject: sourceObject.nullable(),
    ...timestamps,
  })
  .strict()

const attachment = z
  .object({
    id: legacyId,
    enterpriseId: legacyId.nullable(),
    fileId: legacyId.nullable(),
    ...timestamps,
  })
  .strict()

const galleryItem = z
  .object({
    id: legacyId,
    enterpriseId: legacyId.nullable(),
    fileId: legacyId.nullable(),
    ...timestamps,
  })
  .strict()

const galleryTranslation = z
  .object({
    id: legacyId,
    galleryItemId: legacyId,
    lang: z.string().min(1).max(20),
    description: z.string().max(2_000_000),
    ...timestamps,
  })
  .strict()

const documentMirror = z
  .object({ id: legacyId, documentId: legacyId, ...timestamps })
  .strict()

const documentEdge = z
  .object({ enterpriseId: legacyId, documentMirrorId: legacyId })
  .strict()

const recordsSchema = z
  .object({
    branches: z.array(branch).max(100_000),
    branchTranslations: z.array(translation).max(1_000_000),
    ownershipTypes: z.array(ownershipType).max(100_000),
    ownershipTypeTranslations: z.array(translation).max(1_000_000),
    addresses: z.array(address).max(1_000_000),
    enterprises: z.array(enterprise).max(1_000_000),
    enterpriseTranslations: z.array(enterpriseTranslation).max(5_000_000),
    schedules: z.array(schedule).max(5_000_000),
    products: z.array(product).max(5_000_000),
    productTranslations: z.array(productTranslation).max(10_000_000),
    files: z.array(file).max(10_000_000),
    attachments: z.array(attachment).max(10_000_000),
    galleryItems: z.array(galleryItem).max(10_000_000),
    galleryTranslations: z.array(galleryTranslation).max(10_000_000),
    documentMirrors: z.array(documentMirror).max(10_000_000),
    documentEdges: z.array(documentEdge).max(20_000_000),
  })
  .strict()

export const enterprisesRegistryServingSchemaInventory = {
  models: {
    Branch: ['id', 'color', 'display', 'createdAt', 'updatedAt'],
    BranchTranslation: [
      'id',
      'branch',
      'lang',
      'title',
      'createdAt',
      'updatedAt',
    ],
    DocumentsDocument: ['id', 'entityId', 'createdAt', 'updatedAt'],
    Enterprise: [
      'id',
      'slug',
      'status',
      'branch',
      'employees',
      'phones',
      'emails',
      'site',
      'edrpou',
      'propertyType',
      'ownType',
      'city',
      'address',
      'schedule',
      'photo',
      'files',
      'products',
      'gallery',
      'documents_temp',
      'documents',
      'translations',
      'createdAt',
      'updatedAt',
    ],
    EnterpriseAttachment: ['id', 'file', 'createdAt', 'updatedAt'],
    EnterpriseTranslation: [
      'id',
      'enterprise',
      'lang',
      'title',
      'manager',
      'description',
      'createdAt',
      'updatedAt',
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
    ],
    GalleryItem: [
      'id',
      'enterprise',
      'file',
      'translations',
      'createdAt',
      'updatedAt',
    ],
    GalleryItemTranslation: [
      'id',
      'item',
      'lang',
      'description',
      'createdAt',
      'updatedAt',
    ],
    GeocodingAddress: [
      'id',
      'lat',
      'lon',
      'postcode',
      'country',
      'country_code',
      'city',
      'state',
      'district',
      'street',
      'building',
      'apartment',
      'createdAt',
      'updatedAt',
    ],
    OwnType: ['id', 'display', 'createdAt', 'updatedAt'],
    OwnTypeTranslation: [
      'id',
      'propertyType',
      'lang',
      'title',
      'createdAt',
      'updatedAt',
    ],
    Product: [
      'id',
      'type',
      'status',
      'enterprise',
      'translations',
      'createdAt',
      'updatedAt',
    ],
    ProductTranslation: [
      'id',
      'product',
      'lang',
      'title',
      'description',
      'createdAt',
      'updatedAt',
    ],
    Schedule: [
      'id',
      'dayOfWeek',
      'workingDays',
      'workingTime',
      'createdAt',
      'updatedAt',
    ],
  },
  enums: {
    DISPLAY_STATUS: ['ACTIVE', 'INACTIVE'],
    DayOfWeek: [
      'MONDAY',
      'TUESDAY',
      'WEDNESDAY',
      'THURSDAY',
      'FRIDAY',
      'SATURDAY',
      'SUNDAY',
    ],
    ProductType: ['PRODUCT', 'SERVICE'],
    PropertyType: ['COMMUNAL', 'MUNICIPAL', 'PRIVATE', 'COOPERATIVE'],
    Status: ['ACTIVE', 'INACTIVE'],
  },
  relationOrientation: {
    DocumentsDocumentToEnterprise:
      'A=DocumentsDocument.entityId;B=Enterprise.id',
    EnterpriseAttachmentToFile: 'A=EnterpriseAttachment.id;B=File.id',
    EnterprisePhoto: 'A=Enterprise.id;B=File.id',
    FileToGalleryItem: 'A=File.id;B=GalleryItem.id',
  },
} as const

export const enterprisesRegistryServingSchemaFingerprint = checksumJson(
  enterprisesRegistryServingSchemaInventory as unknown as JsonValue,
)

export const enterprisesRegistryExpectedBusinessTables = [
  'Branch',
  'BranchTranslation',
  'DocumentsDocument',
  'Enterprise',
  'EnterpriseAttachment',
  'EnterpriseTranslation',
  'Enterprise_documents_temp',
  'Enterprise_emails',
  'Enterprise_phones',
  'File',
  'GalleryItem',
  'GalleryItemTranslation',
  'GeocodingAddress',
  'OwnType',
  'OwnTypeTranslation',
  'Product',
  'ProductTranslation',
  'Schedule',
  'Schedule_workingTime',
  '_BranchTranslation',
  '_DocumentsDocumentToEnterprise',
  '_EnterpriseAddress',
  '_EnterpriseAttachmentToFile',
  '_EnterpriseFiles',
  '_EnterpriseGallery',
  '_EnterprisePhoto',
  '_EnterpriseProduction',
  '_EnterpriseSchedule',
  '_EnterpriseTranslation',
  '_Enterprises2Branch',
  '_Enterprises2OwnType',
  '_FileToGalleryItem',
  '_GalleryItemTranslation',
  '_OwnTypeTranslation',
  '_ProductTranslation',
] as const

const sourceCountsSchema = z.record(z.string(), z.number().int().nonnegative())

const sourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-enterprises-registry-export/v1'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive', 'installing']),
        coreAssignment: z
          .object({
            assignmentId: z.number().int().positive(),
            applicationVersionId: z.literal(1197),
            slug: z.literal('enterprises-registry'),
            status: z.enum(['active', 'inactive', 'installing']),
            favorite: z.boolean(),
            migrateFromAssignmentId: z.number().int().positive().nullable(),
            createdAt: timestamp,
            updatedAt: timestamp,
          })
          .strict(),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.string().min(1).max(120),
        sourceCommit: gitObject,
        sourceRootTree: gitObject,
        capturedAt: timestamp,
        sourceTimezone: z.string().min(1).max(100),
        timestampPolicy: z.literal('mysql-local-converted-to-offset-instants'),
        datamodelTreeFingerprint: gitObject,
        datamodelBlobFingerprints: z
          .object({
            'branch.graphql': gitObject,
            'display.graphql': gitObject,
            'enterprise.graphql': gitObject,
            'enterpriseAttachment.graphql': gitObject,
            'file.graphql': gitObject,
            'gallery.graphql': gitObject,
            'geo.graphql': gitObject,
            'ownType.graphql': gitObject,
            'product.graphql': gitObject,
            'productType.graphql': gitObject,
            'schedule.graphql': gitObject,
            'status.graphql': gitObject,
          })
          .strict(),
        schemaInventoryFingerprint: checksum,
        businessTableNames: z.array(z.string().min(1).max(200)).max(100),
        unexpectedBusinessTables: z
          .array(z.string().min(1).max(200))
          .max(1_000),
        abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(1_000),
        v2ResidueTables: z.array(z.string().min(1).max(200)).max(1_000),
        relationAnomalies: z.array(z.string().min(1).max(1_000)).max(10_000),
        scalarListAnomalies: z.array(z.string().min(1).max(1_000)).max(10_000),
        snapshotAnomalies: z.array(z.string().min(1).max(1_000)).max(10_000),
        sourceCounts: sourceCountsSchema,
        recordsChecksum: checksum,
        objectsChecksum: checksum,
      })
      .strict(),
    schemaInventory: z.unknown(),
    records: recordsSchema,
  })
  .strict()

export type EnterprisesRegistrySourceExport = z.infer<typeof sourceExportSchema>
export type EnterprisesRegistrySourceRecords =
  EnterprisesRegistrySourceExport['records']
export type VerifiedEnterprisesRegistrySourceExport = {
  readonly rawChecksum: string
  readonly source: EnterprisesRegistrySourceExport & {
    readonly manifest: EnterprisesRegistrySourceExport['manifest'] & {
      readonly sourceVersion: EnterprisesRegistrySourceVersion
      readonly featureAssignment: 'active' | 'inactive'
      readonly coreAssignment: EnterprisesRegistrySourceExport['manifest']['coreAssignment'] & {
        readonly status: 'active' | 'inactive'
      }
    }
  }
}

const asJson = (value: unknown): JsonValue => value as JsonValue

export const createEnterprisesRegistrySourceCounts = (
  records: EnterprisesRegistrySourceRecords,
): Readonly<Record<string, number>> => ({
  Branch: records.branches.length,
  BranchTranslation: records.branchTranslations.length,
  DocumentsDocument: records.documentMirrors.length,
  Enterprise: records.enterprises.length,
  EnterpriseAttachment: records.attachments.length,
  EnterpriseTranslation: records.enterpriseTranslations.length,
  File: records.files.length,
  GalleryItem: records.galleryItems.length,
  GalleryItemTranslation: records.galleryTranslations.length,
  GeocodingAddress: records.addresses.length,
  OwnType: records.ownershipTypes.length,
  OwnTypeTranslation: records.ownershipTypeTranslations.length,
  Product: records.products.length,
  ProductTranslation: records.productTranslations.length,
  Schedule: records.schedules.length,
  _DocumentsDocumentToEnterprise: records.documentEdges.length,
  _BranchTranslation: records.branchTranslations.length,
  _EnterpriseAddress: records.enterprises.filter(
    ({ addressId }) => addressId !== null,
  ).length,
  _EnterpriseAttachmentToFile: records.attachments.filter(
    ({ fileId }) => fileId !== null,
  ).length,
  _EnterpriseFiles: records.attachments.filter(
    ({ enterpriseId }) => enterpriseId !== null,
  ).length,
  _EnterpriseGallery: records.galleryItems.filter(
    ({ enterpriseId }) => enterpriseId !== null,
  ).length,
  _EnterprisePhoto: records.enterprises.filter(
    ({ photoFileId }) => photoFileId !== null,
  ).length,
  _EnterpriseProduction: records.products.filter(
    ({ enterpriseId }) => enterpriseId !== null,
  ).length,
  _EnterpriseSchedule: records.schedules.filter(
    ({ enterpriseId }) => enterpriseId !== null,
  ).length,
  _EnterpriseTranslation: records.enterpriseTranslations.length,
  _Enterprises2Branch: records.enterprises.filter(
    ({ branchId }) => branchId !== null,
  ).length,
  _Enterprises2OwnType: records.enterprises.filter(
    ({ ownTypeId }) => ownTypeId !== null,
  ).length,
  _FileToGalleryItem: records.galleryItems.filter(
    ({ fileId }) => fileId !== null,
  ).length,
  _GalleryItemTranslation: records.galleryTranslations.length,
  _OwnTypeTranslation: records.ownershipTypeTranslations.length,
  _ProductTranslation: records.productTranslations.length,
  Enterprise_documents_temp: records.enterprises.reduce(
    (sum, enterpriseRecord) => sum + enterpriseRecord.documentTempIds.length,
    0,
  ),
  Enterprise_emails: records.enterprises.reduce(
    (sum, enterpriseRecord) => sum + enterpriseRecord.emails.length,
    0,
  ),
  Enterprise_phones: records.enterprises.reduce(
    (sum, enterpriseRecord) => sum + enterpriseRecord.phones.length,
    0,
  ),
  Schedule_workingTime: records.schedules.reduce(
    (sum, scheduleRecord) => sum + scheduleRecord.workingTime.length,
    0,
  ),
})

const fail = (code: string, message: string): never => {
  throw new EnterprisesRegistryImportError(code, message)
}

export const parseEnterprisesRegistrySourceExport = (
  input: unknown,
): VerifiedEnterprisesRegistrySourceExport => {
  let decoded: unknown = input
  if (typeof input === 'string') {
    try {
      decoded = JSON.parse(input) as unknown
    } catch {
      return fail(
        'ENTERPRISES_REGISTRY_SOURCE_JSON_INVALID',
        'Enterprises Registry source export is not valid JSON',
      )
    }
  }
  const parsed = sourceExportSchema.safeParse(decoded)
  if (!parsed.success) {
    return fail(
      'ENTERPRISES_REGISTRY_SOURCE_SHAPE_INVALID',
      'Enterprises Registry source export does not match the strict schema',
    )
  }
  const source = parsed.data
  if (
    source.manifest.featureAssignment === 'installing' ||
    source.manifest.coreAssignment.status === 'installing'
  ) {
    return fail(
      'ENTERPRISES_REGISTRY_TRANSITION_SOURCE_UNRESOLVED',
      'Installing-only Enterprises Registry assignment has no authoritative source disposition',
    )
  }
  if (
    source.manifest.featureAssignment !== source.manifest.coreAssignment.status
  ) {
    return fail(
      'ENTERPRISES_REGISTRY_CORE_ASSIGNMENT_MISMATCH',
      'Enterprises Registry feature state disagrees with Core assignment evidence',
    )
  }
  selectEnterprisesRegistrySourceAdapter(source.manifest.sourceVersion)
  if (
    source.manifest.sourceCommit !== enterprisesRegistryServingCommit ||
    source.manifest.sourceRootTree !== enterprisesRegistryServingRootTree ||
    source.manifest.datamodelTreeFingerprint !==
      enterprisesRegistryServingDatamodelTree ||
    checksumJson(asJson(source.manifest.datamodelBlobFingerprints)) !==
      checksumJson(asJson(enterprisesRegistryServingDatamodelBlobs))
  ) {
    return fail(
      'ENTERPRISES_REGISTRY_SOURCE_GIT_FINGERPRINT_MISMATCH',
      'Enterprises Registry source Git identity differs from the reviewed serving release',
    )
  }
  if (
    source.manifest.schemaInventoryFingerprint !==
      enterprisesRegistryServingSchemaFingerprint ||
    checksumJson(asJson(source.schemaInventory)) !==
      enterprisesRegistryServingSchemaFingerprint
  ) {
    return fail(
      'ENTERPRISES_REGISTRY_SCHEMA_FINGERPRINT_MISMATCH',
      'Enterprises Registry schema inventory differs from the reviewed final datamodel',
    )
  }
  const tables = [...source.manifest.businessTableNames].sort()
  if (
    checksumJson(asJson(tables)) !==
      checksumJson(
        asJson([...enterprisesRegistryExpectedBusinessTables].sort()),
      ) ||
    source.manifest.unexpectedBusinessTables.length > 0 ||
    source.manifest.abandonedPrefixedTables.length > 0 ||
    source.manifest.v2ResidueTables.length > 0 ||
    source.manifest.relationAnomalies.length > 0 ||
    source.manifest.scalarListAnomalies.length > 0 ||
    source.manifest.snapshotAnomalies.length > 0
  ) {
    return fail(
      'ENTERPRISES_REGISTRY_TABLE_INVENTORY_MISMATCH',
      'Enterprises Registry source contains missing, unexpected, abandoned, or v2 residue tables',
    )
  }
  if (
    checksumJson(asJson(source.manifest.sourceCounts)) !==
    checksumJson(asJson(createEnterprisesRegistrySourceCounts(source.records)))
  ) {
    return fail(
      'ENTERPRISES_REGISTRY_SOURCE_COUNT_MISMATCH',
      'Enterprises Registry source counts disagree with exported records',
    )
  }
  if (
    source.manifest.recordsChecksum !== checksumJson(asJson(source.records))
  ) {
    return fail(
      'ENTERPRISES_REGISTRY_RECORDS_CHECKSUM_MISMATCH',
      'Enterprises Registry records disagree with the immutable snapshot checksum',
    )
  }
  const objectEvidence = source.records.files
    .filter(({ sourceObject: object }) => object !== null)
    .map(({ id, sourceObject: object }) => ({ id, sourceObject: object }))
  if (
    source.manifest.objectsChecksum !== checksumJson(asJson(objectEvidence))
  ) {
    return fail(
      'ENTERPRISES_REGISTRY_OBJECTS_CHECKSUM_MISMATCH',
      'Enterprises Registry object evidence disagrees with the immutable snapshot checksum',
    )
  }
  return {
    rawChecksum: checksumJson(asJson(source)),
    source: source as VerifiedEnterprisesRegistrySourceExport['source'],
  }
}

export const parseEnterprisesRegistrySourceExportJson = (
  json: string,
): VerifiedEnterprisesRegistrySourceExport =>
  parseEnterprisesRegistrySourceExport(json)
