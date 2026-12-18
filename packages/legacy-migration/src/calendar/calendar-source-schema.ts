import { z } from 'zod'

import { calendarServingVersion } from './calendar-version'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const gitObject = z.string().regex(/^[a-f0-9]{40}$/u)
const identifier = z.string().min(1).max(500)
const physicalIdentifier = z.string().min(1).max(200)
const timestamp = z.string().datetime({ offset: true })
const nullableText = (maximum: number) => z.string().max(maximum).nullable()

export const calendarMysqlDateTimeSchema = z
  .object({
    raw: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/u),
    instant: timestamp.refine(
      (value) => /(?:\.\d{1,6})?Z$/u.test(value),
      'MySQL instant evidence must be a UTC instant retaining at most microsecond precision',
    ),
  })
  .strict()

const timestamps = {
  createdAt: calendarMysqlDateTimeSchema,
  updatedAt: calendarMysqlDateTimeSchema,
} as const

const sourceObject = z
  .object({
    storageArea: z.enum(['calendar', 'galleries', 'attachments', 'inline']),
    objectKey: z.string().min(1).max(4_096),
    byteSize: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    sha256: checksum,
    mediaType: z.string().min(3).max(255),
    contentVerified: z.literal(true),
    imageVerified: z.boolean(),
    width: z.number().int().positive().max(100_000).nullable(),
    height: z.number().int().positive().max(100_000).nullable(),
  })
  .strict()

const event = z
  .object({
    id: identifier,
    status: z.enum(['ACTIVE', 'INACTIVE']),
    slug: z.string().max(10_000),
    sort: z.number().int().min(-2_147_483_648).max(2_147_483_647).nullable(),
    title: z.string().max(100_000),
    startDate: calendarMysqlDateTimeSchema,
    endDate: calendarMysqlDateTimeSchema,
    organizerType: nullableText(500),
    organizer: nullableText(500),
    signupForm: nullableText(10_000),
    description: nullableText(5_000_000),
    unitId: nullableText(500),
    newsTagId: nullableText(500),
    documentsTagId: nullableText(500),
    ...timestamps,
  })
  .strict()

const dictionary = z
  .object({
    id: identifier,
    status: z.enum(['ACTIVE', 'INACTIVE']),
    color: z.string().max(500),
    slug: z.string().max(10_000),
    ...timestamps,
  })
  .strict()

const dictionaryTranslation = z
  .object({
    id: identifier,
    lang: z.string().min(1).max(100),
    label: z.string().max(100_000),
    ...timestamps,
  })
  .strict()

const file = z
  .object({
    id: identifier,
    path: z.string().min(1).max(4_096),
    filename: z.string().min(1).max(1_024),
    mimetype: z.string().min(1).max(255),
    encoding: z.string().min(1).max(100),
    legacySize: z.number().int().nonnegative().nullable(),
    sourceObject: sourceObject.nullable(),
    ...timestamps,
  })
  .strict()

const address = z
  .object({
    id: identifier,
    lat: z.number().finite().nullable(),
    lon: z.number().finite().nullable(),
    postcode: nullableText(1_000),
    country: nullableText(1_000),
    countryCode: nullableText(1_000),
    city: nullableText(1_000),
    cityId: nullableText(500),
    state: nullableText(1_000),
    district: nullableText(1_000),
    street: nullableText(1_000),
    building: nullableText(1_000),
    apartment: nullableText(1_000),
    ...timestamps,
  })
  .strict()

const idAndTimestamps = z.object({ id: identifier, ...timestamps }).strict()

const galleryItemTranslation = z
  .object({
    id: identifier,
    lang: z.string().min(1).max(100),
    title: z.string().max(100_000),
    ...timestamps,
  })
  .strict()

const attachment = z
  .object({
    id: identifier,
    title: nullableText(100_000),
    ...timestamps,
  })
  .strict()

const edge = z
  .object({
    a: identifier,
    b: identifier,
  })
  .strict()

const inlineAsset = z
  .object({
    id: identifier,
    eventId: identifier,
    bodyImageIndex: z.number().int().nonnegative().max(100_000),
    sourceUrl: z.string().min(1).max(4_096),
    filename: z.string().min(1).max(1_024),
    altText: nullableText(1_000),
    sourceObject,
  })
  .strict()

export const calendarSourceRecordsSchema = z
  .object({
    events: z.array(event).max(5_000_000),
    types: z.array(dictionary).max(1_000_000),
    typeTranslations: z.array(dictionaryTranslation).max(5_000_000),
    tags: z.array(dictionary).max(1_000_000),
    tagTranslations: z.array(dictionaryTranslation).max(5_000_000),
    files: z.array(file).max(10_000_000),
    addresses: z.array(address).max(5_000_000),
    galleries: z.array(idAndTimestamps).max(5_000_000),
    galleryItems: z.array(idAndTimestamps).max(20_000_000),
    galleryItemTranslations: z.array(galleryItemTranslation).max(20_000_000),
    attachments: z.array(attachment).max(20_000_000),
    eventTypeEdges: z.array(edge).max(5_000_000),
    eventTagEdges: z.array(edge).max(20_000_000),
    eventPhotoEdges: z.array(edge).max(5_000_000),
    eventGalleryEdges: z.array(edge).max(5_000_000),
    eventLocationEdges: z.array(edge).max(5_000_000),
    eventAttachmentEdges: z.array(edge).max(20_000_000),
    attachmentFileEdges: z.array(edge).max(20_000_000),
    galleryItemEdges: z.array(edge).max(20_000_000),
    galleryItemFileEdges: z.array(edge).max(20_000_000),
    galleryItemTranslationEdges: z.array(edge).max(20_000_000),
    tagTranslationEdges: z.array(edge).max(5_000_000),
    typeTranslationEdges: z.array(edge).max(5_000_000),
    inlineAssets: z.array(inlineAsset).max(20_000_000),
  })
  .strict()

