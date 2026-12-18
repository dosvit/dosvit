import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import { newsFeatureDefinition } from '@dosvit/news/definition'
import {
  createDrizzleNewsRepository,
  createNewsSearchProjection,
  loadNewsSearchProjections,
  type NewsSearchSyncResult,
  newsSearchIndexDefinition,
  removeNewsSearchProjection,
} from '@dosvit/news/server'
import type {
  MeilisearchClient,
  SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import type { ImagorConfig } from '@dosvit/storage/config'

import { createSearchImageUrlResolver } from './search-image-url'

export type NewsFeatureAccess = 'disabled' | 'enabled' | 'missing'

export type NewsSearchMunicipality = {
  readonly id: string
  readonly newsAccess: Exclude<NewsFeatureAccess, 'missing'>
}

export type NewsSearchDataSource = {
  readonly findMunicipality: (
    municipalityId: string,
  ) => Promise<NewsSearchMunicipality | null>
  readonly listMunicipalities: () => Promise<readonly NewsSearchMunicipality[]>
  readonly readRecordProjection: (
    municipality: NewsSearchMunicipality,
    recordId: string,
  ) => Promise<SearchProjectionDocument | null>
  readonly readAllProjections: (
    municipality: NewsSearchMunicipality,
  ) => Promise<readonly SearchProjectionDocument[]>
}

type NewsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type NewsSearchOperationResult = NewsSearchSyncResult & {
  readonly access: NewsFeatureAccess
  readonly municipalityId: string
}

export type NewsSearchRebuildResult = {
  readonly indexedDocuments: number
  readonly indexedMunicipalities: number
  readonly liveIndexUid: string
  readonly skippedMunicipalities: number
}

export type NewsSearchOperations = {
  readonly checkNewsAccess: (
    municipalityId: string,
  ) => Promise<NewsFeatureAccess>
  readonly syncNewsArticle: (input: {
    readonly municipalityId: string
    readonly recordId: string
  }) => Promise<NewsSearchOperationResult>
  readonly rebuildNews: (input: {
    readonly generation: string
  }) => Promise<NewsSearchRebuildResult>
}

const municipalityAccess = (
  municipality: Pick<ReadyMunicipality, 'enabledFeatures'>,
): Exclude<NewsFeatureAccess, 'missing'> =>
  municipality.enabledFeatures.some(
    (feature) => feature.key === newsFeatureDefinition.key,
  )
    ? 'enabled'
    : 'disabled'

const readOnlyAuditWriter = () => ({
  append: async (): Promise<never> => {
    throw new Error('Search projection reads cannot append audit events.')
  },
})

export const createRuntimeNewsSearchDataSource = (
  runtime: MunicipalityDatabaseRuntime,
  imagorConfig: ImagorConfig,
): NewsSearchDataSource => {
  const projectMunicipality = (
    municipality: ReadyMunicipality,
  ): NewsSearchMunicipality => ({
    id: municipality.id,
    newsAccess: municipalityAccess(municipality),
  })

  const resolveReadyMunicipality = async (
    municipality: NewsSearchMunicipality,
  ): Promise<ReadyMunicipality> => {
    const resolved = await runtime.resolveReadyMunicipalityById(municipality.id)
    if (!resolved) {
      throw new Error(
        `Municipality ${municipality.id} is no longer ready for News search projection.`,
      )
    }
    return resolved
  }

  return {
    findMunicipality: async (municipalityId) => {
      const municipality =
        await runtime.resolveReadyMunicipalityById(municipalityId)
      return municipality ? projectMunicipality(municipality) : null
    },
    listMunicipalities: async () =>
      (await runtime.listReadyMunicipalities()).map(projectMunicipality),
    readRecordProjection: async (municipality, recordId) => {
      const resolved = await resolveReadyMunicipality(municipality)
      return runtime.withTenantDatabase(resolved, async (database) => {
        const repository = createDrizzleNewsRepository(
          database,
          readOnlyAuditWriter,
          undefined,
          {
            municipalityId: municipality.id,
            objectImageUrl: createSearchImageUrlResolver(
              imagorConfig,
              municipality.id,
            ),
          },
        )
        const article = await repository.findAdmin(recordId)
        return article
          ? createNewsSearchProjection(municipality.id, article)
          : null
      })
    },
    readAllProjections: async (municipality) => {
      const resolved = await resolveReadyMunicipality(municipality)
      return runtime.withTenantDatabase(resolved, (database) =>
        loadNewsSearchProjections(
          createDrizzleNewsRepository(
            database,
            readOnlyAuditWriter,
            undefined,
            {
              municipalityId: municipality.id,
              objectImageUrl: createSearchImageUrlResolver(
                imagorConfig,
                municipality.id,
              ),
            },
          ),
          municipality.id,
        ),
      )
    },
  }
}

export const createNewsSearchOperations = (input: {
  readonly client: NewsSearchClient
  readonly dataSource: NewsSearchDataSource
}): NewsSearchOperations => {
  let liveIndexReady: Promise<string> | undefined

  const ensureLiveIndex = async (): Promise<void> => {
    liveIndexReady ??= input.client.ensureFeatureIndex(
      newsSearchIndexDefinition,
    )
    try {
      await liveIndexReady
    } catch (error) {
      liveIndexReady = undefined
      throw error
    }
  }

  const removeProjection = async (
    municipalityId: string,
    recordId: string,
    access: NewsFeatureAccess,
  ): Promise<NewsSearchOperationResult> => ({
    ...(await removeNewsSearchProjection({
      client: input.client,
      municipalityId,
      recordId,
    })),
    access,
    municipalityId,
  })

  const checkNewsAccess = async (
    municipalityId: string,
  ): Promise<NewsFeatureAccess> =>
    (await input.dataSource.findMunicipality(municipalityId))?.newsAccess ??
    'missing'

  return {
    checkNewsAccess,
    syncNewsArticle: async ({ municipalityId, recordId }) => {
      const municipality =
        await input.dataSource.findMunicipality(municipalityId)
      if (!municipality) {
        return removeProjection(municipalityId, recordId, 'missing')
      }
      if (municipality.newsAccess === 'disabled') {
        return removeProjection(municipalityId, recordId, 'disabled')
      }

      const projection = await input.dataSource.readRecordProjection(
        municipality,
        recordId,
      )
      const finalAccess = await checkNewsAccess(municipalityId)
      if (finalAccess !== 'enabled' || !projection) {
        return removeProjection(municipalityId, recordId, finalAccess)
      }

      await ensureLiveIndex()
      await input.client.addOrUpdateDocuments(
        newsFeatureDefinition.key,
        [projection],
        newsSearchIndexDefinition.version,
      )
      return {
        access: 'enabled',
        action: 'upserted',
        municipalityId,
        recordId,
      }
    },
    rebuildNews: async ({ generation }) => {
      const municipalities = await input.dataSource.listMunicipalities()
      const documents: SearchProjectionDocument[] = []
      let indexedMunicipalities = 0
      let skippedMunicipalities = 0

      for (const municipality of municipalities) {
        if (municipality.newsAccess === 'disabled') {
          skippedMunicipalities += 1
          continue
        }
        const municipalityDocuments =
          await input.dataSource.readAllProjections(municipality)
        if ((await checkNewsAccess(municipality.id)) !== 'enabled') {
          skippedMunicipalities += 1
          continue
        }
        documents.push(...municipalityDocuments)
        indexedMunicipalities += 1
      }
      documents.sort((left, right) => left.id.localeCompare(right.id))

      const rebuilt = await input.client.rebuildFeatureIndex({
        definition: newsSearchIndexDefinition,
        generation,
        documents,
      })
      liveIndexReady = Promise.resolve(rebuilt.liveIndexUid)
      return {
        ...rebuilt,
        indexedMunicipalities,
        skippedMunicipalities,
      }
    },
  }
}
