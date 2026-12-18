import {
  createProjectionDocumentId,
  type MeilisearchClient,
  type MeilisearchTask,
  type SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import {
  createSurveySearchOperations,
  type SurveySearchDataSource,
  type SurveySearchMunicipality,
} from './survey-operations'

const municipalityId = '10000000-0000-4000-8000-000000000011'
const secondMunicipalityId = '10000000-0000-4000-8000-000000000012'
const disabledMunicipalityId = '10000000-0000-4000-8000-000000000013'
const recordId = '20000000-0000-4000-8000-000000000011'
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
  surveyAccess: SurveySearchMunicipality['surveyAccess'] = 'enabled',
): SurveySearchMunicipality => ({ id, surveyAccess })

const projection = (
  tenantId: string,
  surveyId: string,
): SearchProjectionDocument => ({
  featureKey: 'survey',
  id: createProjectionDocumentId(tenantId, surveyId),
  keywords: ['active', 'Триває'],
  locale: 'uk-UA',
  municipalityId: tenantId,
  path: `/survey/show/${surveyId}`,
  publicationState: 'published',
  publishedAtUnix: 1_785_000_000,
  publicFromUnix: null,
  publicUntilUnix: null,
  recordId: surveyId,
  sourceVersion: 7,
  summary: 'Міський простір · Триває',
  text: 'Повністю вигадане публічне опитування',
  title: 'Вигадане опитування',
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
      async () => 'dosvit_survey_v1',
    ),
    getIndexOrNull: vi.fn<SearchClient['getIndexOrNull']>(async () => ({
      uid: 'dosvit_survey_v1',
      primaryKey: 'id',
    })),
    rebuildFeatureIndex: vi.fn<SearchClient['rebuildFeatureIndex']>(
      async ({ documents }) => ({
        liveIndexUid: 'dosvit_survey_v1',
        indexedDocuments: documents.length,
      }),
    ),
  }) satisfies SearchClient

const createDataSource = () =>
  ({
    findMunicipality: vi.fn<SurveySearchDataSource['findMunicipality']>(
      async () => null,
    ),
    listMunicipalities: vi.fn<SurveySearchDataSource['listMunicipalities']>(
      async () => [],
    ),
    readAllProjections: vi.fn<SurveySearchDataSource['readAllProjections']>(
      async () => [],
    ),
    readRecordProjection: vi.fn<SurveySearchDataSource['readRecordProjection']>(
      async () => null,
    ),
  }) satisfies SurveySearchDataSource

describe('Survey search operations', () => {
  it.each([
    { access: 'missing' as const, resolved: null },
    {
      access: 'disabled' as const,
      resolved: municipality(municipalityId, 'disabled'),
    },
  ])(
    'removes stale data without a tenant read when feature access is $access',
    async ({ access, resolved }) => {
      const client = createClient()
      const dataSource = createDataSource()
      dataSource.findMunicipality.mockResolvedValue(resolved)
      const operations = createSurveySearchOperations({
        client,
        dataSource,
        now: () => projectionClock,
      })

      await expect(
        operations.syncSurvey({ municipalityId, recordId }),
      ).resolves.toEqual({
        access,
        action: 'deleted',
        municipalityId,
        recordId,
      })
      expect(dataSource.readRecordProjection).not.toHaveBeenCalled()
    },
  )

  it('removes a stale document when the authoritative public projection is absent', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality.mockResolvedValue(municipality(municipalityId))
    dataSource.readRecordProjection.mockResolvedValue(null)
    const operations = createSurveySearchOperations({
      client,
      dataSource,
      now: () => projectionClock,
    })

    await expect(
      operations.syncSurvey({ municipalityId, recordId }),
    ).resolves.toEqual({
      access: 'enabled',
      action: 'deleted',
      municipalityId,
      recordId,
    })
    expect(client.deleteDocuments).toHaveBeenCalledWith(
      'survey',
      [createProjectionDocumentId(municipalityId, recordId)],
      1,
    )
    expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
  })

  it('rechecks enablement after the tenant read before upserting', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality
      .mockResolvedValueOnce(municipality(municipalityId))
      .mockResolvedValueOnce(municipality(municipalityId, 'disabled'))
    dataSource.readRecordProjection.mockResolvedValue(
      projection(municipalityId, recordId),
    )
    const operations = createSurveySearchOperations({
      client,
      dataSource,
      now: () => projectionClock,
    })

    await expect(
      operations.syncSurvey({ municipalityId, recordId }),
    ).resolves.toMatchObject({ access: 'disabled', action: 'deleted' })
    expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
  })

  it('upserts only the authoritative public projection at the operation clock', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    const document = projection(municipalityId, recordId)
    dataSource.findMunicipality.mockResolvedValue(municipality(municipalityId))
    dataSource.readRecordProjection.mockResolvedValue(document)
    const operations = createSurveySearchOperations({
      client,
      dataSource,
      now: () => projectionClock,
    })

    await expect(
      operations.syncSurvey({ municipalityId, recordId }),
    ).resolves.toEqual({
      access: 'enabled',
      action: 'upserted',
      municipalityId,
      recordId,
    })
    expect(dataSource.readRecordProjection).toHaveBeenCalledWith(
      municipality(municipalityId),
      recordId,
      projectionClock,
    )
    expect(client.ensureFeatureIndex).toHaveBeenCalledWith({
      featureKey: 'survey',
      version: 1,
    })
    expect(client.addOrUpdateDocuments).toHaveBeenCalledWith(
      'survey',
      [document],
      1,
    )
  })

  it('drops tenant documents when access changes during a rebuild read', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.listMunicipalities.mockResolvedValue([
      municipality(municipalityId),
    ])
    dataSource.readAllProjections.mockResolvedValue([
      projection(municipalityId, recordId),
    ])
    dataSource.findMunicipality.mockResolvedValue(
      municipality(municipalityId, 'disabled'),
    )
    const operations = createSurveySearchOperations({
      client,
      dataSource,
      now: () => projectionClock,
    })

    await expect(
      operations.rebuildSurvey({ generation: 'feature_change_12345678' }),
    ).resolves.toEqual({
      indexedDocuments: 0,
      indexedMunicipalities: 0,
      liveIndexUid: 'dosvit_survey_v1',
      skippedMunicipalities: 1,
    })
    expect(client.rebuildFeatureIndex).toHaveBeenCalledWith({
      definition: { featureKey: 'survey', version: 1 },
      generation: 'feature_change_12345678',
      documents: [],
    })
  })

  it('atomically rebuilds a sorted fleet projection with one clock and access rechecks', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    const now = vi.fn(() => projectionClock)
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
    const operations = createSurveySearchOperations({ client, dataSource, now })

    await expect(
      operations.rebuildSurvey({ generation: 'periodic_12345678' }),
    ).resolves.toEqual({
      indexedDocuments: 2,
      indexedMunicipalities: 2,
      liveIndexUid: 'dosvit_survey_v1',
      skippedMunicipalities: 1,
    })
    expect(now).toHaveBeenCalledOnce()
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
    expect(dataSource.readAllProjections).not.toHaveBeenCalledWith(
      municipality(disabledMunicipalityId, 'disabled'),
      projectionClock,
    )
    expect(client.rebuildFeatureIndex).toHaveBeenCalledOnce()
    const request = client.rebuildFeatureIndex.mock.calls[0]?.[0]
    expect(request?.documents.map(({ id }) => id)).toEqual(
      [...(request?.documents ?? [])]
        .map(({ id }) => id)
        .sort((left, right) => left.localeCompare(right)),
    )
  })
})
