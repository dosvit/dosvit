import type { JsonValue } from '../migration-model'
import {
  checksumStaticPagesSourceObjects,
  checksumStaticPagesSourceRecords,
  type StaticPagesSourceRecords,
} from '../static-pages/static-pages-source'
import {
  candidateNullableBoolean,
  candidateNullableInteger,
  candidateNullableString,
  candidateNullableTimestamp,
  candidateRows,
  candidateString,
  candidateTimestamp,
} from './candidate-values'
import { LegacySourceCollectorError } from './collector-error'
import type {
  CandidateBuildContext,
  CollectorQuerySpec,
  CollectorVersionDescriptor,
  MysqlTableRequirement,
  RelationReviewRequirement,
} from './collector-model'
import {
  type ReviewedRelationEdge,
  reviewedRelationEdges,
} from './reviewed-relation'

const entityTables = [
  {
    tableName: 'Group',
    columns: [
      'id',
      'createdAt',
      'updatedAt',
      'slug',
      'isActive',
      'menuIcon',
      'sort',
    ],
  },
  {
    tableName: 'GroupTranslation',
    columns: ['id', 'lang', 'title', 'createdAt', 'updatedAt'],
  },
  {
    tableName: 'StaticPage',
    columns: [
      'id',
      'createdAt',
      'updatedAt',
      'slug',
      'isActive',
      'inMenu',
      'menuIcon',
      'sort',
      'publishedAt',
    ],
  },
  {
    tableName: 'StaticPageTranslation',
    columns: ['id', 'lang', 'title', 'body', 'createdAt', 'updatedAt'],
  },
  { tableName: 'Gallery', columns: ['id', 'createdAt', 'updatedAt'] },
  { tableName: 'GalleryItem', columns: ['id', 'createdAt', 'updatedAt'] },
  {
    tableName: 'GalleryItemTranslation',
    columns: ['id', 'lang', 'title', 'createdAt', 'updatedAt'],
  },
  { tableName: 'Document', columns: ['id', 'createdAt', 'updatedAt'] },
  {
    tableName: 'DocumentTranslation',
    columns: ['id', 'lang', 'title', 'createdAt', 'updatedAt'],
  },
  {
    tableName: 'File',
    columns: [
      'id',
      'path',
      'filename',
      'mimetype',
      'encoding',
      'size',
      'createdAt',
      'updatedAt',
    ],
  },
] as const satisfies readonly MysqlTableRequirement[]

const relation = (
  relationTable: string,
  firstReference: string,
  secondReference: string,
): RelationReviewRequirement => ({
  relationTable,
  columns: ['A', 'B'],
  references: [firstReference, secondReference],
})

const relationRequirements = [
  relation('_GroupPages', 'Group.id', 'StaticPage.id'),
  relation('_GroupTranslation', 'Group.id', 'GroupTranslation.id'),
  relation('_PageGallery', 'StaticPage.id', 'Gallery.id'),
  relation('_PageDocuments', 'StaticPage.id', 'Document.id'),
  relation(
    '_StaticPageTranslation',
    'StaticPage.id',
    'StaticPageTranslation.id',
  ),
  relation('_GalleryItem', 'Gallery.id', 'GalleryItem.id'),
  relation(
    '_GalleryItemTranslation',
    'GalleryItem.id',
    'GalleryItemTranslation.id',
  ),
  relation('_FileToGalleryItem', 'GalleryItem.id', 'File.id'),
  relation('_DocumentToFile', 'Document.id', 'File.id'),
  relation('_DocumentTranslations', 'Document.id', 'DocumentTranslation.id'),
] as const satisfies readonly RelationReviewRequirement[]

const relationTables = relationRequirements.map(({ relationTable }) => ({
  tableName: relationTable,
  columns: ['A', 'B'],
})) satisfies readonly MysqlTableRequirement[]

