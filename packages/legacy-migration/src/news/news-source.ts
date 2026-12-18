import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { NewsImportError } from './news-error'
import {
  newsServingBusinessTables,
  newsServingSchemaFingerprint,
} from './news-schema-inventory'
import {
  type NewsSourceExport,
  type NewsSourceRecords,
  newsSourceExportSchema,
} from './news-source-schema'
import {
  newsServingCommit,
  newsServingDatamodelBlobs,
  newsServingDatamodelTree,
  newsServingManifestBlob,
  newsServingRootTree,
  selectNewsSourceAdapter,
} from './news-version'

export {
  newsServingBusinessTables,
  newsServingSchemaFingerprint,
  newsServingSchemaInventory,
} from './news-schema-inventory'
export type { NewsSourceExport, NewsSourceRecords } from './news-source-schema'

const asJson = (value: unknown): JsonValue => value as JsonValue
const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(asJson(left)) === checksumJson(asJson(right))

export const createNewsSourceCounts = (
  records: NewsSourceRecords,
): Readonly<Record<string, number>> => ({
  Article: records.articles.length,
  ArticleTranslation: records.articleTranslations.length,
  Article_documents_temp: records.articles.reduce(
    (sum, article) => sum + article.documentTempIds.length,
    0,
  ),
  DocumentsDocument: records.documentMirrors.length,
  File: records.files.length,
  Gallery: records.galleries.length,
  GalleryItem: records.galleryItems.length,
  GalleryItemTranslation: records.galleryItemTranslations.length,
  InlineAsset: records.inlineAssets.length,
  Tag: records.tags.length,
  TagTranslation: records.tagTranslations.length,
  Type: records.categories.length,
  TypeTranslation: records.categoryTranslations.length,
  _ArticleGallery: records.articleGalleryEdges.length,
  _ArticleTag: records.articleTagEdges.length,
  _ArticleToDocumentsDocument: records.articleDocumentEdges.length,
  _ArticleToFile: records.articleMainImageEdges.length,
  _ArticleTranslation: records.articleTranslationEdges.length,
  _ArticleType: records.articleCategoryEdges.length,
  _FileToGalleryItem: records.galleryItemFileEdges.length,
  _GalleryItem: records.galleryItemEdges.length,
  _GalleryItemTranslation: records.galleryItemTranslationEdges.length,
  _TagTranslations: records.tagTranslationEdges.length,
  _TypeTranslations: records.categoryTranslationEdges.length,
})

export const checksumNewsSourceObjects = (records: NewsSourceRecords): string =>
  checksumJson(
    [
      ...records.files
        .filter(
          (
            file,
          ): file is typeof file & {
            readonly sourceObject: NonNullable<typeof file.sourceObject>
          } => file.sourceObject !== null,
        )
        .map(({ id, sourceObject }) => ({
          kind: 'file' as const,
          id,
          sourceObject,
        })),
      ...records.inlineAssets.map(({ id, sourceObject }) => ({
        kind: 'inline-asset' as const,
        id,
        sourceObject,
      })),
    ].sort((left, right) =>
      `${left.kind}:${left.id}`.localeCompare(`${right.kind}:${right.id}`),
    ),
  )

export type VerifiedNewsSourceExport = {
  readonly rawChecksum: string
  readonly source: NewsSourceExport
}

const fail = (code: string, message: string): never => {
  throw new NewsImportError(code, message)
}

const assertTimezone = (timezone: string): void => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0))
  } catch {
    fail('NEWS_SOURCE_TIMEZONE_INVALID', 'News source timezone is not valid')
  }
}

export const parseNewsSourceExport = (
  input: unknown,
): VerifiedNewsSourceExport => {
  let decoded: unknown = input
  if (typeof input === 'string') {
    try {
      decoded = JSON.parse(input) as unknown
    } catch {
      return fail('NEWS_SOURCE_JSON_INVALID', 'News source is not valid JSON')
    }
  }
  const parsed = newsSourceExportSchema.safeParse(decoded)
  if (!parsed.success) {
    return fail(
      'NEWS_SOURCE_SHAPE_INVALID',
      'News source export does not match the strict contract',
    )
  }
  const source = parsed.data
  if (
    source.manifest.featureAssignment !== source.manifest.coreAssignment.status
  ) {
    return fail(
      'NEWS_CORE_ASSIGNMENT_MISMATCH',
      'News export state disagrees with Core assignment evidence',
    )
  }
  selectNewsSourceAdapter(source.manifest.sourceVersion)
  assertTimezone(source.manifest.sourceTimezone)
  if (
    source.manifest.sourceCommit !== newsServingCommit ||
    source.manifest.sourceRootTree !== newsServingRootTree ||
    source.manifest.datamodelTreeFingerprint !== newsServingDatamodelTree ||
    source.manifest.manifestBlobFingerprint !== newsServingManifestBlob ||
    !sameJson(
      source.manifest.datamodelBlobFingerprints,
      newsServingDatamodelBlobs,
    )
  ) {
    return fail(
      'NEWS_SOURCE_GIT_FINGERPRINT_MISMATCH',
      'News source Git identity differs from the reviewed serving tag',
    )
  }
  if (
    source.manifest.schemaInventoryFingerprint !==
      newsServingSchemaFingerprint ||
    checksumJson(asJson(source.schemaInventory)) !==
      newsServingSchemaFingerprint
  ) {
    return fail(
      'NEWS_SCHEMA_FINGERPRINT_MISMATCH',
      'News repository schema inventory differs from beta.9',
    )
  }
  const tableInventoryMatches = sameJson(
    [...source.manifest.businessTableNames].sort(),
    [...newsServingBusinessTables].sort(),
  )
  if (
    !tableInventoryMatches ||
    source.manifest.unexpectedBusinessTables.length > 0 ||
    source.manifest.abandonedPrefixedTables.length > 0 ||
    source.manifest.v2ResidueTables.length > 0 ||
    source.manifest.relationAnomalies.length > 0 ||
    source.manifest.scalarListAnomalies.length > 0 ||
    source.manifest.snapshotAnomalies.length > 0
  ) {
    return fail(
      'NEWS_TABLE_INVENTORY_MISMATCH',
      'News source has missing, unexpected, abandoned, or v2 residue tables',
    )
  }
  const inlineScan = source.manifest.inlineImageScan
  if (
    inlineScan.unresolvedSourceUrls.length > 0 ||
    inlineScan.bodyImageSourceCount !== inlineScan.matchedAssetCount ||
    inlineScan.matchedAssetCount !== source.records.inlineAssets.length
  ) {
    return fail(
      'NEWS_INLINE_IMAGE_INVENTORY_MISMATCH',
      'News inline-image scan is incomplete or disagrees with object evidence',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      createNewsSourceCounts(source.records),
    )
  ) {
    return fail(
      'NEWS_SOURCE_COUNT_MISMATCH',
      'News source counts disagree with the record graph',
    )
  }
  if (
    source.manifest.recordsChecksum !== checksumJson(asJson(source.records))
  ) {
    return fail(
      'NEWS_RECORDS_CHECKSUM_MISMATCH',
      'News records disagree with the immutable snapshot checksum',
    )
  }
  if (
    source.manifest.objectsChecksum !==
    checksumNewsSourceObjects(source.records)
  ) {
    return fail(
      'NEWS_OBJECTS_CHECKSUM_MISMATCH',
      'News object evidence disagrees with the immutable inventory checksum',
    )
  }
  return { rawChecksum: checksumJson(asJson(source)), source }
}

export const parseNewsSourceExportJson = (
  json: string,
): VerifiedNewsSourceExport => parseNewsSourceExport(json)
