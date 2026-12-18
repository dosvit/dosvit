import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import { documentsFeatureDefinition } from '@dosvit/documents/definition'
import {
  createDocumentsSearchProjection,
  createDrizzleDocumentsRepository,
  type DocumentsSearchSyncResult,
  documentsSearchIndexDefinition,
  loadDocumentsSearchProjections,
  removeDocumentsSearchProjection,
} from '@dosvit/documents/server'
import type {
  MeilisearchClient,
  SearchProjectionDocument,
} from '@dosvit/search-meilisearch'

export type DocumentsFeatureAccess = 'disabled' | 'enabled' | 'missing'

export type DocumentsSearchMunicipality = {
  readonly id: string
  readonly documentsAccess: Exclude<DocumentsFeatureAccess, 'missing'>
}

export type DocumentsSearchDataSource = {
  readonly findMunicipality: (
    municipalityId: string,
  ) => Promise<DocumentsSearchMunicipality | null>
  readonly listMunicipalities: () => Promise<
    readonly DocumentsSearchMunicipality[]
  >
  readonly readRecordProjection: (
    municipality: DocumentsSearchMunicipality,
    recordId: string,
  ) => Promise<SearchProjectionDocument | null>
  readonly readAllProjections: (
    municipality: DocumentsSearchMunicipality,
  ) => Promise<readonly SearchProjectionDocument[]>
}

type DocumentsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type DocumentsSearchOperationResult = DocumentsSearchSyncResult & {
  readonly access: DocumentsFeatureAccess
  readonly municipalityId: string
}

export type DocumentsSearchRebuildResult = {
  readonly indexedDocuments: number
  readonly indexedMunicipalities: number
  readonly liveIndexUid: string
  readonly skippedMunicipalities: number
}

export type DocumentsSearchOperations = {
  readonly checkDocumentsAccess: (
    municipalityId: string,
  ) => Promise<DocumentsFeatureAccess>
  readonly syncDocument: (input: {
    readonly municipalityId: string
    readonly recordId: string
  }) => Promise<DocumentsSearchOperationResult>
  readonly rebuildDocuments: (input: {
    readonly generation: string
  }) => Promise<DocumentsSearchRebuildResult>
}

const municipalityAccess = (
  municipality: Pick<ReadyMunicipality, 'enabledFeatures'>,
): Exclude<DocumentsFeatureAccess, 'missing'> =>
  municipality.enabledFeatures.some(
    (feature) => feature.key === documentsFeatureDefinition.key,
  )
    ? 'enabled'
    : 'disabled'

const readOnlyAuditWriter = () => ({
  append: async (): Promise<never> => {
    throw new Error('Search projection reads cannot append audit events.')
  },
})

export const createRuntimeDocumentsSearchDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): DocumentsSearchDataSource => {
  const projectMunicipality = (
    municipality: ReadyMunicipality,
  ): DocumentsSearchMunicipality => ({
    id: municipality.id,
    documentsAccess: municipalityAccess(municipality),
  })

  const resolveReadyMunicipality = async (
    municipality: DocumentsSearchMunicipality,
  ): Promise<ReadyMunicipality> => {
    const resolved = await runtime.resolveReadyMunicipalityById(municipality.id)
    if (!resolved) {
      throw new Error(
        `Municipality ${municipality.id} is no longer ready for Documents search projection.`,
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
      return runtime.withTenantDatabase(resolved, async (database) => {
        const repository = createDrizzleDocumentsRepository(
          database,
          municipality.id,
          readOnlyAuditWriter,
        )
        const document = await repository.findPublic(recordId)
        return document
          ? createDocumentsSearchProjection(municipality.id, document)
          : null
      })
    },
    readAllProjections: async (municipality) => {
      const resolved = await resolveReadyMunicipality(municipality)
      return runtime.withTenantDatabase(resolved, (database) =>
        loadDocumentsSearchProjections(
          createDrizzleDocumentsRepository(
            database,
            municipality.id,
            readOnlyAuditWriter,
          ),
          municipality.id,
        ),
      )
    },
  }
}

export const createDocumentsSearchOperations = (input: {
  readonly client: DocumentsSearchClient
  readonly dataSource: DocumentsSearchDataSource
}): DocumentsSearchOperations => {
  let liveIndexReady: Promise<string> | undefined

  const ensureLiveIndex = async (): Promise<void> => {
    liveIndexReady ??= input.client.ensureFeatureIndex(
      documentsSearchIndexDefinition,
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
    access: DocumentsFeatureAccess,
  ): Promise<DocumentsSearchOperationResult> => ({
    ...(await removeDocumentsSearchProjection({
      client: input.client,
      municipalityId,
      recordId,
    })),
    access,
    municipalityId,
  })

  const checkDocumentsAccess = async (
    municipalityId: string,
  ): Promise<DocumentsFeatureAccess> =>
    (await input.dataSource.findMunicipality(municipalityId))
      ?.documentsAccess ?? 'missing'

  return {
    checkDocumentsAccess,
    syncDocument: async ({ municipalityId, recordId }) => {
      const municipality =
        await input.dataSource.findMunicipality(municipalityId)
      if (!municipality) {
        return removeProjection(municipalityId, recordId, 'missing')
      }
      if (municipality.documentsAccess === 'disabled') {
        return removeProjection(municipalityId, recordId, 'disabled')
      }

      const projection = await input.dataSource.readRecordProjection(
        municipality,
        recordId,
      )
      const finalAccess = await checkDocumentsAccess(municipalityId)
      if (finalAccess !== 'enabled' || !projection) {
        return removeProjection(municipalityId, recordId, finalAccess)
      }

      await ensureLiveIndex()
      await input.client.addOrUpdateDocuments(
        documentsFeatureDefinition.key,
        [projection],
        documentsSearchIndexDefinition.version,
      )
      return {
        access: 'enabled',
        action: 'upserted',
        municipalityId,
        recordId,
      }
    },
    rebuildDocuments: async ({ generation }) => {
      const municipalities = await input.dataSource.listMunicipalities()
      const documents: SearchProjectionDocument[] = []
      let indexedMunicipalities = 0
      let skippedMunicipalities = 0

      for (const municipality of municipalities) {
        if (municipality.documentsAccess === 'disabled') {
          skippedMunicipalities += 1
          continue
        }
        const municipalityDocuments =
          await input.dataSource.readAllProjections(municipality)
        if ((await checkDocumentsAccess(municipality.id)) !== 'enabled') {
          skippedMunicipalities += 1
          continue
        }
        documents.push(...municipalityDocuments)
        indexedMunicipalities += 1
      }
      documents.sort((left, right) => left.id.localeCompare(right.id))

      const rebuilt = await input.client.rebuildFeatureIndex({
        definition: documentsSearchIndexDefinition,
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
