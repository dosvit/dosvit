import type {
  InvestmentProjectProgress,
  InvestmentProjectPublicDetail,
} from '@dosvit/contracts/invest-projects'
import { sanitizedRichTextHtmlToPlainText } from '@dosvit/rich-text'
import {
  createFeatureIndexUid,
  createProjectionDocumentId,
  type MeilisearchClient,
  MeilisearchError,
  type SearchProjectionDocument,
  truncateSearchProjectionText,
} from '@dosvit/search-meilisearch'

import { investmentProjectsFeatureDefinition } from '../definition'
import { toUkrainianBusinessDate } from './progress'
import type { InvestmentProjectsRepository } from './repository'

export const investmentProjectsSearchIndexDefinition = {
  featureKey: investmentProjectsFeatureDefinition.key,
  version: 1,
} as const

type InvestmentProjectsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type InvestmentProjectsSearchSyncResult = {
  readonly action: 'deleted' | 'unchanged' | 'upserted'
  readonly recordId: string
}

const progressLabel = (progress: InvestmentProjectProgress): string => {
  switch (progress) {
    case 'not_started':
      return 'Не розпочато'
    case 'implementing':
      return 'Реалізується'
    case 'completed':
      return 'Завершено'
  }
}

const addressText = (
  address: InvestmentProjectPublicDetail['addresses'][number],
): string =>
  [
    address.postcode,
    address.country,
    address.region,
    address.district,
    address.city,
    address.street,
    address.building,
    address.apartment,
  ]
    .filter((value): value is string => Boolean(value))
    .join(', ')

const readProjectionClock = (
  now: Date,
): {
  readonly milliseconds: number
  readonly seconds: number
} => {
  const milliseconds = now.getTime()
  if (!Number.isSafeInteger(milliseconds) || milliseconds < 0) {
    throw new Error('Investment Projects search clock is invalid.')
  }
  return { milliseconds, seconds: Math.floor(milliseconds / 1_000) }
}

const boundedKeywords = (
  values: readonly (string | null)[],
): readonly string[] =>
  [
    ...new Set(
      values
        .filter((value): value is string => Boolean(value?.trim()))
        .map((value) => value.trim().slice(0, 100)),
    ),
  ].slice(0, 100)

export const createInvestmentProjectSearchProjection = (
  municipalityId: string,
  detail: InvestmentProjectPublicDetail,
  now: Date,
): SearchProjectionDocument => {
  const clock = readProjectionClock(now)
  const progress = progressLabel(detail.progress)
  const addresses = detail.addresses.map(addressText).filter(Boolean)
  const text = [
    detail.projectNumber,
    detail.introduction,
    sanitizedRichTextHtmlToPlainText(detail.descriptionHtml),
    detail.keyStepsHtml
      ? sanitizedRichTextHtmlToPlainText(detail.keyStepsHtml)
      : null,
    detail.category.name,
    detail.fundingSource?.name ?? null,
    ...detail.tags.map(({ name }) => name),
    `Бюджет: ${detail.budgetAmount}`,
    `Стан: ${progress}`,
    detail.creationOn ? `Створення: ${detail.creationOn}` : null,
    detail.implementationOn
      ? `Початок реалізації: ${detail.implementationOn}`
      : null,
    detail.completionOn ? `Завершення: ${detail.completionOn}` : null,
    `Рентабельність: ${detail.profitabilityPercent}%`,
    `Окупність: ${detail.paybackMonths} місяців`,
    detail.author,
    ...addresses,
    ...detail.galleryItems.map(({ caption }) => caption),
    ...detail.documents.map(({ title }) => title),
  ]
    .filter((value): value is string => Boolean(value))
    .join('\n')

  return {
    id: createProjectionDocumentId(municipalityId, detail.id),
    municipalityId,
    featureKey: investmentProjectsFeatureDefinition.key,
    recordId: detail.id,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix: null,
    publicFromUnix: null,
    publicUntilUnix: null,
    updatedAtUnix: clock.seconds,
    sourceVersion: clock.milliseconds,
    path: `${investmentProjectsFeatureDefinition.publicPath}/${detail.slug}`,
    title: detail.title,
    summary: `${detail.category.name} · ${progress} · ${detail.budgetAmount}`,
    text: truncateSearchProjectionText(text),
    keywords: boundedKeywords([
      detail.projectNumber,
      detail.category.name,
      detail.fundingSource?.name ?? null,
      ...detail.tags.map(({ name }) => name),
      detail.progress,
      progress,
      ...detail.addresses.flatMap((address) => [
        address.city,
        address.region,
        address.district,
      ]),
    ]),
  }
}

