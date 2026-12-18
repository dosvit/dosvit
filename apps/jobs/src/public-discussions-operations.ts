import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import { publicDiscussionsFeatureDefinition } from '@dosvit/public-discussions/definition'
import {
  createDrizzlePublicDiscussionsRepository,
  createPublicDiscussionActSearchProjection,
  createPublicDiscussionConsultationSearchProjection,
  loadPublicDiscussionsSearchProjections,
  type PublicDiscussionsRepository,
  type PublicDiscussionsSearchRecordKind,
  type PublicDiscussionsSearchSyncResult,
  publicDiscussionsSearchIndexDefinition,
  removePublicDiscussionsSearchProjection,
} from '@dosvit/public-discussions/server'
import type {
  MeilisearchClient,
  SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import type { ImagorConfig } from '@dosvit/storage/config'

import { createSearchImageUrlResolver } from './search-image-url'

export type PublicDiscussionsFeatureAccess = 'disabled' | 'enabled' | 'missing'

export type PublicDiscussionsSearchMunicipality = {
  readonly id: string
  readonly publicDiscussionsAccess: Exclude<
    PublicDiscussionsFeatureAccess,
    'missing'
  >
}

export type PublicDiscussionsSearchDataSource = {
  readonly findMunicipality: (
    municipalityId: string,
  ) => Promise<PublicDiscussionsSearchMunicipality | null>
  readonly listMunicipalities: () => Promise<
    readonly PublicDiscussionsSearchMunicipality[]
  >
  readonly readRecordProjection: (
    municipality: PublicDiscussionsSearchMunicipality,
    kind: PublicDiscussionsSearchRecordKind,
    recordId: string,
    now: Date,
  ) => Promise<SearchProjectionDocument | null>
  readonly readAllProjections: (
    municipality: PublicDiscussionsSearchMunicipality,
    now: Date,
  ) => Promise<readonly SearchProjectionDocument[]>
}

type PublicDiscussionsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type PublicDiscussionsSearchOperationResult =
  PublicDiscussionsSearchSyncResult & {
    readonly access: PublicDiscussionsFeatureAccess
    readonly municipalityId: string
  }

export type PublicDiscussionsSearchRebuildResult = {
  readonly indexedDocuments: number
  readonly indexedMunicipalities: number
  readonly liveIndexUid: string
  readonly skippedMunicipalities: number
}

export type PublicDiscussionsSearchOperations = {
  readonly checkPublicDiscussionsAccess: (
    municipalityId: string,
  ) => Promise<PublicDiscussionsFeatureAccess>
  readonly syncPublicDiscussionRecord: (input: {
    readonly municipalityId: string
    readonly kind: PublicDiscussionsSearchRecordKind
    readonly recordId: string
  }) => Promise<PublicDiscussionsSearchOperationResult>
  readonly rebuildPublicDiscussions: (input: {
    readonly generation: string
  }) => Promise<PublicDiscussionsSearchRebuildResult>
}

const municipalityAccess = (
  municipality: Pick<ReadyMunicipality, 'enabledFeatures'>,
): Exclude<PublicDiscussionsFeatureAccess, 'missing'> =>
  municipality.enabledFeatures.some(
    (feature) => feature.key === publicDiscussionsFeatureDefinition.key,
  )
    ? 'enabled'
    : 'disabled'

const readOnlyAuditWriter = () => ({
  append: async (): Promise<never> => {
    throw new Error('Search projection reads cannot append audit events.')
  },
})

export const createRuntimePublicDiscussionsSearchDataSource = (
  runtime: MunicipalityDatabaseRuntime,
  imagorConfig: ImagorConfig,
): PublicDiscussionsSearchDataSource => {
  const projectMunicipality = (
    municipality: ReadyMunicipality,
  ): PublicDiscussionsSearchMunicipality => ({
    id: municipality.id,
    publicDiscussionsAccess: municipalityAccess(municipality),
  })

  const resolveReadyMunicipality = async (
    municipality: PublicDiscussionsSearchMunicipality,
  ): Promise<ReadyMunicipality> => {
    const resolved = await runtime.resolveReadyMunicipalityById(municipality.id)
    if (!resolved) {
      throw new Error(
        `Municipality ${municipality.id} is no longer ready for Public Discussions search projection.`,
      )
    }
    return resolved
  }

  const withRepository = async <Result>(
    municipality: PublicDiscussionsSearchMunicipality,
    operation: (repository: PublicDiscussionsRepository) => Promise<Result>,
  ): Promise<Result> => {
    const resolved = await resolveReadyMunicipality(municipality)
    return runtime.withTenantDatabase(resolved, (database) =>
      operation(
        createDrizzlePublicDiscussionsRepository(database, {
          municipalityId: municipality.id,
          createAuditWriter: readOnlyAuditWriter,
          objectImageUrl: createSearchImageUrlResolver(
            imagorConfig,
            municipality.id,
          ),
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
    readRecordProjection: (municipality, kind, recordId, now) =>
      withRepository(municipality, async (repository) => {
        if (kind === 'act') {
          const act = await repository.findAdminAct(recordId, now, null)
          return act
            ? createPublicDiscussionActSearchProjection(municipality.id, act)
            : null
        }
        const consultation = await repository.findAdminConsultation(
          recordId,
          now,
        )
        return consultation
          ? createPublicDiscussionConsultationSearchProjection(
              municipality.id,
              consultation,
            )
          : null
      }),
    readAllProjections: (municipality, now) =>
      withRepository(municipality, (repository) =>
        loadPublicDiscussionsSearchProjections(
          repository,
          municipality.id,
          now,
        ),
      ),
  }
}

export const createPublicDiscussionsSearchOperations = (input: {
  readonly client: PublicDiscussionsSearchClient
  readonly dataSource: PublicDiscussionsSearchDataSource
  readonly now?: () => Date
}): PublicDiscussionsSearchOperations => {
  let liveIndexReady: Promise<string> | undefined
  const now = input.now ?? (() => new Date())

  const ensureLiveIndex = async (): Promise<void> => {
    liveIndexReady ??= input.client.ensureFeatureIndex(
      publicDiscussionsSearchIndexDefinition,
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
    kind: PublicDiscussionsSearchRecordKind,
    recordId: string,
    access: PublicDiscussionsFeatureAccess,
  ): Promise<PublicDiscussionsSearchOperationResult> => ({
    ...(await removePublicDiscussionsSearchProjection({
      client: input.client,
      municipalityId,
      kind,
      recordId,
    })),
    access,
    municipalityId,
  })

  const checkPublicDiscussionsAccess = async (
    municipalityId: string,
  ): Promise<PublicDiscussionsFeatureAccess> =>
    (await input.dataSource.findMunicipality(municipalityId))
      ?.publicDiscussionsAccess ?? 'missing'

  return {
    checkPublicDiscussionsAccess,
    syncPublicDiscussionRecord: async ({ municipalityId, kind, recordId }) => {
      const municipality =
        await input.dataSource.findMunicipality(municipalityId)
      if (!municipality) {
        return removeProjection(municipalityId, kind, recordId, 'missing')
      }
      if (municipality.publicDiscussionsAccess === 'disabled') {
        return removeProjection(municipalityId, kind, recordId, 'disabled')
      }

      const projection = await input.dataSource.readRecordProjection(
        municipality,
        kind,
        recordId,
        now(),
      )
      const finalAccess = await checkPublicDiscussionsAccess(municipalityId)
      if (finalAccess !== 'enabled' || !projection) {
        return removeProjection(municipalityId, kind, recordId, finalAccess)
      }

      await ensureLiveIndex()
      await input.client.addOrUpdateDocuments(
        publicDiscussionsFeatureDefinition.key,
        [projection],
        publicDiscussionsSearchIndexDefinition.version,
      )
      return {
        access: 'enabled',
        action: 'upserted',
        kind,
        municipalityId,
        recordId,
      }
    },
    rebuildPublicDiscussions: async ({ generation }) => {
      const municipalities = await input.dataSource.listMunicipalities()
      const documents: SearchProjectionDocument[] = []
      const projectionClock = now()
      let indexedMunicipalities = 0
      let skippedMunicipalities = 0

      for (const municipality of municipalities) {
        if (municipality.publicDiscussionsAccess === 'disabled') {
          skippedMunicipalities += 1
          continue
        }
        const municipalityDocuments = await input.dataSource.readAllProjections(
          municipality,
          projectionClock,
        )
        if (
          (await checkPublicDiscussionsAccess(municipality.id)) !== 'enabled'
        ) {
          skippedMunicipalities += 1
          continue
        }
        documents.push(...municipalityDocuments)
        indexedMunicipalities += 1
      }
      documents.sort((left, right) => left.id.localeCompare(right.id))

      const rebuilt = await input.client.rebuildFeatureIndex({
        definition: publicDiscussionsSearchIndexDefinition,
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
