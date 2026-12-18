import type {
  TiptapBlockNode,
  TiptapDocument,
  TiptapInlineNode,
} from '@dosvit/contracts/rich-text'
import type {
  CitizenServiceAdminDetail,
  ServicesPublicDetail,
  ServicesPublicSection,
} from '@dosvit/contracts/services'
import {
  createFeatureIndexUid,
  createProjectionDocumentId,
  type MeilisearchClient,
  MeilisearchError,
  type SearchProjectionDocument,
  truncateSearchProjectionText,
} from '@dosvit/search-meilisearch'

import { servicesFeatureDefinition } from '../definition'
import type { ServicesRepository } from './repository'

export const servicesSearchIndexDefinition = {
  featureKey: servicesFeatureDefinition.key,
  version: 1,
} as const

type ServicesSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type ServicesSearchSyncResult = {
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

export const servicesDocumentToPlainText = (document: TiptapDocument): string =>
  document.content
    .map(blockText)
    .join('\n')
    .replace(/[^\S\n]+/gu, ' ')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()

const timestampToMilliseconds = (value: string): number => {
  const timestamp = Date.parse(value)
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new Error('Citizen Service updatedAt is not a supported timestamp.')
  }
  return timestamp
}

const responsibleLabel = (section: ServicesPublicSection): string | null => {
  if (!section.responsible) return null
  return section.responsible.kind === 'enterprise'
    ? section.responsible.enterprise.title
    : [section.responsible.unit.label, section.responsible.unit.position]
        .filter((value): value is string => Boolean(value))
        .join(' · ')
}

export const createServicesSearchProjection = (
  municipalityId: string,
  item: CitizenServiceAdminDetail,
  detail: ServicesPublicDetail,
  publicSection: ServicesPublicSection,
): SearchProjectionDocument => {
  if (item.id !== detail.id || item.kind !== 'internal') {
    throw new Error('Citizen Service search inputs do not identify one item.')
  }
  const updatedAtMilliseconds = timestampToMilliseconds(detail.updatedAt)
  const responsible = responsibleLabel(publicSection)
  const providerTitles = detail.providers.map(
    (provider) => provider.enterprise.title,
  )
  const text = [
    servicesDocumentToPlainText(item.body),
    servicesDocumentToPlainText(item.instructions),
    item.serviceTerm,
    servicesDocumentToPlainText(item.refusal),
    item.resultText,
    ...item.rates.flatMap((rate) => [
      rate.title,
      rate.unit,
      rate.rateText,
      rate.note,
    ]),
    responsible,
    ...providerTitles,
  ]
    .filter((value): value is string => Boolean(value))
    .join('\n')

  return {
    id: createProjectionDocumentId(municipalityId, detail.id),
    municipalityId,
    featureKey: servicesFeatureDefinition.key,
    recordId: detail.id,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix: null,
    publicFromUnix: null,
    publicUntilUnix: null,
    updatedAtUnix: Math.floor(updatedAtMilliseconds / 1_000),
    sourceVersion: updatedAtMilliseconds,
    path: detail.publicPath,
    title: detail.title,
    summary: `${detail.root.title} · ${detail.section.title}`,
    text: truncateSearchProjectionText(text),
    keywords: [
      detail.root.title,
      detail.section.title,
      ...(responsible ? [responsible] : []),
      ...providerTitles,
    ],
  }
}

export const loadServicesSearchProjection = async (
  repository: ServicesRepository,
  municipalityId: string,
  recordId: string,
): Promise<SearchProjectionDocument | null> => {
  const item = await repository.findItem(recordId)
  if (
    item?.state !== 'published' ||
    item.kind !== 'internal' ||
    item.slug === null
  ) {
    return null
  }
  const detail = await repository.findPublic(item.section.slug, item.slug)
  if (!detail) return null
  const publicSection = await repository.findPublicSection(item.section.slug)
  return publicSection
    ? createServicesSearchProjection(
        municipalityId,
        item,
        detail,
        publicSection,
      )
    : null
}

export const loadServicesSearchProjections = async (
  repository: ServicesRepository,
  municipalityId: string,
): Promise<readonly SearchProjectionDocument[]> => {
  const documents: SearchProjectionDocument[] = []
  const pageSize = 100
  let page = 1
  let observed = 0

  while (true) {
    const result = await repository.listItems({
      page,
      pageSize,
      state: 'published',
      kind: 'internal',
    })
    for (const item of result.items) {
      const projection = await loadServicesSearchProjection(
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
      throw new Error('Services search projection pagination did not end.')
    }
  }

  return documents.sort((left, right) => left.id.localeCompare(right.id))
}

export const removeServicesSearchProjection = async (input: {
  readonly client: ServicesSearchClient
  readonly municipalityId: string
  readonly recordId: string
}): Promise<ServicesSearchSyncResult> => {
  const indexUid = createFeatureIndexUid(
    servicesFeatureDefinition.key,
    servicesSearchIndexDefinition.version,
  )
  if ((await input.client.getIndexOrNull(indexUid)) === null) {
    return { action: 'unchanged', recordId: input.recordId }
  }
  try {
    await input.client.deleteDocuments(
      servicesFeatureDefinition.key,
      [createProjectionDocumentId(input.municipalityId, input.recordId)],
      servicesSearchIndexDefinition.version,
    )
  } catch (error) {
    if (error instanceof MeilisearchError && error.code === 'INDEX_NOT_FOUND') {
      return { action: 'unchanged', recordId: input.recordId }
    }
    throw error
  }
  return { action: 'deleted', recordId: input.recordId }
}

export const syncServicesSearchProjection = async (input: {
  readonly client: ServicesSearchClient
  readonly municipalityId: string
  readonly recordId: string
  readonly repository: ServicesRepository
}): Promise<ServicesSearchSyncResult> => {
  const document = await loadServicesSearchProjection(
    input.repository,
    input.municipalityId,
    input.recordId,
  )
  if (!document) return removeServicesSearchProjection(input)

  await input.client.ensureFeatureIndex(servicesSearchIndexDefinition)
  await input.client.addOrUpdateDocuments(
    servicesFeatureDefinition.key,
    [document],
    servicesSearchIndexDefinition.version,
  )
  return { action: 'upserted', recordId: input.recordId }
}

export const rebuildServicesSearchIndex = async (input: {
  readonly client: ServicesSearchClient
  readonly generation: string
  readonly municipalities: readonly {
    readonly id: string
    readonly repository: ServicesRepository
  }[]
}): Promise<{
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}> => {
  const documents = (
    await Promise.all(
      input.municipalities.map(({ id, repository }) =>
        loadServicesSearchProjections(repository, id),
      ),
    )
  )
    .flat()
    .sort((left, right) => left.id.localeCompare(right.id))
  return input.client.rebuildFeatureIndex({
    definition: servicesSearchIndexDefinition,
    generation: input.generation,
    documents,
  })
}
