import { createHash } from 'node:crypto'

import { checksumJson } from '../../canonical-json'
import type { JsonValue } from '../../migration-model'
import {
  type NewsTransformDecisions,
  parseNewsTransformDecisions,
} from '../../news/news-decisions'
import {
  createNewsManifest,
  type NewsManifestInput,
} from '../../news/news-migration'
import type { NewsSourceObjectReader } from '../../news/news-object-transfer'
import {
  checksumNewsSourceObjects,
  createNewsSourceCounts,
  type NewsSourceExport,
  newsServingBusinessTables,
  newsServingSchemaFingerprint,
  newsServingSchemaInventory,
  parseNewsSourceExport,
  type VerifiedNewsSourceExport,
} from '../../news/news-source'
import {
  newsServingCommit,
  newsServingDatamodelBlobs,
  newsServingDatamodelTree,
  newsServingManifestBlob,
  newsServingRootTree,
  newsServingVersion,
} from '../../news/news-version'

const defaultMunicipalityId = '00000000-0000-4000-8000-000000000901'
const capturedAt = '2026-05-10T12:00:00.000Z'

export const fictionalNewsPngBytes = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  ),
)

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const objectKeys = {
  cover: 'fictional/news/cover.png',
  gallery: 'fictional/news/gallery.png',
  inline: 'fictional/news/inline-square.png',
} as const

const fixtureObjectEntries = Object.values(objectKeys).map(
  (objectKey) => [objectKey, fictionalNewsPngBytes] as const,
)

const sourceObject = (objectKey: string) => ({
  storageArea: 'fictional-news',
  objectKey,
  byteSize: fictionalNewsPngBytes.byteLength,
  sha256: sha256(fictionalNewsPngBytes),
  mediaType: 'image/png' as const,
  imageVerified: true as const,
})

const timestamps = {
  createdAt: '2025-01-10T08:00:00.000Z',
  updatedAt: '2025-02-10T08:00:00.000Z',
}

