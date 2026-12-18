import {
  createProjectionDocumentId,
  type MeilisearchClient,
  type MeilisearchTask,
  type SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import {
  createEnterprisesRegistrySearchOperations,
  type EnterprisesRegistrySearchDataSource,
  type EnterprisesRegistrySearchMunicipality,
} from './enterprises-registry-operations'

const municipalityId = '10000000-0000-4000-8000-000000000011'
const secondMunicipalityId = '10000000-0000-4000-8000-000000000012'
const disabledMunicipalityId = '10000000-0000-4000-8000-000000000013'
const changingMunicipalityId = '10000000-0000-4000-8000-000000000014'
const recordId = '30000000-0000-4000-8000-000000000011'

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
  enterprisesRegistryAccess: EnterprisesRegistrySearchMunicipality['enterprisesRegistryAccess'] = 'enabled',
): EnterprisesRegistrySearchMunicipality => ({
  id,
  enterprisesRegistryAccess,
})

const projection = (
  tenantId: string,
  enterpriseId: string,
): SearchProjectionDocument => ({
  featureKey: 'enterprises-registry',
  id: createProjectionDocumentId(tenantId, enterpriseId),
  keywords: ['active', 'property-type:communal'],
  locale: 'uk-UA',
  municipalityId: tenantId,
  path: `/enterprises-registry/${enterpriseId}`,
  publicationState: 'published',
  publishedAtUnix: 1_785_000_000,
  publicFromUnix: 1_785_000_000,
  publicUntilUnix: null,
  recordId: enterpriseId,
  sourceVersion: 7,
  summary: 'Вигадана галузь · Комунальне підприємство',
  text: 'Повністю вигадане публічне підприємство',
  title: 'Вигадане підприємство',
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
      async () => 'dosvit_enterprises_registry_v1',
    ),
    getIndexOrNull: vi.fn<SearchClient['getIndexOrNull']>(async () => ({
      uid: 'dosvit_enterprises_registry_v1',
      primaryKey: 'id',
    })),
    rebuildFeatureIndex: vi.fn<SearchClient['rebuildFeatureIndex']>(
      async ({ documents }) => ({
        liveIndexUid: 'dosvit_enterprises_registry_v1',
        indexedDocuments: documents.length,
      }),
    ),
  }) satisfies SearchClient

const createDataSource = () =>
  ({
    findMunicipality: vi.fn<
      EnterprisesRegistrySearchDataSource['findMunicipality']
    >(async () => null),
    listMunicipalities: vi.fn<
      EnterprisesRegistrySearchDataSource['listMunicipalities']
    >(async () => []),
    readAllProjections: vi.fn<
      EnterprisesRegistrySearchDataSource['readAllProjections']
    >(async () => []),
    readRecordProjection: vi.fn<
      EnterprisesRegistrySearchDataSource['readRecordProjection']
    >(async () => null),
  }) satisfies EnterprisesRegistrySearchDataSource

describe('Enterprises Registry search operations', () => {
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
      const operations = createEnterprisesRegistrySearchOperations({
        client,
        dataSource,
      })

      await expect(
        operations.syncEnterprise({ municipalityId, recordId }),
      ).resolves.toEqual({
        access,
        action: 'deleted',
        municipalityId,
        recordId,
      })
      expect(dataSource.readRecordProjection).not.toHaveBeenCalled()
      expect(client.deleteDocuments).toHaveBeenCalledWith(
        'enterprises-registry',
        [createProjectionDocumentId(municipalityId, recordId)],
        1,
      )
    },
  )

  it.each([
    {
      finalAccess: 'disabled' as const,
      finalMunicipality: municipality(municipalityId, 'disabled'),
    },
    { finalAccess: 'missing' as const, finalMunicipality: null },
  ])(
    'rechecks $finalAccess access after the tenant read before upserting',
    async ({ finalAccess, finalMunicipality }) => {
      const client = createClient()
      const dataSource = createDataSource()
      dataSource.findMunicipality
        .mockResolvedValueOnce(municipality(municipalityId))
        .mockResolvedValueOnce(finalMunicipality)
      dataSource.readRecordProjection.mockResolvedValue(
        projection(municipalityId, recordId),
      )
      const operations = createEnterprisesRegistrySearchOperations({
        client,
        dataSource,
      })

      await expect(
        operations.syncEnterprise({ municipalityId, recordId }),
      ).resolves.toMatchObject({ access: finalAccess, action: 'deleted' })
      expect(dataSource.readRecordProjection).toHaveBeenCalledOnce()
      expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
    },
  )

  it('deletes a stale document when the authoritative public read is empty', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality.mockResolvedValue(municipality(municipalityId))
    dataSource.readRecordProjection.mockResolvedValue(null)
    const operations = createEnterprisesRegistrySearchOperations({
      client,
      dataSource,
    })

    await expect(
      operations.syncEnterprise({ municipalityId, recordId }),
    ).resolves.toEqual({
      access: 'enabled',
      action: 'deleted',
      municipalityId,
      recordId,
    })
    expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
  })

  it('initializes once and upserts only an authoritative public projection', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality.mockResolvedValue(municipality(municipalityId))
    dataSource.readRecordProjection.mockResolvedValue(
      projection(municipalityId, recordId),
    )
    const operations = createEnterprisesRegistrySearchOperations({
      client,
      dataSource,
    })

    await expect(
      operations.syncEnterprise({ municipalityId, recordId }),
    ).resolves.toMatchObject({ access: 'enabled', action: 'upserted' })
    await expect(
      operations.syncEnterprise({ municipalityId, recordId }),
    ).resolves.toMatchObject({ access: 'enabled', action: 'upserted' })
    expect(dataSource.readRecordProjection).toHaveBeenCalledWith(
      municipality(municipalityId),
      recordId,
    )
    expect(client.ensureFeatureIndex).toHaveBeenCalledOnce()
    expect(client.ensureFeatureIndex).toHaveBeenCalledWith({
      featureKey: 'enterprises-registry',
      version: 1,
    })
  })

  it('atomically rebuilds one sorted fleet index and rechecks each tenant read', async () => {
    const client = createClient()
    const dataSource = createDataSource()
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
      projection(resolved.id, recordId),
    ])
    const operations = createEnterprisesRegistrySearchOperations({
      client,
      dataSource,
    })

    await expect(
      operations.rebuildEnterprisesRegistry({
        generation: 'periodic_12345678',
      }),
    ).resolves.toEqual({
      indexedDocuments: 2,
      indexedMunicipalities: 2,
      liveIndexUid: 'dosvit_enterprises_registry_v1',
      skippedMunicipalities: 2,
    })
    expect(dataSource.readAllProjections).not.toHaveBeenCalledWith(
      municipality(disabledMunicipalityId, 'disabled'),
    )
    expect(dataSource.readAllProjections).toHaveBeenCalledWith(
      municipality(changingMunicipalityId),
    )
    const request = client.rebuildFeatureIndex.mock.calls[0]?.[0]
    expect(request?.documents.map(({ id }) => id)).toEqual(
      [...(request?.documents ?? [])]
        .map(({ id }) => id)
        .sort((left, right) => left.localeCompare(right)),
    )
    expect(request).toMatchObject({
      definition: { featureKey: 'enterprises-registry', version: 1 },
      generation: 'periodic_12345678',
    })
    expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
    expect(client.deleteDocuments).not.toHaveBeenCalled()
  })
})