const physicalColumn = z
  .object({
    name: physicalIdentifier,
    ordinalPosition: z.number().int().positive().max(10_000),
    databaseType: z.string().min(1).max(500),
    nullable: z.boolean(),
    defaultExpression: z.string().max(2_000).nullable(),
    extra: z.string().max(500).nullable(),
    collation: z.string().min(1).max(200).nullable(),
  })
  .strict()

const physicalIndex = z
  .object({
    name: physicalIdentifier,
    kind: z.enum(['primary', 'unique', 'ordinary']),
    columns: z
      .array(
        z
          .object({
            name: physicalIdentifier,
            position: z.number().int().positive().max(10_000),
            prefixLength: z.number().int().nonnegative().nullable(),
            descending: z.boolean(),
          })
          .strict(),
      )
      .min(1)
      .max(1_000),
  })
  .strict()

const physicalForeignKey = z
  .object({
    name: physicalIdentifier,
    columns: z.array(physicalIdentifier).min(1).max(100),
    referencedTable: physicalIdentifier,
    referencedColumns: z.array(physicalIdentifier).min(1).max(100),
    updateRule: z.string().min(1).max(100),
    deleteRule: z.string().min(1).max(100),
  })
  .strict()

export const calendarPhysicalTableSchema = z
  .object({
    name: physicalIdentifier,
    engine: z.string().min(1).max(100),
    collation: z.string().min(1).max(200).nullable(),
    columns: z.array(physicalColumn).min(1).max(10_000),
    indexes: z.array(physicalIndex).max(10_000),
    foreignKeys: z.array(physicalForeignKey).max(10_000),
  })
  .strict()

const countRecord = z.record(z.string(), z.number().int().nonnegative())
const checksumRecord = z.record(z.string(), checksum)

export const calendarSourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-calendar-export/v1'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        coreAssignment: z
          .object({
            assignmentId: z.number().int().positive(),
            applicationVersionId: z.literal(1157),
            slug: z.literal('calendar'),
            status: z.enum(['active', 'inactive']),
            favorite: z.boolean(),
            migrateFromAssignmentId: z.number().int().positive().nullable(),
            createdAt: timestamp,
            updatedAt: timestamp,
          })
          .strict(),
        fallbackAssignments: z
          .array(
            z
              .object({
                assignmentId: z.number().int().positive(),
                applicationVersionId: z.literal(1156),
                version: z.literal('0.0.1-beta.18'),
                status: z.literal('fallback'),
              })
              .strict(),
          )
          .max(1),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.literal(calendarServingVersion),
        sourceCommit: gitObject,
        sourceRootTree: gitObject,
        datamodelTreeFingerprint: gitObject,
        datamodelBlobFingerprints: z
          .object({
            'attachment.graphql': gitObject,
            'event.graphql': gitObject,
            'file.graphql': gitObject,
            'gallery.graphql': gitObject,
            'geocodingAddress.graphql': gitObject,
            'tag.graphql': gitObject,
            'type.graphql': gitObject,
          })
          .strict(),
        manifestBlobFingerprint: gitObject,
        schemaFingerprint: checksum,
        physicalDatabaseFingerprint: checksum,
        sourceTimezone: z.string().min(1).max(100),
        mysqlSessionTimeZone: z.string().min(1).max(100),
        timestampPolicy: z.literal('raw-and-source-timezone-instant'),
        capturedAt: timestamp,
        businessTableNames: z.array(physicalIdentifier).max(100),
        metadataTableNames: z.array(physicalIdentifier).max(100),
        unexpectedBusinessTables: z.array(physicalIdentifier).max(1_000),
        abandonedPrefixedTables: z.array(physicalIdentifier).max(1_000),
        beta9UnitIdResidueColumns: z.array(physicalIdentifier).max(100),
        beta21AuditEvidenceDetected: z.boolean(),
        relationAnomalies: z.array(z.string().min(1).max(1_000)).max(10_000),
        inlineImageScan: z
          .object({
            bodyImageSourceCount: z.number().int().nonnegative(),
            matchedAssetCount: z.number().int().nonnegative(),
            unresolvedSourceUrls: z
              .array(z.string().min(1).max(4_096))
              .max(100_000),
          })
          .strict(),
        sourceCounts: countRecord,
        tableChecksums: checksumRecord,
        recordsChecksum: checksum,
        objectsChecksum: checksum,
      })
      .strict(),
    schemaInventory: z.unknown(),
    physicalTables: z.array(calendarPhysicalTableSchema).max(200),
    records: calendarSourceRecordsSchema,
  })
  .strict()

export type CalendarMysqlDateTime = z.infer<typeof calendarMysqlDateTimeSchema>
export type CalendarSourceObject = z.infer<typeof sourceObject>
export type CalendarPhysicalTable = z.infer<typeof calendarPhysicalTableSchema>
export type CalendarSourceRecords = z.infer<typeof calendarSourceRecordsSchema>
export type CalendarSourceExport = z.infer<typeof calendarSourceExportSchema>