const publicListInput = (page: number) => ({
  page,
  perPage: 50,
  categoryIds: [],
  territorialUnitIds: [],
  fundingSourceIds: [],
  progress: [],
  tagIds: [],
})

export const loadInvestmentProjectSearchProjection = async (
  repository: InvestmentProjectsRepository,
  municipalityId: string,
  recordId: string,
  now: Date,
): Promise<SearchProjectionDocument | null> => {
  const today = toUkrainianBusinessDate(now)
  let page = 1
  let observed = 0

  while (true) {
    const result = await repository.listPublic(publicListInput(page), today)
    const card = result.items.find(({ id }) => id === recordId)
    if (card) {
      const detail = await repository.findPublic(card.slug, today)
      return detail
        ? createInvestmentProjectSearchProjection(municipalityId, detail, now)
        : null
    }

    observed += result.items.length
    if (result.items.length === 0 || observed >= result.total) return null
    page += 1
    if (page > 10_000) {
      throw new Error(
        'Investment Projects search projection pagination did not end.',
      )
    }
  }
}

export const loadInvestmentProjectsSearchProjections = async (
  repository: InvestmentProjectsRepository,
  municipalityId: string,
  now: Date,
): Promise<readonly SearchProjectionDocument[]> => {
  const today = toUkrainianBusinessDate(now)
  const documents: SearchProjectionDocument[] = []
  let page = 1
  let observed = 0

  while (true) {
    const result = await repository.listPublic(publicListInput(page), today)
    for (const card of result.items) {
      const detail = await repository.findPublic(card.slug, today)
      if (detail) {
        documents.push(
          createInvestmentProjectSearchProjection(municipalityId, detail, now),
        )
      }
    }

    observed += result.items.length
    if (result.items.length === 0 || observed >= result.total) break
    page += 1
    if (page > 10_000) {
      throw new Error(
        'Investment Projects search projection pagination did not end.',
      )
    }
  }

  return documents.sort((left, right) => left.id.localeCompare(right.id))
}

export const removeInvestmentProjectSearchProjection = async (input: {
  readonly client: InvestmentProjectsSearchClient
  readonly municipalityId: string
  readonly recordId: string
}): Promise<InvestmentProjectsSearchSyncResult> => {
  const indexUid = createFeatureIndexUid(
    investmentProjectsFeatureDefinition.key,
    investmentProjectsSearchIndexDefinition.version,
  )
  if ((await input.client.getIndexOrNull(indexUid)) === null) {
    return { action: 'unchanged', recordId: input.recordId }
  }
  try {
    await input.client.deleteDocuments(
      investmentProjectsFeatureDefinition.key,
      [createProjectionDocumentId(input.municipalityId, input.recordId)],
      investmentProjectsSearchIndexDefinition.version,
    )
  } catch (error) {
    if (error instanceof MeilisearchError && error.code === 'INDEX_NOT_FOUND') {
      return { action: 'unchanged', recordId: input.recordId }
    }
    throw error
  }
  return { action: 'deleted', recordId: input.recordId }
}

export const syncInvestmentProjectSearchProjection = async (input: {
  readonly client: InvestmentProjectsSearchClient
  readonly municipalityId: string
  readonly now: Date
  readonly recordId: string
  readonly repository: InvestmentProjectsRepository
}): Promise<InvestmentProjectsSearchSyncResult> => {
  const projection = await loadInvestmentProjectSearchProjection(
    input.repository,
    input.municipalityId,
    input.recordId,
    input.now,
  )
  if (!projection) return removeInvestmentProjectSearchProjection(input)

  await input.client.ensureFeatureIndex(investmentProjectsSearchIndexDefinition)
  await input.client.addOrUpdateDocuments(
    investmentProjectsFeatureDefinition.key,
    [projection],
    investmentProjectsSearchIndexDefinition.version,
  )
  return { action: 'upserted', recordId: input.recordId }
}

export const rebuildInvestmentProjectsSearchIndex = async (input: {
  readonly client: InvestmentProjectsSearchClient
  readonly generation: string
  readonly municipalities: readonly {
    readonly id: string
    readonly repository: InvestmentProjectsRepository
  }[]
  readonly now: Date
}): Promise<{
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}> => {
  const documents = (
    await Promise.all(
      input.municipalities.map(({ id, repository }) =>
        loadInvestmentProjectsSearchProjections(repository, id, input.now),
      ),
    )
  )
    .flat()
    .sort((left, right) => left.id.localeCompare(right.id))

  return input.client.rebuildFeatureIndex({
    definition: investmentProjectsSearchIndexDefinition,
    generation: input.generation,
    documents,
  })
}
