import type {
  EnterpriseDetail,
  EnterprisePropertyType,
} from '@dosvit/contracts/enterprises-registry'
import {
  createFeatureIndexUid,
  createProjectionDocumentId,
  type MeilisearchClient,
  MeilisearchError,
  type SearchProjectionDocument,
  truncateSearchProjectionText,
} from '@dosvit/search-meilisearch'

import { enterprisesRegistryFeatureDefinition } from '../definition'
import type { EnterprisesRegistryRepository } from './repository'

export const enterprisesRegistrySearchIndexDefinition = {
  featureKey: enterprisesRegistryFeatureDefinition.key,
  version: 1,
} as const

type EnterprisesRegistrySearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type EnterprisesRegistrySearchSyncResult = {
  readonly action: 'deleted' | 'unchanged' | 'upserted'
  readonly recordId: string
}

const timestampToMilliseconds = (value: string, field: string): number => {
  const timestamp = Date.parse(value)
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new Error(
      `Enterprises Registry ${field} is not a supported timestamp.`,
    )
  }
  return timestamp
}

const propertyTypeLabel = (value: EnterprisePropertyType): string => {
  switch (value) {
    case 'communal':
      return 'Комунальна власність'
    case 'municipal':
      return 'Муніципальна власність'
    case 'private':
      return 'Приватна власність'
    case 'cooperative':
      return 'Кооперативна власність'
  }
}

const addressText = (enterprise: EnterpriseDetail): string =>
  [
    enterprise.address.postcode,
    enterprise.address.locality,
    enterprise.address.street,
    enterprise.address.building,
  ]
    .filter((value): value is string => Boolean(value))
    .join(', ')

const scheduleText = (enterprise: EnterpriseDetail): readonly string[] =>
  enterprise.schedule.map((entry) =>
    [entry.label, entry.workingHours, entry.breakHours]
      .filter((value): value is string => Boolean(value))
      .join(' · '),
  )

const offeringText = (enterprise: EnterpriseDetail): readonly string[] =>
  enterprise.offerings.map((offering) =>
    [
      offering.kind === 'product' ? 'Продукт' : 'Послуга',
      offering.title,
      offering.description,
    ]
      .filter((value): value is string => Boolean(value))
      .join(' · '),
  )

export const createEnterprisesRegistrySearchProjection = (
  municipalityId: string,
  enterprise: EnterpriseDetail,
): SearchProjectionDocument => {
  if (enterprise.status !== 'active' || enterprise.publishedAt === null) {
    throw new Error(
      'Enterprises Registry search projection requires a public enterprise.',
    )
  }
  const publishedAtMilliseconds = timestampToMilliseconds(
    enterprise.publishedAt,
    'publishedAt',
  )
  const updatedAtMilliseconds = timestampToMilliseconds(
    enterprise.updatedAt,
    'updatedAt',
  )
  const propertyLabel = propertyTypeLabel(enterprise.propertyType)

  return {
    id: createProjectionDocumentId(municipalityId, enterprise.id),
    municipalityId,
    featureKey: enterprisesRegistryFeatureDefinition.key,
    recordId: enterprise.id,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix: Math.floor(publishedAtMilliseconds / 1_000),
    publicFromUnix: Math.ceil(publishedAtMilliseconds / 1_000),
    publicUntilUnix: null,
    updatedAtUnix: Math.floor(updatedAtMilliseconds / 1_000),
    sourceVersion: updatedAtMilliseconds,
    path: enterprise.publicPath,
    title: enterprise.title,
    summary: `${enterprise.sector.title} · ${enterprise.ownershipType.title}`,
    text: truncateSearchProjectionText(
      [
        enterprise.description,
        addressText(enterprise),
        ...scheduleText(enterprise),
        ...offeringText(enterprise),
      ]
        .filter((value): value is string => Boolean(value))
        .join('\n'),
    ),
    keywords: [
      'active',
      propertyLabel,
      `property-type:${enterprise.propertyType}`,
      `sector:${enterprise.sector.id}`,
      `ownership-type:${enterprise.ownershipType.id}`,
      `territorial-unit:${enterprise.territorialUnitId}`,
      ...(enterprise.edrpou ? [enterprise.edrpou] : []),
      ...new Set(
        enterprise.offerings.map(({ kind }) => `offering-kind:${kind}`),
      ),
    ],
  }
}

