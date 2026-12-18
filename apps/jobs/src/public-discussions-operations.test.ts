import {
  createPublicDiscussionsSearchRecordId,
  type PublicDiscussionsSearchRecordKind,
} from '@dosvit/public-discussions/server'
import {
  createProjectionDocumentId,
  type MeilisearchClient,
  type MeilisearchTask,
  type SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import {
  createPublicDiscussionsSearchOperations,
  type PublicDiscussionsSearchDataSource,
  type PublicDiscussionsSearchMunicipality,
} from './public-discussions-operations'

const municipalityId = '10000000-0000-4000-8000-000000000011'
const secondMunicipalityId = '10000000-0000-4000-8000-000000000012'
const disabledMunicipalityId = '10000000-0000-4000-8000-000000000013'
const changingMunicipalityId = '10000000-0000-4000-8000-000000000014'
const actId = '20000000-0000-4000-8000-000000000011'
const consultationId = '30000000-0000-4000-8000-000000000011'
const projectionClock = new Date('2026-08-01T09:00:00.000Z')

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
  publicDiscussionsAccess: PublicDiscussionsSearchMunicipality['publicDiscussionsAccess'] = 'enabled',
): PublicDiscussionsSearchMunicipality => ({ id, publicDiscussionsAccess })

const projection = (
  tenantId: string,
  kind: PublicDiscussionsSearchRecordKind,
  sourceRecordId: string,
): SearchProjectionDocument => {
  const searchRecordId = createPublicDiscussionsSearchRecordId(
    kind,
    sourceRecordId,
  )
  return {
    featureKey: 'public-discussions',
    id: createProjectionDocumentId(tenantId, searchRecordId),
    keywords: [`kind:${kind}`],
    locale: 'uk-UA',
    municipalityId: tenantId,
    path:
      kind === 'act'
        ? `/public-discussions/show/${sourceRecordId}`
        : `/public-discussions/consultation/${sourceRecordId}`,
    publicationState: 'published',
    publishedAtUnix: 1_785_000_000,
    publicFromUnix: null,
    publicUntilUnix: null,
    recordId: searchRecordId,
    sourceVersion: 7,
    summary: 'Повністю вигаданий публічний запис',
    text: 'Повністю вигаданий текст громадського обговорення',
    title: `Вигаданий запис ${kind}`,
    updatedAtUnix: 1_785_000_100,
    visibility: 'public',
  }
}

const createClient = () =>
  ({
    addOrUpdateDocuments: vi.fn<SearchClient['addOrUpdateDocuments']>(
      async () => task,
    ),
    deleteDocuments: vi.fn<SearchClient['deleteDocuments']>(async () => task),
    ensureFeatureIndex: vi.fn<SearchClient['ensureFeatureIndex']>(
      async () => 'dosvit_public_discussions_v1',
    ),
    getIndexOrNull: vi.fn<SearchClient['getIndexOrNull']>(async () => ({
      uid: 'dosvit_public_discussions_v1',
      primaryKey: 'id',
    })),
    rebuildFeatureIndex: vi.fn<SearchClient['rebuildFeatureIndex']>(
      async ({ documents }) => ({
        liveIndexUid: 'dosvit_public_discussions_v1',
        indexedDocuments: documents.length,
      }),
    ),
  }) satisfies SearchClient

const createDataSource = () =>
  ({
    findMunicipality: vi.fn<
      PublicDiscussionsSearchDataSource['findMunicipality']
    >(async () => null),
    listMunicipalities: vi.fn<
      PublicDiscussionsSearchDataSource['listMunicipalities']
    >(async () => []),
    readAllProjections: vi.fn<
      PublicDiscussionsSearchDataSource['readAllProjections']
    >(async () => []),
    readRecordProjection: vi.fn<
      PublicDiscussionsSearchDataSource['readRecordProjection']
    >(async () => null),
  }) satisfies PublicDiscussionsSearchDataSource

