import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import type {
  MeilisearchClient,
  SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import { servicesFeatureDefinition } from '@dosvit/services/definition'
import {
  createDrizzleServicesRepository,
  loadServicesSearchProjection,
  loadServicesSearchProjections,
  removeServicesSearchProjection,
  type ServicesSearchSyncResult,
  servicesSearchIndexDefinition,
} from '@dosvit/services/server'
import type { ImagorConfig } from '@dosvit/storage/config'

import { createSearchImageUrlResolver } from './search-image-url'

export type ServicesFeatureAccess = 'disabled' | 'enabled' | 'missing'

export type ServicesSearchMunicipality = {
  readonly id: string
  readonly servicesAccess: Exclude<ServicesFeatureAccess, 'missing'>
}

export type ServicesSearchDataSource = {
  readonly findMunicipality: (
    municipalityId: string,
  ) => Promise<ServicesSearchMunicipality | null>
  readonly listMunicipalities: () => Promise<
    readonly ServicesSearchMunicipality[]
  >
  readonly readRecordProjection: (
    municipality: ServicesSearchMunicipality,
    recordId: string,
  ) => Promise<SearchProjectionDocument | null>
  readonly readAllProjections: (
    municipality: ServicesSearchMunicipality,
  ) => Promise<readonly SearchProjectionDocument[]>
}

type ServicesSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type ServicesSearchOperationResult = ServicesSearchSyncResult & {
  readonly access: ServicesFeatureAccess
  readonly municipalityId: string
}

export type ServicesSearchRebuildResult = {
  readonly indexedDocuments: number
  readonly indexedMunicipalities: number
  readonly liveIndexUid: string
  readonly skippedMunicipalities: number
}

export type ServicesSearchOperations = {
  readonly checkServicesAccess: (
    municipalityId: string,
  ) => Promise<ServicesFeatureAccess>
  readonly syncService: (input: {
    readonly municipalityId: string
    readonly recordId: string
  }) => Promise<ServicesSearchOperationResult>
  readonly rebuildServices: (input: {
    readonly generation: string
  }) => Promise<ServicesSearchRebuildResult>
}

const municipalityAccess = (
  municipality: Pick<ReadyMunicipality, 'enabledFeatures'>,
): Exclude<ServicesFeatureAccess, 'missing'> =>
  municipality.enabledFeatures.some(
    (feature) => feature.key === servicesFeatureDefinition.key,
  )
    ? 'enabled'
    : 'disabled'

const readOnlyAuditWriter = () => ({
  append: async (): Promise<never> => {
    throw new Error('Search projection reads cannot append audit events.')
  },
})

export const createRuntimeServicesSearchDataSource = (
  runtime: MunicipalityDatabaseRuntime,
  imagorConfig: ImagorConfig,
): ServicesSearchDataSource => {
  const projectMunicipality = (
    municipality: ReadyMunicipality,
  ): ServicesSearchMunicipality => ({
    id: municipality.id,
    servicesAccess: municipalityAccess(municipality),
  })

  const resolveReadyMunicipality = async (
    municipality: ServicesSearchMunicipality,
  ): Promise<ReadyMunicipality> => {
    const resolved = await runtime.resolveReadyMunicipalityById(municipality.id)
    if (!resolved) {
      throw new Error(
        `Municipality ${municipality.id} is no longer ready for Services search projection.`,
      )
    }
    return resolved
  }

  const repository = async (municipality: ServicesSearchMunicipality) => {
    const resolved = await resolveReadyMunicipality(municipality)
    return { resolved }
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
      const { resolved } = await repository(municipality)
      return runtime.withTenantDatabase(resolved, (database) =>
        loadServicesSearchProjection(
          createDrizzleServicesRepository(database, readOnlyAuditWriter, {
            municipalityId: municipality.id,
            newsObjectImageUrl: createSearchImageUrlResolver(
              imagorConfig,
              municipality.id,
            ),
          }),
          municipality.id,
          recordId,
        ),
      )
    },
    readAllProjections: async (municipality) => {
      const { resolved } = await repository(municipality)
      return runtime.withTenantDatabase(resolved, (database) =>
        loadServicesSearchProjections(
          createDrizzleServicesRepository(database, readOnlyAuditWriter, {
            municipalityId: municipality.id,
            newsObjectImageUrl: createSearchImageUrlResolver(
              imagorConfig,
              municipality.id,
            ),
          }),
          municipality.id,
        ),
      )
    },
  }
}

export const createServicesSearchOperations = (input: {
  readonly client: ServicesSearchClient
  readonly dataSource: ServicesSearchDataSource
}): ServicesSearchOperations => {
  let liveIndexReady: Promise<string> | undefined

  const ensureLiveIndex = async (): Promise<void> => {
    liveIndexReady ??= input.client.ensureFeatureIndex(
      servicesSearchIndexDefinition,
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
    access: ServicesFeatureAccess,
  ): Promise<ServicesSearchOperationResult> => ({
    ...(await removeServicesSearchProjection({
      client: input.client,
      municipalityId,
      recordId,
    })),
    access,
    municipalityId,
  })

  const checkServicesAccess = async (
    municipalityId: string,
  ): Promise<ServicesFeatureAccess> =>
    (await input.dataSource.findMunicipality(municipalityId))?.servicesAccess ??
    'missing'

  return {
    checkServicesAccess,
    syncService: async ({ municipalityId, recordId }) => {
      const municipality =
        await input.dataSource.findMunicipality(municipalityId)
      if (!municipality) {
        return removeProjection(municipalityId, recordId, 'missing')
      }
      if (municipality.servicesAccess === 'disabled') {
        return removeProjection(municipalityId, recordId, 'disabled')
      }

      const projection = await input.dataSource.readRecordProjection(
        municipality,
        recordId,
      )
      const finalAccess = await checkServicesAccess(municipalityId)
      if (finalAccess !== 'enabled' || !projection) {
        return removeProjection(municipalityId, recordId, finalAccess)
      }

      await ensureLiveIndex()
      await input.client.addOrUpdateDocuments(
        servicesFeatureDefinition.key,
        [projection],
        servicesSearchIndexDefinition.version,
      )
      return {
        access: 'enabled',
        action: 'upserted',
        municipalityId,
        recordId,
      }
    },
    rebuildServices: async ({ generation }) => {
      const municipalities = await input.dataSource.listMunicipalities()
      const documents: SearchProjectionDocument[] = []
      let indexedMunicipalities = 0
      let skippedMunicipalities = 0

      for (const municipality of municipalities) {
        if (municipality.servicesAccess === 'disabled') {
          skippedMunicipalities += 1
          continue
        }
        const municipalityDocuments =
          await input.dataSource.readAllProjections(municipality)
        if ((await checkServicesAccess(municipality.id)) !== 'enabled') {
          skippedMunicipalities += 1
          continue
        }
        documents.push(...municipalityDocuments)
        indexedMunicipalities += 1
      }
      documents.sort((left, right) => left.id.localeCompare(right.id))

      const rebuilt = await input.client.rebuildFeatureIndex({
        definition: servicesSearchIndexDefinition,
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
