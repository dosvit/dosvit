import { appealsFeatureDefinition } from '@dosvit/appeals/definition'
import {
  type AppealsSearchSyncResult,
  appealsSearchIndexDefinition,
  createDrizzleAppealsRepository,
  loadAppealsSearchProjection,
  loadAppealsSearchProjections,
  removeAppealsSearchProjection,
} from '@dosvit/appeals/server'
import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import type {
  MeilisearchClient,
  SearchProjectionDocument,
} from '@dosvit/search-meilisearch'

export type AppealsFeatureAccess = 'disabled' | 'enabled' | 'missing'

export type AppealsSearchMunicipality = {
  readonly id: string
  readonly appealsAccess: Exclude<AppealsFeatureAccess, 'missing'>
}

export type AppealsSearchDataSource = {
  readonly findMunicipality: (
    municipalityId: string,
  ) => Promise<AppealsSearchMunicipality | null>
  readonly listMunicipalities: () => Promise<
    readonly AppealsSearchMunicipality[]
  >
  readonly readRecordProjection: (
    municipality: AppealsSearchMunicipality,
    recordId: string,
  ) => Promise<SearchProjectionDocument | null>
  readonly readAllProjections: (
    municipality: AppealsSearchMunicipality,
  ) => Promise<readonly SearchProjectionDocument[]>
}

type AppealsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type AppealsSearchOperationResult = AppealsSearchSyncResult & {
  readonly access: AppealsFeatureAccess
  readonly municipalityId: string
}

export type AppealsSearchRebuildResult = {
  readonly indexedDocuments: number
  readonly indexedMunicipalities: number
  readonly liveIndexUid: string
  readonly skippedMunicipalities: number
}

export type AppealsSearchOperations = {
  readonly checkAppealsAccess: (
    municipalityId: string,
  ) => Promise<AppealsFeatureAccess>
  readonly syncAppeal: (input: {
    readonly municipalityId: string
    readonly recordId: string
  }) => Promise<AppealsSearchOperationResult>
  readonly rebuildAppeals: (input: {
    readonly generation: string
  }) => Promise<AppealsSearchRebuildResult>
}

const municipalityAccess = (
  municipality: Pick<ReadyMunicipality, 'enabledFeatures'>,
): Exclude<AppealsFeatureAccess, 'missing'> =>
  municipality.enabledFeatures.some(
    (feature) => feature.key === appealsFeatureDefinition.key,
  )
    ? 'enabled'
    : 'disabled'

const readOnlyAuditWriter = () => ({
  append: async (): Promise<never> => {
    throw new Error('Search projection reads cannot append audit events.')
  },
})

export const createRuntimeAppealsSearchDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): AppealsSearchDataSource => {
  const projectMunicipality = (
    municipality: ReadyMunicipality,
  ): AppealsSearchMunicipality => ({
    id: municipality.id,
    appealsAccess: municipalityAccess(municipality),
  })

  const resolveReadyMunicipality = async (
    municipality: AppealsSearchMunicipality,
  ): Promise<ReadyMunicipality> => {
    const resolved = await runtime.resolveReadyMunicipalityById(municipality.id)
    if (!resolved) {
      throw new Error(
        `Municipality ${municipality.id} is no longer ready for Appeals search projection.`,
      )
    }
    return resolved
  }

  const repository = <Schema extends Record<string, unknown>>(
    database: import('drizzle-orm/node-postgres').NodePgDatabase<Schema>,
    municipalityId: string,
  ) =>
    createDrizzleAppealsRepository(database, {
      municipalityId,
      memberProfiles: [],
      hotline: null,
      createAuditWriter: readOnlyAuditWriter,
      objectDownloadUrl: () => {
        throw new Error('Search projection reads cannot sign object URLs.')
      },
    })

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
      return runtime.withTenantDatabase(resolved, (database) =>
        loadAppealsSearchProjection(
          repository(database, municipality.id),
          municipality.id,
          recordId,
        ),
      )
    },
    readAllProjections: async (municipality) => {
      const resolved = await resolveReadyMunicipality(municipality)
      return runtime.withTenantDatabase(resolved, (database) =>
        loadAppealsSearchProjections(
          repository(database, municipality.id),
          municipality.id,
        ),
      )
    },
  }
}

export const createAppealsSearchOperations = (input: {
  readonly client: AppealsSearchClient
  readonly dataSource: AppealsSearchDataSource
}): AppealsSearchOperations => {
  let liveIndexReady: Promise<string> | undefined

  const ensureLiveIndex = async (): Promise<void> => {
    liveIndexReady ??= input.client.ensureFeatureIndex(
      appealsSearchIndexDefinition,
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
    access: AppealsFeatureAccess,
  ): Promise<AppealsSearchOperationResult> => ({
    ...(await removeAppealsSearchProjection({
      client: input.client,
      municipalityId,
      recordId,
    })),
    access,
    municipalityId,
  })

  const checkAppealsAccess = async (
    municipalityId: string,
  ): Promise<AppealsFeatureAccess> =>
    (await input.dataSource.findMunicipality(municipalityId))?.appealsAccess ??
    'missing'

  return {
    checkAppealsAccess,
    syncAppeal: async ({ municipalityId, recordId }) => {
      const municipality =
        await input.dataSource.findMunicipality(municipalityId)
      if (!municipality) {
        return removeProjection(municipalityId, recordId, 'missing')
      }
      if (municipality.appealsAccess === 'disabled') {
        return removeProjection(municipalityId, recordId, 'disabled')
      }

      const projection = await input.dataSource.readRecordProjection(
        municipality,
        recordId,
      )
      const finalAccess = await checkAppealsAccess(municipalityId)
      if (finalAccess !== 'enabled' || !projection) {
        return removeProjection(municipalityId, recordId, finalAccess)
      }

      await ensureLiveIndex()
      await input.client.addOrUpdateDocuments(
        appealsFeatureDefinition.key,
        [projection],
        appealsSearchIndexDefinition.version,
      )
      return {
        access: 'enabled',
        action: 'upserted',
        municipalityId,
        recordId,
      }
    },
    rebuildAppeals: async ({ generation }) => {
      const municipalities = await input.dataSource.listMunicipalities()
      const documents: SearchProjectionDocument[] = []
      let indexedMunicipalities = 0
      let skippedMunicipalities = 0

      for (const municipality of municipalities) {
        if (municipality.appealsAccess === 'disabled') {
          skippedMunicipalities += 1
          continue
        }
        const municipalityDocuments =
          await input.dataSource.readAllProjections(municipality)
        if ((await checkAppealsAccess(municipality.id)) !== 'enabled') {
          skippedMunicipalities += 1
          continue
        }
        documents.push(...municipalityDocuments)
        indexedMunicipalities += 1
      }
      documents.sort((left, right) => left.id.localeCompare(right.id))

      const rebuilt = await input.client.rebuildFeatureIndex({
        definition: appealsSearchIndexDefinition,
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
