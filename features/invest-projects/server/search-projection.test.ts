import {
  assertSearchProjectionDocument,
  type MeilisearchClient,
  type MeilisearchTask,
} from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import { createInMemoryInvestmentProjectsRepository } from './in-memory-repository'
import {
  createInvestmentProjectSearchProjection,
  loadInvestmentProjectSearchProjection,
  loadInvestmentProjectsSearchProjections,
  rebuildInvestmentProjectsSearchIndex,
  syncInvestmentProjectSearchProjection,
} from './search-projection'
import { createInvestmentProjectsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const now = new Date('2026-01-20T12:00:00.000Z')
const fixture = createInvestmentProjectsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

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

const createClient = () =>
  ({
    addOrUpdateDocuments: vi.fn<SearchClient['addOrUpdateDocuments']>(
      async () => task,
    ),
    deleteDocuments: vi.fn<SearchClient['deleteDocuments']>(async () => task),
    ensureFeatureIndex: vi.fn<SearchClient['ensureFeatureIndex']>(
      async () => 'dosvit_invest-projects_v1',
    ),
    getIndexOrNull: vi.fn<SearchClient['getIndexOrNull']>(async () => ({
      uid: 'dosvit_invest-projects_v1',
      primaryKey: 'id',
    })),
    rebuildFeatureIndex: vi.fn<SearchClient['rebuildFeatureIndex']>(
      async ({ documents }) => ({
        liveIndexUid: 'dosvit_invest-projects_v1',
        indexedDocuments: documents.length,
      }),
    ),
  }) satisfies SearchClient

describe('Investment Projects search projection', () => {
  it('projects the complete public text without object delivery metadata', async () => {
    const repository = createInMemoryInvestmentProjectsRepository(fixture)
    const detail = await repository.findPublic(
      'soniachna-stantsiia-test',
      '2026-01-20',
    )
    if (!detail)
      throw new Error('Public Investment Project fixture is missing.')

    const projection = createInvestmentProjectSearchProjection(
      municipalityId,
      detail,
      now,
    )

    expect(() =>
      assertSearchProjectionDocument(projection, 'invest-projects'),
    ).not.toThrow()
    expect(projection).toMatchObject({
      featureKey: 'invest-projects',
      municipalityId,
      path: '/invest-projects/soniachna-stantsiia-test',
      publicationState: 'published',
      recordId: detail.id,
      sourceVersion: now.getTime(),
      title: detail.title,
      updatedAtUnix: Math.floor(now.getTime() / 1_000),
      visibility: 'public',
    })
    expect(projection.text).toContain(
      'Це повністю вигаданий інвестиційний проєкт',
    )
    expect(projection.text).toContain('Перевірити тестові умови.')
    expect(projection.text).toContain('Вигаданий паспорт проєкту')
    expect(projection.text).toContain('Вигадане тестове місто')
    expect(JSON.stringify(projection)).not.toContain('objects.test-hromada')
    expect(JSON.stringify(projection)).not.toContain(
      '81000000-0000-4000-8000-000000000091',
    )
  })

  it('loads exactly the repository-public population at one business date', async () => {
    const repository = createInMemoryInvestmentProjectsRepository(fixture)
    const projections = await loadInvestmentProjectsSearchProjections(
      repository,
      municipalityId,
      now,
    )

    expect(projections.map(({ recordId }) => recordId)).toEqual([
      '81000000-0000-4000-8000-000000000011',
      '81000000-0000-4000-8000-000000000012',
      '81000000-0000-4000-8000-000000000013',
    ])
    for (const hiddenId of [
      '81000000-0000-4000-8000-000000000014',
      '81000000-0000-4000-8000-000000000015',
      '81000000-0000-4000-8000-000000000016',
      '81000000-0000-4000-8000-000000000017',
    ]) {
      await expect(
        loadInvestmentProjectSearchProjection(
          repository,
          municipalityId,
          hiddenId,
          now,
        ),
      ).resolves.toBeNull()
    }
  })

  it('upserts public records and deletes records no longer public', async () => {
    const repository = createInMemoryInvestmentProjectsRepository(fixture)
    const client = createClient()

    await expect(
      syncInvestmentProjectSearchProjection({
        client,
        municipalityId,
        now,
        recordId: '81000000-0000-4000-8000-000000000011',
        repository,
      }),
    ).resolves.toEqual({
      action: 'upserted',
      recordId: '81000000-0000-4000-8000-000000000011',
    })
    expect(client.ensureFeatureIndex).toHaveBeenCalledWith({
      featureKey: 'invest-projects',
      version: 1,
    })

    await expect(
      syncInvestmentProjectSearchProjection({
        client,
        municipalityId,
        now,
        recordId: '81000000-0000-4000-8000-000000000014',
        repository,
      }),
    ).resolves.toEqual({
      action: 'deleted',
      recordId: '81000000-0000-4000-8000-000000000014',
    })
    expect(client.deleteDocuments).toHaveBeenCalledWith(
      'invest-projects',
      [`${municipalityId}_81000000-0000-4000-8000-000000000014`],
      1,
    )
  })

  it('atomically rebuilds a sorted feature index', async () => {
    const repository = createInMemoryInvestmentProjectsRepository(fixture)
    const client = createClient()

    await expect(
      rebuildInvestmentProjectsSearchIndex({
        client,
        generation: 'proof_12345678',
        municipalities: [{ id: municipalityId, repository }],
        now,
      }),
    ).resolves.toEqual({
      indexedDocuments: 3,
      liveIndexUid: 'dosvit_invest-projects_v1',
    })
    expect(client.rebuildFeatureIndex).toHaveBeenCalledWith(
      expect.objectContaining({
        definition: { featureKey: 'invest-projects', version: 1 },
        generation: 'proof_12345678',
        documents: expect.arrayContaining([
          expect.objectContaining({
            recordId: '81000000-0000-4000-8000-000000000011',
          }),
        ]),
      }),
    )
  })
})
