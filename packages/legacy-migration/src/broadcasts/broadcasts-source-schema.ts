import { z } from 'zod'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const gitObject = z.string().regex(/^[a-f0-9]{40}$/u)
const timestamp = z.string().datetime({ offset: true })
const identifier = z.string().min(1).max(500)
const physicalIdentifier = z.string().min(1).max(200)
const count = z.number().int().nonnegative()

const physicalColumnSchema = z
  .object({
    name: physicalIdentifier,
    ordinalPosition: z.number().int().positive().max(1_000),
    databaseType: z.string().min(1).max(500),
    nullable: z.boolean(),
    defaultExpression: z.string().max(2_000).nullable(),
    extra: z.string().max(500).nullable(),
    collation: z.string().min(1).max(200).nullable(),
  })
  .strict()

const physicalIndexColumnSchema = z
  .object({
    name: physicalIdentifier,
    position: z.number().int().positive().max(1_000),
    prefixLength: z.number().int().nonnegative().max(65_535).nullable(),
    descending: z.boolean(),
  })
  .strict()

const physicalIndexSchema = z
  .object({
    name: physicalIdentifier,
    kind: z.enum(['primary', 'unique', 'ordinary']),
    columns: z.array(physicalIndexColumnSchema).min(1).max(1_000),
  })
  .strict()

const physicalForeignKeySchema = z
  .object({
    name: physicalIdentifier,
    columns: z.array(physicalIdentifier).min(1).max(1_000),
    referencedTable: physicalIdentifier,
    referencedColumns: z.array(physicalIdentifier).min(1).max(1_000),
    updateRule: z.string().min(1).max(100),
    deleteRule: z.string().min(1).max(100),
  })
  .strict()

export const broadcastsPhysicalTableSchema = z
  .object({
    engine: z.string().min(1).max(100),
    collation: z.string().min(1).max(200).nullable(),
    columns: z.array(physicalColumnSchema).min(1).max(1_000),
    indexes: z.array(physicalIndexSchema).max(1_000),
    foreignKeys: z.array(physicalForeignKeySchema).max(1_000),
  })
  .strict()

const sourceObjectSchema = z
  .object({
    storageArea: z.string().min(1).max(500),
    objectKey: z.string().min(1).max(1_024),
    byteSize: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    sha256: checksum,
    detectedMediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    decodedWidth: z.number().int().positive().max(100_000),
    decodedHeight: z.number().int().positive().max(100_000),
    imageDecodeVerified: z.literal(true),
    snapshotStable: z.literal(true),
  })
  .strict()

const videoSchema = z
  .object({
    id: identifier,
    status: z.enum(['ACTIVE', 'INACTIVE']),
    type: z.enum(['BOARD_MEETINGS', 'SURVEILLANCE']),
    title: z.string().max(2_000),
    description: z.string().max(20_000).nullable(),
    duration: z.string().max(2_000).nullable(),
    url: z.string().max(10_000).nullable(),
    videoId: z.string().max(2_000).nullable(),
    session: z.number().int().min(-2_147_483_648).max(2_147_483_647).nullable(),
    convocation: z.string().max(2_000).nullable(),
    isPin: z.boolean().nullable(),
    publishedAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .strict()

const aboutSchema = z
  .object({
    id: identifier,
    type: z.enum(['BOARD_MEETINGS', 'SURVEILLANCE']),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .strict()

const translationSchema = z
  .object({
    id: identifier,
    lang: z.string().min(1).max(100),
    body: z.string().max(2_000_000),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .strict()

const fileSchema = z
  .object({
    id: identifier,
    path: z.string().min(1).max(10_000),
    filename: z.string().max(10_000),
    mimetype: z.string().max(2_000),
    encoding: z.string().max(2_000),
    size: z.number().int().nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
    sourceObject: sourceObjectSchema.nullable(),
  })
  .strict()

const aboutTranslationRelationSchema = z
  .object({
    aboutId: identifier,
    translationId: identifier,
  })
  .strict()

const videoCoverRelationSchema = z
  .object({
    fileId: identifier,
    videoId: identifier,
  })
  .strict()

export const broadcastsSourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-broadcasts-export/v1'),
        snapshotKind: z.literal('full'),
        collectorVersion: z.string().min(1).max(120),
        snapshotIsolation: z.literal('REPEATABLE READ'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        coreAssignment: z
          .object({
            assignmentId: z.number().int().positive(),
            applicationVersionId: z.number().int().positive(),
            applicationRegistrationId: z.string().uuid(),
            slug: z.literal('broadcasts'),
            status: z.enum(['active', 'inactive']),
            favorite: z.boolean(),
            createdAt: timestamp,
            updatedAt: timestamp,
          })
          .strict(),
        rolloutHistory: z
          .array(
            z
              .object({
                assignmentId: z.number().int().positive(),
                applicationVersionId: z.number().int().positive(),
                version: z.string().min(1).max(120),
                status: z.enum(['fallback', 'suspended']),
              })
              .strict(),
          )
          .max(100),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.string().min(1).max(120),
        sourceCommit: gitObject,
        sourceRootTree: gitObject,
        capturedAt: timestamp,
        sourceTimezone: z.string().min(1).max(100),
        mysqlSessionTimeZone: z.string().min(1).max(100),
        datamodelTreeFingerprint: gitObject,
        datamodelBlobFingerprints: z.record(
          z.string().min(1).max(200),
          gitObject,
        ),
        schemaFingerprint: checksum,
        physicalDatabaseFingerprint: checksum,
        physicalTableFingerprints: z.record(physicalIdentifier, checksum),
        physicalTables: z.record(
          physicalIdentifier,
          broadcastsPhysicalTableSchema,
        ),
        tableNames: z.array(physicalIdentifier).max(100),
        abandonedPrefixedTables: z.array(physicalIdentifier).max(1_000),
        migrationMetadataTables: z.array(physicalIdentifier).max(1_000),
        unexpectedBusinessTables: z.array(physicalIdentifier).max(1_000),
        legacyVideoAuditAvailable: z.boolean(),
        sourceCounts: z
          .object({
            About: count,
            AboutTranslation: count,
            File: count,
            Video: count,
            _AboutTranslation: count,
            _VideoCover: count,
          })
          .strict(),
        recordsChecksum: checksum,
        objectsChecksum: checksum,
      })
      .strict(),
    records: z
      .object({
        videos: z.array(videoSchema).max(100_000),
        abouts: z.array(aboutSchema).max(10_000),
        translations: z.array(translationSchema).max(100_000),
        files: z.array(fileSchema).max(100_000),
        aboutTranslations: z.array(aboutTranslationRelationSchema).max(100_000),
        videoCovers: z.array(videoCoverRelationSchema).max(100_000),
      })
      .strict(),
  })
  .strict()

export type BroadcastsSourceExport = z.infer<
  typeof broadcastsSourceExportSchema
>
export type BroadcastsSourceRecords = BroadcastsSourceExport['records']
export type BroadcastsPhysicalTable = z.infer<
  typeof broadcastsPhysicalTableSchema
>
