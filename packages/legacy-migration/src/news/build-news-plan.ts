import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import type { NewsTransformDecisions } from './news-decisions'
import type {
  NewsIssue,
  NewsMigrationValue,
  NewsPlan,
  NewsPlannedObject,
  NewsPlanRecord,
} from './news-model'
import { convertNewsArticleBody } from './news-rich-text'
import { createNewsSourceCounts, type NewsSourceExport } from './news-source'
import type { NewsSourceObject, NewsSourceRecords } from './news-source-schema'
import { selectNewsSourceAdapter } from './news-version'

type TargetIdFor = (identity: {
  readonly entityType: string
  readonly legacyId: string
}) => string

const targetSlug = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u
const targetColor = /^#[0-9a-f]{6}$/u
const objectExtension = {
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const

const identityKey = (entityType: string, legacyId: string): string =>
  `${entityType}:${legacyId}`

const addIssue = (
  issues: NewsIssue[],
  entityType: string,
  legacyId: string,
  issue: Omit<NewsIssue, 'entityType' | 'legacyId'>,
): void => {
  issues.push({ ...issue, entityType, legacyId })
}

const uniqueMap = <Row extends { readonly id: string }>(
  rows: readonly Row[],
  entityType: string,
  issues: NewsIssue[],
): ReadonlyMap<string, Row> => {
  const result = new Map<string, Row>()
  for (const row of rows) {
    if (result.has(row.id)) {
      addIssue(issues, entityType, row.id, {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        path: 'id',
        message: `News ${entityType} contains a duplicate source ID`,
      })
      continue
    }
    result.set(row.id, row)
  }
  return result
}

const assertUniqueEdges = (
  edges: readonly { readonly left: string; readonly right: string }[],
  relation: string,
  issues: NewsIssue[],
): void => {
  const seen = new Set<string>()
  for (const edge of edges) {
    const key = `${edge.left}\u0000${edge.right}`
    if (!seen.has(key)) {
      seen.add(key)
      continue
    }
    addIssue(issues, relation, key, {
      severity: 'blocker',
      code: 'duplicate-source-identity',
      path: 'relation',
      message: `News ${relation} contains a duplicate relation`,
    })
  }
}

const indexedRelations = <Edge>(
  edges: readonly Edge[],
  owner: (edge: Edge) => string,
): ReadonlyMap<string, readonly Edge[]> => {
  const indexed = new Map<string, Edge[]>()
  for (const edge of edges) {
    const key = owner(edge)
    const values = indexed.get(key) ?? []
    values.push(edge)
    indexed.set(key, values)
  }
  return indexed
}

const selectedUkrainianTranslation = <
  Translation extends {
    readonly id: string
    readonly lang: string
  },
>(input: {
  readonly entityType: string
  readonly legacyId: string
  readonly edges: readonly { readonly translationId: string }[]
  readonly translations: ReadonlyMap<string, Translation>
  readonly issues: NewsIssue[]
}): Translation | null => {
  const related = input.edges.flatMap(({ translationId }) => {
    const translation = input.translations.get(translationId)
    if (translation) return [translation]
    addIssue(input.issues, input.entityType, input.legacyId, {
      severity: 'blocker',
      code: 'invalid-relation',
      path: 'translations',
      message: 'News translation relation references a missing row',
    })
    return []
  })
  const ukrainian = related.filter(({ lang }) => lang === 'uk')
  if (ukrainian.length === 1) return ukrainian[0] ?? null
  addIssue(input.issues, input.entityType, input.legacyId, {
    severity: 'blocker',
    code: 'invalid-ukrainian-translation',
    path: 'translations',
    message: 'News record requires exactly one Ukrainian translation',
  })
  return ukrainian[0] ?? null
}

const validTimestampOrder = (createdAt: string, updatedAt: string): boolean =>
  Date.parse(createdAt) <= Date.parse(updatedAt)

const assertTimestampOrder = (
  issues: NewsIssue[],
  entityType: string,
  legacyId: string,
  createdAt: string,
  updatedAt: string,
): void => {
  if (validTimestampOrder(createdAt, updatedAt)) return
  addIssue(issues, entityType, legacyId, {
    severity: 'blocker',
    code: 'invalid-timestamp-order',
    path: 'updatedAt',
    message: 'News source updatedAt precedes createdAt',
  })
}

const canonicalIdSetChecksum = (values: readonly string[]): string =>
  checksumJson([...new Set(values)].sort())

const resolveDocumentIds = (input: {
  readonly articleId: string
  readonly tempIds: readonly string[]
  readonly mirrorIds: readonly string[]
  readonly decisions: NewsTransformDecisions
  readonly issues: NewsIssue[]
  readonly usedExceptions: Set<string>
}): readonly string[] => {
  const tempHasDuplicates = new Set(input.tempIds).size !== input.tempIds.length
  const mirrorHasDuplicates =
    new Set(input.mirrorIds).size !== input.mirrorIds.length
  if (tempHasDuplicates || mirrorHasDuplicates) {
    addIssue(input.issues, 'Article', input.articleId, {
      severity: 'blocker',
      code: 'invalid-document-graph',
      path: 'documents',
      message: 'News document source contains duplicate relation IDs',
    })
  }
  const tempIds = [...new Set(input.tempIds)].sort()
  const mirrorIds = [...new Set(input.mirrorIds)].sort()
  if (checksumJson(tempIds) === checksumJson(mirrorIds)) return tempIds

  const exception = input.decisions.documentRelationExceptions.find(
    ({ articleId }) => articleId === input.articleId,
  )
  if (!exception) {
    addIssue(input.issues, 'Article', input.articleId, {
      severity: 'blocker',
      code: 'invalid-document-graph',
      path: 'documents',
      message:
        'News documents_temp and mirrored Documents sets disagree without a reviewed exception',
    })
    return []
  }
  input.usedExceptions.add(exception.articleId)
  if (
    exception.tempIdsChecksum !== canonicalIdSetChecksum(input.tempIds) ||
    exception.mirrorIdsChecksum !== canonicalIdSetChecksum(input.mirrorIds)
  ) {
    addIssue(input.issues, 'Article', input.articleId, {
      severity: 'blocker',
      code: 'decision-conflict',
      path: 'documents',
      message: 'Reviewed News document exception does not match source sets',
    })
    return []
  }
  const observed = new Set([...tempIds, ...mirrorIds])
  if (exception.authoritativeLegacyIds.some((id) => !observed.has(id))) {
    addIssue(input.issues, 'Article', input.articleId, {
      severity: 'blocker',
      code: 'decision-conflict',
      path: 'documents',
      message:
        'Reviewed News document exception invents an unobserved source ID',
    })
    return []
  }
  addIssue(input.issues, 'Article', input.articleId, {
    severity: 'warning',
    code: 'reviewed-document-exception',
    path: 'documents',
    message: 'News document-set mismatch uses a checksummed reviewed decision',
  })
  return [...exception.authoritativeLegacyIds]
}

const validateTargetText = (input: {
  readonly issues: NewsIssue[]
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly value: string
  readonly maximum: number
}): void => {
  if (
    input.value.trim() === input.value &&
    input.value.length > 0 &&
    input.value.length <= input.maximum
  ) {
    return
  }
  addIssue(input.issues, input.entityType, input.legacyId, {
    severity: 'blocker',
    code: 'invalid-target-value',
    path: input.path,
    message: `News ${input.path} cannot be represented by the target schema`,
  })
}

const validateSlug = (input: {
  readonly issues: NewsIssue[]
  readonly entityType: string
  readonly legacyId: string
  readonly slug: string
}): void => {
  if (
    input.slug.length > 0 &&
    input.slug.length <= 160 &&
    targetSlug.test(input.slug)
  ) {
    return
  }
  addIssue(input.issues, input.entityType, input.legacyId, {
    severity: 'blocker',
    code: 'invalid-target-value',
    path: 'slug',
    message: 'News slug cannot be preserved by the target route contract',
  })
}

const validateColor = (input: {
  readonly issues: NewsIssue[]
  readonly entityType: string
  readonly legacyId: string
  readonly color: string
}): string | null => {
  if (targetColor.test(input.color)) return input.color
  addIssue(input.issues, input.entityType, input.legacyId, {
    severity: 'blocker',
    code: 'invalid-target-value',
    path: 'color',
    message: 'News color does not match the target lowercase hex contract',
  })
  return null
}

const createObjectPlanner = (input: {
  readonly municipalityId: string
  readonly targetIdFor: TargetIdFor
  readonly issues: NewsIssue[]
  readonly records: NewsPlanRecord[]
  readonly objects: NewsPlannedObject[]
}) => {
  const planned = new Map<string, string>()
  return (object: {
    readonly sourceKind: 'file' | 'inline-asset'
    readonly entityType: 'FileObject' | 'InlineAssetObject'
    readonly legacyId: string
    readonly originalName: string
    readonly createdAt: string
    readonly evidence: NewsSourceObject
  }): string => {
    const key = identityKey(object.entityType, object.legacyId)
    const existing = planned.get(key)
    if (existing) return existing
    validateTargetText({
      issues: input.issues,
      entityType: object.entityType,
      legacyId: object.legacyId,
      path: 'originalName',
      value: object.originalName,
      maximum: 1_024,
    })
    const targetId = input.targetIdFor({
      entityType: object.entityType,
      legacyId: object.legacyId,
    })
    const extension = objectExtension[object.evidence.mediaType]
    const objectKey = `originals/${input.municipalityId}/news/${targetId}.${extension}`
    input.records.push({
      identity: { entityType: object.entityType, legacyId: object.legacyId },
      value: {
        kind: 'stored-object',
        municipalityId: input.municipalityId,
        ownerFeature: 'news',
        objectKey,
        originalName: object.originalName,
        mediaType: object.evidence.mediaType,
        sizeBytes: object.evidence.byteSize,
        sha256: object.evidence.sha256,
        state: 'ready',
        createdAt: object.createdAt,
        readyAt: object.createdAt,
      },
    })
    input.objects.push({
      source: {
        kind: object.sourceKind,
        legacyId: object.legacyId,
        storageArea: object.evidence.storageArea,
        objectKey: object.evidence.objectKey,
        byteSize: object.evidence.byteSize,
        sha256: object.evidence.sha256,
        mediaType: object.evidence.mediaType,
      },
      target: {
        municipalityId: input.municipalityId,
        objectId: targetId,
        objectKey,
        mediaType: object.evidence.mediaType,
      },
    })
    planned.set(key, targetId)
    return targetId
  }
}

const sourceMaps = (records: NewsSourceRecords, issues: NewsIssue[]) => ({
  categories: uniqueMap(records.categories, 'Type', issues),
  categoryTranslations: uniqueMap(
    records.categoryTranslations,
    'TypeTranslation',
    issues,
  ),
  tags: uniqueMap(records.tags, 'Tag', issues),
  tagTranslations: uniqueMap(records.tagTranslations, 'TagTranslation', issues),
  articles: uniqueMap(records.articles, 'Article', issues),
  articleTranslations: uniqueMap(
    records.articleTranslations,
    'ArticleTranslation',
    issues,
  ),
  files: uniqueMap(records.files, 'File', issues),
  galleries: uniqueMap(records.galleries, 'Gallery', issues),
  galleryItems: uniqueMap(records.galleryItems, 'GalleryItem', issues),
  galleryTranslations: uniqueMap(
    records.galleryItemTranslations,
    'GalleryItemTranslation',
    issues,
  ),
  documentMirrors: uniqueMap(
    records.documentMirrors.map((row) => ({ ...row, sourceId: row.id })),
    'DocumentsDocument',
    issues,
  ),
  inlineAssets: uniqueMap(records.inlineAssets, 'InlineAsset', issues),
})

const validateRelations = (
  records: NewsSourceRecords,
  issues: NewsIssue[],
): void => {
  const relations: readonly [
    string,
    readonly { readonly left: string; readonly right: string }[],
  ][] = [
    [
      'TypeTranslations',
      records.categoryTranslationEdges.map(({ categoryId, translationId }) => ({
        left: categoryId,
        right: translationId,
      })),
    ],
    [
      'TagTranslations',
      records.tagTranslationEdges.map(({ tagId, translationId }) => ({
        left: tagId,
        right: translationId,
      })),
    ],
    [
      'ArticleTranslation',
      records.articleTranslationEdges.map(({ articleId, translationId }) => ({
        left: articleId,
        right: translationId,
      })),
    ],
    [
      'ArticleType',
      records.articleCategoryEdges.map(({ articleId, categoryId }) => ({
        left: articleId,
        right: categoryId,
      })),
    ],
    [
      'ArticleTag',
      records.articleTagEdges.map(({ articleId, tagId }) => ({
        left: articleId,
        right: tagId,
      })),
    ],
    [
      'ArticleToFile',
      records.articleMainImageEdges.map(({ articleId, fileId }) => ({
        left: articleId,
        right: fileId,
      })),
    ],
    [
      'ArticleGallery',
      records.articleGalleryEdges.map(({ articleId, galleryId }) => ({
        left: articleId,
        right: galleryId,
      })),
    ],
    [
      'GalleryItem',
      records.galleryItemEdges.map(({ galleryId, galleryItemId }) => ({
        left: galleryId,
        right: galleryItemId,
      })),
    ],
    [
      'FileToGalleryItem',
      records.galleryItemFileEdges.map(({ galleryItemId, fileId }) => ({
        left: galleryItemId,
        right: fileId,
      })),
    ],
    [
      'GalleryItemTranslation',
      records.galleryItemTranslationEdges.map(
        ({ galleryItemId, translationId }) => ({
          left: galleryItemId,
          right: translationId,
        }),
      ),
    ],
    [
      'ArticleToDocumentsDocument',
      records.articleDocumentEdges.map(({ articleId, documentEntityId }) => ({
        left: articleId,
        right: documentEntityId,
      })),
    ],
  ]
  for (const [relation, edges] of relations) {
    assertUniqueEdges(edges, relation, issues)
  }

  const ids = <Row extends { readonly id: string }>(rows: readonly Row[]) =>
    new Set(rows.map(({ id }) => id))
  const endpointSets = {
    categories: ids(records.categories),
    categoryTranslations: ids(records.categoryTranslations),
    tags: ids(records.tags),
    tagTranslations: ids(records.tagTranslations),
    articles: ids(records.articles),
    articleTranslations: ids(records.articleTranslations),
    files: ids(records.files),
    galleries: ids(records.galleries),
    galleryItems: ids(records.galleryItems),
    galleryTranslations: ids(records.galleryItemTranslations),
    documentEntities: new Set(
      records.documentMirrors.map(({ entityId }) => entityId),
    ),
  }
  const assertEndpoints = <Edge>(input: {
    readonly relation: string
    readonly edges: readonly Edge[]
    readonly key: (edge: Edge) => string
    readonly valid: (edge: Edge) => boolean
  }): void => {
    for (const edge of input.edges) {
      if (input.valid(edge)) continue
      const key = input.key(edge)
      addIssue(issues, input.relation, key, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'relation',
        message: `News ${input.relation} references a missing endpoint`,
      })
    }
  }
  assertEndpoints({
    relation: 'TypeTranslations',
    edges: records.categoryTranslationEdges,
    key: ({ categoryId, translationId }) => `${categoryId}:${translationId}`,
    valid: ({ categoryId, translationId }) =>
      endpointSets.categories.has(categoryId) &&
      endpointSets.categoryTranslations.has(translationId),
  })
  assertEndpoints({
    relation: 'TagTranslations',
    edges: records.tagTranslationEdges,
    key: ({ tagId, translationId }) => `${tagId}:${translationId}`,
    valid: ({ tagId, translationId }) =>
      endpointSets.tags.has(tagId) &&
      endpointSets.tagTranslations.has(translationId),
  })
  assertEndpoints({
    relation: 'ArticleTranslation',
    edges: records.articleTranslationEdges,
    key: ({ articleId, translationId }) => `${articleId}:${translationId}`,
    valid: ({ articleId, translationId }) =>
      endpointSets.articles.has(articleId) &&
      endpointSets.articleTranslations.has(translationId),
  })
  assertEndpoints({
    relation: 'ArticleType',
    edges: records.articleCategoryEdges,
    key: ({ articleId, categoryId }) => `${articleId}:${categoryId}`,
    valid: ({ articleId, categoryId }) =>
      endpointSets.articles.has(articleId) &&
      endpointSets.categories.has(categoryId),
  })
  assertEndpoints({
    relation: 'ArticleTag',
    edges: records.articleTagEdges,
    key: ({ articleId, tagId }) => `${articleId}:${tagId}`,
    valid: ({ articleId, tagId }) =>
      endpointSets.articles.has(articleId) && endpointSets.tags.has(tagId),
  })
  assertEndpoints({
    relation: 'ArticleToFile',
    edges: records.articleMainImageEdges,
    key: ({ articleId, fileId }) => `${articleId}:${fileId}`,
    valid: ({ articleId, fileId }) =>
      endpointSets.articles.has(articleId) && endpointSets.files.has(fileId),
  })
  assertEndpoints({
    relation: 'ArticleGallery',
    edges: records.articleGalleryEdges,
    key: ({ articleId, galleryId }) => `${articleId}:${galleryId}`,
    valid: ({ articleId, galleryId }) =>
      endpointSets.articles.has(articleId) &&
      endpointSets.galleries.has(galleryId),
  })
  assertEndpoints({
    relation: 'GalleryItem',
    edges: records.galleryItemEdges,
    key: ({ galleryId, galleryItemId }) => `${galleryId}:${galleryItemId}`,
    valid: ({ galleryId, galleryItemId }) =>
      endpointSets.galleries.has(galleryId) &&
      endpointSets.galleryItems.has(galleryItemId),
  })
  assertEndpoints({
    relation: 'FileToGalleryItem',
    edges: records.galleryItemFileEdges,
    key: ({ galleryItemId, fileId }) => `${galleryItemId}:${fileId}`,
    valid: ({ galleryItemId, fileId }) =>
      endpointSets.galleryItems.has(galleryItemId) &&
      endpointSets.files.has(fileId),
  })
  assertEndpoints({
    relation: 'GalleryItemTranslation',
    edges: records.galleryItemTranslationEdges,
    key: ({ galleryItemId, translationId }) =>
      `${galleryItemId}:${translationId}`,
    valid: ({ galleryItemId, translationId }) =>
      endpointSets.galleryItems.has(galleryItemId) &&
      endpointSets.galleryTranslations.has(translationId),
  })
  assertEndpoints({
    relation: 'ArticleToDocumentsDocument',
    edges: records.articleDocumentEdges,
    key: ({ articleId, documentEntityId }) =>
      `${articleId}:${documentEntityId}`,
    valid: ({ articleId, documentEntityId }) =>
      endpointSets.articles.has(articleId) &&
      endpointSets.documentEntities.has(documentEntityId),
  })

  const connected = {
    categoryTranslations: new Set(
      records.categoryTranslationEdges.map(
        ({ translationId }) => translationId,
      ),
    ),
    tagTranslations: new Set(
      records.tagTranslationEdges.map(({ translationId }) => translationId),
    ),
    articleTranslations: new Set(
      records.articleTranslationEdges.map(({ translationId }) => translationId),
    ),
    galleries: new Set(
      records.articleGalleryEdges.map(({ galleryId }) => galleryId),
    ),
    galleryItems: new Set(
      records.galleryItemEdges.map(({ galleryItemId }) => galleryItemId),
    ),
    galleryTranslations: new Set(
      records.galleryItemTranslationEdges.map(
        ({ translationId }) => translationId,
      ),
    ),
    files: new Set([
      ...records.articleMainImageEdges.map(({ fileId }) => fileId),
      ...records.galleryItemFileEdges.map(({ fileId }) => fileId),
    ]),
    documentEntities: new Set(
      records.articleDocumentEdges.map(
        ({ documentEntityId }) => documentEntityId,
      ),
    ),
  }
  const assertConnected = <Row extends { readonly id: string }>(input: {
    readonly entityType: string
    readonly rows: readonly Row[]
    readonly connectedIds: ReadonlySet<string>
    readonly identity?: ((row: Row) => string) | undefined
  }): void => {
    for (const row of input.rows) {
      const relationId = input.identity?.(row) ?? row.id
      if (input.connectedIds.has(relationId)) continue
      addIssue(issues, input.entityType, row.id, {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'relation',
        message: `News ${input.entityType} source row is disconnected`,
      })
    }
  }
  assertConnected({
    entityType: 'TypeTranslation',
    rows: records.categoryTranslations,
    connectedIds: connected.categoryTranslations,
  })
  assertConnected({
    entityType: 'TagTranslation',
    rows: records.tagTranslations,
    connectedIds: connected.tagTranslations,
  })
  assertConnected({
    entityType: 'ArticleTranslation',
    rows: records.articleTranslations,
    connectedIds: connected.articleTranslations,
  })
  assertConnected({
    entityType: 'Gallery',
    rows: records.galleries,
    connectedIds: connected.galleries,
  })
  assertConnected({
    entityType: 'GalleryItem',
    rows: records.galleryItems,
    connectedIds: connected.galleryItems,
  })
  assertConnected({
    entityType: 'GalleryItemTranslation',
    rows: records.galleryItemTranslations,
    connectedIds: connected.galleryTranslations,
  })
  assertConnected({
    entityType: 'File',
    rows: records.files,
    connectedIds: connected.files,
  })
  assertConnected({
    entityType: 'DocumentsDocument',
    rows: records.documentMirrors,
    connectedIds: connected.documentEntities,
    identity: ({ entityId }) => entityId,
  })
  assertConnected({
    entityType: 'InlineAsset',
    rows: records.inlineAssets,
    connectedIds: endpointSets.articleTranslations,
    identity: ({ articleTranslationId }) => articleTranslationId,
  })
}