const records: NewsSourceExport['records'] = {
  categories: [
    {
      id: 'type-public',
      status: 'ACTIVE',
      color: '#1d4ed8',
      name: 'novyny-hromady',
      ...timestamps,
    },
    {
      id: 'type-archive',
      status: 'INACTIVE',
      color: '#64748b',
      name: 'testovyi-arkhiv',
      ...timestamps,
    },
  ],
  categoryTranslations: [
    {
      id: 'type-public-uk',
      lang: 'uk',
      label: 'Новини вигаданої громади',
      description: 'Повністю вигадана категорія для міграційних тестів.',
      ...timestamps,
    },
    {
      id: 'type-archive-uk',
      lang: 'uk',
      label: 'Тестовий архів',
      description: null,
      ...timestamps,
    },
  ],
  categoryTranslationEdges: [
    { categoryId: 'type-public', translationId: 'type-public-uk' },
    { categoryId: 'type-archive', translationId: 'type-archive-uk' },
  ],
  tags: [
    {
      id: 'tag-community',
      color: '#16a34a',
      name: 'hromada',
      ...timestamps,
    },
    {
      id: 'tag-events',
      color: '#f97316',
      name: 'podii',
      ...timestamps,
    },
  ],
  tagTranslations: [
    {
      id: 'tag-community-uk',
      lang: 'uk',
      label: 'Вигадана громада',
      ...timestamps,
    },
    {
      id: 'tag-events-uk',
      lang: 'uk',
      label: 'Тестові події',
      ...timestamps,
    },
  ],
  tagTranslationEdges: [
    { tagId: 'tag-community', translationId: 'tag-community-uk' },
    { tagId: 'tag-events', translationId: 'tag-events-uk' },
  ],
  articles: [
    {
      id: 'article-public',
      slug: 'vidkryttia-vyhadanoho-tsentru',
      publishedAt: '2025-03-01T09:00:00.000Z',
      status: 'ACTIVE',
      isPin: true,
      isHighlighted: true,
      documentTempIds: ['legacy-document-a'],
      createdAt: '2025-02-20T08:00:00.000Z',
      updatedAt: '2025-03-01T09:00:00.000Z',
    },
    {
      id: 'article-draft',
      slug: 'proiekt-vyhadanoi-podii',
      publishedAt: '2025-04-01T09:00:00.000Z',
      status: 'INACTIVE',
      isPin: false,
      isHighlighted: false,
      documentTempIds: ['legacy-document-b'],
      createdAt: '2025-03-20T08:00:00.000Z',
      updatedAt: '2025-04-01T09:00:00.000Z',
    },
    {
      id: 'article-null-state',
      slug: 'arkhivnyi-testovyi-zapys',
      publishedAt: '2025-05-01T09:00:00.000Z',
      status: null,
      isPin: null,
      isHighlighted: null,
      documentTempIds: [],
      createdAt: '2025-04-20T08:00:00.000Z',
      updatedAt: '2025-05-01T09:00:00.000Z',
    },
  ],
  articleTranslations: [
    {
      id: 'article-public-uk',
      lang: 'uk',
      title: 'У вигаданій громаді відкрили тестовий центр',
      teaser: 'Це повністю вигадана новина для повторюваної міграції.',
      body: '<p>Текст перед світлиною.</p><p><img src="/legacy/news/inline-square.png" alt="Вигадана площа">Текст після світлини.</p>',
      createdAt: '2025-02-20T08:00:00.000Z',
      updatedAt: '2025-03-01T09:00:00.000Z',
    },
    {
      id: 'article-draft-uk',
      lang: 'uk',
      title: 'Проєкт повністю вигаданої події',
      teaser: 'Неопублікований тестовий матеріал.',
      body: '<h2>Проєкт</h2><p>Матеріал ще не опубліковано.</p>',
      createdAt: '2025-03-20T08:00:00.000Z',
      updatedAt: '2025-04-01T09:00:00.000Z',
    },
    {
      id: 'article-null-state-uk',
      lang: 'uk',
      title: 'Архівний тестовий запис',
      teaser: 'Запис із порожнім станом старої системи.',
      body: '<p>Цей запис залишається приватною чернеткою.</p>',
      createdAt: '2025-04-20T08:00:00.000Z',
      updatedAt: '2025-05-01T09:00:00.000Z',
    },
  ],
  articleTranslationEdges: [
    { articleId: 'article-public', translationId: 'article-public-uk' },
    { articleId: 'article-draft', translationId: 'article-draft-uk' },
    {
      articleId: 'article-null-state',
      translationId: 'article-null-state-uk',
    },
  ],
  articleCategoryEdges: [
    { articleId: 'article-public', categoryId: 'type-public' },
    { articleId: 'article-draft', categoryId: 'type-public' },
    { articleId: 'article-null-state', categoryId: 'type-archive' },
  ],
  articleTagEdges: [
    { articleId: 'article-public', tagId: 'tag-community' },
    { articleId: 'article-public', tagId: 'tag-events' },
    { articleId: 'article-draft', tagId: 'tag-events' },
  ],
  files: [
    {
      id: 'file-cover',
      path: '/legacy/news/cover.png',
      filename: 'cover.png',
      mimetype: 'image/png',
      encoding: '7bit',
      legacySize: fictionalNewsPngBytes.byteLength,
      sourceObject: sourceObject(objectKeys.cover),
      createdAt: '2025-02-20T08:00:00.000Z',
      updatedAt: '2025-02-20T08:00:00.000Z',
    },
    {
      id: 'file-gallery',
      path: '/legacy/news/gallery.png',
      filename: 'gallery.png',
      mimetype: 'image/png',
      encoding: '7bit',
      legacySize: fictionalNewsPngBytes.byteLength,
      sourceObject: sourceObject(objectKeys.gallery),
      createdAt: '2025-02-21T08:00:00.000Z',
      updatedAt: '2025-02-21T08:00:00.000Z',
    },
  ],
  articleMainImageEdges: [
    { articleId: 'article-public', fileId: 'file-cover' },
  ],
  galleries: [
    {
      id: 'gallery-public',
      createdAt: '2025-02-21T08:00:00.000Z',
      updatedAt: '2025-02-21T08:00:00.000Z',
    },
  ],
  articleGalleryEdges: [
    { articleId: 'article-public', galleryId: 'gallery-public' },
  ],
  galleryItems: [
    {
      id: 'gallery-item-public',
      createdAt: '2025-02-21T08:00:00.000Z',
      updatedAt: '2025-02-21T08:00:00.000Z',
    },
  ],
  galleryItemEdges: [
    {
      galleryId: 'gallery-public',
      galleryItemId: 'gallery-item-public',
    },
  ],
  galleryItemFileEdges: [
    { galleryItemId: 'gallery-item-public', fileId: 'file-gallery' },
  ],
  galleryItemTranslations: [
    {
      id: 'gallery-item-public-uk',
      lang: 'uk',
      title: 'Вигадана світлина тестового центру',
      createdAt: '2025-02-21T08:00:00.000Z',
      updatedAt: '2025-02-21T08:00:00.000Z',
    },
  ],
  galleryItemTranslationEdges: [
    {
      galleryItemId: 'gallery-item-public',
      translationId: 'gallery-item-public-uk',
    },
  ],
  documentMirrors: [
    { id: 'mirror-a', entityId: 'legacy-document-a', ...timestamps },
    { id: 'mirror-c', entityId: 'legacy-document-c', ...timestamps },
  ],
  articleDocumentEdges: [
    { articleId: 'article-public', documentEntityId: 'legacy-document-a' },
    { articleId: 'article-draft', documentEntityId: 'legacy-document-c' },
  ],
  inlineAssets: [
    {
      id: 'inline-public-square',
      articleTranslationId: 'article-public-uk',
      bodyImageIndex: 0,
      sourceUrl: '/legacy/news/inline-square.png',
      filename: 'inline-square.png',
      altText: 'Вигадана площа',
      sourceObject: sourceObject(objectKeys.inline),
    },
  ],
}

