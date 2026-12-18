import {
  createProjectionDocumentId,
  type MeilisearchClient,
  type MeilisearchTask,
  type SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import {
  createInvestmentProjectsSearchOperations,
  type InvestmentProjectsSearchDataSource,
  type InvestmentProjectsSearchMunicipality,
} from './investment-projects-operations'

const municipalityId = '10000000-0000-4000-8000-000000000011'
const secondMunicipalityId = '10000000-0000-4000-8000-000000000012'
const disabledMunicipalityId = '10000000-0000-4000-8000-000000000013'
const recordId = '81000000-0000-4000-8000-000000000011'
const projectionClock = new Date('2026-08-01T00:00:00.000Z')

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
  investmentProjectsAccess: InvestmentProjectsSearchMunicipality['investmentProjectsAccess'] = 'enabled',
): InvestmentProjectsSearchMunicipality => ({
  id,
  investmentProjectsAccess,
})

const projection = (
  tenantId: string,
  projectId: string,
): SearchProjectionDocument => ({
  featureKey: 'invest-projects',
  id: createProjectionDocumentId(tenantId, projectId),
  keywords: ['implementing', 'Реалізується'],
  locale: 'uk-UA',
  municipalityId: tenantId,
  path: `/invest-projects/project-${projectId}`,
  publicationState: 'published',
  publishedAtUnix: null,
  publicFromUnix: null,
  publicUntilUnix: null,
  recordId: projectId,
  sourceVersion: 7,
  summary: 'Вигадана категорія · Реалізується',
  text: 'Повністю вигаданий публічний інвестиційний проєкт',
  title: 'Вигаданий інвестиційний проєкт',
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

const createDataSource = () =>
  ({
    findMunicipality: vi.fn<
      InvestmentProjectsSearchDataSource['findMunicipality']
    >(async () => null),
    listMunicipalities: vi.fn<
      InvestmentProjectsSearchDataSource['listMunicipalities']
    >(async () => []),
    readAllProjections: vi.fn<
      InvestmentProjectsSearchDataSource['readAllProjections']
    >(async () => []),
    readRecordProjection: vi.fn<
      InvestmentProjectsSearchDataSource['readRecordProjection']
    >(async () => null),
  }) satisfies InvestmentProjectsSearchDataSource

describe('Investment Projects search operations', () => {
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
      const operations = createInvestmentProjectsSearchOperations({
        client,
        dataSource,
        now: () => projectionClock,
      })

      await expect(
        operations.syncProject({ municipalityId, recordId }),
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
    const operations = createInvestmentProjectsSearchOperations({
      client,
      dataSource,
      now: () => projectionClock,
    })

    await expect(
      operations.syncProject({ municipalityId, recordId }),
    ).resolves.toMatchObject({ access: 'disabled', action: 'deleted' })
    expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
  })

  it('initializes once and upserts only the authoritative public projection', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality.mockResolvedValue(municipality(municipalityId))
    dataSource.readRecordProjection.mockResolvedValue(
      projection(municipalityId, recordId),
    )
    const operations = createInvestmentProjectsSearchOperations({
      client,
      dataSource,
      now: () => projectionClock,
    })

    await expect(
      operations.syncProject({ municipalityId, recordId }),
    ).resolves.toMatchObject({ access: 'enabled', action: 'upserted' })
    expect(dataSource.readRecordProjection).toHaveBeenCalledWith(
      municipality(municipalityId),
      recordId,
      projectionClock,
    )
    expect(client.ensureFeatureIndex).toHaveBeenCalledWith({
      featureKey: 'invest-projects',
      version: 1,
    })
  })

  it('rebuilds one sorted index with one clock and skips disabled municipalities', async () => {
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
    const operations = createInvestmentProjectsSearchOperations({
      client,
      dataSource,
      now: () => projectionClock,
    })

    await expect(
      operations.rebuildInvestmentProjects({
        generation: 'periodic_12345678',
      }),
    ).resolves.toEqual({
      indexedDocuments: 2,
      indexedMunicipalities: 2,
      liveIndexUid: 'dosvit_invest-projects_v1',
      skippedMunicipalities: 1,
    })
    expect(dataSource.readAllProjections).toHaveBeenNthCalledWith(
      1,
      municipality(secondMunicipalityId),
      projectionClock,
    )
    expect(dataSource.readAllProjections).toHaveBeenNthCalledWith(
      2,
      municipality(municipalityId),
      projectionClock,
    )
  })
})
