import { z } from 'zod'

import { newsServingVersion } from './news-version'

const legacyId = z.string().min(1).max(500)
const timestamp = z.string().datetime({ offset: true })
const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const gitObject = z.string().regex(/^[a-f0-9]{40}$/u)
const nullableText = (maximum: number) => z.string().max(maximum).nullable()
const timestamps = { createdAt: timestamp, updatedAt: timestamp } as const

export const newsImageMediaTypeSchema = z.enum([
  'image/avif',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
])

const sourceObject = z
  .object({
    storageArea: z.string().min(1).max(200),
    objectKey: z.string().min(1).max(4_096),
    byteSize: z
      .number()
      .int()
      .positive()
      .max(100 * 1024 * 1024),
    sha256: checksum,
    mediaType: newsImageMediaTypeSchema,
    imageVerified: z.literal(true),
  })
  .strict()

const category = z
  .object({
    id: legacyId,
    status: z.enum(['ACTIVE', 'INACTIVE']),
    color: z.string().max(500),
    name: z.string().max(500),
    ...timestamps,
  })
  .strict()

const categoryTranslation = z
  .object({
    id: legacyId,
    lang: z.string().min(1).max(20),
    label: z.string().max(100_000),
    description: nullableText(2_000_000),
    ...timestamps,
  })
  .strict()

const tag = z
  .object({
    id: legacyId,
    color: z.string().max(500),
    name: z.string().max(500),
    ...timestamps,
  })
  .strict()

const tagTranslation = z
  .object({
    id: legacyId,
    lang: z.string().min(1).max(20),
    label: z.string().max(100_000),
    ...timestamps,
  })
  .strict()

const article = z
  .object({
    id: legacyId,
    slug: z.string().max(10_000),
    publishedAt: timestamp,
    status: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    isPin: z.boolean().nullable(),
    isHighlighted: z.boolean().nullable(),
    documentTempIds: z.array(legacyId).max(100_000),
    ...timestamps,
  })
  .strict()

