import { calendarFeatureDefinition } from '@dosvit/calendar/definition'
import {
  type CalendarSearchSyncResult,
  calendarSearchIndexDefinition,
  createCalendarSearchProjection,
  createDrizzleCalendarRepository,
  loadCalendarSearchProjections,
  removeCalendarSearchProjection,
} from '@dosvit/calendar/server'
import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import type {
  MeilisearchClient,
  SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import type { ImagorConfig } from '@dosvit/storage/config'

import { createSearchImageUrlResolver } from './search-image-url'

export type CalendarFeatureAccess = 'disabled' | 'enabled' | 'missing'

export type CalendarSearchMunicipality = {
  readonly id: string
  readonly calendarAccess: Exclude<CalendarFeatureAccess, 'missing'>
}

export type CalendarSearchDataSource = {
  readonly findMunicipality: (
    municipalityId: string,
  ) => Promise<CalendarSearchMunicipality | null>
  readonly listMunicipalities: () => Promise<
    readonly CalendarSearchMunicipality[]
  >
  readonly readRecordProjection: (
    municipality: CalendarSearchMunicipality,
    recordId: string,
  ) => Promise<SearchProjectionDocument | null>
  readonly readAllProjections: (
    municipality: CalendarSearchMunicipality,
  ) => Promise<readonly SearchProjectionDocument[]>
}

type CalendarSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type CalendarSearchOperationResult = CalendarSearchSyncResult & {
  readonly access: CalendarFeatureAccess
  readonly municipalityId: string
}

export type CalendarSearchRebuildResult = {
  readonly indexedDocuments: number
  readonly indexedMunicipalities: number
  readonly liveIndexUid: string
  readonly skippedMunicipalities: number
}

export type CalendarSearchOperations = {
  readonly checkCalendarAccess: (
    municipalityId: string,
  ) => Promise<CalendarFeatureAccess>
  readonly syncCalendarEvent: (input: {
    readonly municipalityId: string
    readonly recordId: string
  }) => Promise<CalendarSearchOperationResult>
  readonly rebuildCalendar: (input: {
    readonly generation: string
  }) => Promise<CalendarSearchRebuildResult>
}

const municipalityAccess = (
  municipality: Pick<ReadyMunicipality, 'enabledFeatures'>,
): Exclude<CalendarFeatureAccess, 'missing'> =>
  municipality.enabledFeatures.some(
    (feature) => feature.key === calendarFeatureDefinition.key,
  )
    ? 'enabled'
    : 'disabled'

const readOnlyAuditWriter = () => ({
  append: async (): Promise<never> => {
    throw new Error('Search projection reads cannot append audit events.')
  },
})

export const createRuntimeCalendarSearchDataSource = (
  runtime: MunicipalityDatabaseRuntime,
  imagorConfig: ImagorConfig,
): CalendarSearchDataSource => {
  const projectMunicipality = (
    municipality: ReadyMunicipality,
  ): CalendarSearchMunicipality => ({
    id: municipality.id,
    calendarAccess: municipalityAccess(municipality),
  })

  const resolveReadyMunicipality = async (
    municipality: CalendarSearchMunicipality,
  ): Promise<ReadyMunicipality> => {
    const resolved = await runtime.resolveReadyMunicipalityById(municipality.id)
    if (!resolved) {
      throw new Error(
        `Municipality ${municipality.id} is no longer ready for Calendar search projection.`,
      )
    }
    return resolved
  }

  const withRepository = async <Result>(
    municipality: CalendarSearchMunicipality,
    operation: (
      repository: ReturnType<typeof createDrizzleCalendarRepository>,
    ) => Promise<Result>,
  ): Promise<Result> => {
    const resolved = await resolveReadyMunicipality(municipality)
    const territorialUnits = await runtime.listMunicipalityTerritorialUnits(
      municipality.id,
    )
    return runtime.withTenantDatabase(resolved, (database) =>
      operation(
        createDrizzleCalendarRepository(database, {
          municipalityId: municipality.id,
          territorialUnits: territorialUnits.map(({ id, label }) => ({
            id,
            label,
          })),
          objectDownloadUrl: () => null,
          objectImageUrl: createSearchImageUrlResolver(
            imagorConfig,
            municipality.id,
          ),
          createAuditWriter: readOnlyAuditWriter,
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
    readRecordProjection: (municipality, recordId) =>
      withRepository(municipality, async (repository) => {
        const event = await repository.findAdmin(recordId)
        return event
          ? createCalendarSearchProjection(municipality.id, event)
          : null
      }),
    readAllProjections: (municipality) =>
      withRepository(municipality, (repository) =>
        loadCalendarSearchProjections(repository, municipality.id),
      ),
  }
}

export const createCalendarSearchOperations = (input: {
  readonly client: CalendarSearchClient
  readonly dataSource: CalendarSearchDataSource
}): CalendarSearchOperations => {
  let liveIndexReady: Promise<string> | undefined

  const ensureLiveIndex = async (): Promise<void> => {
    liveIndexReady ??= input.client.ensureFeatureIndex(
      calendarSearchIndexDefinition,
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
    access: CalendarFeatureAccess,
  ): Promise<CalendarSearchOperationResult> => ({
    ...(await removeCalendarSearchProjection({
      client: input.client,
      municipalityId,
      recordId,
    })),
    access,
    municipalityId,
  })

  const checkCalendarAccess = async (
    municipalityId: string,
  ): Promise<CalendarFeatureAccess> =>
    (await input.dataSource.findMunicipality(municipalityId))?.calendarAccess ??
    'missing'

  return {
    checkCalendarAccess,
    syncCalendarEvent: async ({ municipalityId, recordId }) => {
      const municipality =
        await input.dataSource.findMunicipality(municipalityId)
      if (!municipality) {
        return removeProjection(municipalityId, recordId, 'missing')
      }
      if (municipality.calendarAccess === 'disabled') {
        return removeProjection(municipalityId, recordId, 'disabled')
      }

      const projection = await input.dataSource.readRecordProjection(
        municipality,
        recordId,
      )
      const finalAccess = await checkCalendarAccess(municipalityId)
      if (finalAccess !== 'enabled' || !projection) {
        return removeProjection(municipalityId, recordId, finalAccess)
      }

      await ensureLiveIndex()
      await input.client.addOrUpdateDocuments(
        calendarFeatureDefinition.key,
        [projection],
        calendarSearchIndexDefinition.version,
      )
      return {
        access: 'enabled',
        action: 'upserted',
        municipalityId,
        recordId,
      }
    },
    rebuildCalendar: async ({ generation }) => {
      const municipalities = await input.dataSource.listMunicipalities()
      const documents: SearchProjectionDocument[] = []
      let indexedMunicipalities = 0
      let skippedMunicipalities = 0

      for (const municipality of municipalities) {
        if (municipality.calendarAccess === 'disabled') {
          skippedMunicipalities += 1
          continue
        }
        const municipalityDocuments =
          await input.dataSource.readAllProjections(municipality)
        if ((await checkCalendarAccess(municipality.id)) !== 'enabled') {
          skippedMunicipalities += 1
          continue
        }
        documents.push(...municipalityDocuments)
        indexedMunicipalities += 1
      }
      documents.sort((left, right) => left.id.localeCompare(right.id))

      const rebuilt = await input.client.rebuildFeatureIndex({
        definition: calendarSearchIndexDefinition,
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
