import {
  createProjectionDocumentId,
  type MeilisearchClient,
  type MeilisearchTask,
  type SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import {
  createStaticPagesSearchOperations,
  type StaticPagesSearchDataSource,
  type StaticPagesSearchMunicipality,
} from './operations'

const firstMunicipalityId = '10000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '10000000-0000-4000-8000-000000000002'
const disabledMunicipalityId = '10000000-0000-4000-8000-000000000003'
const firstRecordId = '20000000-0000-4000-8000-000000000001'
const secondRecordId = '20000000-0000-4000-8000-000000000002'

type SearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

const successfulTask: MeilisearchTask = {
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
  uid: 1,
}

const municipality = (
  id: string,
  staticPagesAccess: StaticPagesSearchMunicipality['staticPagesAccess'] = 'enabled',
): StaticPagesSearchMunicipality => ({
  id,
  staticPagesAccess,
})

const projection = (
  municipalityId: string,
  recordId: string,
  id = createProjectionDocumentId(municipalityId, recordId),
): SearchProjectionDocument => ({
  featureKey: 'static-pages',
  id,
  keywords: ['довідка'],
  locale: 'uk-UA',
  municipalityId,
  path: `/useful-info/${recordId}`,
  publicationState: 'published',
  publishedAtUnix: 1_785_000_000,
  publicFromUnix: null,
  publicUntilUnix: null,
  recordId,
  sourceVersion: 7,
  summary: null,
  text: 'Повний текст сторінки.',
  title: 'Тестова довідка',
  updatedAtUnix: 1_785_000_100,
  visibility: 'public',
})

const createClient = () =>
  ({
    addOrUpdateDocuments: vi.fn<SearchClient['addOrUpdateDocuments']>(
      async () => successfulTask,
    ),
    deleteDocuments: vi.fn<SearchClient['deleteDocuments']>(
      async () => successfulTask,
    ),
    ensureFeatureIndex: vi.fn<SearchClient['ensureFeatureIndex']>(
      async () => 'dosvit_static_pages_v1',
    ),
    getIndexOrNull: vi.fn<SearchClient['getIndexOrNull']>(async () => ({
      primaryKey: 'id',
      uid: 'dosvit_static_pages_v1',
    })),
    rebuildFeatureIndex: vi.fn<SearchClient['rebuildFeatureIndex']>(
      async ({ documents }) => ({
        indexedDocuments: documents.length,
        liveIndexUid: 'dosvit_static_pages_v1',
      }),
    ),
  }) satisfies SearchClient

const createDataSource = () =>
  ({
    findMunicipality: vi.fn<StaticPagesSearchDataSource['findMunicipality']>(
      async (): Promise<StaticPagesSearchMunicipality | null> => null,
    ),
    listMunicipalities: vi.fn<
      StaticPagesSearchDataSource['listMunicipalities']
    >(async (): Promise<readonly StaticPagesSearchMunicipality[]> => []),
    readAllProjections: vi.fn<
      StaticPagesSearchDataSource['readAllProjections']
    >(async (): Promise<readonly SearchProjectionDocument[]> => []),
    readRecordProjection: vi.fn<
      StaticPagesSearchDataSource['readRecordProjection']
    >(async (): Promise<SearchProjectionDocument | null> => null),
  }) satisfies StaticPagesSearchDataSource

describe('Static Pages search operations', () => {
  it.each([
    {
      access: 'missing' as const,
      resolvedMunicipality: null,
    },
    {
      access: 'disabled' as const,
      resolvedMunicipality: municipality(firstMunicipalityId, 'disabled'),
    },
  ])(
    'removes stale search data without reading tenant data when access is $access',
    async ({ access, resolvedMunicipality }) => {
      const client = createClient()
      const dataSource = createDataSource()
      dataSource.findMunicipality.mockResolvedValue(resolvedMunicipality)
      const operations = createStaticPagesSearchOperations({
        client,
        dataSource,
      })

      await expect(
        operations.syncStaticPage({
          municipalityId: firstMunicipalityId,
          recordId: firstRecordId,
        }),
      ).resolves.toEqual({
        access,
        action: 'deleted',
        municipalityId: firstMunicipalityId,
        recordId: firstRecordId,
      })

      expect(dataSource.readRecordProjection).not.toHaveBeenCalled()
      expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
      expect(client.deleteDocuments).toHaveBeenCalledWith(
        'static-pages',
        [createProjectionDocumentId(firstMunicipalityId, firstRecordId)],
        1,
      )
    },
  )

  it('reports an unchanged cleanup when the shared index does not exist', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    client.getIndexOrNull.mockResolvedValue(null)
    const operations = createStaticPagesSearchOperations({
      client,
      dataSource,
    })

    await expect(
      operations.syncStaticPage({
        municipalityId: firstMunicipalityId,
        recordId: firstRecordId,
      }),
    ).resolves.toMatchObject({
      access: 'missing',
      action: 'unchanged',
    })
    expect(client.deleteDocuments).not.toHaveBeenCalled()
  })

  it.each([
    {
      finalAccess: 'disabled' as const,
      finalMunicipality: municipality(firstMunicipalityId, 'disabled'),
    },
    {
      finalAccess: 'missing' as const,
      finalMunicipality: null,
    },
  ])(
    'rechecks access after the tenant read and cleans up when it becomes $finalAccess',
    async ({ finalAccess, finalMunicipality }) => {
      const client = createClient()
      const dataSource = createDataSource()
      const initiallyEnabled = municipality(firstMunicipalityId)
      dataSource.findMunicipality
        .mockResolvedValueOnce(initiallyEnabled)
        .mockResolvedValueOnce(finalMunicipality)
      dataSource.readRecordProjection.mockResolvedValue(
        projection(firstMunicipalityId, firstRecordId),
      )
      const operations = createStaticPagesSearchOperations({
        client,
        dataSource,
      })

      await expect(
        operations.syncStaticPage({
          municipalityId: firstMunicipalityId,
          recordId: firstRecordId,
        }),
      ).resolves.toMatchObject({
        access: finalAccess,
        action: 'deleted',
      })

      expect(dataSource.readRecordProjection).toHaveBeenCalledWith(
        initiallyEnabled,
        firstRecordId,
      )
      expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
      expect(client.deleteDocuments).toHaveBeenCalledOnce()
    },
  )

  it('removes an obsolete projection when the record is absent after an enabled read', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality.mockResolvedValue(
      municipality(firstMunicipalityId),
    )
    dataSource.readRecordProjection.mockResolvedValue(null)
    const operations = createStaticPagesSearchOperations({
      client,
      dataSource,
    })

    await expect(
      operations.syncStaticPage({
        municipalityId: firstMunicipalityId,
        recordId: firstRecordId,
      }),
    ).resolves.toMatchObject({
      access: 'enabled',
      action: 'deleted',
    })
    expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
    expect(client.deleteDocuments).toHaveBeenCalledOnce()
  })

  it('keeps concurrent municipality projections isolated by explicit tenant context', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality.mockImplementation(async (municipalityId) =>
      municipality(municipalityId),
    )
    dataSource.readRecordProjection.mockImplementation(
      async (resolvedMunicipality, recordId) =>
        projection(resolvedMunicipality.id, recordId),
    )
    const operations = createStaticPagesSearchOperations({
      client,
      dataSource,
    })

    await Promise.all([
      operations.syncStaticPage({
        municipalityId: firstMunicipalityId,
        recordId: firstRecordId,
      }),
      operations.syncStaticPage({
        municipalityId: secondMunicipalityId,
        recordId: secondRecordId,
      }),
    ])

    expect(dataSource.readRecordProjection).toHaveBeenCalledWith(
      municipality(firstMunicipalityId),
      firstRecordId,
    )
    expect(dataSource.readRecordProjection).toHaveBeenCalledWith(
      municipality(secondMunicipalityId),
      secondRecordId,
    )
    expect(client.addOrUpdateDocuments).toHaveBeenCalledTimes(2)
    expect(client.ensureFeatureIndex).toHaveBeenCalledOnce()
    expect(client.addOrUpdateDocuments).toHaveBeenCalledWith(
      'static-pages',
      [projection(firstMunicipalityId, firstRecordId)],
      1,
    )
    expect(client.addOrUpdateDocuments).toHaveBeenCalledWith(
      'static-pages',
      [projection(secondMunicipalityId, secondRecordId)],
      1,
    )
  })

  it('establishes the live index and settings before the first incremental write', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality.mockImplementation(async (municipalityId) =>
      municipality(municipalityId),
    )
    dataSource.readRecordProjection.mockImplementation(
      async (resolvedMunicipality, recordId) =>
        projection(resolvedMunicipality.id, recordId),
    )
    const operations = createStaticPagesSearchOperations({
      client,
      dataSource,
    })

    await operations.syncStaticPage({
      municipalityId: firstMunicipalityId,
      recordId: firstRecordId,
    })
    await operations.syncStaticPage({
      municipalityId: firstMunicipalityId,
      recordId: secondRecordId,
    })

    expect(client.ensureFeatureIndex).toHaveBeenCalledOnce()
    expect(client.ensureFeatureIndex).toHaveBeenCalledWith({
      featureKey: 'static-pages',
      version: 1,
    })
    expect(client.ensureFeatureIndex.mock.invocationCallOrder[0]).toBeLessThan(
      client.addOrUpdateDocuments.mock.invocationCallOrder[0] ?? 0,
    )
    expect(client.addOrUpdateDocuments).toHaveBeenCalledTimes(2)
  })

  it('retries index initialization after a failed first attempt', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    const initializationFailure = new Error('settings task failed')
    client.ensureFeatureIndex
      .mockRejectedValueOnce(initializationFailure)
      .mockResolvedValueOnce('dosvit_static_pages_v1')
    dataSource.findMunicipality.mockImplementation(async (municipalityId) =>
      municipality(municipalityId),
    )
    dataSource.readRecordProjection.mockImplementation(
      async (resolvedMunicipality, recordId) =>
        projection(resolvedMunicipality.id, recordId),
    )
    const operations = createStaticPagesSearchOperations({
      client,
      dataSource,
    })
    const request = {
      municipalityId: firstMunicipalityId,
      recordId: firstRecordId,
    } as const

    await expect(operations.syncStaticPage(request)).rejects.toBe(
      initializationFailure,
    )
    await expect(operations.syncStaticPage(request)).resolves.toMatchObject({
      action: 'upserted',
    })

    expect(client.ensureFeatureIndex).toHaveBeenCalledTimes(2)
    expect(client.addOrUpdateDocuments).toHaveBeenCalledOnce()
  })

  it('reads municipalities sequentially and performs one sorted atomic rebuild', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    const firstListed = municipality(secondMunicipalityId)
    const skipped = municipality(disabledMunicipalityId, 'disabled')
    const secondListed = municipality(firstMunicipalityId)
    const readOrder: string[] = []
    let releaseFirstRead: (
      documents: readonly SearchProjectionDocument[],
    ) => void = () => {
      throw new Error('First municipality read was not started.')
    }
    const firstRead = new Promise<readonly SearchProjectionDocument[]>(
      (resolve) => {
        releaseFirstRead = resolve
      },
    )
    dataSource.listMunicipalities.mockResolvedValue([
      firstListed,
      skipped,
      secondListed,
    ])
    dataSource.findMunicipality.mockImplementation(async (municipalityId) =>
      municipality(municipalityId),
    )
    dataSource.readAllProjections.mockImplementation(
      async (resolvedMunicipality) => {
        readOrder.push(`start:${resolvedMunicipality.id}`)
        if (resolvedMunicipality.id === secondMunicipalityId) {
          const documents = await firstRead
          readOrder.push(`finish:${resolvedMunicipality.id}`)
          return documents
        }
        readOrder.push(`finish:${resolvedMunicipality.id}`)
        return [
          projection(
            firstMunicipalityId,
            firstRecordId,
            'a-static-page-projection',
          ),
        ]
      },
    )
    const operations = createStaticPagesSearchOperations({
      client,
      dataSource,
    })

    const rebuilding = operations.rebuildStaticPages({
      generation: 'generation_001',
    })
    await vi.waitFor(() => {
      expect(dataSource.readAllProjections).toHaveBeenCalledTimes(1)
    })
    expect(readOrder).toEqual([`start:${secondMunicipalityId}`])
    expect(client.rebuildFeatureIndex).not.toHaveBeenCalled()

    releaseFirstRead([
      projection(
        secondMunicipalityId,
        secondRecordId,
        'z-static-page-projection',
      ),
    ])

    await expect(rebuilding).resolves.toEqual({
      indexedDocuments: 2,
      indexedMunicipalities: 2,
      liveIndexUid: 'dosvit_static_pages_v1',
      skippedMunicipalities: 1,
    })
    expect(readOrder).toEqual([
      `start:${secondMunicipalityId}`,
      `finish:${secondMunicipalityId}`,
      `start:${firstMunicipalityId}`,
      `finish:${firstMunicipalityId}`,
    ])
    expect(dataSource.readAllProjections).not.toHaveBeenCalledWith(skipped)
    expect(client.rebuildFeatureIndex).toHaveBeenCalledOnce()
    expect(client.rebuildFeatureIndex).toHaveBeenCalledWith({
      definition: {
        featureKey: 'static-pages',
        version: 1,
      },
      documents: [
        projection(
          firstMunicipalityId,
          firstRecordId,
          'a-static-page-projection',
        ),
        projection(
          secondMunicipalityId,
          secondRecordId,
          'z-static-page-projection',
        ),
      ],
      generation: 'generation_001',
    })
  })

  it('drops a municipality from a rebuild when access changes after its read', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    const initiallyEnabled = municipality(firstMunicipalityId)
    dataSource.listMunicipalities.mockResolvedValue([initiallyEnabled])
    dataSource.readAllProjections.mockResolvedValue([
      projection(firstMunicipalityId, firstRecordId),
    ])
    dataSource.findMunicipality.mockResolvedValue(
      municipality(firstMunicipalityId, 'disabled'),
    )
    const operations = createStaticPagesSearchOperations({
      client,
      dataSource,
    })

    await expect(
      operations.rebuildStaticPages({ generation: 'generation_002' }),
    ).resolves.toEqual({
      indexedDocuments: 0,
      indexedMunicipalities: 0,
      liveIndexUid: 'dosvit_static_pages_v1',
      skippedMunicipalities: 1,
    })
    expect(client.rebuildFeatureIndex).toHaveBeenCalledWith(
      expect.objectContaining({ documents: [] }),
    )
  })

  it('propagates tenant read failures so Inngest can retry the operation', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    const failure = new Error('tenant database unavailable')
    dataSource.findMunicipality.mockResolvedValue(
      municipality(firstMunicipalityId),
    )
    dataSource.readRecordProjection.mockRejectedValue(failure)
    const operations = createStaticPagesSearchOperations({
      client,
      dataSource,
    })

    await expect(
      operations.syncStaticPage({
        municipalityId: firstMunicipalityId,
        recordId: firstRecordId,
      }),
    ).rejects.toBe(failure)
    expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
  })

  it('propagates indexing failures so Inngest can retry the operation', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    const failure = new Error('Meilisearch unavailable')
    dataSource.findMunicipality.mockResolvedValue(
      municipality(firstMunicipalityId),
    )
    dataSource.readRecordProjection.mockResolvedValue(
      projection(firstMunicipalityId, firstRecordId),
    )
    client.addOrUpdateDocuments.mockRejectedValue(failure)
    const operations = createStaticPagesSearchOperations({
      client,
      dataSource,
    })

    await expect(
      operations.syncStaticPage({
        municipalityId: firstMunicipalityId,
        recordId: firstRecordId,
      }),
    ).rejects.toBe(failure)
  })

  it('propagates atomic rebuild failures so Inngest can retry without reporting success', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    const failure = new Error('index swap failed')
    client.rebuildFeatureIndex.mockRejectedValue(failure)
    const operations = createStaticPagesSearchOperations({
      client,
      dataSource,
    })

    await expect(
      operations.rebuildStaticPages({ generation: 'generation_003' }),
    ).rejects.toBe(failure)
  })
})
