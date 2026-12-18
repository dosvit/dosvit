import type { AppealPublicDetail, AppealType } from '@dosvit/contracts/appeals'
import { sanitizedRichTextHtmlToPlainText } from '@dosvit/rich-text'
import {
  createFeatureIndexUid,
  createProjectionDocumentId,
  type MeilisearchClient,
  MeilisearchError,
  type SearchProjectionDocument,
  truncateSearchProjectionText,
} from '@dosvit/search-meilisearch'

import { appealsFeatureDefinition } from '../definition'
import type { AppealsRepository } from './repository'

export const appealsSearchIndexDefinition = {
  featureKey: appealsFeatureDefinition.key,
  version: 1,
} as const

type AppealsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type AppealsSearchSyncResult = {
  readonly action: 'deleted' | 'unchanged' | 'upserted'
  readonly recordId: string
}

/** @deprecated Use the shared rich-text SDK conversion directly. */
export const appealHtmlToPlainText = sanitizedRichTextHtmlToPlainText

const timestampToMilliseconds = (value: string, field: string): number => {
  const timestamp = Date.parse(value)
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new Error(`Appeals ${field} is not a supported timestamp.`)
  }
  return timestamp
}

const typeLabel = (type: AppealType): string => {
  switch (type) {
    case 'proposal':
      return 'Пропозиція'
    case 'complaint':
      return 'Скарга'
    case 'application':
      return 'Заява'
  }
}

export const createAppealsSearchProjection = (
  municipalityId: string,
  appeal: AppealPublicDetail,
): SearchProjectionDocument => {
  const createdAtMilliseconds = timestampToMilliseconds(
    appeal.createdAt,
    'createdAt',
  )
  const updatedAtMilliseconds = timestampToMilliseconds(
    appeal.updatedAt,
    'updatedAt',
  )
  const appealTypeLabel = typeLabel(appeal.type)
  const address = appeal.publicAddress?.displayLabel ?? null
  const responsible = appeal.responsible?.title ?? null

  return {
    id: createProjectionDocumentId(municipalityId, appeal.id),
    municipalityId,
    featureKey: appealsFeatureDefinition.key,
    recordId: appeal.id,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix: Math.floor(createdAtMilliseconds / 1_000),
    publicFromUnix: null,
    publicUntilUnix: null,
    updatedAtUnix: Math.floor(updatedAtMilliseconds / 1_000),
    sourceVersion: updatedAtMilliseconds,
    path: appeal.publicPath,
    title: `Звернення №${appeal.number}`,
    summary: `${appeal.topic.label} · ${appeal.status.label}`,
    text: truncateSearchProjectionText(
      [
        appealHtmlToPlainText(appeal.bodyHtml),
        appeal.responseHtml ? appealHtmlToPlainText(appeal.responseHtml) : null,
        address,
        responsible,
      ]
        .filter((value): value is string => Boolean(value))
        .join('\n'),
    ),
    keywords: [
      appeal.number,
      appeal.type,
      appealTypeLabel,
      appeal.topic.code,
      appeal.topic.label,
      appeal.status.code,
      appeal.status.label,
      appeal.status.behavior,
      ...(address ? [address] : []),
      ...(responsible ? [responsible] : []),
    ],
  }
}

export const loadAppealsSearchProjection = async (
  repository: AppealsRepository,
  municipalityId: string,
  recordId: string,
): Promise<SearchProjectionDocument | null> => {
  const appeal = await repository.findPublic(recordId)
  return appeal ? createAppealsSearchProjection(municipalityId, appeal) : null
}

export const loadAppealsSearchProjections = async (
  repository: AppealsRepository,
  municipalityId: string,
): Promise<readonly SearchProjectionDocument[]> => {
  const documents: SearchProjectionDocument[] = []
  const pageSize = 50
  let page = 1
  let observed = 0

  while (true) {
    const result = await repository.listPublic({
      query: '',
      type: [],
      topicIds: [],
      statusIds: [],
      responsibleIds: [],
      createdFrom: null,
      createdTo: null,
      page,
      pageSize,
      sort: 'created-desc',
      hasMapPosition: null,
    })
    for (const item of result.items) {
      const projection = await loadAppealsSearchProjection(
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
      throw new Error('Appeals search projection pagination did not end.')
    }
  }

  return documents.sort((left, right) => left.id.localeCompare(right.id))
}

export const removeAppealsSearchProjection = async (input: {
  readonly client: AppealsSearchClient
  readonly municipalityId: string
  readonly recordId: string
}): Promise<AppealsSearchSyncResult> => {
  const indexUid = createFeatureIndexUid(
    appealsFeatureDefinition.key,
    appealsSearchIndexDefinition.version,
  )
  if ((await input.client.getIndexOrNull(indexUid)) === null) {
    return { action: 'unchanged', recordId: input.recordId }
  }
  try {
    await input.client.deleteDocuments(
      appealsFeatureDefinition.key,
      [createProjectionDocumentId(input.municipalityId, input.recordId)],
      appealsSearchIndexDefinition.version,
    )
  } catch (error) {
    if (error instanceof MeilisearchError && error.code === 'INDEX_NOT_FOUND') {
      return { action: 'unchanged', recordId: input.recordId }
    }
    throw error
  }
  return { action: 'deleted', recordId: input.recordId }
}

export const syncAppealsSearchProjection = async (input: {
  readonly client: AppealsSearchClient
  readonly municipalityId: string
  readonly recordId: string
  readonly repository: AppealsRepository
}): Promise<AppealsSearchSyncResult> => {
  const projection = await loadAppealsSearchProjection(
    input.repository,
    input.municipalityId,
    input.recordId,
  )
  if (!projection) return removeAppealsSearchProjection(input)

  await input.client.ensureFeatureIndex(appealsSearchIndexDefinition)
  await input.client.addOrUpdateDocuments(
    appealsFeatureDefinition.key,
    [projection],
    appealsSearchIndexDefinition.version,
  )
  return { action: 'upserted', recordId: input.recordId }
}

export const rebuildAppealsSearchIndex = async (input: {
  readonly client: AppealsSearchClient
  readonly generation: string
  readonly municipalities: readonly {
    readonly id: string
    readonly repository: AppealsRepository
  }[]
}): Promise<{
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}> => {
  const documents = (
    await Promise.all(
      input.municipalities.map(({ id, repository }) =>
        loadAppealsSearchProjections(repository, id),
      ),
    )
  )
    .flat()
    .sort((left, right) => left.id.localeCompare(right.id))

  return input.client.rebuildFeatureIndex({
    definition: appealsSearchIndexDefinition,
    generation: input.generation,
    documents,
  })
}
