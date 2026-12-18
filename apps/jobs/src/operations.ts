import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import type {
  MeilisearchClient,
  SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import { staticPagesFeatureDefinition } from '@dosvit/static-pages/definition'
import {
  createDrizzleStaticPagesRepository,
  createStaticPageSearchProjection,
  loadStaticPageSearchProjections,
  removeStaticPageSearchProjection,
  type StaticPageSearchSyncResult,
  staticPagesSearchIndexDefinition,
} from '@dosvit/static-pages/server'

export type StaticPagesFeatureAccess = 'disabled' | 'enabled' | 'missing'

export type StaticPagesSearchMunicipality = {
  readonly id: string
  readonly staticPagesAccess: Exclude<StaticPagesFeatureAccess, 'missing'>
}

export type StaticPagesSearchDataSource = {
  readonly findMunicipality: (
    municipalityId: string,
  ) => Promise<StaticPagesSearchMunicipality | null>
  readonly listMunicipalities: () => Promise<
    readonly StaticPagesSearchMunicipality[]
  >
  readonly readRecordProjection: (
    municipality: StaticPagesSearchMunicipality,
    recordId: string,
  ) => Promise<SearchProjectionDocument | null>
  readonly readAllProjections: (
    municipality: StaticPagesSearchMunicipality,
  ) => Promise<readonly SearchProjectionDocument[]>
}

type StaticPagesSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type StaticPageSearchOperationResult = StaticPageSearchSyncResult & {
  readonly access: StaticPagesFeatureAccess
  readonly municipalityId: string
}

export type StaticPagesSearchRebuildResult = {
  readonly indexedDocuments: number
  readonly indexedMunicipalities: number
  readonly liveIndexUid: string
  readonly skippedMunicipalities: number
}

export type StaticPagesSearchOperations = {
  readonly checkStaticPagesAccess: (
    municipalityId: string,
  ) => Promise<StaticPagesFeatureAccess>
  readonly syncStaticPage: (input: {
    readonly municipalityId: string
    readonly recordId: string
  }) => Promise<StaticPageSearchOperationResult>
  readonly rebuildStaticPages: (input: {
    readonly generation: string
  }) => Promise<StaticPagesSearchRebuildResult>
}

const municipalityAccess = (
  municipality: Pick<ReadyMunicipality, 'enabledFeatures'>,
): Exclude<StaticPagesFeatureAccess, 'missing'> =>
  municipality.enabledFeatures.some(
    (feature) => feature.key === staticPagesFeatureDefinition.key,
  )
    ? 'enabled'
    : 'disabled'

const readOnlyAuditWriter = () => ({
  append: async (): Promise<never> => {
    throw new Error('Search projection reads cannot append audit events.')
  },
})

export const createRuntimeStaticPagesSearchDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): StaticPagesSearchDataSource => {
  const toSearchMunicipality = (
    municipality: ReadyMunicipality,
  ): StaticPagesSearchMunicipality => ({
    id: municipality.id,
    staticPagesAccess: municipalityAccess(municipality),
  })

  const resolveReadyMunicipality = async (
    municipality: StaticPagesSearchMunicipality,
  ): Promise<ReadyMunicipality> => {
    const resolved = await runtime.resolveReadyMunicipalityById(municipality.id)
    if (!resolved) {
      throw new Error(
        `Municipality ${municipality.id} is no longer ready for search projection.`,
      )
    }
    return resolved
  }

  return {
    findMunicipality: async (municipalityId) => {
      const municipality =
        await runtime.resolveReadyMunicipalityById(municipalityId)
      return municipality ? toSearchMunicipality(municipality) : null
    },
    listMunicipalities: async () =>
      (await runtime.listReadyMunicipalities()).map(toSearchMunicipality),
    readRecordProjection: async (municipality, recordId) => {
      const resolved = await resolveReadyMunicipality(municipality)
      return runtime.withTenantDatabase(resolved, async (database) => {
        const repository = createDrizzleStaticPagesRepository(
          database,
          readOnlyAuditWriter,
        )
        const page = await repository.findAdmin(recordId)
        return page
          ? createStaticPageSearchProjection(municipality.id, page)
          : null
      })
    },
    readAllProjections: async (municipality) => {
      const resolved = await resolveReadyMunicipality(municipality)
      return runtime.withTenantDatabase(resolved, (database) =>
        loadStaticPageSearchProjections(
          createDrizzleStaticPagesRepository(database, readOnlyAuditWriter),
          municipality.id,
        ),
      )
    },
  }
}

export const createStaticPagesSearchOperations = (input: {
  readonly client: StaticPagesSearchClient
  readonly dataSource: StaticPagesSearchDataSource
}): StaticPagesSearchOperations => {
  let liveIndexReady: Promise<string> | undefined

  const ensureLiveIndex = async (): Promise<void> => {
    liveIndexReady ??= input.client.ensureFeatureIndex(
      staticPagesSearchIndexDefinition,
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
    access: StaticPagesFeatureAccess,
  ): Promise<StaticPageSearchOperationResult> => ({
    ...(await removeStaticPageSearchProjection({
      client: input.client,
      municipalityId,
      recordId,
    })),
    access,
    municipalityId,
  })

  const checkStaticPagesAccess = async (
    municipalityId: string,
  ): Promise<StaticPagesFeatureAccess> =>
    (await input.dataSource.findMunicipality(municipalityId))
      ?.staticPagesAccess ?? 'missing'

  return {
    checkStaticPagesAccess,
    syncStaticPage: async ({ municipalityId, recordId }) => {
      const municipality =
        await input.dataSource.findMunicipality(municipalityId)
      if (!municipality) {
        return removeProjection(municipalityId, recordId, 'missing')
      }
      if (municipality.staticPagesAccess === 'disabled') {
        return removeProjection(municipalityId, recordId, 'disabled')
      }

      const projection = await input.dataSource.readRecordProjection(
        municipality,
        recordId,
      )
      const finalAccess = await checkStaticPagesAccess(municipalityId)
      if (finalAccess !== 'enabled' || !projection) {
        return removeProjection(municipalityId, recordId, finalAccess)
      }

      await ensureLiveIndex()
      await input.client.addOrUpdateDocuments(
        staticPagesFeatureDefinition.key,
        [projection],
        staticPagesSearchIndexDefinition.version,
      )
      return {
        access: 'enabled',
        action: 'upserted',
        municipalityId,
        recordId,
      }
    },
    rebuildStaticPages: async ({ generation }) => {
      const municipalities = await input.dataSource.listMunicipalities()
      const documents: SearchProjectionDocument[] = []
      let indexedMunicipalities = 0
      let skippedMunicipalities = 0

      for (const municipality of municipalities) {
        if (municipality.staticPagesAccess === 'disabled') {
          skippedMunicipalities += 1
          continue
        }
        const municipalityDocuments =
          await input.dataSource.readAllProjections(municipality)
        if ((await checkStaticPagesAccess(municipality.id)) !== 'enabled') {
          skippedMunicipalities += 1
          continue
        }
        documents.push(...municipalityDocuments)
        indexedMunicipalities += 1
      }
      documents.sort((left, right) => left.id.localeCompare(right.id))

      const rebuilt = await input.client.rebuildFeatureIndex({
        definition: staticPagesSearchIndexDefinition,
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
