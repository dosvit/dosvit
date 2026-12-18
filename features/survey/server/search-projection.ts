import type {
  SurveyPublicDetail,
  SurveyPublicLifecycle,
  SurveyQuestion,
} from '@dosvit/contracts/survey'
import { sanitizedRichTextHtmlToPlainText } from '@dosvit/rich-text'
import {
  createFeatureIndexUid,
  createProjectionDocumentId,
  type MeilisearchClient,
  MeilisearchError,
  type SearchProjectionDocument,
  truncateSearchProjectionText,
} from '@dosvit/search-meilisearch'

import { surveyFeatureDefinition } from '../definition'
import type { SurveyRepository } from './repository'

export const surveySearchIndexDefinition = {
  featureKey: surveyFeatureDefinition.key,
  version: 1,
} as const

type SurveySearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type SurveySearchSyncResult = {
  readonly action: 'deleted' | 'unchanged' | 'upserted'
  readonly recordId: string
}

const timestampToMilliseconds = (value: string, field: string): number => {
  const timestamp = Date.parse(value)
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new Error(`Survey ${field} is not a supported timestamp.`)
  }
  return timestamp
}

const lifecycleLabel = (lifecycle: SurveyPublicLifecycle): string =>
  lifecycle === 'active' ? 'Триває' : 'Завершено'

const questionSearchText = (question: SurveyQuestion): readonly string[] =>
  question.type === 'text'
    ? [question.title]
    : [question.title, ...question.variants.map(({ title }) => title)]

export const createSurveySearchProjection = (
  municipalityId: string,
  survey: SurveyPublicDetail,
): SearchProjectionDocument => {
  const startsAtMilliseconds = timestampToMilliseconds(
    survey.startsAt,
    'startsAt',
  )
  const updatedAtMilliseconds = timestampToMilliseconds(
    survey.updatedAt,
    'updatedAt',
  )
  const lifecycle = lifecycleLabel(survey.lifecycle)

  return {
    id: createProjectionDocumentId(municipalityId, survey.id),
    municipalityId,
    featureKey: surveyFeatureDefinition.key,
    recordId: survey.id,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix: Math.floor(startsAtMilliseconds / 1_000),
    publicFromUnix: null,
    publicUntilUnix: null,
    updatedAtUnix: Math.floor(updatedAtMilliseconds / 1_000),
    sourceVersion: updatedAtMilliseconds,
    path: survey.publicPath,
    title: survey.title,
    summary: `${survey.category.name} · ${lifecycle}`,
    text: truncateSearchProjectionText(
      [
        sanitizedRichTextHtmlToPlainText(survey.descriptionHtml),
        ...survey.questions.flatMap(questionSearchText),
      ]
        .filter((value) => value.length > 0)
        .join('\n'),
    ),
    keywords: [
      survey.lifecycle,
      lifecycle,
      survey.category.slug,
      survey.category.name,
      `category:${survey.category.id}`,
    ],
  }
}

export const loadSurveySearchProjection = async (
  repository: SurveyRepository,
  municipalityId: string,
  recordId: string,
  now: Date,
): Promise<SearchProjectionDocument | null> => {
  const survey = await repository.findPublic(recordId, now)
  return survey ? createSurveySearchProjection(municipalityId, survey) : null
}

export const loadSurveySearchProjections = async (
  repository: SurveyRepository,
  municipalityId: string,
  now: Date,
): Promise<readonly SearchProjectionDocument[]> => {
  const documents: SearchProjectionDocument[] = []
  const pageSize = 50
  let page = 1
  let observed = 0

  while (true) {
    const result = await repository.listPublic(
      {
        query: '',
        lifecycle: [],
        categoryIds: [],
        startsFrom: null,
        startsTo: null,
        page,
        pageSize,
        view: 'list',
        order: 'oldest',
      },
      now,
    )
    for (const item of result.items) {
      const projection = await loadSurveySearchProjection(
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
      throw new Error('Survey search projection pagination did not end.')
    }
  }

  return documents.sort((left, right) => left.id.localeCompare(right.id))
}

export const removeSurveySearchProjection = async (input: {
  readonly client: SurveySearchClient
  readonly municipalityId: string
  readonly recordId: string
}): Promise<SurveySearchSyncResult> => {
  const indexUid = createFeatureIndexUid(
    surveyFeatureDefinition.key,
    surveySearchIndexDefinition.version,
  )
  if ((await input.client.getIndexOrNull(indexUid)) === null) {
    return { action: 'unchanged', recordId: input.recordId }
  }
  try {
    await input.client.deleteDocuments(
      surveyFeatureDefinition.key,
      [createProjectionDocumentId(input.municipalityId, input.recordId)],
      surveySearchIndexDefinition.version,
    )
  } catch (error) {
    if (error instanceof MeilisearchError && error.code === 'INDEX_NOT_FOUND') {
      return { action: 'unchanged', recordId: input.recordId }
    }
    throw error
  }
  return { action: 'deleted', recordId: input.recordId }
}

export const syncSurveySearchProjection = async (input: {
  readonly client: SurveySearchClient
  readonly municipalityId: string
  readonly now: Date
  readonly recordId: string
  readonly repository: SurveyRepository
}): Promise<SurveySearchSyncResult> => {
  const projection = await loadSurveySearchProjection(
    input.repository,
    input.municipalityId,
    input.recordId,
    input.now,
  )
  if (!projection) return removeSurveySearchProjection(input)

  await input.client.ensureFeatureIndex(surveySearchIndexDefinition)
  await input.client.addOrUpdateDocuments(
    surveyFeatureDefinition.key,
    [projection],
    surveySearchIndexDefinition.version,
  )
  return { action: 'upserted', recordId: input.recordId }
}

export const rebuildSurveySearchIndex = async (input: {
  readonly client: SurveySearchClient
  readonly generation: string
  readonly municipalities: readonly {
    readonly id: string
    readonly repository: SurveyRepository
  }[]
  readonly now: Date
}): Promise<{
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}> => {
  const documents = (
    await Promise.all(
      input.municipalities.map(({ id, repository }) =>
        loadSurveySearchProjections(repository, id, input.now),
      ),
    )
  )
    .flat()
    .sort((left, right) => left.id.localeCompare(right.id))

  return input.client.rebuildFeatureIndex({
    definition: surveySearchIndexDefinition,
    generation: input.generation,
    documents,
  })
}
