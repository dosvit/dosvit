import type { DocumentPublicDetail } from '@dosvit/contracts/documents'
import {
  createFeatureIndexUid,
  createProjectionDocumentId,
  type MeilisearchClient,
  MeilisearchError,
  type SearchProjectionDocument,
} from '@dosvit/search-meilisearch'

import { documentsFeatureDefinition } from '../definition'
import type { DocumentsRepository } from './repository'

export const documentsSearchIndexDefinition = {
  featureKey: documentsFeatureDefinition.key,
  version: 1,
} as const

type DocumentsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type DocumentsSearchSyncResult = {
  readonly action: 'deleted' | 'unchanged' | 'upserted'
  readonly recordId: string
}

const dateToUnixSeconds = (value: string): number => {
  const timestamp = Date.parse(`${value}T00:00:00.000Z`)
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new Error('Document publicationDate is not a supported date.')
  }
  return Math.floor(timestamp / 1_000)
}

const timestampToMilliseconds = (value: string): number => {
  const timestamp = Date.parse(value)
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new Error('Document updatedAt is not a supported timestamp.')
  }
  return timestamp
}

export const createDocumentsSearchProjection = (
  municipalityId: string,
  document: DocumentPublicDetail,
): SearchProjectionDocument => {
  const updatedAtMilliseconds = timestampToMilliseconds(document.updatedAt)
  return {
    id: createProjectionDocumentId(municipalityId, document.id),
    municipalityId,
    featureKey: documentsFeatureDefinition.key,
    recordId: document.id,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix: dateToUnixSeconds(document.publicationDate),
    publicFromUnix: null,
    publicUntilUnix: null,
    updatedAtUnix: Math.floor(updatedAtMilliseconds / 1_000),
    sourceVersion: updatedAtMilliseconds,
    path: document.publicPath,
    title: document.title,
    summary: [document.number, document.type.title].filter(Boolean).join(' · '),
    text: [
      document.businessStatus.title,
      document.category?.title,
      document.session?.title,
      document.convocation?.title,
      ...document.keywords.map((keyword) => keyword.title),
    ]
      .filter((value): value is string => Boolean(value))
      .join('\n'),
    keywords: [
      document.type.title,
      `type:${document.type.id}`,
      document.businessStatus.title,
      `business-status:${document.businessStatus.id}`,
      ...(document.category
        ? [document.category.title, `category:${document.category.id}`]
        : []),
      ...document.tags.flatMap((tag) => [tag.title, `tag:${tag.id}`]),
      ...document.keywords.flatMap((keyword) => [
        keyword.title,
        `keyword:${keyword.id}`,
      ]),
    ],
  }
}

export const loadDocumentsSearchProjections = async (
  repository: DocumentsRepository,
  municipalityId: string,
): Promise<readonly SearchProjectionDocument[]> => {
  const projections: SearchProjectionDocument[] = []
  const pageSize = 100
  let page = 1
  let observed = 0

  while (true) {
    const result = await repository.listPublic({
      page,
      pageSize,
      typeIds: [],
      businessStatusIds: [],
      categoryIds: [],
      tagIds: [],
      sessionIds: [],
      convocationIds: [],
      order: 'publication-desc',
    })
    for (const item of result.items) {
      const detail = await repository.findPublic(item.id)
      if (detail) {
        projections.push(
          createDocumentsSearchProjection(municipalityId, detail),
        )
      }
    }

    observed += result.items.length
    if (result.items.length === 0 || observed >= result.total) break
    page += 1
    if (page > 10_000) {
      throw new Error('Documents search projection pagination did not end.')
    }
  }

  return projections.sort((left, right) => left.id.localeCompare(right.id))
}

export const removeDocumentsSearchProjection = async (input: {
  readonly client: DocumentsSearchClient
  readonly municipalityId: string
  readonly recordId: string
}): Promise<DocumentsSearchSyncResult> => {
  const indexUid = createFeatureIndexUid(
    documentsFeatureDefinition.key,
    documentsSearchIndexDefinition.version,
  )
  if ((await input.client.getIndexOrNull(indexUid)) === null) {
    return { action: 'unchanged', recordId: input.recordId }
  }
  try {
    await input.client.deleteDocuments(
      documentsFeatureDefinition.key,
      [createProjectionDocumentId(input.municipalityId, input.recordId)],
      documentsSearchIndexDefinition.version,
    )
  } catch (error) {
    if (error instanceof MeilisearchError && error.code === 'INDEX_NOT_FOUND') {
      return { action: 'unchanged', recordId: input.recordId }
    }
    throw error
  }
  return { action: 'deleted', recordId: input.recordId }
}

export const syncDocumentsSearchProjection = async (input: {
  readonly client: DocumentsSearchClient
  readonly municipalityId: string
  readonly recordId: string
  readonly repository: DocumentsRepository
}): Promise<DocumentsSearchSyncResult> => {
  const document = await input.repository.findPublic(input.recordId)
  if (!document) return removeDocumentsSearchProjection(input)

  await input.client.ensureFeatureIndex(documentsSearchIndexDefinition)
  await input.client.addOrUpdateDocuments(
    documentsFeatureDefinition.key,
    [createDocumentsSearchProjection(input.municipalityId, document)],
    documentsSearchIndexDefinition.version,
  )
  return { action: 'upserted', recordId: input.recordId }
}

export const rebuildDocumentsSearchIndex = async (input: {
  readonly client: DocumentsSearchClient
  readonly generation: string
  readonly municipalities: readonly {
    readonly id: string
    readonly repository: DocumentsRepository
  }[]
}): Promise<{
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}> => {
  const documents = (
    await Promise.all(
      input.municipalities.map(({ id, repository }) =>
        loadDocumentsSearchProjections(repository, id),
      ),
    )
  )
    .flat()
    .sort((left, right) => left.id.localeCompare(right.id))
  return input.client.rebuildFeatureIndex({
    definition: documentsSearchIndexDefinition,
    generation: input.generation,
    documents,
  })
}
