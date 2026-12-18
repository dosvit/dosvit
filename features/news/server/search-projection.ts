import type {
  NewsAdminArticle,
  NewsTiptapBlockNode,
  NewsTiptapDocument,
  NewsTiptapInlineNode,
} from '@dosvit/contracts/news'
import {
  createFeatureIndexUid,
  createProjectionDocumentId,
  type MeilisearchClient,
  MeilisearchError,
  type SearchProjectionDocument,
  truncateSearchProjectionText,
} from '@dosvit/search-meilisearch'

import { newsFeatureDefinition } from '../definition'
import { isNewsSearchCandidate } from './publication-policy'
import type { NewsRepository } from './repository'

export const newsSearchIndexDefinition = {
  featureKey: newsFeatureDefinition.key,
  version: 1,
} as const

type NewsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type NewsSearchSyncResult = {
  readonly action: 'deleted' | 'unchanged' | 'upserted'
  readonly recordId: string
}

const inlineText = (
  nodes: readonly NewsTiptapInlineNode[] | undefined,
): string =>
  (nodes ?? [])
    .map((node) => (node.type === 'text' ? node.text : '\n'))
    .join('')

const blockText = (block: NewsTiptapBlockNode): string => {
  switch (block.type) {
    case 'paragraph':
    case 'heading':
      return inlineText(block.content)
    case 'blockquote':
      return block.content.map(blockText).join('\n')
    case 'bulletList':
    case 'orderedList':
      return block.content
        .map((item) => item.content.map(blockText).join('\n'))
        .join('\n')
    case 'horizontalRule':
      return '\n'
    case 'managedImage':
      return block.attrs.alt
    case 'table':
      return block.content
        .map((row) =>
          row.content
            .map((cell) => cell.content.map(blockText).join('\n'))
            .join('\t'),
        )
        .join('\n')
  }
}

export const newsDocumentToPlainText = (document: NewsTiptapDocument): string =>
  document.content
    .map(blockText)
    .join('\n')
    .replace(/[^\S\n]+/gu, ' ')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()

const timestampToMilliseconds = (value: string, field: string): number => {
  const timestamp = Date.parse(value)
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new Error(`News ${field} is not a supported timestamp.`)
  }
  return timestamp
}

const publicationSeconds = (value: string): number =>
  Math.floor(timestampToMilliseconds(value, 'publication') / 1_000)

const publicFromSeconds = (value: string): number =>
  Math.ceil(timestampToMilliseconds(value, 'publication') / 1_000)

export const createNewsSearchProjection = (
  municipalityId: string,
  article: NewsAdminArticle,
): SearchProjectionDocument | null => {
  if (!isNewsSearchCandidate(article) || article.publishedAt === null) {
    return null
  }

  const updatedAtMilliseconds = timestampToMilliseconds(
    article.updatedAt,
    'updatedAt',
  )
  return {
    id: createProjectionDocumentId(municipalityId, article.id),
    municipalityId,
    featureKey: newsFeatureDefinition.key,
    recordId: article.id,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix: publicationSeconds(article.publishedAt),
    publicFromUnix: publicFromSeconds(article.publishedAt),
    publicUntilUnix: null,
    updatedAtUnix: Math.floor(updatedAtMilliseconds / 1_000),
    sourceVersion: updatedAtMilliseconds,
    path: `${newsFeatureDefinition.publicPath}/${article.slug}`,
    title: article.title,
    summary: article.teaser,
    text: truncateSearchProjectionText(newsDocumentToPlainText(article.body)),
    keywords: [
      article.category.label,
      `category:${article.category.id}`,
      ...article.tags.flatMap((tag) => [tag.label, `tag:${tag.id}`]),
    ],
  }
}

export const loadNewsSearchProjections = async (
  repository: NewsRepository,
  municipalityId: string,
): Promise<readonly SearchProjectionDocument[]> => {
  const documents: SearchProjectionDocument[] = []
  const pageSize = 100
  let page = 1
  let observed = 0

  while (true) {
    const result = await repository.listAdmin({
      page,
      pageSize,
      state: 'published',
    })
    for (const item of result.items) {
      const article = await repository.findAdmin(item.id)
      if (!article) continue
      const projection = createNewsSearchProjection(municipalityId, article)
      if (projection) documents.push(projection)
    }

    observed += result.items.length
    if (result.items.length === 0 || observed >= result.total) break
    page += 1
    if (page > 10_000) {
      throw new Error('News search projection pagination did not end.')
    }
  }

  return documents.sort((left, right) => left.id.localeCompare(right.id))
}

export const removeNewsSearchProjection = async (input: {
  readonly client: NewsSearchClient
  readonly municipalityId: string
  readonly recordId: string
}): Promise<NewsSearchSyncResult> => {
  const indexUid = createFeatureIndexUid(
    newsFeatureDefinition.key,
    newsSearchIndexDefinition.version,
  )
  if ((await input.client.getIndexOrNull(indexUid)) === null) {
    return { action: 'unchanged', recordId: input.recordId }
  }
  try {
    await input.client.deleteDocuments(
      newsFeatureDefinition.key,
      [createProjectionDocumentId(input.municipalityId, input.recordId)],
      newsSearchIndexDefinition.version,
    )
  } catch (error) {
    if (error instanceof MeilisearchError && error.code === 'INDEX_NOT_FOUND') {
      return { action: 'unchanged', recordId: input.recordId }
    }
    throw error
  }
  return { action: 'deleted', recordId: input.recordId }
}

export const syncNewsSearchProjection = async (input: {
  readonly client: NewsSearchClient
  readonly municipalityId: string
  readonly recordId: string
  readonly repository: NewsRepository
}): Promise<NewsSearchSyncResult> => {
  const article = await input.repository.findAdmin(input.recordId)
  const projection = article
    ? createNewsSearchProjection(input.municipalityId, article)
    : null
  if (!projection) return removeNewsSearchProjection(input)

  await input.client.ensureFeatureIndex(newsSearchIndexDefinition)
  await input.client.addOrUpdateDocuments(
    newsFeatureDefinition.key,
    [projection],
    newsSearchIndexDefinition.version,
  )
  return { action: 'upserted', recordId: input.recordId }
}

export const rebuildNewsSearchIndex = async (input: {
  readonly client: NewsSearchClient
  readonly generation: string
  readonly municipalities: readonly {
    readonly id: string
    readonly repository: NewsRepository
  }[]
}): Promise<{
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}> => {
  const documents: SearchProjectionDocument[] = []
  for (const municipality of input.municipalities) {
    documents.push(
      ...(await loadNewsSearchProjections(
        municipality.repository,
        municipality.id,
      )),
    )
  }
  documents.sort((left, right) => left.id.localeCompare(right.id))
  return input.client.rebuildFeatureIndex({
    definition: newsSearchIndexDefinition,
    generation: input.generation,
    documents,
  })
}