export const buildNewsPlan = (
  source: NewsSourceExport,
  decisions: NewsTransformDecisions,
  targetIdFor: TargetIdFor,
): NewsPlan => {
  const issues: NewsIssue[] = []
  const categoryRecords: NewsPlanRecord[] = []
  const tagRecords: NewsPlanRecord[] = []
  const objectRecords: NewsPlanRecord[] = []
  const articleRecords: NewsPlanRecord[] = []
  const relationRecords: NewsPlanRecord[] = []
  const objects: NewsPlannedObject[] = []
  const maps = sourceMaps(source.records, issues)
  validateRelations(source.records, issues)

  const categoryTranslationEdges = indexedRelations(
    source.records.categoryTranslationEdges,
    ({ categoryId }) => categoryId,
  )
  const tagTranslationEdges = indexedRelations(
    source.records.tagTranslationEdges,
    ({ tagId }) => tagId,
  )
  const articleTranslationEdges = indexedRelations(
    source.records.articleTranslationEdges,
    ({ articleId }) => articleId,
  )
  const articleCategoryEdges = indexedRelations(
    source.records.articleCategoryEdges,
    ({ articleId }) => articleId,
  )
  const articleTagEdges = indexedRelations(
    source.records.articleTagEdges,
    ({ articleId }) => articleId,
  )
  const mainImageEdges = indexedRelations(
    source.records.articleMainImageEdges,
    ({ articleId }) => articleId,
  )
  const articleGalleryEdges = indexedRelations(
    source.records.articleGalleryEdges,
    ({ articleId }) => articleId,
  )
  const galleryItemEdges = indexedRelations(
    source.records.galleryItemEdges,
    ({ galleryId }) => galleryId,
  )
  const galleryFileEdges = indexedRelations(
    source.records.galleryItemFileEdges,
    ({ galleryItemId }) => galleryItemId,
  )
  const galleryTranslationEdges = indexedRelations(
    source.records.galleryItemTranslationEdges,
    ({ galleryItemId }) => galleryItemId,
  )
  const articleDocumentEdges = indexedRelations(
    source.records.articleDocumentEdges,
    ({ articleId }) => articleId,
  )
  const inlineAssetsByTranslation = indexedRelations(
    source.records.inlineAssets,
    ({ articleTranslationId }) => articleTranslationId,
  )

  const targetCategoryIds = new Map<string, string>()
  for (const category of source.records.categories) {
    assertTimestampOrder(
      issues,
      'Type',
      category.id,
      category.createdAt,
      category.updatedAt,
    )
    validateSlug({
      issues,
      entityType: 'Type',
      legacyId: category.id,
      slug: category.name,
    })
    const translation = selectedUkrainianTranslation({
      entityType: 'Type',
      legacyId: category.id,
      edges: categoryTranslationEdges.get(category.id) ?? [],
      translations: maps.categoryTranslations,
      issues,
    })
    const label = translation?.label ?? ''
    validateTargetText({
      issues,
      entityType: 'Type',
      legacyId: category.id,
      path: 'label',
      value: label,
      maximum: 200,
    })
    const description = translation?.description ?? null
    if (description !== null && description.length > 1_000_000) {
      addIssue(issues, 'Type', category.id, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'description',
        message: 'News category description exceeds the target limit',
      })
    }
    const targetId = targetIdFor({ entityType: 'Type', legacyId: category.id })
    targetCategoryIds.set(category.id, targetId)
    categoryRecords.push({
      identity: { entityType: 'Type', legacyId: category.id },
      value: {
        kind: 'category',
        slug: category.name,
        label,
        description,
        color: validateColor({
          issues,
          entityType: 'Type',
          legacyId: category.id,
          color: category.color,
        }),
        isActive: category.status === 'ACTIVE',
        createdAt: category.createdAt,
        updatedAt: category.updatedAt,
      },
    })
  }

  const targetTagIds = new Map<string, string>()
  for (const tag of source.records.tags) {
    assertTimestampOrder(issues, 'Tag', tag.id, tag.createdAt, tag.updatedAt)
    validateSlug({
      issues,
      entityType: 'Tag',
      legacyId: tag.id,
      slug: tag.name,
    })
    const translation = selectedUkrainianTranslation({
      entityType: 'Tag',
      legacyId: tag.id,
      edges: tagTranslationEdges.get(tag.id) ?? [],
      translations: maps.tagTranslations,
      issues,
    })
    const label = translation?.label ?? ''
    validateTargetText({
      issues,
      entityType: 'Tag',
      legacyId: tag.id,
      path: 'label',
      value: label,
      maximum: 200,
    })
    const targetId = targetIdFor({ entityType: 'Tag', legacyId: tag.id })
    targetTagIds.set(tag.id, targetId)
    tagRecords.push({
      identity: { entityType: 'Tag', legacyId: tag.id },
      value: {
        kind: 'tag',
        slug: tag.name,
        label,
        color: validateColor({
          issues,
          entityType: 'Tag',
          legacyId: tag.id,
          color: tag.color,
        }),
        createdAt: tag.createdAt,
        updatedAt: tag.updatedAt,
      },
    })
  }

  const duplicateTarget = (
    records: readonly NewsPlanRecord[],
    kind: 'category' | 'tag',
    field: 'slug' | 'label',
  ): void => {
    const seen = new Map<string, string>()
    for (const record of records) {
      if (record.value.kind !== kind) continue
      const value = record.value[field].toLocaleLowerCase('uk')
      const previous = seen.get(value)
      if (previous) {
        addIssue(issues, record.identity.entityType, record.identity.legacyId, {
          severity: 'blocker',
          code:
            field === 'slug'
              ? 'duplicate-target-slug'
              : 'duplicate-target-title',
          path: field,
          message: `News ${kind} duplicates a target ${field}`,
        })
      } else {
        seen.set(value, record.identity.legacyId)
      }
    }
  }
  duplicateTarget(categoryRecords, 'category', 'slug')
  duplicateTarget(categoryRecords, 'category', 'label')
  duplicateTarget(tagRecords, 'tag', 'slug')

  const addObject = createObjectPlanner({
    municipalityId: source.manifest.municipalityId,
    targetIdFor,
    issues,
    records: objectRecords,
    objects,
  })
  const documentMapping = new Map(
    decisions.documentMappings.map(({ legacyId, targetId }) => [
      legacyId,
      targetId,
    ]),
  )
  const mirrorsByEntityId = new Map<string, string>()
  for (const mirror of source.records.documentMirrors) {
    if (mirrorsByEntityId.has(mirror.entityId)) {
      addIssue(issues, 'DocumentsDocument', mirror.entityId, {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        path: 'entityId',
        message: 'News Documents mirror entityId is not unique',
      })
    } else {
      mirrorsByEntityId.set(mirror.entityId, mirror.id)
    }
  }

  const pinnedSourceIds = source.records.articles
    .filter(({ isPin }) => isPin === true)
    .map(({ id }) => id)
  let selectedPinnedId =
    pinnedSourceIds.length === 1 ? pinnedSourceIds[0] : null
  if (pinnedSourceIds.length > 1) {
    if (
      decisions.selectedPinnedArticleId &&
      pinnedSourceIds.includes(decisions.selectedPinnedArticleId)
    ) {
      selectedPinnedId = decisions.selectedPinnedArticleId
      addIssue(issues, 'Source', 'pin', {
        severity: 'warning',
        code: 'reviewed-editorial-resolution',
        path: 'selectedPinnedArticleId',
        message: 'Multiple legacy pins use an explicit reviewed selection',
      })
    } else {
      addIssue(issues, 'Source', 'pin', {
        severity: 'blocker',
        code: 'invalid-editorial-state',
        path: 'selectedPinnedArticleId',
        message: 'Multiple legacy pinned articles require a reviewed selection',
      })
    }
  } else if (decisions.selectedPinnedArticleId !== null) {
    addIssue(issues, 'Source', 'pin', {
      severity: 'blocker',
      code: 'unused-decision',
      path: 'selectedPinnedArticleId',
      message: 'News pin decision is present without a multiple-pin conflict',
    })
  }

  const usedDocumentExceptions = new Set<string>()
  const usedDocumentMappings = new Set<string>()
  const usedEditorialResolutions = new Set<string>()
  const usedRichTextReplacements = new Set<string>()
  const articleSlugs = new Map<string, string>()
  const publicRoutes: string[] = []
  const statusCounts = { active: 0, inactive: 0, null: 0 }

  for (const article of source.records.articles) {
    assertTimestampOrder(
      issues,
      'Article',
      article.id,
      article.createdAt,
      article.updatedAt,
    )
    validateSlug({
      issues,
      entityType: 'Article',
      legacyId: article.id,
      slug: article.slug,
    })
    const previousSlug = articleSlugs.get(article.slug)
    if (previousSlug) {
      addIssue(issues, 'Article', article.id, {
        severity: 'blocker',
        code: 'duplicate-target-slug',
        path: 'slug',
        message: 'News article slug is not unique',
      })
    } else {
      articleSlugs.set(article.slug, article.id)
    }
    if (article.status === 'ACTIVE') statusCounts.active += 1
    else if (article.status === 'INACTIVE') statusCounts.inactive += 1
    else statusCounts.null += 1

    const categoryEdges = articleCategoryEdges.get(article.id) ?? []
    const sourceCategoryId = categoryEdges[0]?.categoryId
    if (categoryEdges.length !== 1 || !sourceCategoryId) {
      addIssue(issues, 'Article', article.id, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'type',
        message: 'News article requires exactly one category relation',
      })
    }
    const category = sourceCategoryId
      ? maps.categories.get(sourceCategoryId)
      : undefined
    const categoryId = sourceCategoryId
      ? targetCategoryIds.get(sourceCategoryId)
      : undefined
    if (!category || !categoryId) {
      addIssue(issues, 'Article', article.id, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'type',
        message: 'News article category relation cannot be resolved',
      })
    }

    const translation = selectedUkrainianTranslation({
      entityType: 'Article',
      legacyId: article.id,
      edges: articleTranslationEdges.get(article.id) ?? [],
      translations: maps.articleTranslations,
      issues,
    })
    const title = translation?.title ?? ''
    const teaser = translation?.teaser ?? ''
    validateTargetText({
      issues,
      entityType: 'Article',
      legacyId: article.id,
      path: 'title',
      value: title,
      maximum: 300,
    })
    validateTargetText({
      issues,
      entityType: 'Article',
      legacyId: article.id,
      path: 'teaser',
      value: teaser,
      maximum: 600,
    })
    const targetArticleId = targetIdFor({
      entityType: 'Article',
      legacyId: article.id,
    })
    const plannedInlineAssets = translation
      ? (inlineAssetsByTranslation.get(translation.id) ?? [])
          .map((inlineAsset) => ({
            ...inlineAsset,
            targetObjectId: addObject({
              sourceKind: 'inline-asset',
              entityType: 'InlineAssetObject',
              legacyId: inlineAsset.id,
              originalName: inlineAsset.filename,
              createdAt: translation.createdAt,
              evidence: inlineAsset.sourceObject,
            }),
          }))
          .sort(
            (left, right) =>
              left.bodyImageIndex - right.bodyImageIndex ||
              left.id.localeCompare(right.id),
          )
      : []
    const replacement = translation
      ? decisions.richTextReplacements.find(
          ({ translationId }) => translationId === translation.id,
        )
      : undefined
    if (replacement) usedRichTextReplacements.add(replacement.translationId)
    const converted = translation
      ? convertNewsArticleBody({
          translation,
          inlineAssets: plannedInlineAssets,
          replacement,
          addIssue: (issue) => addIssue(issues, 'Article', article.id, issue),
        })
      : {
          body: { type: 'doc', content: [{ type: 'paragraph' }] } as const,
          bodyHtml: '<p></p>',
          sourceBodySha256: checksumJson(''),
          usedInlineAssets: [],
        }

    const mainImages = mainImageEdges.get(article.id) ?? []
    if (mainImages.length > 1) {
      addIssue(issues, 'Article', article.id, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'mainImage',
        message: 'News article has more than one main image relation',
      })
    }
    let coverObjectId: string | null = null
    const mainImage = mainImages[0]
    if (mainImage) {
      const file = maps.files.get(mainImage.fileId)
      if (!file) {
        addIssue(issues, 'Article', article.id, {
          severity: 'blocker',
          code: 'invalid-relation',
          path: 'mainImage',
          message: 'News main image references a missing File',
        })
      } else if (!file.sourceObject) {
        addIssue(issues, 'File', file.id, {
          severity: 'blocker',
          code: 'missing-object-evidence',
          path: 'sourceObject',
          message: 'Referenced News main image lacks checksummed bytes',
        })
      } else {
        if (
          file.mimetype !== file.sourceObject.mediaType ||
          (file.legacySize !== null &&
            file.legacySize !== file.sourceObject.byteSize)
        ) {
          addIssue(issues, 'File', file.id, {
            severity: 'blocker',
            code: 'invalid-object-evidence',
            path: 'sourceObject',
            message: 'News main image metadata disagrees with verified bytes',
          })
        }
        coverObjectId = addObject({
          sourceKind: 'file',
          entityType: 'FileObject',
          legacyId: file.id,
          originalName: file.filename,
          createdAt: file.createdAt,
          evidence: file.sourceObject,
        })
      }
    }

    let isPinned = selectedPinnedId === article.id
    let isHighlighted = article.isHighlighted ?? false
    const hasEditorialConflict = article.isPin === true && isHighlighted
    const editorialResolution = decisions.pinHighlightResolutions.find(
      ({ articleId }) => articleId === article.id,
    )
    if (hasEditorialConflict) {
      if (!editorialResolution) {
        addIssue(issues, 'Article', article.id, {
          severity: 'blocker',
          code: 'invalid-editorial-state',
          path: 'isPin/isHighlighted',
          message:
            'News article is both pinned and highlighted without a reviewed resolution',
        })
        isPinned = false
        isHighlighted = false
      } else {
        usedEditorialResolutions.add(article.id)
        isPinned = editorialResolution.keep === 'pinned' && isPinned
        isHighlighted = editorialResolution.keep === 'highlighted'
        addIssue(issues, 'Article', article.id, {
          severity: 'warning',
          code: 'reviewed-editorial-resolution',
          path: 'isPin/isHighlighted',
          message: 'News editorial flag conflict uses a reviewed decision',
        })
      }
    }

    const state = article.status === 'ACTIVE' ? 'published' : 'draft'
    if (article.status === null) {
      addIssue(issues, 'Article', article.id, {
        severity: 'warning',
        code: 'invalid-target-value',
        path: 'status',
        message: 'Nullable legacy News status is retained privately as draft',
      })
    }
    articleRecords.push({
      identity: { entityType: 'Article', legacyId: article.id },
      value: {
        kind: 'article',
        slug: article.slug,
        title,
        teaser,
        categoryId:
          categoryId ??
          targetIdFor({
            entityType: 'MissingType',
            legacyId: article.id,
          }),
        body: converted.body as unknown as JsonValue,
        bodyHtml: converted.bodyHtml,
        coverObjectId,
        state,
        publishedAt: state === 'published' ? article.publishedAt : null,
        isPinned,
        isHighlighted,
        createdAt: article.createdAt,
        updatedAt: article.updatedAt,
      },
    })

    for (const inlineAsset of converted.usedInlineAssets) {
      relationRecords.push({
        identity: {
          entityType: 'InlineImage',
          legacyId: `${article.id}:${inlineAsset.id}`,
        },
        value: {
          kind: 'inline-image',
          articleId: targetArticleId,
          objectId: inlineAsset.targetObjectId,
        },
      })
    }

    if (
      source.manifest.featureAssignment === 'active' &&
      state === 'published' &&
      category?.status === 'ACTIVE' &&
      Date.parse(article.publishedAt) <= Date.parse(source.manifest.capturedAt)
    ) {
      publicRoutes.push(`/news/${article.slug}`)
    }

    for (const edge of articleTagEdges.get(article.id) ?? []) {
      const tagId = targetTagIds.get(edge.tagId)
      if (!maps.tags.has(edge.tagId) || !tagId) {
        addIssue(issues, 'Article', article.id, {
          severity: 'blocker',
          code: 'invalid-relation',
          path: 'tags',
          message: 'News article tag relation references a missing Tag',
        })
        continue
      }
      relationRecords.push({
        identity: {
          entityType: 'ArticleTag',
          legacyId: `${article.id}:${edge.tagId}`,
        },
        value: { kind: 'article-tag', articleId: targetArticleId, tagId },
      })
    }

    const galleryEdges = articleGalleryEdges.get(article.id) ?? []
    if (galleryEdges.length > 1) {
      addIssue(issues, 'Article', article.id, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'gallery',
        message: 'News article has more than one Gallery relation',
      })
    }
    const galleryId = galleryEdges[0]?.galleryId
    if (galleryId && !maps.galleries.has(galleryId)) {
      addIssue(issues, 'Article', article.id, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'gallery',
        message: 'News article references a missing Gallery',
      })
    }
    const galleryItems = galleryId
      ? (galleryItemEdges.get(galleryId) ?? [])
          .flatMap(({ galleryItemId }) => {
            const item = maps.galleryItems.get(galleryItemId)
            if (item) return [item]
            addIssue(issues, 'Gallery', galleryId, {
              severity: 'blocker',
              code: 'invalid-relation',
              path: 'items',
              message: 'News Gallery references a missing item',
            })
            return []
          })
          .sort(
            (left, right) =>
              left.createdAt.localeCompare(right.createdAt) ||
              left.id.localeCompare(right.id),
          )
      : []
    let gallerySort = 0
    for (const item of galleryItems) {
      const fileEdges = galleryFileEdges.get(item.id) ?? []
      if (fileEdges.length !== 1) {
        addIssue(issues, 'GalleryItem', item.id, {
          severity: 'blocker',
          code: 'invalid-relation',
          path: 'image',
          message: 'News Gallery item requires exactly one File relation',
        })
        continue
      }
      const file = maps.files.get(fileEdges[0]?.fileId ?? '')
      if (!file?.sourceObject) {
        addIssue(issues, 'GalleryItem', item.id, {
          severity: 'blocker',
          code: file ? 'missing-object-evidence' : 'invalid-relation',
          path: 'image',
          message: 'News Gallery image row or verified bytes are missing',
        })
        continue
      }
      if (
        file.mimetype !== file.sourceObject.mediaType ||
        (file.legacySize !== null &&
          file.legacySize !== file.sourceObject.byteSize)
      ) {
        addIssue(issues, 'File', file.id, {
          severity: 'blocker',
          code: 'invalid-object-evidence',
          path: 'sourceObject',
          message: 'News Gallery File metadata disagrees with verified bytes',
        })
      }
      const captionTranslation = selectedUkrainianTranslation({
        entityType: 'GalleryItem',
        legacyId: item.id,
        edges: galleryTranslationEdges.get(item.id) ?? [],
        translations: maps.galleryTranslations,
        issues,
      })
      const caption = captionTranslation?.title.trim() || null
      if (caption && caption.length > 300) {
        addIssue(issues, 'GalleryItem', item.id, {
          severity: 'blocker',
          code: 'invalid-target-value',
          path: 'caption',
          message: 'News Gallery caption exceeds the target limit',
        })
      }
      const objectId = addObject({
        sourceKind: 'file',
        entityType: 'FileObject',
        legacyId: file.id,
        originalName: file.filename,
        createdAt: file.createdAt,
        evidence: file.sourceObject,
      })
      relationRecords.push({
        identity: { entityType: 'GalleryItem', legacyId: item.id },
        value: {
          kind: 'gallery-item',
          articleId: targetArticleId,
          objectId,
          caption,
          sortOrder: gallerySort,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
        },
      })
      gallerySort += 1
    }
    const mirrorIds = (articleDocumentEdges.get(article.id) ?? []).flatMap(
      ({ documentEntityId }) => {
        if (mirrorsByEntityId.has(documentEntityId)) return [documentEntityId]
        addIssue(issues, 'Article', article.id, {
          severity: 'blocker',
          code: 'invalid-document-graph',
          path: 'documents',
          message:
            'News article relation references a missing Documents mirror',
        })
        return []
      },
    )
    const sourceDocumentIds = resolveDocumentIds({
      articleId: article.id,
      tempIds: article.documentTempIds,
      mirrorIds,
      decisions,
      issues,
      usedExceptions: usedDocumentExceptions,
    })
    for (const legacyDocumentId of sourceDocumentIds) {
      const documentId = documentMapping.get(legacyDocumentId)
      if (!documentId) {
        addIssue(issues, 'Article', article.id, {
          severity: 'blocker',
          code: 'unresolved-document-reference',
          path: 'documents',
          message: 'News Documents ID has no reviewed stable target mapping',
        })
        continue
      }
      usedDocumentMappings.add(legacyDocumentId)
      relationRecords.push({
        identity: {
          entityType: 'ArticleDocument',
          legacyId: `${article.id}:${legacyDocumentId}`,
        },
        value: {
          kind: 'article-document',
          articleId: targetArticleId,
          documentId,
        },
      })
    }
  }

  for (const exception of decisions.documentRelationExceptions) {
    if (usedDocumentExceptions.has(exception.articleId)) continue
    addIssue(issues, 'Article', exception.articleId, {
      severity: 'blocker',
      code: 'unused-decision',
      path: 'documentRelationExceptions',
      message: 'News document exception is stale or unnecessary',
    })
  }
  for (const mapping of decisions.documentMappings) {
    if (usedDocumentMappings.has(mapping.legacyId)) continue
    addIssue(issues, 'DocumentsDocument', mapping.legacyId, {
      severity: 'blocker',
      code: 'unused-decision',
      path: 'documentMappings',
      message: 'News document mapping is stale or unreferenced',
    })
  }
  for (const resolution of decisions.pinHighlightResolutions) {
    if (usedEditorialResolutions.has(resolution.articleId)) continue
    addIssue(issues, 'Article', resolution.articleId, {
      severity: 'blocker',
      code: 'unused-decision',
      path: 'pinHighlightResolutions',
      message: 'News editorial resolution is stale or unnecessary',
    })
  }
  for (const replacement of decisions.richTextReplacements) {
    if (usedRichTextReplacements.has(replacement.translationId)) continue
    addIssue(issues, 'ArticleTranslation', replacement.translationId, {
      severity: 'blocker',
      code: 'unused-decision',
      path: 'richTextReplacements',
      message:
        'News rich-text replacement does not select a source translation',
    })
  }

  const records = [
    ...categoryRecords,
    ...tagRecords,
    ...objectRecords,
    ...articleRecords,
    ...relationRecords,
  ]
  const counts = Object.fromEntries(
    [
      'category',
      'tag',
      'stored-object',
      'article',
      'article-tag',
      'gallery-item',
      'inline-image',
      'article-document',
    ].map((kind) => [
      kind,
      records.filter(({ value }) => value.kind === kind).length,
    ]),
  ) as Readonly<Record<NewsMigrationValue['kind'], number>>

  return {
    sourceAdapter: selectNewsSourceAdapter(source.manifest.sourceVersion)
      .adapter,
    coreAssignment: {
      assignmentId: source.manifest.coreAssignment.assignmentId,
      applicationVersionId: source.manifest.coreAssignment.applicationVersionId,
      status: source.manifest.coreAssignment.status,
    },
    featureEnabled: source.manifest.featureAssignment === 'active',
    records,
    objects,
    documentTargetIds: [
      ...new Set(
        relationRecords.flatMap(({ value }) =>
          value.kind === 'article-document' ? [value.documentId] : [],
        ),
      ),
    ].sort(),
    issues,
    counts,
    sourceCounts: createNewsSourceCounts(source.records),
    statusCounts,
    publicRoutes: [...publicRoutes].sort(),
    sourceInventoryChecksum: checksumJson({
      recordsChecksum: source.manifest.recordsChecksum,
      objectsChecksum: source.manifest.objectsChecksum,
      sourceCounts: source.manifest.sourceCounts,
      statusCounts,
      publicRoutes: [...publicRoutes].sort(),
      bodySourceChecksums: source.records.articleTranslations
        .map(({ id, body }) => ({ id, sha256: checksumJson(body) }))
        .sort((left, right) => left.id.localeCompare(right.id)),
    } as unknown as JsonValue),
  }
}