const physicalDatabaseFingerprint = checksumJson({
  fixture: 'fictional-news-physical-catalog/v1',
  tables: newsServingBusinessTables,
} as unknown as JsonValue)

const buildSource = (
  municipalityId: string,
  featureAssignment: 'active' | 'inactive',
): NewsSourceExport => {
  const source: NewsSourceExport = {
    manifest: {
      format: 'dosvit-news-export/v1',
      snapshotKind: 'full',
      municipalityId,
      featureAssignment,
      coreAssignment: {
        assignmentId: 901,
        applicationVersionId: 1192,
        slug: 'news',
        status: featureAssignment,
        favorite: true,
        migrateFromAssignmentId: null,
        createdAt: '2024-12-01T08:00:00.000Z',
        updatedAt: '2025-05-10T08:00:00.000Z',
      },
      sourceDatabase: `news_fictional_${municipalityId.slice(-4)}`,
      sourceVersion: newsServingVersion,
      sourceCommit: newsServingCommit,
      sourceRootTree: newsServingRootTree,
      capturedAt,
      sourceTimezone: 'Europe/Kyiv',
      timestampPolicy: 'mysql-local-converted-to-offset-instants',
      datamodelTreeFingerprint: newsServingDatamodelTree,
      datamodelBlobFingerprints: newsServingDatamodelBlobs,
      manifestBlobFingerprint: newsServingManifestBlob,
      schemaInventoryFingerprint: newsServingSchemaFingerprint,
      physicalDatabaseFingerprint,
      businessTableNames: [...newsServingBusinessTables],
      unexpectedBusinessTables: [],
      abandonedPrefixedTables: [],
      v2ResidueTables: [],
      relationAnomalies: [],
      scalarListAnomalies: [],
      snapshotAnomalies: [],
      inlineImageScan: {
        bodyImageSourceCount: 1,
        matchedAssetCount: 1,
        unresolvedSourceUrls: [],
      },
      sourceCounts: {},
      recordsChecksum: '0'.repeat(64),
      objectsChecksum: '0'.repeat(64),
    },
    schemaInventory: newsServingSchemaInventory,
    records: structuredClone(records),
  }
  source.manifest.sourceCounts = createNewsSourceCounts(source.records)
  source.manifest.recordsChecksum = checksumJson(
    source.records as unknown as JsonValue,
  )
  source.manifest.objectsChecksum = checksumNewsSourceObjects(source.records)
  return source
}

