import type {
  StaticPageAdminDetail,
  TiptapBlockNode,
  TiptapDocument,
  TiptapInlineNode,
} from '@dosvit/contracts/static-pages'
import {
  createFeatureIndexUid,
  createProjectionDocumentId,
  type MeilisearchClient,
  MeilisearchError,
  type SearchProjectionDocument,
  truncateSearchProjectionText,
} from '@dosvit/search-meilisearch'

import { staticPagesFeatureDefinition } from '../definition'
import { isStaticPageSearchCandidate } from './publication-policy'
import type { StaticPagesRepository } from './repository'

export const staticPagesSearchIndexDefinition = {
  featureKey: staticPagesFeatureDefinition.key,
  version: 1,
} as const

type StaticPagesSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type StaticPageSearchSyncResult = {
  readonly action: 'deleted' | 'unchanged' | 'upserted'
  readonly recordId: string
}

const inlineText = (nodes: readonly TiptapInlineNode[] | undefined): string =>
  (nodes ?? [])
    .map((node) => (node.type === 'text' ? node.text : '\n'))
    .join('')

const blockText = (block: TiptapBlockNode): string => {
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
  }
}

export const staticPageDocumentToPlainText = (
  document: TiptapDocument,
): string =>
  document.content
    .map(blockText)
    .join('\n')
    .replace(/[^\S\n]+/gu, ' ')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()

const timestampToMilliseconds = (value: string, field: string): number => {
  const timestamp = Date.parse(value)
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new Error(`Static Page ${field} is not a supported timestamp.`)
  }
  return timestamp
}

const timestampToSeconds = (value: string | null): number | null =>
  value === null
    ? null
    : Math.floor(timestampToMilliseconds(value, 'publication') / 1_000)

const timestampToPublicFromSeconds = (value: string | null): number | null =>
  value === null
    ? null
    : Math.ceil(timestampToMilliseconds(value, 'publication') / 1_000)

export const createStaticPageSearchProjection = (
  municipalityId: string,
  page: StaticPageAdminDetail,
): SearchProjectionDocument | null => {
  if (!isStaticPageSearchCandidate(page)) {
    return null
  }

  const publishedAtUnix = timestampToSeconds(page.publishedAt)
  const updatedAtMilliseconds = timestampToMilliseconds(
    page.updatedAt,
    'updatedAt',
  )
  return {
    id: createProjectionDocumentId(municipalityId, page.id),
    municipalityId,
    featureKey: staticPagesFeatureDefinition.key,
    recordId: page.id,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix,
    publicFromUnix: timestampToPublicFromSeconds(page.publishedAt),
    publicUntilUnix: null,
    updatedAtUnix: Math.floor(updatedAtMilliseconds / 1_000),
    sourceVersion: updatedAtMilliseconds,
    path: `${staticPagesFeatureDefinition.publicPath}/${page.slug}`,
    title: page.title,
    summary: page.group?.title ?? null,
    text: truncateSearchProjectionText(
      staticPageDocumentToPlainText(page.body),
    ),
    keywords: page.group ? [page.group.title] : [],
  }
}

export const loadStaticPageSearchProjections = async (
  repository: StaticPagesRepository,
  municipalityId: string,
): Promise<readonly SearchProjectionDocument[]> => {
  const documents: SearchProjectionDocument[] = []
  const pageSize = 100
  let pageNumber = 1
  let observed = 0

  while (true) {
    const page = await repository.listAdmin({
      page: pageNumber,
      pageSize,
      state: 'published',
    })
    for (const item of page.items) {
      const detail = await repository.findAdmin(item.id)
      if (!detail) {
        continue
      }
      const projection = createStaticPageSearchProjection(
        municipalityId,
        detail,
      )
      if (projection) {
        documents.push(projection)
      }
    }

    observed += page.items.length
    if (page.items.length === 0 || observed >= page.total) {
      break
    }
    pageNumber += 1
    if (pageNumber > 10_000) {
      throw new Error('Static Page search projection pagination did not end.')
    }
  }

  return documents.sort((left, right) => left.id.localeCompare(right.id))
}

export const syncStaticPageSearchProjection = async (input: {
  readonly client: StaticPagesSearchClient
  readonly municipalityId: string
  readonly recordId: string
  readonly repository: StaticPagesRepository
}): Promise<StaticPageSearchSyncResult> => {
  const page = await input.repository.findAdmin(input.recordId)
  const projection = page
    ? createStaticPageSearchProjection(input.municipalityId, page)
    : null
  if (projection) {
    await input.client.ensureFeatureIndex(staticPagesSearchIndexDefinition)
    await input.client.addOrUpdateDocuments(
      staticPagesFeatureDefinition.key,
      [projection],
      staticPagesSearchIndexDefinition.version,
    )
    return { action: 'upserted', recordId: input.recordId }
  }

  return removeStaticPageSearchProjection(input)
}

export const removeStaticPageSearchProjection = async (input: {
  readonly client: StaticPagesSearchClient
  readonly municipalityId: string
  readonly recordId: string
}): Promise<StaticPageSearchSyncResult> => {
  const indexUid = createFeatureIndexUid(
    staticPagesFeatureDefinition.key,
    staticPagesSearchIndexDefinition.version,
  )
  if ((await input.client.getIndexOrNull(indexUid)) === null) {
    return { action: 'unchanged', recordId: input.recordId }
  }
  try {
    await input.client.deleteDocuments(
      staticPagesFeatureDefinition.key,
      [createProjectionDocumentId(input.municipalityId, input.recordId)],
      staticPagesSearchIndexDefinition.version,
    )
  } catch (error) {
    if (error instanceof MeilisearchError && error.code === 'INDEX_NOT_FOUND') {
      return { action: 'unchanged', recordId: input.recordId }
    }
    throw error
  }
  return { action: 'deleted', recordId: input.recordId }
}

export const rebuildStaticPagesSearchIndex = async (input: {
  readonly client: StaticPagesSearchClient
  readonly generation: string
  readonly municipalities: readonly {
    readonly id: string
    readonly repository: StaticPagesRepository
  }[]
}): Promise<{
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}> => {
  const documents: SearchProjectionDocument[] = []
  for (const municipality of input.municipalities) {
    documents.push(
      ...(await loadStaticPageSearchProjections(
        municipality.repository,
        municipality.id,
      )),
    )
  }
  documents.sort((left, right) => left.id.localeCompare(right.id))

  return input.client.rebuildFeatureIndex({
    definition: staticPagesSearchIndexDefinition,
    generation: input.generation,
    documents,
  })
}