describe('Public Discussions search operations', () => {
  it.each([
    { access: 'missing' as const, kind: 'act' as const, resolved: null },
    {
      access: 'disabled' as const,
      kind: 'consultation' as const,
      resolved: municipality(municipalityId, 'disabled'),
    },
  ])(
    'removes stale $kind data without a tenant read when access is $access',
    async ({ access, kind, resolved }) => {
      const client = createClient()
      const dataSource = createDataSource()
      const recordId = kind === 'act' ? actId : consultationId
      dataSource.findMunicipality.mockResolvedValue(resolved)
      const operations = createPublicDiscussionsSearchOperations({
        client,
        dataSource,
        now: () => projectionClock,
      })

      await expect(
        operations.syncPublicDiscussionRecord({
          municipalityId,
          kind,
          recordId,
        }),
      ).resolves.toEqual({
        access,
        action: 'deleted',
        kind,
        municipalityId,
        recordId,
      })
      expect(dataSource.readRecordProjection).not.toHaveBeenCalled()
      expect(client.deleteDocuments).toHaveBeenCalledWith(
        'public-discussions',
        [
          createProjectionDocumentId(
            municipalityId,
            createPublicDiscussionsSearchRecordId(kind, recordId),
          ),
        ],
        1,
      )
    },
  )

  it('removes a stale document when the public projection is absent', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality.mockResolvedValue(municipality(municipalityId))
    dataSource.readRecordProjection.mockResolvedValue(null)
    const operations = createPublicDiscussionsSearchOperations({
      client,
      dataSource,
      now: () => projectionClock,
    })

    await expect(
      operations.syncPublicDiscussionRecord({
        municipalityId,
        kind: 'consultation',
        recordId: consultationId,
      }),
    ).resolves.toMatchObject({ access: 'enabled', action: 'deleted' })
    expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
  })

  it('rechecks feature access after the tenant read before upserting', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality
      .mockResolvedValueOnce(municipality(municipalityId))
      .mockResolvedValueOnce(municipality(municipalityId, 'disabled'))
    dataSource.readRecordProjection.mockResolvedValue(
      projection(municipalityId, 'act', actId),
    )
    const operations = createPublicDiscussionsSearchOperations({
      client,
      dataSource,
      now: () => projectionClock,
    })

    await expect(
      operations.syncPublicDiscussionRecord({
        municipalityId,
        kind: 'act',
        recordId: actId,
      }),
    ).resolves.toMatchObject({ access: 'disabled', action: 'deleted' })
    expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
  })

  it('upserts both record kinds at the operation clock and initializes once', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality.mockResolvedValue(municipality(municipalityId))
    dataSource.readRecordProjection.mockImplementation(
      async (resolved, kind, recordId) =>
        projection(resolved.id, kind, recordId),
    )
    const operations = createPublicDiscussionsSearchOperations({
      client,
      dataSource,
      now: () => projectionClock,
    })

    await expect(
      operations.syncPublicDiscussionRecord({
        municipalityId,
        kind: 'act',
        recordId: actId,
      }),
    ).resolves.toEqual({
      access: 'enabled',
      action: 'upserted',
      kind: 'act',
      municipalityId,
      recordId: actId,
    })
    await expect(
      operations.syncPublicDiscussionRecord({
        municipalityId,
        kind: 'consultation',
        recordId: consultationId,
      }),
    ).resolves.toMatchObject({
      action: 'upserted',
      kind: 'consultation',
    })
    expect(dataSource.readRecordProjection).toHaveBeenNthCalledWith(
      1,
      municipality(municipalityId),
      'act',
      actId,
      projectionClock,
    )
    expect(dataSource.readRecordProjection).toHaveBeenNthCalledWith(
      2,
      municipality(municipalityId),
      'consultation',
      consultationId,
      projectionClock,
    )
    expect(client.ensureFeatureIndex).toHaveBeenCalledOnce()
    expect(client.ensureFeatureIndex).toHaveBeenCalledWith({
      featureKey: 'public-discussions',
      version: 1,
    })
    expect(client.addOrUpdateDocuments).toHaveBeenCalledTimes(2)
  })

  it('atomically rebuilds a sorted fleet with one clock and access rechecks', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    const now = vi.fn(() => projectionClock)
    dataSource.listMunicipalities.mockResolvedValue([
      municipality(secondMunicipalityId),
      municipality(disabledMunicipalityId, 'disabled'),
      municipality(changingMunicipalityId),
      municipality(municipalityId),
    ])
    dataSource.findMunicipality.mockImplementation(async (id) =>
      id === changingMunicipalityId ? null : municipality(id),
    )
    dataSource.readAllProjections.mockImplementation(async (resolved) => [
      projection(resolved.id, 'consultation', consultationId),
      projection(resolved.id, 'act', actId),
    ])
    const operations = createPublicDiscussionsSearchOperations({
      client,
      dataSource,
      now,
    })

    await expect(
      operations.rebuildPublicDiscussions({
        generation: 'periodic_12345678',
      }),
    ).resolves.toEqual({
      indexedDocuments: 4,
      indexedMunicipalities: 2,
      liveIndexUid: 'dosvit_public_discussions_v1',
      skippedMunicipalities: 2,
    })
    expect(now).toHaveBeenCalledOnce()
    expect(dataSource.readAllProjections).not.toHaveBeenCalledWith(
      municipality(disabledMunicipalityId, 'disabled'),
      projectionClock,
    )
    expect(dataSource.readAllProjections).toHaveBeenCalledWith(
      municipality(changingMunicipalityId),
      projectionClock,
    )
    const request = client.rebuildFeatureIndex.mock.calls[0]?.[0]
    expect(request?.documents.map(({ id }) => id)).toEqual(
      [...(request?.documents ?? [])]
        .map(({ id }) => id)
        .sort((left, right) => left.localeCompare(right)),
    )
    expect(request).toMatchObject({
      definition: { featureKey: 'public-discussions', version: 1 },
      generation: 'periodic_12345678',
    })
    expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
    expect(client.deleteDocuments).not.toHaveBeenCalled()
  })
})
