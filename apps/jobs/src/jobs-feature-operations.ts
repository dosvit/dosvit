import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import { jobsFeatureDefinition } from '@dosvit/jobs-feature/definition'
import {
  createDrizzleJobsRepository,
  type JobsSearchSyncResult,
  jobsSearchIndexDefinition,
  loadJobsSearchProjection,
  loadJobsSearchProjections,
  removeJobsSearchProjection,
} from '@dosvit/jobs-feature/server'
import type {
  MeilisearchClient,
  SearchProjectionDocument,
} from '@dosvit/search-meilisearch'

export type JobsFeatureAccess = 'disabled' | 'enabled' | 'missing'

export type JobsSearchMunicipality = {
  readonly id: string
  readonly jobsAccess: Exclude<JobsFeatureAccess, 'missing'>
}

export type JobsSearchDataSource = {
  readonly findMunicipality: (
    municipalityId: string,
  ) => Promise<JobsSearchMunicipality | null>
  readonly listMunicipalities: () => Promise<readonly JobsSearchMunicipality[]>
  readonly readRecordProjection: (
    municipality: JobsSearchMunicipality,
    recordId: string,
    now: Date,
  ) => Promise<SearchProjectionDocument | null>
  readonly readAllProjections: (
    municipality: JobsSearchMunicipality,
    now: Date,
  ) => Promise<readonly SearchProjectionDocument[]>
}

type JobsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type JobsSearchOperationResult = JobsSearchSyncResult & {
  readonly access: JobsFeatureAccess
  readonly municipalityId: string
}

export type JobsSearchRebuildResult = {
  readonly indexedDocuments: number
  readonly indexedMunicipalities: number
  readonly liveIndexUid: string
  readonly skippedMunicipalities: number
}

export type JobsFeatureSearchOperations = {
  readonly checkJobsAccess: (
    municipalityId: string,
  ) => Promise<JobsFeatureAccess>
  readonly syncVacancy: (input: {
    readonly municipalityId: string
    readonly recordId: string
  }) => Promise<JobsSearchOperationResult>
  readonly rebuildJobs: (input: {
    readonly generation: string
  }) => Promise<JobsSearchRebuildResult>
}

const municipalityAccess = (
  municipality: Pick<ReadyMunicipality, 'enabledFeatures'>,
): Exclude<JobsFeatureAccess, 'missing'> =>
  municipality.enabledFeatures.some(
    (feature) => feature.key === jobsFeatureDefinition.key,
  )
    ? 'enabled'
    : 'disabled'

const readOnlyAuditWriter = () => ({
  append: async (): Promise<never> => {
    throw new Error('Search projection reads cannot append audit events.')
  },
})

export const createRuntimeJobsSearchDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): JobsSearchDataSource => {
  const projectMunicipality = (
    municipality: ReadyMunicipality,
  ): JobsSearchMunicipality => ({
    id: municipality.id,
    jobsAccess: municipalityAccess(municipality),
  })

  const resolveReadyMunicipality = async (
    municipality: JobsSearchMunicipality,
  ): Promise<ReadyMunicipality> => {
    const resolved = await runtime.resolveReadyMunicipalityById(municipality.id)
    if (!resolved) {
      throw new Error(
        `Municipality ${municipality.id} is no longer ready for Jobs search projection.`,
      )
    }
    return resolved
  }

  const withRepository = async <Result>(
    municipality: JobsSearchMunicipality,
    operation: (
      repository: ReturnType<typeof createDrizzleJobsRepository>,
    ) => Promise<Result>,
  ): Promise<Result> => {
    const resolved = await resolveReadyMunicipality(municipality)
    const territorialUnits = await runtime.listMunicipalityTerritorialUnits(
      resolved.id,
    )
    return runtime.withTenantDatabase(resolved, (database) =>
      operation(
        createDrizzleJobsRepository(database, {
          municipalityId: resolved.id,
          memberProfiles: [],
          territorialUnits: territorialUnits.map(({ id, label }) => ({
            id,
            label,
          })),
          isPdfSignatureVerified: () => true,
          createAuditWriter: readOnlyAuditWriter,
          // Public projection does not retain this URL. The placeholder lets
          // the read model resolve unrelated competition-result metadata.
          objectDownloadUrl: (objectId) =>
            `https://search-projection.invalid/${objectId}`,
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
        loadJobsSearchProjection(repository, municipality.id, recordId, now),
      ),
    readAllProjections: (municipality, now) =>
      withRepository(municipality, (repository) =>
        loadJobsSearchProjections(repository, municipality.id, now),
      ),
  }
}

export const createJobsFeatureSearchOperations = (input: {
  readonly client: JobsSearchClient
  readonly dataSource: JobsSearchDataSource
  readonly now?: () => Date
}): JobsFeatureSearchOperations => {
  let liveIndexReady: Promise<string> | undefined
  const now = input.now ?? (() => new Date())

  const ensureLiveIndex = async (): Promise<void> => {
    liveIndexReady ??= input.client.ensureFeatureIndex(
      jobsSearchIndexDefinition,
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
    access: JobsFeatureAccess,
  ): Promise<JobsSearchOperationResult> => ({
    ...(await removeJobsSearchProjection({
      client: input.client,
      municipalityId,
      recordId,
    })),
    access,
    municipalityId,
  })

  const checkJobsAccess = async (
    municipalityId: string,
  ): Promise<JobsFeatureAccess> =>
    (await input.dataSource.findMunicipality(municipalityId))?.jobsAccess ??
    'missing'

  return {
    checkJobsAccess,
    syncVacancy: async ({ municipalityId, recordId }) => {
      const municipality =
        await input.dataSource.findMunicipality(municipalityId)
      if (!municipality) {
        return removeProjection(municipalityId, recordId, 'missing')
      }
      if (municipality.jobsAccess === 'disabled') {
        return removeProjection(municipalityId, recordId, 'disabled')
      }

      const projection = await input.dataSource.readRecordProjection(
        municipality,
        recordId,
        now(),
      )
      const finalAccess = await checkJobsAccess(municipalityId)
      if (finalAccess !== 'enabled' || !projection) {
        return removeProjection(municipalityId, recordId, finalAccess)
      }

      await ensureLiveIndex()
      await input.client.addOrUpdateDocuments(
        jobsFeatureDefinition.key,
        [projection],
        jobsSearchIndexDefinition.version,
      )
      return {
        access: 'enabled',
        action: 'upserted',
        municipalityId,
        recordId,
      }
    },
    rebuildJobs: async ({ generation }) => {
      const municipalities = await input.dataSource.listMunicipalities()
      const documents: SearchProjectionDocument[] = []
      const projectionClock = now()
      let indexedMunicipalities = 0
      let skippedMunicipalities = 0

      for (const municipality of municipalities) {
        if (municipality.jobsAccess === 'disabled') {
          skippedMunicipalities += 1
          continue
        }
        const municipalityDocuments = await input.dataSource.readAllProjections(
          municipality,
          projectionClock,
        )
        if ((await checkJobsAccess(municipality.id)) !== 'enabled') {
          skippedMunicipalities += 1
          continue
        }
        documents.push(...municipalityDocuments)
        indexedMunicipalities += 1
      }
      documents.sort((left, right) => left.id.localeCompare(right.id))

      const rebuilt = await input.client.rebuildFeatureIndex({
        definition: jobsSearchIndexDefinition,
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
