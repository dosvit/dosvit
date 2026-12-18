import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import { investmentProjectsFeatureDefinition } from '@dosvit/invest-projects/definition'
import {
  createDrizzleInvestmentProjectsRepository,
  type InvestmentProjectsSearchSyncResult,
  investmentProjectsSearchIndexDefinition,
  loadInvestmentProjectSearchProjection,
  loadInvestmentProjectsSearchProjections,
  removeInvestmentProjectSearchProjection,
} from '@dosvit/invest-projects/server'
import type {
  MeilisearchClient,
  SearchProjectionDocument,
} from '@dosvit/search-meilisearch'

export type InvestmentProjectsFeatureAccess = 'disabled' | 'enabled' | 'missing'

export type InvestmentProjectsSearchMunicipality = {
  readonly id: string
  readonly investmentProjectsAccess: Exclude<
    InvestmentProjectsFeatureAccess,
    'missing'
  >
}

export type InvestmentProjectsSearchDataSource = {
  readonly findMunicipality: (
    municipalityId: string,
  ) => Promise<InvestmentProjectsSearchMunicipality | null>
  readonly listMunicipalities: () => Promise<
    readonly InvestmentProjectsSearchMunicipality[]
  >
  readonly readRecordProjection: (
    municipality: InvestmentProjectsSearchMunicipality,
    recordId: string,
    now: Date,
  ) => Promise<SearchProjectionDocument | null>
  readonly readAllProjections: (
    municipality: InvestmentProjectsSearchMunicipality,
    now: Date,
  ) => Promise<readonly SearchProjectionDocument[]>
}

type InvestmentProjectsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type InvestmentProjectsSearchOperationResult =
  InvestmentProjectsSearchSyncResult & {
    readonly access: InvestmentProjectsFeatureAccess
    readonly municipalityId: string
  }

export type InvestmentProjectsSearchRebuildResult = {
  readonly indexedDocuments: number
  readonly indexedMunicipalities: number
  readonly liveIndexUid: string
  readonly skippedMunicipalities: number
}

export type InvestmentProjectsSearchOperations = {
  readonly checkInvestmentProjectsAccess: (
    municipalityId: string,
  ) => Promise<InvestmentProjectsFeatureAccess>
  readonly syncProject: (input: {
    readonly municipalityId: string
    readonly recordId: string
  }) => Promise<InvestmentProjectsSearchOperationResult>
  readonly rebuildInvestmentProjects: (input: {
    readonly generation: string
  }) => Promise<InvestmentProjectsSearchRebuildResult>
}

const municipalityAccess = (
  municipality: Pick<ReadyMunicipality, 'enabledFeatures'>,
): Exclude<InvestmentProjectsFeatureAccess, 'missing'> =>
  municipality.enabledFeatures.some(
    (feature) => feature.key === investmentProjectsFeatureDefinition.key,
  )
    ? 'enabled'
    : 'disabled'

const readOnlyAuditWriter = () => ({
  append: async (): Promise<never> => {
    throw new Error('Search projection reads cannot append audit events.')
  },
})

export const createRuntimeInvestmentProjectsSearchDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): InvestmentProjectsSearchDataSource => {
  const projectMunicipality = (
    municipality: ReadyMunicipality,
  ): InvestmentProjectsSearchMunicipality => ({
    id: municipality.id,
    investmentProjectsAccess: municipalityAccess(municipality),
  })

  const resolveReadyMunicipality = async (
    municipality: InvestmentProjectsSearchMunicipality,
  ): Promise<ReadyMunicipality> => {
    const resolved = await runtime.resolveReadyMunicipalityById(municipality.id)
    if (!resolved) {
      throw new Error(
        `Municipality ${municipality.id} is no longer ready for Investment Projects search projection.`,
      )
    }
    return resolved
  }

  const withRepository = async <Result>(
    municipality: InvestmentProjectsSearchMunicipality,
    operation: (
      repository: ReturnType<typeof createDrizzleInvestmentProjectsRepository>,
    ) => Promise<Result>,
  ): Promise<Result> => {
    const resolved = await resolveReadyMunicipality(municipality)
    const territorialUnits = await runtime.listMunicipalityTerritorialUnits(
      resolved.id,
    )
    return runtime.withTenantDatabase(resolved, (database) =>
      operation(
        createDrizzleInvestmentProjectsRepository(database, {
          municipalityId: resolved.id,
          territorialUnitIds: territorialUnits.map(({ id }) => id),
          createAuditWriter: readOnlyAuditWriter,
          objectDownloadUrl: () => null,
          objectImageUrl: () => null,
        }),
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
    readRecordProjection: (municipality, recordId, now) =>
      withRepository(municipality, (repository) =>
        loadInvestmentProjectSearchProjection(
          repository,
          municipality.id,
          recordId,
          now,
        ),
      ),
    readAllProjections: (municipality, now) =>
      withRepository(municipality, (repository) =>
        loadInvestmentProjectsSearchProjections(
          repository,
          municipality.id,
          now,
        ),
      ),
  }
}

export const createInvestmentProjectsSearchOperations = (input: {
  readonly client: InvestmentProjectsSearchClient
  readonly dataSource: InvestmentProjectsSearchDataSource
  readonly now?: () => Date
}): InvestmentProjectsSearchOperations => {
  let liveIndexReady: Promise<string> | undefined
  const now = input.now ?? (() => new Date())

  const ensureLiveIndex = async (): Promise<void> => {
    liveIndexReady ??= input.client.ensureFeatureIndex(
      investmentProjectsSearchIndexDefinition,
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
    access: InvestmentProjectsFeatureAccess,
  ): Promise<InvestmentProjectsSearchOperationResult> => ({
    ...(await removeInvestmentProjectSearchProjection({
      client: input.client,
      municipalityId,
      recordId,
    })),
    access,
    municipalityId,
  })

  const checkInvestmentProjectsAccess = async (
    municipalityId: string,
  ): Promise<InvestmentProjectsFeatureAccess> =>
    (await input.dataSource.findMunicipality(municipalityId))
      ?.investmentProjectsAccess ?? 'missing'

  return {
    checkInvestmentProjectsAccess,
    syncProject: async ({ municipalityId, recordId }) => {
      const municipality =
        await input.dataSource.findMunicipality(municipalityId)
      if (!municipality) {
        return removeProjection(municipalityId, recordId, 'missing')
      }
      if (municipality.investmentProjectsAccess === 'disabled') {
        return removeProjection(municipalityId, recordId, 'disabled')
      }

      const projection = await input.dataSource.readRecordProjection(
        municipality,
        recordId,
        now(),
      )
      const finalAccess = await checkInvestmentProjectsAccess(municipalityId)
      if (finalAccess !== 'enabled' || !projection) {
        return removeProjection(municipalityId, recordId, finalAccess)
      }

      await ensureLiveIndex()
      await input.client.addOrUpdateDocuments(
        investmentProjectsFeatureDefinition.key,
        [projection],
        investmentProjectsSearchIndexDefinition.version,
      )
      return {
        access: 'enabled',
        action: 'upserted',
        municipalityId,
        recordId,
      }
    },
    rebuildInvestmentProjects: async ({ generation }) => {
      const municipalities = await input.dataSource.listMunicipalities()
      const documents: SearchProjectionDocument[] = []
      const projectionClock = now()
      let indexedMunicipalities = 0
      let skippedMunicipalities = 0

      for (const municipality of municipalities) {
        if (municipality.investmentProjectsAccess === 'disabled') {
          skippedMunicipalities += 1
          continue
        }
        const municipalityDocuments = await input.dataSource.readAllProjections(
          municipality,
          projectionClock,
        )
        if (
          (await checkInvestmentProjectsAccess(municipality.id)) !== 'enabled'
        ) {
          skippedMunicipalities += 1
          continue
        }
        documents.push(...municipalityDocuments)
        indexedMunicipalities += 1
      }
      documents.sort((left, right) => left.id.localeCompare(right.id))

      const rebuilt = await input.client.rebuildFeatureIndex({
        definition: investmentProjectsSearchIndexDefinition,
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
