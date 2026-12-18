import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import { enterprisesRegistryFeatureDefinition } from '@dosvit/enterprises-registry/definition'
import {
  createDrizzleEnterprisesRegistryRepository,
  type EnterprisesRegistrySearchSyncResult,
  enterprisesRegistrySearchIndexDefinition,
  loadEnterprisesRegistrySearchProjection,
  loadEnterprisesRegistrySearchProjections,
  removeEnterprisesRegistrySearchProjection,
} from '@dosvit/enterprises-registry/server'
import type {
  MeilisearchClient,
  SearchProjectionDocument,
} from '@dosvit/search-meilisearch'

export type EnterprisesRegistryFeatureAccess =
  | 'disabled'
  | 'enabled'
  | 'missing'

export type EnterprisesRegistrySearchMunicipality = {
  readonly id: string
  readonly enterprisesRegistryAccess: Exclude<
    EnterprisesRegistryFeatureAccess,
    'missing'
  >
}

export type EnterprisesRegistrySearchDataSource = {
  readonly findMunicipality: (
    municipalityId: string,
  ) => Promise<EnterprisesRegistrySearchMunicipality | null>
  readonly listMunicipalities: () => Promise<
    readonly EnterprisesRegistrySearchMunicipality[]
  >
  readonly readRecordProjection: (
    municipality: EnterprisesRegistrySearchMunicipality,
    recordId: string,
  ) => Promise<SearchProjectionDocument | null>
  readonly readAllProjections: (
    municipality: EnterprisesRegistrySearchMunicipality,
  ) => Promise<readonly SearchProjectionDocument[]>
}

type EnterprisesRegistrySearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type EnterprisesRegistrySearchOperationResult =
  EnterprisesRegistrySearchSyncResult & {
    readonly access: EnterprisesRegistryFeatureAccess
    readonly municipalityId: string
  }

export type EnterprisesRegistrySearchRebuildResult = {
  readonly indexedDocuments: number
  readonly indexedMunicipalities: number
  readonly liveIndexUid: string
  readonly skippedMunicipalities: number
}

export type EnterprisesRegistrySearchOperations = {
  readonly checkEnterprisesRegistryAccess: (
    municipalityId: string,
  ) => Promise<EnterprisesRegistryFeatureAccess>
  readonly syncEnterprise: (input: {
    readonly municipalityId: string
    readonly recordId: string
  }) => Promise<EnterprisesRegistrySearchOperationResult>
  readonly rebuildEnterprisesRegistry: (input: {
    readonly generation: string
  }) => Promise<EnterprisesRegistrySearchRebuildResult>
}

const municipalityAccess = (
  municipality: Pick<ReadyMunicipality, 'enabledFeatures'>,
): Exclude<EnterprisesRegistryFeatureAccess, 'missing'> =>
  municipality.enabledFeatures.some(
    (feature) => feature.key === enterprisesRegistryFeatureDefinition.key,
  )
    ? 'enabled'
    : 'disabled'

const readOnlyAuditWriter = () => ({
  append: async (): Promise<never> => {
    throw new Error('Search projection reads cannot append audit events.')
  },
})

