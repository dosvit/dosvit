import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import { petitionsFeatureDefinition } from '@dosvit/petitions/definition'
import {
  createDrizzlePetitionsRepository,
  loadPetitionsSearchProjection,
  loadPetitionsSearchProjections,
  type PetitionsSearchSyncResult,
  petitionsSearchIndexDefinition,
  removePetitionsSearchProjection,
} from '@dosvit/petitions/server'
import type {
  MeilisearchClient,
  SearchProjectionDocument,
} from '@dosvit/search-meilisearch'

export type PetitionsFeatureAccess = 'disabled' | 'enabled' | 'missing'

export type PetitionsSearchMunicipality = {
  readonly id: string
  readonly petitionsAccess: Exclude<PetitionsFeatureAccess, 'missing'>
}

export type PetitionsSearchDataSource = {
  readonly findMunicipality: (
    municipalityId: string,
  ) => Promise<PetitionsSearchMunicipality | null>
  readonly listMunicipalities: () => Promise<
    readonly PetitionsSearchMunicipality[]
  >
  readonly readRecordProjection: (
    municipality: PetitionsSearchMunicipality,
    recordId: string,
    now: Date,
  ) => Promise<SearchProjectionDocument | null>
  readonly readAllProjections: (
    municipality: PetitionsSearchMunicipality,
    now: Date,
  ) => Promise<readonly SearchProjectionDocument[]>
}

type PetitionsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type PetitionsSearchOperationResult = PetitionsSearchSyncResult & {
  readonly access: PetitionsFeatureAccess
  readonly municipalityId: string
}

export type PetitionsSearchRebuildResult = {
  readonly indexedDocuments: number
  readonly indexedMunicipalities: number
  readonly liveIndexUid: string
  readonly skippedMunicipalities: number
}

export type PetitionsSearchOperations = {
  readonly checkPetitionsAccess: (
    municipalityId: string,
  ) => Promise<PetitionsFeatureAccess>
  readonly syncPetition: (input: {
    readonly municipalityId: string
    readonly recordId: string
  }) => Promise<PetitionsSearchOperationResult>
  readonly rebuildPetitions: (input: {
    readonly generation: string
  }) => Promise<PetitionsSearchRebuildResult>
}

const municipalityAccess = (
  municipality: Pick<ReadyMunicipality, 'enabledFeatures'>,
): Exclude<PetitionsFeatureAccess, 'missing'> =>
  municipality.enabledFeatures.some(
    (feature) => feature.key === petitionsFeatureDefinition.key,
  )
    ? 'enabled'
    : 'disabled'

const readOnlyAuditWriter = () => ({
  append: async (): Promise<never> => {
    throw new Error('Search projection reads cannot append audit events.')
  },
})

export const createRuntimePetitionsSearchDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): PetitionsSearchDataSource => {
  const projectMunicipality = (
    municipality: ReadyMunicipality,
  ): PetitionsSearchMunicipality => ({
    id: municipality.id,
    petitionsAccess: municipalityAccess(municipality),
  })

  const resolveReadyMunicipality = async (
    municipality: PetitionsSearchMunicipality,
  ): Promise<ReadyMunicipality> => {
    const resolved = await runtime.resolveReadyMunicipalityById(municipality.id)
    if (!resolved) {
      throw new Error(
        `Municipality ${municipality.id} is no longer ready for Petitions search projection.`,
      )
    }
    return resolved
  }

  const repository = <Schema extends Record<string, unknown>>(
    database: import('drizzle-orm/node-postgres').NodePgDatabase<Schema>,
    municipalityId: string,
  ) =>
    createDrizzlePetitionsRepository(database, {
      municipalityId,
      memberProfiles: [],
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
    readRecordProjection: async (municipality, recordId, now) => {
      const resolved = await resolveReadyMunicipality(municipality)
      return runtime.withTenantDatabase(resolved, (database) =>
        loadPetitionsSearchProjection(
          repository(database, municipality.id),
          municipality.id,
          recordId,
          now,
        ),
      )
    },
    readAllProjections: async (municipality, now) => {
      const resolved = await resolveReadyMunicipality(municipality)
      return runtime.withTenantDatabase(resolved, (database) =>
        loadPetitionsSearchProjections(
          repository(database, municipality.id),
          municipality.id,
          now,
        ),
      )
    },
  }
}

export const createPetitionsSearchOperations = (input: {
  readonly client: PetitionsSearchClient
  readonly dataSource: PetitionsSearchDataSource
  readonly now?: () => Date
}): PetitionsSearchOperations => {
  let liveIndexReady: Promise<string> | undefined
  const now = input.now ?? (() => new Date())

  const ensureLiveIndex = async (): Promise<void> => {
    liveIndexReady ??= input.client.ensureFeatureIndex(
      petitionsSearchIndexDefinition,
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
    access: PetitionsFeatureAccess,
  ): Promise<PetitionsSearchOperationResult> => ({
    ...(await removePetitionsSearchProjection({
      client: input.client,
      municipalityId,
      recordId,
    })),
    access,
    municipalityId,
  })

  const checkPetitionsAccess = async (
    municipalityId: string,
  ): Promise<PetitionsFeatureAccess> =>
    (await input.dataSource.findMunicipality(municipalityId))
      ?.petitionsAccess ?? 'missing'

  return {
    checkPetitionsAccess,
    syncPetition: async ({ municipalityId, recordId }) => {
      const municipality =
        await input.dataSource.findMunicipality(municipalityId)
      if (!municipality) {
        return removeProjection(municipalityId, recordId, 'missing')
      }
      if (municipality.petitionsAccess === 'disabled') {
        return removeProjection(municipalityId, recordId, 'disabled')
      }

      const projection = await input.dataSource.readRecordProjection(
        municipality,
        recordId,
        now(),
      )
      const finalAccess = await checkPetitionsAccess(municipalityId)
      if (finalAccess !== 'enabled' || !projection) {
        return removeProjection(municipalityId, recordId, finalAccess)
      }

      await ensureLiveIndex()
      await input.client.addOrUpdateDocuments(
        petitionsFeatureDefinition.key,
        [projection],
        petitionsSearchIndexDefinition.version,
      )
      return {
        access: 'enabled',
        action: 'upserted',
        municipalityId,
        recordId,
      }
    },
    rebuildPetitions: async ({ generation }) => {
      const municipalities = await input.dataSource.listMunicipalities()
      const documents: SearchProjectionDocument[] = []
      const projectionClock = now()
      let indexedMunicipalities = 0
      let skippedMunicipalities = 0

      for (const municipality of municipalities) {
        if (municipality.petitionsAccess === 'disabled') {
          skippedMunicipalities += 1
          continue
        }
        const municipalityDocuments = await input.dataSource.readAllProjections(
          municipality,
          projectionClock,
        )
        if ((await checkPetitionsAccess(municipality.id)) !== 'enabled') {
          skippedMunicipalities += 1
          continue
        }
        documents.push(...municipalityDocuments)
        indexedMunicipalities += 1
      }
      documents.sort((left, right) => left.id.localeCompare(right.id))

      const rebuilt = await input.client.rebuildFeatureIndex({
        definition: petitionsSearchIndexDefinition,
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