const selectTable = (input: {
  readonly key: string
  readonly tableName: string
  readonly columns: readonly string[]
  readonly orderBy: readonly string[]
  readonly maxRows: number
}): CollectorQuerySpec => ({
  key: input.key,
  sql: `SELECT ${input.columns.map((column) => `\`${column}\``).join(', ')} FROM \`${input.tableName}\` ORDER BY ${input.orderBy.map((column) => `\`${column}\``).join(', ')} LIMIT ?`,
  parameters: [],
  maxRows: input.maxRows,
  resultKind: 'records',
})

const entityQueries = entityTables.map((table) =>
  selectTable({
    key: table.tableName.replaceAll(/([a-z])([A-Z])/gu, '$1-$2').toLowerCase(),
    tableName: table.tableName,
    columns: table.columns,
    orderBy: ['id'],
    maxRows: table.tableName === 'Group' ? 100_000 : 500_000,
  }),
)

const relationQueries = relationRequirements.map(({ relationTable }) =>
  selectTable({
    key: `relation-${relationTable
      .slice(1)
      .replaceAll(/([a-z])([A-Z])/gu, '$1-$2')
      .toLowerCase()}`,
    tableName: relationTable,
    columns: ['A', 'B'],
    orderBy: ['A', 'B'],
    maxRows: 500_000,
  }),
)

const rowIndex = (
  rows: readonly Record<string, JsonValue>[],
): ReadonlyMap<string, Record<string, JsonValue>> => {
  const index = new Map<string, Record<string, JsonValue>>()
  for (const row of rows) {
    const id = candidateString(row, 'id')
    if (index.has(id)) {
      throw new LegacySourceCollectorError(
        'MYSQL_ENTITY_ID_DUPLICATE',
        'Source entity query returned a duplicate ID',
      )
    }
    index.set(id, row)
  }
  return index
}

const relatedIds = (
  edges: readonly ReviewedRelationEdge[],
  ownerId: string,
): string[] =>
  edges
    .filter((edge) => edge.ownerId === ownerId)
    .map(({ relatedId }) => relatedId)

const optionalRelatedId = (
  edges: readonly ReviewedRelationEdge[],
  ownerId: string,
): string | null => {
  const matches = relatedIds(edges, ownerId)
  if (matches.length > 1) {
    throw new LegacySourceCollectorError(
      'MYSQL_RELATION_CARDINALITY_INVALID',
      'A singular source relation returned multiple edges',
    )
  }
  return matches[0] ?? null
}

const requiredOwnerId = (
  edges: readonly ReviewedRelationEdge[],
  relatedId: string,
): string => {
  const matches = edges
    .filter((edge) => edge.relatedId === relatedId)
    .map(({ ownerId }) => ownerId)
  if (matches.length !== 1 || !matches[0]) {
    throw new LegacySourceCollectorError(
      'MYSQL_RELATION_CARDINALITY_INVALID',
      'A required inverse source relation is missing or ambiguous',
    )
  }
  return matches[0]
}

const optionalOwnerId = (
  edges: readonly ReviewedRelationEdge[],
  relatedId: string,
): string | null => {
  const matches = edges
    .filter((edge) => edge.relatedId === relatedId)
    .map(({ ownerId }) => ownerId)
  if (matches.length > 1) {
    throw new LegacySourceCollectorError(
      'MYSQL_RELATION_CARDINALITY_INVALID',
      'An optional inverse source relation returned multiple edges',
    )
  }
  return matches[0] ?? null
}

const assertEveryRelatedExactlyOnce = (
  edges: readonly ReviewedRelationEdge[],
  related: ReadonlyMap<string, unknown>,
): void => {
  const counts = new Map<string, number>()
  for (const { relatedId } of edges) {
    counts.set(relatedId, (counts.get(relatedId) ?? 0) + 1)
  }
  if (
    [...related.keys()].some((id) => counts.get(id) !== 1) ||
    [...counts.values()].some((count) => count !== 1)
  ) {
    throw new LegacySourceCollectorError(
      'MYSQL_RELATION_CARDINALITY_INVALID',
      'Every required related source entity must have exactly one owner',
    )
  }
}

const assertEdgesReference = (input: {
  readonly edges: readonly ReviewedRelationEdge[]
  readonly owners: ReadonlyMap<string, unknown>
  readonly related: ReadonlyMap<string, unknown>
}): void => {
  if (
    input.edges.some(
      ({ ownerId, relatedId }) =>
        !input.owners.has(ownerId) || !input.related.has(relatedId),
    )
  ) {
    throw new LegacySourceCollectorError(
      'MYSQL_RELATION_ORPHAN',
      'A reviewed relation contains an orphan endpoint',
    )
  }
}

const relatedRows = (
  ids: readonly string[],
  index: ReadonlyMap<string, Record<string, JsonValue>>,
): readonly Record<string, JsonValue>[] =>
  ids.map((id) => {
    const row = index.get(id)
    if (!row) {
      throw new LegacySourceCollectorError(
        'MYSQL_RELATION_ORPHAN',
        'A reviewed relation references a missing source entity',
      )
    }
    return row
  })

const titleTranslation = (row: Record<string, JsonValue>) => ({
  id: candidateString(row, 'id'),
  lang: candidateString(row, 'lang'),
  title: candidateString(row, 'title'),
  createdAt: candidateTimestamp(row, 'createdAt'),
  updatedAt: candidateTimestamp(row, 'updatedAt'),
})

const buildStaticPagesCandidate = (context: CandidateBuildContext): unknown => {
  if (!context.objectInventory) {
    throw new LegacySourceCollectorError(
      'MYSQL_OBJECT_INVENTORY_REQUIRED',
      'Static Pages requires an approved object-coordinate inventory',
    )
  }
  const groups = candidateRows(context, 'group')
  const groupTranslations = rowIndex(
    candidateRows(context, 'group-translation'),
  )
  const pages = candidateRows(context, 'static-page')
  const pageTranslations = rowIndex(
    candidateRows(context, 'static-page-translation'),
  )
  const galleries = candidateRows(context, 'gallery')
  const galleryItems = candidateRows(context, 'gallery-item')
  const galleryItemTranslations = rowIndex(
    candidateRows(context, 'gallery-item-translation'),
  )
  const documents = candidateRows(context, 'document')
  const documentTranslations = rowIndex(
    candidateRows(context, 'document-translation'),
  )
  const files = candidateRows(context, 'file')

  const groupIndex = rowIndex(groups)
  const pageIndex = rowIndex(pages)
  const galleryIndex = rowIndex(galleries)
  const galleryItemIndex = rowIndex(galleryItems)
  const documentIndex = rowIndex(documents)
  const fileIndex = rowIndex(files)

  const edges = {
    groupPages: reviewedRelationEdges({
      context,
      queryKey: 'relation-group-pages',
      relationTable: '_GroupPages',
      ownerReference: 'Group.id',
      relatedReference: 'StaticPage.id',
    }),
    groupTranslations: reviewedRelationEdges({
      context,
      queryKey: 'relation-group-translation',
      relationTable: '_GroupTranslation',
      ownerReference: 'Group.id',
      relatedReference: 'GroupTranslation.id',
    }),
    pageGalleries: reviewedRelationEdges({
      context,
      queryKey: 'relation-page-gallery',
      relationTable: '_PageGallery',
      ownerReference: 'StaticPage.id',
      relatedReference: 'Gallery.id',
    }),
    pageDocuments: reviewedRelationEdges({
      context,
      queryKey: 'relation-page-documents',
      relationTable: '_PageDocuments',
      ownerReference: 'StaticPage.id',
      relatedReference: 'Document.id',
    }),
    pageTranslations: reviewedRelationEdges({
      context,
      queryKey: 'relation-static-page-translation',
      relationTable: '_StaticPageTranslation',
      ownerReference: 'StaticPage.id',
      relatedReference: 'StaticPageTranslation.id',
    }),
    galleryItems: reviewedRelationEdges({
      context,
      queryKey: 'relation-gallery-item',
      relationTable: '_GalleryItem',
      ownerReference: 'Gallery.id',
      relatedReference: 'GalleryItem.id',
    }),
    galleryItemTranslations: reviewedRelationEdges({
      context,
      queryKey: 'relation-gallery-item-translation',
      relationTable: '_GalleryItemTranslation',
      ownerReference: 'GalleryItem.id',
      relatedReference: 'GalleryItemTranslation.id',
    }),
    galleryItemFiles: reviewedRelationEdges({
      context,
      queryKey: 'relation-file-to-gallery-item',
      relationTable: '_FileToGalleryItem',
      ownerReference: 'GalleryItem.id',
      relatedReference: 'File.id',
    }),
    documentFiles: reviewedRelationEdges({
      context,
      queryKey: 'relation-document-to-file',
      relationTable: '_DocumentToFile',
      ownerReference: 'Document.id',
      relatedReference: 'File.id',
    }),
    documentTranslations: reviewedRelationEdges({
      context,
      queryKey: 'relation-document-translations',
      relationTable: '_DocumentTranslations',
      ownerReference: 'Document.id',
      relatedReference: 'DocumentTranslation.id',
    }),
  }

  const relationChecks = [
    [edges.groupPages, groupIndex, pageIndex],
    [edges.groupTranslations, groupIndex, groupTranslations],
    [edges.pageGalleries, pageIndex, galleryIndex],
    [edges.pageDocuments, pageIndex, documentIndex],
    [edges.pageTranslations, pageIndex, pageTranslations],
    [edges.galleryItems, galleryIndex, galleryItemIndex],
    [edges.galleryItemTranslations, galleryItemIndex, galleryItemTranslations],
    [edges.galleryItemFiles, galleryItemIndex, fileIndex],
    [edges.documentFiles, documentIndex, fileIndex],
    [edges.documentTranslations, documentIndex, documentTranslations],
  ] as const
  for (const [relationEdges, owners, related] of relationChecks) {
    assertEdgesReference({ edges: relationEdges, owners, related })
  }
  for (const [relationEdges, related] of [
    [edges.groupTranslations, groupTranslations],
    [edges.pageGalleries, galleryIndex],
    [edges.pageDocuments, documentIndex],
    [edges.pageTranslations, pageTranslations],
    [edges.galleryItems, galleryItemIndex],
    [edges.galleryItemTranslations, galleryItemTranslations],
    [edges.documentTranslations, documentTranslations],
  ] as const) {
    assertEveryRelatedExactlyOnce(relationEdges, related)
  }

  const objectByFileId = new Map(
    context.objectInventory.objects.map((object) => [object.ownerId, object]),
  )
  if (
    objectByFileId.size !== context.objectInventory.objects.length ||
    context.objectInventory.objects.some(
      (object) =>
        object.ownerKind !== 'File' ||
        object.field !== 'sourceObject' ||
        object.byteSize === undefined ||
        object.sha256 === undefined,
    ) ||
    [...objectByFileId.keys()].some((id) => !fileIndex.has(id)) ||
    [...fileIndex.keys()].some((id) => !objectByFileId.has(id))
  ) {
    throw new LegacySourceCollectorError(
      'MYSQL_STATIC_PAGES_OBJECT_INVENTORY_MISMATCH',
      'Static Pages requires exactly one complete coordinate for every File',
    )
  }

  const records: StaticPagesSourceRecords = {
    groups: groups.map((row) => {
      const id = candidateString(row, 'id')
      return {
        id,
        slug: candidateString(row, 'slug'),
        isActive: candidateNullableBoolean(row, 'isActive'),
        menuIcon: candidateNullableString(row, 'menuIcon'),
        sort: candidateNullableInteger(row, 'sort'),
        createdAt: candidateTimestamp(row, 'createdAt'),
        updatedAt: candidateTimestamp(row, 'updatedAt'),
        translations: relatedRows(
          relatedIds(edges.groupTranslations, id),
          groupTranslations,
        ).map(titleTranslation),
      }
    }),
    pages: pages.map((row) => {
      const id = candidateString(row, 'id')
      return {
        id,
        groupId: optionalOwnerId(edges.groupPages, id),
        slug: candidateString(row, 'slug'),
        isActive: candidateNullableBoolean(row, 'isActive'),
        inMenu: candidateNullableBoolean(row, 'inMenu'),
        menuIcon: candidateNullableString(row, 'menuIcon'),
        sort: candidateNullableInteger(row, 'sort'),
        publishedAt: candidateNullableTimestamp(row, 'publishedAt'),
        galleryId: optionalRelatedId(edges.pageGalleries, id),
        createdAt: candidateTimestamp(row, 'createdAt'),
        updatedAt: candidateTimestamp(row, 'updatedAt'),
        translations: relatedRows(
          relatedIds(edges.pageTranslations, id),
          pageTranslations,
        ).map((translation) => ({
          ...titleTranslation(translation),
          body: candidateString(translation, 'body'),
        })),
        documentIds: relatedIds(edges.pageDocuments, id),
      }
    }),
    galleries: galleries.map((row) => {
      const id = candidateString(row, 'id')
      return {
        id,
        pageId: requiredOwnerId(edges.pageGalleries, id),
        createdAt: candidateTimestamp(row, 'createdAt'),
        updatedAt: candidateTimestamp(row, 'updatedAt'),
        itemIds: relatedIds(edges.galleryItems, id),
      }
    }),
    galleryItems: galleryItems.map((row) => {
      const id = candidateString(row, 'id')
      return {
        id,
        galleryId: requiredOwnerId(edges.galleryItems, id),
        imageFileId: optionalRelatedId(edges.galleryItemFiles, id),
        createdAt: candidateTimestamp(row, 'createdAt'),
        updatedAt: candidateTimestamp(row, 'updatedAt'),
        translations: relatedRows(
          relatedIds(edges.galleryItemTranslations, id),
          galleryItemTranslations,
        ).map(titleTranslation),
      }
    }),
    documents: documents.map((row) => {
      const id = candidateString(row, 'id')
      return {
        id,
        pageId: requiredOwnerId(edges.pageDocuments, id),
        fileId: optionalRelatedId(edges.documentFiles, id),
        createdAt: candidateTimestamp(row, 'createdAt'),
        updatedAt: candidateTimestamp(row, 'updatedAt'),
        translations: relatedRows(
          relatedIds(edges.documentTranslations, id),
          documentTranslations,
        ).map(titleTranslation),
      }
    }),
    files: files.map((row) => {
      const id = candidateString(row, 'id')
      const object = objectByFileId.get(id)
      if (!object || object.byteSize === undefined || !object.sha256) {
        throw new LegacySourceCollectorError(
          'MYSQL_STATIC_PAGES_OBJECT_INVENTORY_MISMATCH',
          'Static Pages File has no complete object coordinate',
        )
      }
      return {
        id,
        path: candidateString(row, 'path'),
        filename: candidateString(row, 'filename'),
        mimetype: candidateString(row, 'mimetype'),
        encoding: candidateString(row, 'encoding'),
        legacySize: candidateNullableInteger(row, 'size'),
        createdAt: candidateTimestamp(row, 'createdAt'),
        updatedAt: candidateTimestamp(row, 'updatedAt'),
        sourceObject: {
          storageArea: object.container,
          objectKey: object.objectKey,
          byteSize: object.byteSize,
          sha256: object.sha256,
        },
      }
    }),
  }

  return {
    manifest: {
      format: 'dosvit-static-pages-export/v1',
      snapshotKind: 'full',
      municipalityId: context.municipalityId,
      sourceDatabase: context.sourceDatabase,
      sourceVersion: context.sourceVersion,
      capturedAt: context.capturedAt,
      recordsChecksum: checksumStaticPagesSourceRecords(records),
      objectsChecksum: checksumStaticPagesSourceObjects(records),
    },
    records,
  }
}

const versionEvidence = {
  '2.1.0-beta.9': {
    sourceCommit: '0978c2730b0fcae39ad23901dfc0f2e080149994',
    schemaTreeFingerprint: '675def6ed66fa2ded9ed32d8d93c0004761755c6',
  },
  '2.1.0-beta.10': {
    sourceCommit: 'a414b6fb68ec0b013f745b2eab75a602c77a7c49',
    schemaTreeFingerprint: '675def6ed66fa2ded9ed32d8d93c0004761755c6',
  },
} as const

export const staticPagesCollectorVersions = Object.entries(versionEvidence).map(
  ([sourceVersion, evidence]) => ({
    sourceVersion,
    evidence: {
      legacyRepository: 'legacy/apps/static-pages',
      legacyTag: sourceVersion,
      schemaDirectory: 'legacy/apps/static-pages/database/mysql',
      sourceEnvelope:
        'packages/legacy-migration/src/static-pages/static-pages-source.ts',
      ...evidence,
    },
    plan: {
      mode: 'candidate-export',
      assemblerId: 'static-pages-v1',
      assemblerRevision: 1,
      tables: [...entityTables, ...relationTables],
      relations: relationRequirements,
      objectInventory: 'required',
      queries: [...entityQueries, ...relationQueries],
      buildCandidate: buildStaticPagesCandidate,
    },
  }),
) satisfies readonly CollectorVersionDescriptor[]
