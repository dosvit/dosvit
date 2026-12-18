import {
  createProjectionDocumentId,
  type MeilisearchClient,
  type MeilisearchTask,
  type SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import {
  createNewsSearchOperations,
  type NewsSearchDataSource,
  type NewsSearchMunicipality,
} from './news-operations'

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
  newsAccess: NewsSearchMunicipality['newsAccess'] = 'enabled',
): NewsSearchMunicipality => ({ id, newsAccess })

const projection = (
  tenantId: string,
  articleId: string,
): SearchProjectionDocument => ({
  featureKey: 'news',
  id: createProjectionDocumentId(tenantId, articleId),
  keywords: ['Тестові новини'],
  locale: 'uk-UA',
  municipalityId: tenantId,
  path: `/news/${articleId}`,
  publicationState: 'published',
  publishedAtUnix: 1_785_000_000,
  publicFromUnix: 1_785_000_000,
  publicUntilUnix: null,
  recordId: articleId,
  sourceVersion: 7,
  summary: 'Вигаданий матеріал.',
  text: 'Повний текст вигаданої новини.',
  title: 'Тестова новина',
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
      async () => 'dosvit_news_v1',
    ),
    getIndexOrNull: vi.fn<SearchClient['getIndexOrNull']>(async () => ({
      uid: 'dosvit_news_v1',
      primaryKey: 'id',
    })),
    rebuildFeatureIndex: vi.fn<SearchClient['rebuildFeatureIndex']>(
      async ({ documents }) => ({
        liveIndexUid: 'dosvit_news_v1',
        indexedDocuments: documents.length,
      }),
    ),
  }) satisfies SearchClient

const createDataSource = () =>
  ({
    findMunicipality: vi.fn<NewsSearchDataSource['findMunicipality']>(
      async () => null,
    ),
    listMunicipalities: vi.fn<NewsSearchDataSource['listMunicipalities']>(
      async () => [],
    ),
    readAllProjections: vi.fn<NewsSearchDataSource['readAllProjections']>(
      async () => [],
    ),
    readRecordProjection: vi.fn<NewsSearchDataSource['readRecordProjection']>(
      async () => null,
    ),
  }) satisfies NewsSearchDataSource

describe('News search operations', () => {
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
      const operations = createNewsSearchOperations({ client, dataSource })

      await expect(
        operations.syncNewsArticle({ municipalityId, recordId }),
      ).resolves.toEqual({
        access,
        action: 'deleted',
        municipalityId,
        recordId,
      })
      expect(dataSource.readRecordProjection).not.toHaveBeenCalled()
      expect(client.deleteDocuments).toHaveBeenCalledWith(
        'news',
        [createProjectionDocumentId(municipalityId, recordId)],
        1,
      )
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
    const operations = createNewsSearchOperations({ client, dataSource })

    await expect(
      operations.syncNewsArticle({ municipalityId, recordId }),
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
    const operations = createNewsSearchOperations({ client, dataSource })

    await expect(
      operations.syncNewsArticle({ municipalityId, recordId }),
    ).resolves.toMatchObject({ access: 'enabled', action: 'upserted' })
    expect(client.ensureFeatureIndex).toHaveBeenCalledWith({
      featureKey: 'news',
      version: 1,
    })
    expect(client.addOrUpdateDocuments).toHaveBeenCalledWith(
      'news',
      [projection(municipalityId, recordId)],
      1,
    )
  })

  it('rebuilds one sorted index and skips disabled municipalities', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    const first = municipality(secondMunicipalityId)
    const second = municipality(municipalityId)
    dataSource.listMunicipalities.mockResolvedValue([
      first,
      municipality(disabledMunicipalityId, 'disabled'),
      second,
    ])
    dataSource.findMunicipality.mockImplementation(async (id) =>
      municipality(id),
    )
    dataSource.readAllProjections.mockImplementation(async (resolved) => [
      projection(resolved.id, recordId),
    ])
    const operations = createNewsSearchOperations({ client, dataSource })

    await expect(
      operations.rebuildNews({ generation: 'periodic_12345678' }),
    ).resolves.toEqual({
      indexedDocuments: 2,
      indexedMunicipalities: 2,
      liveIndexUid: 'dosvit_news_v1',
      skippedMunicipalities: 1,
    })
    expect(dataSource.readAllProjections).not.toHaveBeenCalledWith(
      municipality(disabledMunicipalityId, 'disabled'),
    )
    const documents =
      client.rebuildFeatureIndex.mock.calls[0]?.[0].documents ?? []
    expect(documents.map((item) => item.id)).toEqual(
      [...documents]
        .map((item) => item.id)
        .sort((left, right) => left.localeCompare(right)),
    )
  })
})
