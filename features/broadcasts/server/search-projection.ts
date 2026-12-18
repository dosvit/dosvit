import type {
  BroadcastPublicVideo,
  BroadcastVideoKind,
} from '@dosvit/contracts/broadcasts'
import {
  createFeatureIndexUid,
  createProjectionDocumentId,
  type MeilisearchClient,
  MeilisearchError,
  type SearchProjectionDocument,
  truncateSearchProjectionText,
} from '@dosvit/search-meilisearch'

import { broadcastsFeatureDefinition } from '../definition'
import type { BroadcastsRepository } from './repository'

export const broadcastsSearchIndexDefinition = {
  featureKey: broadcastsFeatureDefinition.key,
  version: 1,
} as const

type BroadcastsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type BroadcastsSearchSyncResult = {
  readonly action: 'deleted' | 'unchanged' | 'upserted'
  readonly recordId: string
}

const timestampToMilliseconds = (value: string, field: string): number => {
  const timestamp = Date.parse(value)
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new Error(`Broadcasts ${field} is not a supported timestamp.`)
  }
  return timestamp
}

const kindLabel = (kind: BroadcastVideoKind): string =>
  kind === 'board_meeting' ? 'Засідання ради' : 'Оглядова камера'

export const createBroadcastsSearchProjection = (
  municipalityId: string,
  video: BroadcastPublicVideo,
): SearchProjectionDocument => {
  const eventAtMilliseconds = timestampToMilliseconds(video.eventAt, 'eventAt')
  const updatedAtMilliseconds = timestampToMilliseconds(
    video.updatedAt,
    'updatedAt',
  )
  const governanceLabels = [
    video.session ? `Сесія ${video.session.title}` : null,
    video.convocation?.title ?? null,
  ].filter((value): value is string => value !== null)
  const label = kindLabel(video.kind)

  return {
    id: createProjectionDocumentId(municipalityId, video.id),
    municipalityId,
    featureKey: broadcastsFeatureDefinition.key,
    recordId: video.id,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix: Math.floor(eventAtMilliseconds / 1_000),
    publicFromUnix: null,
    publicUntilUnix: null,
    updatedAtUnix: Math.floor(updatedAtMilliseconds / 1_000),
    sourceVersion: updatedAtMilliseconds,
    path: `${broadcastsFeatureDefinition.publicPath}/${video.id}`,
    title: video.title,
    summary: label,
    text: truncateSearchProjectionText(
      [video.description, video.durationLabel, ...governanceLabels]
        .filter((value): value is string => Boolean(value))
        .join('\n'),
    ),
    keywords: [video.kind, label, ...governanceLabels],
  }
}

export const loadBroadcastsSearchProjection = async (
  repository: BroadcastsRepository,
  municipalityId: string,
  recordId: string,
): Promise<SearchProjectionDocument | null> => {
  const video = await repository.findPublic(recordId)
  return video ? createBroadcastsSearchProjection(municipalityId, video) : null
}

export const loadBroadcastsSearchProjections = async (
  repository: BroadcastsRepository,
  municipalityId: string,
): Promise<readonly SearchProjectionDocument[]> => {
  const documents: SearchProjectionDocument[] = []
  const kinds = ['board_meeting', 'surveillance'] as const
  const pageSize = 100

  for (const kind of kinds) {
    let page = 1
    let observed = 0
    while (true) {
      const result = await repository.listPublic({
        kind,
        page,
        pageSize,
        sessionIds: [],
        convocationIds: [],
      })
      for (const item of result.items) {
        const projection = await loadBroadcastsSearchProjection(
          repository,
          municipalityId,
          item.id,
        )
        if (projection) documents.push(projection)
      }

      observed += result.items.length
      if (result.items.length === 0 || observed >= result.total) break
      page += 1
      if (page > 10_000) {
        throw new Error('Broadcasts search projection pagination did not end.')
      }
    }
  }

  return documents.sort((left, right) => left.id.localeCompare(right.id))
}

export const removeBroadcastsSearchProjection = async (input: {
  readonly client: BroadcastsSearchClient
  readonly municipalityId: string
  readonly recordId: string
}): Promise<BroadcastsSearchSyncResult> => {
  const indexUid = createFeatureIndexUid(
    broadcastsFeatureDefinition.key,
    broadcastsSearchIndexDefinition.version,
  )
  if ((await input.client.getIndexOrNull(indexUid)) === null) {
    return { action: 'unchanged', recordId: input.recordId }
  }
  try {
    await input.client.deleteDocuments(
      broadcastsFeatureDefinition.key,
      [createProjectionDocumentId(input.municipalityId, input.recordId)],
      broadcastsSearchIndexDefinition.version,
    )
  } catch (error) {
    if (error instanceof MeilisearchError && error.code === 'INDEX_NOT_FOUND') {
      return { action: 'unchanged', recordId: input.recordId }
    }
    throw error
  }
  return { action: 'deleted', recordId: input.recordId }
}

export const syncBroadcastsSearchProjection = async (input: {
  readonly client: BroadcastsSearchClient
  readonly municipalityId: string
  readonly recordId: string
  readonly repository: BroadcastsRepository
}): Promise<BroadcastsSearchSyncResult> => {
  const projection = await loadBroadcastsSearchProjection(
    input.repository,
    input.municipalityId,
    input.recordId,
  )
  if (!projection) return removeBroadcastsSearchProjection(input)

  await input.client.ensureFeatureIndex(broadcastsSearchIndexDefinition)
  await input.client.addOrUpdateDocuments(
    broadcastsFeatureDefinition.key,
    [projection],
    broadcastsSearchIndexDefinition.version,
  )
  return { action: 'upserted', recordId: input.recordId }
}

export const rebuildBroadcastsSearchIndex = async (input: {
  readonly client: BroadcastsSearchClient
  readonly generation: string
  readonly municipalities: readonly {
    readonly id: string
    readonly repository: BroadcastsRepository
  }[]
}): Promise<{
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}> => {
  const documents = (
    await Promise.all(
      input.municipalities.map(({ id, repository }) =>
        loadBroadcastsSearchProjections(repository, id),
      ),
    )
  )
    .flat()
    .sort((left, right) => left.id.localeCompare(right.id))

  return input.client.rebuildFeatureIndex({
    definition: broadcastsSearchIndexDefinition,
    generation: input.generation,
    documents,
  })
}