const articleTranslation = z
  .object({
    id: legacyId,
    lang: z.string().min(1).max(20),
    title: z.string().max(100_000),
    teaser: z.string().max(500_000),
    body: z.string().max(5_000_000),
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

const gallery = z.object({ id: legacyId, ...timestamps }).strict()
const galleryItem = z.object({ id: legacyId, ...timestamps }).strict()
const galleryItemTranslation = z
  .object({
    id: legacyId,
    lang: z.string().min(1).max(20),
    title: z.string().max(100_000),
    ...timestamps,
  })
  .strict()

const documentMirror = z
  .object({ id: legacyId, entityId: legacyId, ...timestamps })
  .strict()

const inlineAsset = z
  .object({
    id: legacyId,
    articleTranslationId: legacyId,
    bodyImageIndex: z.number().int().nonnegative().max(100_000),
    sourceUrl: z.string().min(1).max(4_096),
    filename: z.string().min(1).max(1_024),
    altText: nullableText(1_000),
    sourceObject,
  })
  .strict()

export const newsSourceRecordsSchema = z
  .object({
    categories: z.array(category).max(100_000),
    categoryTranslations: z.array(categoryTranslation).max(1_000_000),
    categoryTranslationEdges: z
      .array(
        z.object({ categoryId: legacyId, translationId: legacyId }).strict(),
      )
      .max(1_000_000),
    tags: z.array(tag).max(1_000_000),
    tagTranslations: z.array(tagTranslation).max(5_000_000),
    tagTranslationEdges: z
      .array(z.object({ tagId: legacyId, translationId: legacyId }).strict())
      .max(5_000_000),
    articles: z.array(article).max(5_000_000),
    articleTranslations: z.array(articleTranslation).max(10_000_000),
    articleTranslationEdges: z
      .array(
        z.object({ articleId: legacyId, translationId: legacyId }).strict(),
      )
      .max(10_000_000),
    articleCategoryEdges: z
      .array(z.object({ articleId: legacyId, categoryId: legacyId }).strict())
      .max(5_000_000),
    articleTagEdges: z
      .array(z.object({ articleId: legacyId, tagId: legacyId }).strict())
      .max(20_000_000),
    files: z.array(file).max(10_000_000),
    articleMainImageEdges: z
      .array(z.object({ articleId: legacyId, fileId: legacyId }).strict())
      .max(5_000_000),
    galleries: z.array(gallery).max(5_000_000),
    articleGalleryEdges: z
      .array(z.object({ articleId: legacyId, galleryId: legacyId }).strict())
      .max(5_000_000),
    galleryItems: z.array(galleryItem).max(20_000_000),
    galleryItemEdges: z
      .array(
        z.object({ galleryId: legacyId, galleryItemId: legacyId }).strict(),
      )
      .max(20_000_000),
    galleryItemFileEdges: z
      .array(z.object({ galleryItemId: legacyId, fileId: legacyId }).strict())
      .max(20_000_000),
    galleryItemTranslations: z.array(galleryItemTranslation).max(20_000_000),
    galleryItemTranslationEdges: z
      .array(
        z.object({ galleryItemId: legacyId, translationId: legacyId }).strict(),
      )
      .max(20_000_000),
    documentMirrors: z.array(documentMirror).max(10_000_000),
    articleDocumentEdges: z
      .array(
        z.object({ articleId: legacyId, documentEntityId: legacyId }).strict(),
      )
      .max(20_000_000),
    inlineAssets: z.array(inlineAsset).max(20_000_000),
  })
  .strict()

const sourceCounts = z.record(z.string(), z.number().int().nonnegative())

export const newsSourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-news-export/v1'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        coreAssignment: z
          .object({
            assignmentId: z.number().int().positive(),
            applicationVersionId: z.literal(1192),
            slug: z.literal('news'),
            status: z.enum(['active', 'inactive']),
            favorite: z.boolean(),
            migrateFromAssignmentId: z.number().int().positive().nullable(),
            createdAt: timestamp,
            updatedAt: timestamp,
          })
          .strict(),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.literal(newsServingVersion),
        sourceCommit: gitObject,
        sourceRootTree: gitObject,
        capturedAt: timestamp,
        sourceTimezone: z.string().min(1).max(100),
        timestampPolicy: z.literal('mysql-local-converted-to-offset-instants'),
        datamodelTreeFingerprint: gitObject,
        datamodelBlobFingerprints: z
          .object({
            'article.graphql': gitObject,
            'file.graphql': gitObject,
            'gallery.graphql': gitObject,
            'tag.graphql': gitObject,
            'type.graphql': gitObject,
          })
          .strict(),
        manifestBlobFingerprint: gitObject,
        schemaInventoryFingerprint: checksum,
        physicalDatabaseFingerprint: checksum,
        businessTableNames: z.array(z.string().min(1).max(200)).max(100),
        unexpectedBusinessTables: z
          .array(z.string().min(1).max(200))
          .max(1_000),
        abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(1_000),
        v2ResidueTables: z.array(z.string().min(1).max(200)).max(1_000),
        relationAnomalies: z.array(z.string().min(1).max(1_000)).max(10_000),
        scalarListAnomalies: z.array(z.string().min(1).max(1_000)).max(10_000),
        snapshotAnomalies: z.array(z.string().min(1).max(1_000)).max(10_000),
        inlineImageScan: z
          .object({
            bodyImageSourceCount: z.number().int().nonnegative(),
            matchedAssetCount: z.number().int().nonnegative(),
            unresolvedSourceUrls: z
              .array(z.string().min(1).max(4_096))
              .max(100_000),
          })
          .strict(),
        sourceCounts,
        recordsChecksum: checksum,
        objectsChecksum: checksum,
      })
      .strict(),
    schemaInventory: z.unknown(),
    records: newsSourceRecordsSchema,
  })
  .strict()

export type NewsSourceExport = z.infer<typeof newsSourceExportSchema>
export type NewsSourceRecords = z.infer<typeof newsSourceRecordsSchema>
export type NewsSourceObject = z.infer<typeof sourceObject>
export type NewsImageMediaType = z.infer<typeof newsImageMediaTypeSchema>