export const createRuntimeEnterprisesRegistrySearchDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): EnterprisesRegistrySearchDataSource => {
  const projectMunicipality = (
    municipality: ReadyMunicipality,
  ): EnterprisesRegistrySearchMunicipality => ({
    id: municipality.id,
    enterprisesRegistryAccess: municipalityAccess(municipality),
  })

  const resolveReadyMunicipality = async (
    municipality: EnterprisesRegistrySearchMunicipality,
  ): Promise<ReadyMunicipality> => {
    const resolved = await runtime.resolveReadyMunicipalityById(municipality.id)
    if (!resolved) {
      throw new Error(
        `Municipality ${municipality.id} is no longer ready for Enterprises Registry search projection.`,
      )
    }
    return resolved
  }

  const withRepository = async <Result>(
    municipality: EnterprisesRegistrySearchMunicipality,
    operation: (
      repository: ReturnType<typeof createDrizzleEnterprisesRegistryRepository>,
    ) => Promise<Result>,
  ): Promise<Result> => {
    const resolved = await resolveReadyMunicipality(municipality)
    return runtime.withTenantDatabase(resolved, (database) =>
      operation(
        createDrizzleEnterprisesRegistryRepository(
          database,
          readOnlyAuditWriter,
        ),
      ),
    )
  }

  return {
    findMunicipality: async (municipalityId) => {
      const municipality =
        await runtime.resolveReadyMunicipalityById(municipalityId)
      return municipality ? projectMunicipality(municipality) : null
    },
    listMunicipalities: async () =>
      (await runtime.listReadyMunicipalities()).map(projectMunicipality),
    readRecordProjection: (municipality, recordId) =>
      withRepository(municipality, (repository) =>
        loadEnterprisesRegistrySearchProjection(
          repository,
          municipality.id,
          recordId,
        ),
      ),
    readAllProjections: (municipality) =>
      withRepository(municipality, (repository) =>
        loadEnterprisesRegistrySearchProjections(repository, municipality.id),
      ),
  }
}

export const createEnterprisesRegistrySearchOperations = (input: {
  readonly client: EnterprisesRegistrySearchClient
  readonly dataSource: EnterprisesRegistrySearchDataSource
}): EnterprisesRegistrySearchOperations => {
  let liveIndexReady: Promise<string> | undefined

  const ensureLiveIndex = async (): Promise<void> => {
    liveIndexReady ??= input.client.ensureFeatureIndex(
      enterprisesRegistrySearchIndexDefinition,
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
    access: EnterprisesRegistryFeatureAccess,
  ): Promise<EnterprisesRegistrySearchOperationResult> => ({
    ...(await removeEnterprisesRegistrySearchProjection({
      client: input.client,
      municipalityId,
      recordId,
    })),
    access,
    municipalityId,
  })

  const checkEnterprisesRegistryAccess = async (
    municipalityId: string,
  ): Promise<EnterprisesRegistryFeatureAccess> =>
    (await input.dataSource.findMunicipality(municipalityId))
      ?.enterprisesRegistryAccess ?? 'missing'

  return {
    checkEnterprisesRegistryAccess,
    syncEnterprise: async ({ municipalityId, recordId }) => {
      const municipality =
        await input.dataSource.findMunicipality(municipalityId)
      if (!municipality) {
        return removeProjection(municipalityId, recordId, 'missing')
      }
      if (municipality.enterprisesRegistryAccess === 'disabled') {
        return removeProjection(municipalityId, recordId, 'disabled')
      }

      const projection = await input.dataSource.readRecordProjection(
        municipality,
        recordId,
      )
      const finalAccess = await checkEnterprisesRegistryAccess(municipalityId)
      if (finalAccess !== 'enabled' || !projection) {
        return removeProjection(municipalityId, recordId, finalAccess)
      }

      await ensureLiveIndex()
      await input.client.addOrUpdateDocuments(
        enterprisesRegistryFeatureDefinition.key,
        [projection],
        enterprisesRegistrySearchIndexDefinition.version,
      )
      return {
        access: 'enabled',
        action: 'upserted',
        municipalityId,
        recordId,
      }
    },
    rebuildEnterprisesRegistry: async ({ generation }) => {
      const municipalities = await input.dataSource.listMunicipalities()
      const documents: SearchProjectionDocument[] = []
      let indexedMunicipalities = 0
      let skippedMunicipalities = 0

      for (const municipality of municipalities) {
        if (municipality.enterprisesRegistryAccess === 'disabled') {
          skippedMunicipalities += 1
          continue
        }
        const municipalityDocuments =
          await input.dataSource.readAllProjections(municipality)
        if (
          (await checkEnterprisesRegistryAccess(municipality.id)) !== 'enabled'
        ) {
          skippedMunicipalities += 1
          continue
        }
        documents.push(...municipalityDocuments)
        indexedMunicipalities += 1
      }
      documents.sort((left, right) => left.id.localeCompare(right.id))

      const rebuilt = await input.client.rebuildFeatureIndex({
        definition: enterprisesRegistrySearchIndexDefinition,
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
