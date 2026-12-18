import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import type {
  MeilisearchClient,
  SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import { surveyFeatureDefinition } from '@dosvit/survey/definition'
import {
  createDrizzleSurveyRepository,
  loadSurveySearchProjection,
  loadSurveySearchProjections,
  removeSurveySearchProjection,
  type SurveySearchSyncResult,
  surveySearchIndexDefinition,
} from '@dosvit/survey/server'

export type SurveyFeatureAccess = 'disabled' | 'enabled' | 'missing'

export type SurveySearchMunicipality = {
  readonly id: string
  readonly surveyAccess: Exclude<SurveyFeatureAccess, 'missing'>
}

export type SurveySearchDataSource = {
  readonly findMunicipality: (
    municipalityId: string,
  ) => Promise<SurveySearchMunicipality | null>
  readonly listMunicipalities: () => Promise<
    readonly SurveySearchMunicipality[]
  >
  readonly readRecordProjection: (
    municipality: SurveySearchMunicipality,
    recordId: string,
    now: Date,
  ) => Promise<SearchProjectionDocument | null>
  readonly readAllProjections: (
    municipality: SurveySearchMunicipality,
    now: Date,
  ) => Promise<readonly SearchProjectionDocument[]>
}

type SurveySearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type SurveySearchOperationResult = SurveySearchSyncResult & {
  readonly access: SurveyFeatureAccess
  readonly municipalityId: string
}

export type SurveySearchRebuildResult = {
  readonly indexedDocuments: number
  readonly indexedMunicipalities: number
  readonly liveIndexUid: string
  readonly skippedMunicipalities: number
}

export type SurveySearchOperations = {
  readonly checkSurveyAccess: (
    municipalityId: string,
  ) => Promise<SurveyFeatureAccess>
  readonly syncSurvey: (input: {
    readonly municipalityId: string
    readonly recordId: string
  }) => Promise<SurveySearchOperationResult>
  readonly rebuildSurvey: (input: {
    readonly generation: string
  }) => Promise<SurveySearchRebuildResult>
}

const municipalityAccess = (
  municipality: Pick<ReadyMunicipality, 'enabledFeatures'>,
): Exclude<SurveyFeatureAccess, 'missing'> =>
  municipality.enabledFeatures.some(
    (feature) => feature.key === surveyFeatureDefinition.key,
  )
    ? 'enabled'
    : 'disabled'

const readOnlyAuditWriter = () => ({
  append: async (): Promise<never> => {
    throw new Error('Search projection reads cannot append audit events.')
  },
})

export const createRuntimeSurveySearchDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): SurveySearchDataSource => {
  const projectMunicipality = (
    municipality: ReadyMunicipality,
  ): SurveySearchMunicipality => ({
    id: municipality.id,
    surveyAccess: municipalityAccess(municipality),
  })

  const resolveReadyMunicipality = async (
    municipality: SurveySearchMunicipality,
  ): Promise<ReadyMunicipality> => {
    const resolved = await runtime.resolveReadyMunicipalityById(municipality.id)
    if (!resolved) {
      throw new Error(
        `Municipality ${municipality.id} is no longer ready for Survey search projection.`,
      )
    }
    return resolved
  }

  const repository = <Schema extends Record<string, unknown>>(
    database: import('drizzle-orm/node-postgres').NodePgDatabase<Schema>,
    municipalityId: string,
  ) =>
    createDrizzleSurveyRepository(database, {
      municipalityId,
      createAuditWriter: readOnlyAuditWriter,
      // Public search never retains attachment URLs. The placeholder only
      // lets the public Survey read model resolve unrelated attachment data.
      objectDownloadUrl: (objectId) =>
        `https://search-projection.invalid/${objectId}`,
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
        loadSurveySearchProjection(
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
        loadSurveySearchProjections(
          repository(database, municipality.id),
          municipality.id,
          now,
        ),
      )
    },
  }
}

export const createSurveySearchOperations = (input: {
  readonly client: SurveySearchClient
  readonly dataSource: SurveySearchDataSource
  readonly now?: () => Date
}): SurveySearchOperations => {
  let liveIndexReady: Promise<string> | undefined
  const now = input.now ?? (() => new Date())

  const ensureLiveIndex = async (): Promise<void> => {
    liveIndexReady ??= input.client.ensureFeatureIndex(
      surveySearchIndexDefinition,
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
    access: SurveyFeatureAccess,
  ): Promise<SurveySearchOperationResult> => ({
    ...(await removeSurveySearchProjection({
      client: input.client,
      municipalityId,
      recordId,
    })),
    access,
    municipalityId,
  })

  const checkSurveyAccess = async (
    municipalityId: string,
  ): Promise<SurveyFeatureAccess> =>
    (await input.dataSource.findMunicipality(municipalityId))?.surveyAccess ??
    'missing'

  return {
    checkSurveyAccess,
    syncSurvey: async ({ municipalityId, recordId }) => {
      const municipality =
        await input.dataSource.findMunicipality(municipalityId)
      if (!municipality) {
        return removeProjection(municipalityId, recordId, 'missing')
      }
      if (municipality.surveyAccess === 'disabled') {
        return removeProjection(municipalityId, recordId, 'disabled')
      }

      const projection = await input.dataSource.readRecordProjection(
        municipality,
        recordId,
        now(),
      )
      const finalAccess = await checkSurveyAccess(municipalityId)
      if (finalAccess !== 'enabled' || !projection) {
        return removeProjection(municipalityId, recordId, finalAccess)
      }

      await ensureLiveIndex()
      await input.client.addOrUpdateDocuments(
        surveyFeatureDefinition.key,
        [projection],
        surveySearchIndexDefinition.version,
      )
      return {
        access: 'enabled',
        action: 'upserted',
        municipalityId,
        recordId,
      }
    },
    rebuildSurvey: async ({ generation }) => {
      const municipalities = await input.dataSource.listMunicipalities()
      const documents: SearchProjectionDocument[] = []
      const projectionClock = now()
      let indexedMunicipalities = 0
      let skippedMunicipalities = 0

      for (const municipality of municipalities) {
        if (municipality.surveyAccess === 'disabled') {
          skippedMunicipalities += 1
          continue
        }
        const municipalityDocuments = await input.dataSource.readAllProjections(
          municipality,
          projectionClock,
        )
        if ((await checkSurveyAccess(municipality.id)) !== 'enabled') {
          skippedMunicipalities += 1
          continue
        }
        documents.push(...municipalityDocuments)
        indexedMunicipalities += 1
      }
      documents.sort((left, right) => left.id.localeCompare(right.id))

      const rebuilt = await input.client.rebuildFeatureIndex({
        definition: surveySearchIndexDefinition,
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
