import { z } from 'zod'

const legacyId = z.string().min(1).max(500)
const timestamp = z.string().datetime({ offset: true })
const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const gitObject = z.string().regex(/^[a-f0-9]{40}$/u)
const timestamps = { createdAt: timestamp, updatedAt: timestamp } as const
const nullableText = (maximum: number) => z.string().max(maximum).nullable()

export const landingImageMediaTypeSchema = z.enum([
  'image/avif',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
])

const sourceObject = z
  .object({
    storageArea: z.string().min(1).max(500),
    objectKey: z.string().min(1).max(4_096),
    byteSize: z
      .number()
      .int()
      .positive()
      .max(100 * 1024 * 1024),
    sha256: checksum,
    detectedMediaType: landingImageMediaTypeSchema,
    decodedWidth: z.number().int().positive().max(100_000),
    decodedHeight: z.number().int().positive().max(100_000),
    imageDecodeVerified: z.literal(true),
    snapshotStable: z.literal(true),
  })
  .strict()

const settings = z
  .object({
    id: legacyId,
    blazonSize: z.enum(['INACTIVE', 'BIG', 'MIDDLE', 'SMALL']).nullable(),
    titleFontSize: z.enum(['BIG', 'MIDDLE', 'SMALL']).nullable(),
    blazonPosition: z.enum(['LEFT', 'CENTER']).nullable(),
    blazonTitleView: z.enum(['OVER_COVER', 'ON_THE_COVER']).nullable(),
    informersView: z.enum(['OVER_COVER', 'ON_THE_COVER']).nullable(),
    coverType: z.enum(['SINGLE', 'SLIDER', 'VIDEO']).nullable(),
    displayHead: z.boolean().nullable(),
    informerSize: z.enum(['BIG', 'MIDDLE', 'SMALL']).nullable(),
    informerWithCover: z.boolean().nullable(),
    displayWelcomeMessage: z.boolean().nullable(),
    welcomeMessage: nullableText(1_000_000),
    tilesCornerType: z.enum(['SHARP', 'AVERAGE', 'CURLED']).nullable(),
    tilesShape: z.enum(['SQUARE', 'RECTANGULAR']).nullable(),
    tilesSize: z.enum(['BIG', 'SMALL']).nullable(),
    video: nullableText(100_000),
    ...timestamps,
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

const informer = z
  .object({ id: legacyId, order: z.number().int().nullable(), ...timestamps })
  .strict()
const informerTranslation = z
  .object({
    id: legacyId,
    lang: z.string().max(100).nullable(),
    title: z.string().max(100_000),
    value: z.string().max(100_000),
    description: nullableText(100_000),
    ...timestamps,
  })
  .strict()
const tile = z
  .object({
    id: legacyId,
    order: z.number().int(),
    applicationName: z.string().min(1).max(500),
    ...timestamps,
  })
  .strict()
const widget = z
  .object({
    id: legacyId,
    order: z.number().int().nullable(),
    applicationName: z.string().min(1).max(500),
    name: z.string().min(1).max(500),
    ...timestamps,
  })
  .strict()
const partner = z
  .object({
    id: legacyId,
    link: z.string().max(100_000),
    order: z.number().int(),
    status: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    ...timestamps,
  })
  .strict()
const link = z
  .object({
    id: legacyId,
    link: z.string().max(100_000),
    order: z.number().int(),
    status: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    ...timestamps,
  })
  .strict()
const linkTranslation = z
  .object({
    id: legacyId,
    lang: z.string().min(1).max(100),
    title: z.string().max(100_000),
    ...timestamps,
  })
  .strict()
const attachment = z.object({ id: legacyId, ...timestamps }).strict()
const attachmentTranslation = z
  .object({
    id: legacyId,
    lang: z.string().min(1).max(100),
    title: z.string().max(100_000),
    ...timestamps,
  })
  .strict()
const gallery = z.object({ id: legacyId, ...timestamps }).strict()
const galleryItem = z.object({ id: legacyId, ...timestamps }).strict()
const galleryItemTranslation = z
  .object({
    id: legacyId,
    lang: z.string().min(1).max(100),
    title: z.string().max(100_000),
    ...timestamps,
  })
  .strict()

export const landingSourceRecordsSchema = z
  .object({
    settings: z.array(settings).max(100),
    files: z.array(file).max(100_000),
    informers: z.array(informer).max(100_000),
    informerTranslations: z.array(informerTranslation).max(1_000_000),
    informerTranslationEdges: z
      .array(
        z.object({ informerId: legacyId, translationId: legacyId }).strict(),
      )
      .max(1_000_000),
    tiles: z.array(tile).max(100_000),
    widgets: z.array(widget).max(100_000),
    partners: z.array(partner).max(100_000),
    links: z.array(link).max(100_000),
    linkTranslations: z.array(linkTranslation).max(1_000_000),
    linkTranslationEdges: z
      .array(z.object({ linkId: legacyId, translationId: legacyId }).strict())
      .max(1_000_000),
    attachments: z.array(attachment).max(100_000),
    attachmentTranslations: z.array(attachmentTranslation).max(1_000_000),
    attachmentFileEdges: z
      .array(z.object({ attachmentId: legacyId, fileId: legacyId }).strict())
      .max(100_000),
    attachmentTranslationEdges: z
      .array(
        z.object({ attachmentId: legacyId, translationId: legacyId }).strict(),
      )
      .max(1_000_000),
    galleries: z.array(gallery).max(100_000),
    galleryItems: z.array(galleryItem).max(100_000),
    galleryItemTranslations: z.array(galleryItemTranslation).max(1_000_000),
    galleryItemEdges: z
      .array(
        z
          .object({
            galleryId: legacyId,
            galleryItemId: legacyId,
            sourcePosition: z.number().int().nonnegative().max(100_000),
          })
          .strict(),
      )
      .max(100_000),
    galleryItemFileEdges: z
      .array(z.object({ galleryItemId: legacyId, fileId: legacyId }).strict())
      .max(100_000),
    galleryItemTranslationEdges: z
      .array(
        z.object({ galleryItemId: legacyId, translationId: legacyId }).strict(),
      )
      .max(1_000_000),
    settingsCoverEdges: z
      .array(z.object({ settingsId: legacyId, fileId: legacyId }).strict())
      .max(100),
    settingsGalleryEdges: z
      .array(z.object({ settingsId: legacyId, galleryId: legacyId }).strict())
      .max(100),
    settingsAttachmentEdges: z
      .array(
        z.object({ settingsId: legacyId, attachmentId: legacyId }).strict(),
      )
      .max(100_000),
    partnerFileEdges: z
      .array(z.object({ partnerId: legacyId, fileId: legacyId }).strict())
      .max(100_000),
  })
  .strict()

const tableEnvelope = z.record(
  z.string().min(1).max(200),
  z.array(z.string().min(1).max(200)).max(100),
)

export const landingSourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-landing-export/v1'),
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
            slug: z.literal('landing'),
            status: z.enum(['active', 'inactive']),
            favorite: z.boolean(),
            createdAt: timestamp,
            updatedAt: timestamp,
          })
          .strict(),
        coreRouting: z
          .object({
            defaultFeatureKey: z
              .string()
              .trim()
              .min(1)
              .max(63)
              .regex(/^[a-z][a-z0-9-]{0,62}$/u),
            menuDisabled: z.boolean(),
          })
          .strict(),
        coreEnabledFeatureKeys: z
          .array(
            z
              .string()
              .trim()
              .min(1)
              .max(63)
              .regex(/^[a-z][a-z0-9-]{0,62}$/u),
          )
          .max(1_000),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.enum(['0.3.3-beta.7', '0.3.3-beta.8']),
        sourceCommit: gitObject,
        sourceRootTree: gitObject,
        appTreeFingerprint: gitObject,
        capturedAt: timestamp,
        sourceTimezone: z.string().min(1).max(100),
        mysqlSessionTimeZone: z.string().min(1).max(100),
        timestampPolicy: z.literal('mysql-local-converted-to-offset-instants'),
        datamodelTreeFingerprint: gitObject,
        datamodelBlobFingerprints: z.record(
          z.string().min(1).max(200),
          gitObject,
        ),
        manifestBlobFingerprint: gitObject,
        detailedFileAuditAvailable: z.boolean(),
        schemaFingerprint: checksum,
        tableEnvelope,
        physicalDatabaseFingerprint: checksum,
        businessTableNames: z.array(z.string().min(1).max(200)).max(100),
        unexpectedBusinessTables: z
          .array(z.string().min(1).max(200))
          .max(1_000),
        migrationMetadataTables: z.array(z.string().min(1).max(200)).max(1_000),
        abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(1_000),
        relationAnomalies: z.array(z.string().min(1).max(1_000)).max(10_000),
        snapshotAnomalies: z.array(z.string().min(1).max(1_000)).max(10_000),
        sourceCounts: z.record(z.string(), z.number().int().nonnegative()),
        recordsChecksum: checksum,
        objectsChecksum: checksum,
      })
      .strict(),
    records: landingSourceRecordsSchema,
  })
  .strict()

export type LandingSourceExport = z.infer<typeof landingSourceExportSchema>
export type LandingSourceRecords = z.infer<typeof landingSourceRecordsSchema>
export type LandingSourceObject = z.infer<typeof sourceObject>
export type LandingImageMediaType = z.infer<typeof landingImageMediaTypeSchema>
