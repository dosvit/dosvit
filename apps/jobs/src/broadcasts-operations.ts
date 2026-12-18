import { broadcastsFeatureDefinition } from '@dosvit/broadcasts/definition'
import {
  type BroadcastsSearchSyncResult,
  broadcastsSearchIndexDefinition,
  createDrizzleBroadcastsRepository,
  loadBroadcastsSearchProjection,
  loadBroadcastsSearchProjections,
  removeBroadcastsSearchProjection,
} from '@dosvit/broadcasts/server'
import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import type {
  MeilisearchClient,
  SearchProjectionDocument,
} from '@dosvit/search-meilisearch'

export type BroadcastsFeatureAccess = 'disabled' | 'enabled' | 'missing'

export type BroadcastsSearchMunicipality = {
  readonly id: string
  readonly broadcastsAccess: Exclude<BroadcastsFeatureAccess, 'missing'>
}

export type BroadcastsSearchDataSource = {
  readonly findMunicipality: (
    municipalityId: string,
  ) => Promise<BroadcastsSearchMunicipality | null>
  readonly listMunicipalities: () => Promise<
    readonly BroadcastsSearchMunicipality[]
  >
  readonly readRecordProjection: (
    municipality: BroadcastsSearchMunicipality,
    recordId: string,
  ) => Promise<SearchProjectionDocument | null>
  readonly readAllProjections: (
    municipality: BroadcastsSearchMunicipality,
  ) => Promise<readonly SearchProjectionDocument[]>
}

type BroadcastsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type BroadcastsSearchOperationResult = BroadcastsSearchSyncResult & {
  readonly access: BroadcastsFeatureAccess
  readonly municipalityId: string
}

export type BroadcastsSearchRebuildResult = {
  readonly indexedDocuments: number
  readonly indexedMunicipalities: number
  readonly liveIndexUid: string
  readonly skippedMunicipalities: number
}

export type BroadcastsSearchOperations = {
  readonly checkBroadcastsAccess: (
    municipalityId: string,
  ) => Promise<BroadcastsFeatureAccess>
  readonly syncBroadcast: (input: {
    readonly municipalityId: string
    readonly recordId: string
  }) => Promise<BroadcastsSearchOperationResult>
  readonly rebuildBroadcasts: (input: {
    readonly generation: string
  }) => Promise<BroadcastsSearchRebuildResult>
}

const municipalityAccess = (
  municipality: Pick<ReadyMunicipality, 'enabledFeatures'>,
): Exclude<BroadcastsFeatureAccess, 'missing'> =>
  municipality.enabledFeatures.some(
    (feature) => feature.key === broadcastsFeatureDefinition.key,
  )
    ? 'enabled'
    : 'disabled'

const readOnlyAuditWriter = () => ({
  append: async (): Promise<never> => {
    throw new Error('Search projection reads cannot append audit events.')
  },
})

export const createRuntimeBroadcastsSearchDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): BroadcastsSearchDataSource => {
  const projectMunicipality = (
    municipality: ReadyMunicipality,
  ): BroadcastsSearchMunicipality => ({
    id: municipality.id,
    broadcastsAccess: municipalityAccess(municipality),
  })

  const resolveReadyMunicipality = async (
    municipality: BroadcastsSearchMunicipality,
  ): Promise<ReadyMunicipality> => {
    const resolved = await runtime.resolveReadyMunicipalityById(municipality.id)
    if (!resolved) {
      throw new Error(
        `Municipality ${municipality.id} is no longer ready for Broadcasts search projection.`,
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
      return runtime.withTenantDatabase(resolved, (database) =>
        loadBroadcastsSearchProjection(
          createDrizzleBroadcastsRepository(database, readOnlyAuditWriter, {
            municipalityId: municipality.id,
          }),
          municipality.id,
          recordId,
        ),
      )
    },
    readAllProjections: async (municipality) => {
      const resolved = await resolveReadyMunicipality(municipality)
      return runtime.withTenantDatabase(resolved, (database) =>
        loadBroadcastsSearchProjections(
          createDrizzleBroadcastsRepository(database, readOnlyAuditWriter, {
            municipalityId: municipality.id,
          }),
          municipality.id,
        ),
      )
    },
  }
}

export const createBroadcastsSearchOperations = (input: {
  readonly client: BroadcastsSearchClient
  readonly dataSource: BroadcastsSearchDataSource
}): BroadcastsSearchOperations => {
  let liveIndexReady: Promise<string> | undefined

  const ensureLiveIndex = async (): Promise<void> => {
    liveIndexReady ??= input.client.ensureFeatureIndex(
      broadcastsSearchIndexDefinition,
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
    access: BroadcastsFeatureAccess,
  ): Promise<BroadcastsSearchOperationResult> => ({
    ...(await removeBroadcastsSearchProjection({
      client: input.client,
      municipalityId,
      recordId,
    })),
    access,
    municipalityId,
  })

  const checkBroadcastsAccess = async (
    municipalityId: string,
  ): Promise<BroadcastsFeatureAccess> =>
    (await input.dataSource.findMunicipality(municipalityId))
      ?.broadcastsAccess ?? 'missing'

  return {
    checkBroadcastsAccess,
    syncBroadcast: async ({ municipalityId, recordId }) => {
      const municipality =
        await input.dataSource.findMunicipality(municipalityId)
      if (!municipality) {
        return removeProjection(municipalityId, recordId, 'missing')
      }
      if (municipality.broadcastsAccess === 'disabled') {
        return removeProjection(municipalityId, recordId, 'disabled')
      }

      const projection = await input.dataSource.readRecordProjection(
        municipality,
        recordId,
      )
      const finalAccess = await checkBroadcastsAccess(municipalityId)
      if (finalAccess !== 'enabled' || !projection) {
        return removeProjection(municipalityId, recordId, finalAccess)
      }

      await ensureLiveIndex()
      await input.client.addOrUpdateDocuments(
        broadcastsFeatureDefinition.key,
        [projection],
        broadcastsSearchIndexDefinition.version,
      )
      return {
        access: 'enabled',
        action: 'upserted',
        municipalityId,
        recordId,
      }
    },
    rebuildBroadcasts: async ({ generation }) => {
      const municipalities = await input.dataSource.listMunicipalities()
      const documents: SearchProjectionDocument[] = []
      let indexedMunicipalities = 0
      let skippedMunicipalities = 0

      for (const municipality of municipalities) {
        if (municipality.broadcastsAccess === 'disabled') {
          skippedMunicipalities += 1
          continue
        }
        const municipalityDocuments =
          await input.dataSource.readAllProjections(municipality)
        if ((await checkBroadcastsAccess(municipality.id)) !== 'enabled') {
          skippedMunicipalities += 1
          continue
        }
        documents.push(...municipalityDocuments)
        indexedMunicipalities += 1
      }
      documents.sort((left, right) => left.id.localeCompare(right.id))

      const rebuilt = await input.client.rebuildFeatureIndex({
        definition: broadcastsSearchIndexDefinition,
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
