import type {
  PetitionLifecycle,
  PetitionPublicDetail,
} from '@dosvit/contracts/petitions'
import { sanitizedRichTextHtmlToPlainText } from '@dosvit/rich-text'
import {
  createFeatureIndexUid,
  createProjectionDocumentId,
  type MeilisearchClient,
  MeilisearchError,
  type SearchProjectionDocument,
  truncateSearchProjectionText,
} from '@dosvit/search-meilisearch'

import { petitionsFeatureDefinition } from '../definition'
import type { PetitionsRepository } from './repository'

export const petitionsSearchIndexDefinition = {
  featureKey: petitionsFeatureDefinition.key,
  version: 1,
} as const

type PetitionsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type PetitionsSearchSyncResult = {
  readonly action: 'deleted' | 'unchanged' | 'upserted'
  readonly recordId: string
}

const timestampToMilliseconds = (value: string, field: string): number => {
  const timestamp = Date.parse(value)
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new Error(`Petitions ${field} is not a supported timestamp.`)
  }
  return timestamp
}

const lifecycleLabel = (lifecycle: PetitionLifecycle): string => {
  switch (lifecycle) {
    case 'pending-moderation':
      return 'На модерації'
    case 'collecting':
      return 'Збір підписів'
    case 'insufficient-support':
      return 'Недостатньо підтримки'
    case 'awaiting-response':
      return 'Очікує відповіді'
    case 'answered':
      return 'Отримала відповідь'
    case 'rejected':
      return 'Відхилено'
  }
}

export const createPetitionsSearchProjection = (
  municipalityId: string,
  petition: PetitionPublicDetail,
): SearchProjectionDocument => {
  const publishedAtMilliseconds = timestampToMilliseconds(
    petition.publishedAt,
    'publishedAt',
  )
  const updatedAtMilliseconds = timestampToMilliseconds(
    petition.updatedAt,
    'updatedAt',
  )
  const lifecycle = lifecycleLabel(petition.lifecycle)
  const responsible = petition.responsible?.title ?? null

  return {
    id: createProjectionDocumentId(municipalityId, petition.id),
    municipalityId,
    featureKey: petitionsFeatureDefinition.key,
    recordId: petition.id,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix: Math.floor(publishedAtMilliseconds / 1_000),
    publicFromUnix: null,
    publicUntilUnix: null,
    updatedAtUnix: Math.floor(updatedAtMilliseconds / 1_000),
    sourceVersion: updatedAtMilliseconds,
    path: petition.publicPath,
    title: petition.title,
    summary: `${petition.category.label} · ${lifecycle}`,
    text: truncateSearchProjectionText(
      [
        sanitizedRichTextHtmlToPlainText(petition.bodyHtml),
        petition.responseHtml
          ? sanitizedRichTextHtmlToPlainText(petition.responseHtml)
          : null,
        responsible,
        `Підписи: ${petition.signatureCount} із ${petition.requiredSignatureCount}`,
        `Строк збору: ${petition.signatureDeadlineAt}`,
        petition.answeredAt
          ? `Відповідь оприлюднено: ${petition.answeredAt}`
          : null,
      ]
        .filter((value): value is string => Boolean(value))
        .join('\n'),
    ),
    keywords: [
      String(petition.number),
      petition.lifecycle,
      lifecycle,
      petition.category.code,
      petition.category.label,
      petition.publishedAt,
      petition.signatureDeadlineAt,
      ...(petition.answeredAt ? [petition.answeredAt] : []),
      ...(responsible ? [responsible] : []),
    ],
  }
}

export const loadPetitionsSearchProjection = async (
  repository: PetitionsRepository,
  municipalityId: string,
  recordId: string,
  now: Date,
): Promise<SearchProjectionDocument | null> => {
  const petition = await repository.findPublic(recordId, now)
  return petition
    ? createPetitionsSearchProjection(municipalityId, petition)
    : null
}

export const loadPetitionsSearchProjections = async (
  repository: PetitionsRepository,
  municipalityId: string,
  now: Date,
): Promise<readonly SearchProjectionDocument[]> => {
  const documents: SearchProjectionDocument[] = []
  const pageSize = 100
  let page = 1
  let observed = 0

  while (true) {
    const result = await repository.listPublic(
      {
        query: '',
        categoryIds: [],
        responsibleIds: [],
        signatureCountMin: null,
        signatureCountMax: null,
        createdFrom: null,
        createdTo: null,
        lifecycles: [],
        page,
        pageSize,
        sort: 'published-desc',
      },
      now,
    )
    for (const item of result.items) {
      const projection = await loadPetitionsSearchProjection(
        repository,
        municipalityId,
        item.id,
        now,
      )
      if (projection) documents.push(projection)
    }

    observed += result.items.length
    if (result.items.length === 0 || observed >= result.total) break
    page += 1
    if (page > 10_000) {
      throw new Error('Petitions search projection pagination did not end.')
    }
  }

  return documents.sort((left, right) => left.id.localeCompare(right.id))
}

export const removePetitionsSearchProjection = async (input: {
  readonly client: PetitionsSearchClient
  readonly municipalityId: string
  readonly recordId: string
}): Promise<PetitionsSearchSyncResult> => {
  const indexUid = createFeatureIndexUid(
    petitionsFeatureDefinition.key,
    petitionsSearchIndexDefinition.version,
  )
  if ((await input.client.getIndexOrNull(indexUid)) === null) {
    return { action: 'unchanged', recordId: input.recordId }
  }
  try {
    await input.client.deleteDocuments(
      petitionsFeatureDefinition.key,
      [createProjectionDocumentId(input.municipalityId, input.recordId)],
      petitionsSearchIndexDefinition.version,
    )
  } catch (error) {
    if (error instanceof MeilisearchError && error.code === 'INDEX_NOT_FOUND') {
      return { action: 'unchanged', recordId: input.recordId }
    }
    throw error
  }
  return { action: 'deleted', recordId: input.recordId }
}

export const syncPetitionsSearchProjection = async (input: {
  readonly client: PetitionsSearchClient
  readonly municipalityId: string
  readonly now: Date
  readonly recordId: string
  readonly repository: PetitionsRepository
}): Promise<PetitionsSearchSyncResult> => {
  const projection = await loadPetitionsSearchProjection(
    input.repository,
    input.municipalityId,
    input.recordId,
    input.now,
  )
  if (!projection) return removePetitionsSearchProjection(input)

  await input.client.ensureFeatureIndex(petitionsSearchIndexDefinition)
  await input.client.addOrUpdateDocuments(
    petitionsFeatureDefinition.key,
    [projection],
    petitionsSearchIndexDefinition.version,
  )
  return { action: 'upserted', recordId: input.recordId }
}

export const rebuildPetitionsSearchIndex = async (input: {
  readonly client: PetitionsSearchClient
  readonly generation: string
  readonly municipalities: readonly {
    readonly id: string
    readonly repository: PetitionsRepository
  }[]
  readonly now: Date
}): Promise<{
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}> => {
  const documents = (
    await Promise.all(
      input.municipalities.map(({ id, repository }) =>
        loadPetitionsSearchProjections(repository, id, input.now),
      ),
    )
  )
    .flat()
    .sort((left, right) => left.id.localeCompare(right.id))

  return input.client.rebuildFeatureIndex({
    definition: petitionsSearchIndexDefinition,
    generation: input.generation,
    documents,
  })
}
