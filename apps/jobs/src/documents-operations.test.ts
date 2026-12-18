import {
  createProjectionDocumentId,
  type MeilisearchClient,
  type MeilisearchTask,
  type SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import {
  createDocumentsSearchOperations,
  type DocumentsSearchDataSource,
  type DocumentsSearchMunicipality,
} from './documents-operations'

const municipalityId = '10000000-0000-4000-8000-000000000011'
const secondMunicipalityId = '10000000-0000-4000-8000-000000000012'
const disabledMunicipalityId = '10000000-0000-4000-8000-000000000013'
const recordId = '20000000-0000-4000-8000-000000000011'

type SearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

const task: MeilisearchTask = {
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
  uid: 1,
}

const municipality = (
  id: string,
  documentsAccess: DocumentsSearchMunicipality['documentsAccess'] = 'enabled',
): DocumentsSearchMunicipality => ({ id, documentsAccess })

const projection = (
  tenantId: string,
  documentId: string,
): SearchProjectionDocument => ({
  featureKey: 'documents',
  id: createProjectionDocumentId(tenantId, documentId),
  keywords: ['Рішення'],
  locale: 'uk-UA',
  municipalityId: tenantId,
  path: `/documents/${documentId}`,
  publicationState: 'published',
  publishedAtUnix: 1_785_000_000,
  publicFromUnix: null,
  publicUntilUnix: null,
  recordId: documentId,
  sourceVersion: 7,
  summary: 'ТЕСТ-1 · Рішення',
  text: 'Ухвалено',
  title: 'Тестовий документ',
  updatedAtUnix: 1_785_000_100,
  visibility: 'public',
})

const createClient = () =>
  ({
    addOrUpdateDocuments: vi.fn<SearchClient['addOrUpdateDocuments']>(
      async () => task,
    ),
    deleteDocuments: vi.fn<SearchClient['deleteDocuments']>(async () => task),
    ensureFeatureIndex: vi.fn<SearchClient['ensureFeatureIndex']>(
      async () => 'dosvit_documents_v1',
    ),
    getIndexOrNull: vi.fn<SearchClient['getIndexOrNull']>(async () => ({
      uid: 'dosvit_documents_v1',
      primaryKey: 'id',
    })),
    rebuildFeatureIndex: vi.fn<SearchClient['rebuildFeatureIndex']>(
      async ({ documents }) => ({
        liveIndexUid: 'dosvit_documents_v1',
        indexedDocuments: documents.length,
      }),
    ),
  }) satisfies SearchClient

const createDataSource = () =>
  ({
    findMunicipality: vi.fn<DocumentsSearchDataSource['findMunicipality']>(
      async () => null,
    ),
    listMunicipalities: vi.fn<DocumentsSearchDataSource['listMunicipalities']>(
      async () => [],
    ),
    readAllProjections: vi.fn<DocumentsSearchDataSource['readAllProjections']>(
      async () => [],
    ),
    readRecordProjection: vi.fn<
      DocumentsSearchDataSource['readRecordProjection']
    >(async () => null),
  }) satisfies DocumentsSearchDataSource

describe('Documents search operations', () => {
  it.each([
    { access: 'missing' as const, resolved: null },
    {
      access: 'disabled' as const,
      resolved: municipality(municipalityId, 'disabled'),
    },
  ])(
    'removes stale data when feature access is $access',
    async ({ access, resolved }) => {
      const client = createClient()
      const dataSource = createDataSource()
      dataSource.findMunicipality.mockResolvedValue(resolved)
      const operations = createDocumentsSearchOperations({ client, dataSource })

      await expect(
        operations.syncDocument({ municipalityId, recordId }),
      ).resolves.toEqual({
        access,
        action: 'deleted',
        municipalityId,
        recordId,
      })
      expect(dataSource.readRecordProjection).not.toHaveBeenCalled()
    },
  )

  it('rechecks enablement after the tenant read before upserting', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality
      .mockResolvedValueOnce(municipality(municipalityId))
      .mockResolvedValueOnce(municipality(municipalityId, 'disabled'))
    dataSource.readRecordProjection.mockResolvedValue(
      projection(municipalityId, recordId),
    )
    const operations = createDocumentsSearchOperations({ client, dataSource })

    await expect(
      operations.syncDocument({ municipalityId, recordId }),
    ).resolves.toMatchObject({ access: 'disabled', action: 'deleted' })
    expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
  })

  it('initializes once and upserts the authoritative projection', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality.mockResolvedValue(municipality(municipalityId))
    dataSource.readRecordProjection.mockResolvedValue(
      projection(municipalityId, recordId),
    )
    const operations = createDocumentsSearchOperations({ client, dataSource })

    await expect(
      operations.syncDocument({ municipalityId, recordId }),
    ).resolves.toMatchObject({ access: 'enabled', action: 'upserted' })
    expect(client.ensureFeatureIndex).toHaveBeenCalledWith({
      featureKey: 'documents',
      version: 1,
    })
  })

  it('rebuilds one sorted index and skips disabled municipalities', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.listMunicipalities.mockResolvedValue([
      municipality(secondMunicipalityId),
      municipality(disabledMunicipalityId, 'disabled'),
      municipality(municipalityId),
    ])
    dataSource.findMunicipality.mockImplementation(async (id) =>
      municipality(id),
    )
    dataSource.readAllProjections.mockImplementation(async (resolved) => [
      projection(resolved.id, recordId),
    ])
    const operations = createDocumentsSearchOperations({ client, dataSource })

    await expect(
      operations.rebuildDocuments({ generation: 'periodic_12345678' }),
    ).resolves.toEqual({
      indexedDocuments: 2,
      indexedMunicipalities: 2,
      liveIndexUid: 'dosvit_documents_v1',
      skippedMunicipalities: 1,
    })
    expect(dataSource.readAllProjections).not.toHaveBeenCalledWith(
      municipality(disabledMunicipalityId, 'disabled'),
    )
  })
})