const documentTargetIds = {
  'legacy-document-a': '90000000-0000-4000-8000-000000000001',
  'legacy-document-b': '90000000-0000-4000-8000-000000000002',
  'legacy-document-c': '90000000-0000-4000-8000-000000000003',
} as const

const buildDecisions = (
  source: VerifiedNewsSourceExport,
): NewsTransformDecisions =>
  parseNewsTransformDecisions({
    format: 'dosvit-news-decisions/v1',
    municipalityId: source.source.manifest.municipalityId,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: newsServingVersion,
    sourceExportChecksum: source.rawChecksum,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    review: {
      reviewId: 'fictional-news-review-v1',
      reviewedAt: capturedAt,
      reviewer: 'fictional-test-reviewer',
    },
    documentMappings: Object.entries(documentTargetIds).map(
      ([legacyId, targetId]) => ({ legacyId, targetId }),
    ),
    documentRelationExceptions: [
      {
        articleId: 'article-draft',
        tempIdsChecksum: checksumJson(['legacy-document-b']),
        mirrorIdsChecksum: checksumJson(['legacy-document-c']),
        authoritativeLegacyIds: ['legacy-document-b', 'legacy-document-c'],
        reason: 'Fictional fixture exercises a reviewed mirror mismatch.',
      },
    ],
    selectedPinnedArticleId: null,
    pinHighlightResolutions: [
      {
        articleId: 'article-public',
        keep: 'pinned',
        reason: 'Fictional fixture keeps the explicit pin.',
      },
    ],
    richTextReplacements: [],
  })

export type FictionalNewsFixture = {
  readonly source: VerifiedNewsSourceExport
  readonly decisions: NewsTransformDecisions
  readonly manifest: ReturnType<typeof createNewsManifest>
  readonly objects: ReadonlyMap<string, Uint8Array>
  readonly documentTargetIds: typeof documentTargetIds
}

export const createFictionalNewsFixture = (input?: {
  readonly municipalityId?: string | undefined
  readonly featureAssignment?: 'active' | 'inactive' | undefined
}): FictionalNewsFixture => {
  const municipalityId = input?.municipalityId ?? defaultMunicipalityId
  const source = parseNewsSourceExport(
    buildSource(municipalityId, input?.featureAssignment ?? 'active'),
  )
  const manifestInput: NewsManifestInput = {
    municipalityId,
    municipalityKey: `fictional-news-${municipalityId.slice(-4)}`,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: newsServingVersion,
    exportChecksum: source.rawChecksum,
    batchSize: 2,
  }
  return {
    source,
    decisions: buildDecisions(source),
    manifest: createNewsManifest(manifestInput),
    objects: new Map(fixtureObjectEntries),
    documentTargetIds,
  }
}

export const createFictionalNewsObjectReader = (
  fixture: FictionalNewsFixture,
): NewsSourceObjectReader => ({
  read: async (source) => {
    if (source.storageArea !== 'fictional-news') return null
    const bytes = fixture.objects.get(source.objectKey)
    return bytes ? Uint8Array.from(bytes) : null
  },
})
