import {
  createProjectionDocumentId,
  type MeilisearchClient,
  type MeilisearchTask,
  type SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import {
  type BroadcastsSearchDataSource,
  type BroadcastsSearchMunicipality,
  createBroadcastsSearchOperations,
} from './broadcasts-operations'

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
  broadcastsAccess: BroadcastsSearchMunicipality['broadcastsAccess'] = 'enabled',
): BroadcastsSearchMunicipality => ({ id, broadcastsAccess })

const projection = (
  tenantId: string,
  broadcastId: string,
): SearchProjectionDocument => ({
  featureKey: 'broadcasts',
  id: createProjectionDocumentId(tenantId, broadcastId),
  keywords: ['board_meeting', 'Засідання ради'],
  locale: 'uk-UA',
  municipalityId: tenantId,
  path: `/broadcasts/${broadcastId}`,
  publicationState: 'published',
  publishedAtUnix: 1_785_000_000,
  publicFromUnix: null,
  publicUntilUnix: null,
  recordId: broadcastId,
  sourceVersion: 7,
  summary: 'Засідання ради',
  text: 'Вигаданий запис засідання',
  title: 'Тестове засідання ради',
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
      async () => 'dosvit_broadcasts_v1',
    ),
    getIndexOrNull: vi.fn<SearchClient['getIndexOrNull']>(async () => ({
      uid: 'dosvit_broadcasts_v1',
      primaryKey: 'id',
    })),
    rebuildFeatureIndex: vi.fn<SearchClient['rebuildFeatureIndex']>(
      async ({ documents }) => ({
        liveIndexUid: 'dosvit_broadcasts_v1',
        indexedDocuments: documents.length,
      }),
    ),
  }) satisfies SearchClient

const createDataSource = () =>
  ({
    findMunicipality: vi.fn<BroadcastsSearchDataSource['findMunicipality']>(
      async () => null,
    ),
    listMunicipalities: vi.fn<BroadcastsSearchDataSource['listMunicipalities']>(
      async () => [],
    ),
    readAllProjections: vi.fn<BroadcastsSearchDataSource['readAllProjections']>(
      async () => [],
    ),
    readRecordProjection: vi.fn<
      BroadcastsSearchDataSource['readRecordProjection']
    >(async () => null),
  }) satisfies BroadcastsSearchDataSource

describe('Broadcasts search operations', () => {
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
      const operations = createBroadcastsSearchOperations({
        client,
        dataSource,
      })

      await expect(
        operations.syncBroadcast({ municipalityId, recordId }),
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
    const operations = createBroadcastsSearchOperations({ client, dataSource })

    await expect(
      operations.syncBroadcast({ municipalityId, recordId }),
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
    const operations = createBroadcastsSearchOperations({ client, dataSource })

    await expect(
      operations.syncBroadcast({ municipalityId, recordId }),
    ).resolves.toMatchObject({ access: 'enabled', action: 'upserted' })
    expect(client.ensureFeatureIndex).toHaveBeenCalledWith({
      featureKey: 'broadcasts',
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
    const operations = createBroadcastsSearchOperations({ client, dataSource })

    await expect(
      operations.rebuildBroadcasts({ generation: 'periodic_12345678' }),
    ).resolves.toEqual({
      indexedDocuments: 2,
      indexedMunicipalities: 2,
      liveIndexUid: 'dosvit_broadcasts_v1',
      skippedMunicipalities: 1,
    })
    expect(dataSource.readAllProjections).not.toHaveBeenCalledWith(
      municipality(disabledMunicipalityId, 'disabled'),
    )
  })
})
