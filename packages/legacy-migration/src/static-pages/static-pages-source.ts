import { createHash } from 'node:crypto'

import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { StaticPagesImportError } from './static-pages-error'
import { staticPagesSourceVersions } from './static-pages-model'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/)
const legacyIdSchema = z.string().min(1).max(200)
const timestampSchema = z.string().datetime({ offset: true })
const nullableTimestampSchema = timestampSchema.nullable()

const translationBaseSchema = z
  .object({
    id: legacyIdSchema,
    lang: z.string().min(1).max(20),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

const titleTranslationSchema = translationBaseSchema
  .extend({
    title: z.string().min(1).max(10_000),
  })
  .strict()

const pageTranslationSchema = translationBaseSchema
  .extend({
    title: z.string().min(1).max(10_000),
    body: z.string().max(2_000_000),
  })
  .strict()

const groupSchema = z
  .object({
    id: legacyIdSchema,
    slug: z.string().min(1).max(500),
    isActive: z.boolean().nullable(),
    menuIcon: z.string().max(500).nullable(),
    sort: z.number().int().nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    translations: z.array(titleTranslationSchema).max(20),
  })
  .strict()

const pageSchema = z
  .object({
    id: legacyIdSchema,
    groupId: legacyIdSchema.nullable(),
    slug: z.string().min(1).max(500),
    isActive: z.boolean().nullable(),
    inMenu: z.boolean().nullable(),
    menuIcon: z.string().max(500).nullable(),
    sort: z.number().int().nullable(),
    publishedAt: nullableTimestampSchema,
    galleryId: legacyIdSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    translations: z.array(pageTranslationSchema).max(20),
    documentIds: z.array(legacyIdSchema).max(10_000),
  })
  .strict()

const gallerySchema = z
  .object({
    id: legacyIdSchema,
    pageId: legacyIdSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    itemIds: z.array(legacyIdSchema).max(10_000),
  })
  .strict()

const galleryItemSchema = z
  .object({
    id: legacyIdSchema,
    galleryId: legacyIdSchema,
    imageFileId: legacyIdSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    translations: z.array(titleTranslationSchema).max(20),
  })
  .strict()

const documentSchema = z
  .object({
    id: legacyIdSchema,
    pageId: legacyIdSchema,
    fileId: legacyIdSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    translations: z.array(titleTranslationSchema).max(20),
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
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    sourceObject: z
      .object({
        storageArea: z.string().min(1).max(200),
        objectKey: z.string().min(1).max(4_096),
        byteSize: z.number().int().nonnegative(),
        sha256: checksumSchema,
      })
      .strict(),
  })
  .strict()

const sourceRecordsSchema = z
  .object({
    groups: z.array(groupSchema).max(100_000),
    pages: z.array(pageSchema).max(1_000_000),
    galleries: z.array(gallerySchema).max(1_000_000),
    galleryItems: z.array(galleryItemSchema).max(1_000_000),
    documents: z.array(documentSchema).max(1_000_000),
    files: z.array(fileSchema).max(1_000_000),
  })
  .strict()

const staticPagesSourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-static-pages-export/v1'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.enum(staticPagesSourceVersions),
        capturedAt: timestampSchema,
        recordsChecksum: checksumSchema,
        objectsChecksum: checksumSchema,
      })
      .strict(),
    records: sourceRecordsSchema,
  })
  .strict()

export type StaticPagesSourceExport = z.infer<
  typeof staticPagesSourceExportSchema
>
export type StaticPagesSourceRecords = StaticPagesSourceExport['records']
export type LegacyStaticPageGroup = StaticPagesSourceRecords['groups'][number]
export type LegacyStaticPage = StaticPagesSourceRecords['pages'][number]

export type VerifiedStaticPagesSourceExport = {
  readonly rawChecksum: string
  readonly source: StaticPagesSourceExport
}

const toJsonValue = (value: unknown): JsonValue => value as JsonValue

export const checksumStaticPagesSourceRecords = (
  records: StaticPagesSourceRecords,
): string => checksumJson(toJsonValue(records))

export const checksumStaticPagesSourceObjects = (
  records: StaticPagesSourceRecords,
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

export const parseStaticPagesSourceExport = (
  input: unknown,
): StaticPagesSourceExport => {
  const source = staticPagesSourceExportSchema.parse(input)
  if (
    checksumStaticPagesSourceRecords(source.records) !==
    source.manifest.recordsChecksum
  ) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_RECORDS_CHECKSUM_MISMATCH',
      'Static Pages source records do not match their embedded checksum',
    )
  }
  if (
    checksumStaticPagesSourceObjects(source.records) !==
    source.manifest.objectsChecksum
  ) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_OBJECTS_CHECKSUM_MISMATCH',
      'Static Pages source object inventory does not match its embedded checksum',
    )
  }
  return source
}

export const parseStaticPagesSourceExportJson = (
  rawJson: string,
): VerifiedStaticPagesSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new StaticPagesImportError(
      'STATIC_PAGES_EXPORT_JSON_INVALID',
      'Static Pages source export is not valid JSON',
    )
  }

  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseStaticPagesSourceExport(input),
  }
}