export const loadEnterprisesRegistrySearchProjection = async (
  repository: EnterprisesRegistryRepository,
  municipalityId: string,
  recordId: string,
): Promise<SearchProjectionDocument | null> => {
  const reference = (await repository.resolveReferences([recordId])).find(
    ({ id }) => id === recordId,
  )
  if (reference?.status !== 'active') return null
  const enterprise = await repository.findPublic(reference.slug)
  if (!enterprise || enterprise.id !== recordId) return null
  return createEnterprisesRegistrySearchProjection(municipalityId, enterprise)
}

export const loadEnterprisesRegistrySearchProjections = async (
  repository: EnterprisesRegistryRepository,
  municipalityId: string,
): Promise<readonly SearchProjectionDocument[]> => {
  const documents: SearchProjectionDocument[] = []
  const pageSize = 100
  let page = 1
  let observed = 0

  while (true) {
    const result = await repository.listPublic({
      page,
      pageSize,
      sectorIds: [],
      ownershipTypeIds: [],
      territorialUnitIds: [],
    })
    for (const item of result.items) {
      const enterprise = await repository.findPublic(item.slug)
      if (!enterprise || enterprise.id !== item.id) continue
      documents.push(
        createEnterprisesRegistrySearchProjection(municipalityId, enterprise),
      )
    }

    observed += result.items.length
    if (result.items.length === 0 || observed >= result.total) break
    page += 1
    if (page > 10_000) {
      throw new Error(
        'Enterprises Registry search projection pagination did not end.',
      )
    }
  }

  return documents.sort((left, right) => left.id.localeCompare(right.id))
}

export const removeEnterprisesRegistrySearchProjection = async (input: {
  readonly client: EnterprisesRegistrySearchClient
  readonly municipalityId: string
  readonly recordId: string
}): Promise<EnterprisesRegistrySearchSyncResult> => {
  const indexUid = createFeatureIndexUid(
    enterprisesRegistryFeatureDefinition.key,
    enterprisesRegistrySearchIndexDefinition.version,
  )
  if ((await input.client.getIndexOrNull(indexUid)) === null) {
    return { action: 'unchanged', recordId: input.recordId }
  }
  try {
    await input.client.deleteDocuments(
      enterprisesRegistryFeatureDefinition.key,
      [createProjectionDocumentId(input.municipalityId, input.recordId)],
      enterprisesRegistrySearchIndexDefinition.version,
    )
  } catch (error) {
    if (error instanceof MeilisearchError && error.code === 'INDEX_NOT_FOUND') {
      return { action: 'unchanged', recordId: input.recordId }
    }
    throw error
  }
  return { action: 'deleted', recordId: input.recordId }
}

export const syncEnterprisesRegistrySearchProjection = async (input: {
  readonly client: EnterprisesRegistrySearchClient
  readonly municipalityId: string
  readonly recordId: string
  readonly repository: EnterprisesRegistryRepository
}): Promise<EnterprisesRegistrySearchSyncResult> => {
  const projection = await loadEnterprisesRegistrySearchProjection(
    input.repository,
    input.municipalityId,
    input.recordId,
  )
  if (!projection) return removeEnterprisesRegistrySearchProjection(input)

  await input.client.ensureFeatureIndex(
    enterprisesRegistrySearchIndexDefinition,
  )
  await input.client.addOrUpdateDocuments(
    enterprisesRegistryFeatureDefinition.key,
    [projection],
    enterprisesRegistrySearchIndexDefinition.version,
  )
  return { action: 'upserted', recordId: input.recordId }
}

export const rebuildEnterprisesRegistrySearchIndex = async (input: {
  readonly client: EnterprisesRegistrySearchClient
  readonly generation: string
  readonly municipalities: readonly {
    readonly id: string
    readonly repository: EnterprisesRegistryRepository
  }[]
}): Promise<{
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}> => {
  const documents = (
    await Promise.all(
      input.municipalities.map(({ id, repository }) =>
        loadEnterprisesRegistrySearchProjections(repository, id),
      ),
    )
  )
    .flat()
    .sort((left, right) => left.id.localeCompare(right.id))

  return input.client.rebuildFeatureIndex({
    definition: enterprisesRegistrySearchIndexDefinition,
    generation: input.generation,
    documents,
  })
}
