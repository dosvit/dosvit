import {
  assertSearchProjectionDocument,
  type RebuildFeatureIndexInput,
} from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import { createInMemoryEnterprisesRegistryRepository } from './in-memory-repository'
import {
  createEnterprisesRegistrySearchProjection,
  loadEnterprisesRegistrySearchProjections,
  rebuildEnterprisesRegistrySearchIndex,
  syncEnterprisesRegistrySearchProjection,
} from './search-projection'
import { createEnterprisesRegistryTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000101'
const seededAt = new Date('2026-01-01T00:00:00.000Z')
const fixture = createEnterprisesRegistryTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  seededAt,
)

const task = {
  uid: 1,
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
} as const

const createClient = () => ({
  addOrUpdateDocuments: vi.fn(async () => task),
  deleteDocuments: vi.fn(async () => task),
  ensureFeatureIndex: vi.fn(async () => 'dosvit_enterprises_registry_v1'),
  getIndexOrNull: vi.fn(async () => ({
    uid: 'dosvit_enterprises_registry_v1',
    primaryKey: 'id',
  })),
  rebuildFeatureIndex: vi.fn(async (input: RebuildFeatureIndexInput) => ({
    liveIndexUid: 'dosvit_enterprises_registry_v1',
    indexedDocuments: input.documents.length,
  })),
})

describe('Enterprises Registry public search projection', () => {
  it('projects only public directory content with stable tenant identity', async () => {
    const source = fixture.enterprises[0]
    if (!source) throw new Error('Active enterprise fixture is missing')
    const enterprise = await createInMemoryEnterprisesRegistryRepository(
      fixture,
    ).findPublic(source.slug)
    if (!enterprise) throw new Error('Public enterprise fixture is missing')

    const projection = createEnterprisesRegistrySearchProjection(
      municipalityId,
      enterprise,
    )

    expect(() =>
      assertSearchProjectionDocument(projection, 'enterprises-registry'),
    ).not.toThrow()
    expect(projection).toMatchObject({
      id: `${municipalityId}_${enterprise.id}`,
      municipalityId,
      featureKey: 'enterprises-registry',
      recordId: enterprise.id,
      visibility: 'public',
      publicationState: 'published',
      path: enterprise.publicPath,
      title: enterprise.title,
      summary: `${enterprise.sector.title} · ${enterprise.ownershipType.title}`,
      sourceVersion: Date.parse(enterprise.updatedAt),
    })
    expect(projection.text).toContain(enterprise.description)
    expect(projection.text).toContain(enterprise.address.street)
    expect(projection.text).toContain('Тестовий продукт')
    expect(projection.keywords).toContain(enterprise.edrpou)

    const serialized = JSON.stringify(projection)
    expect(serialized).not.toContain(enterprise.emails[0])
    expect(serialized).not.toContain(enterprise.phones[0])
    expect(serialized).not.toContain(enterprise.website)
    expect(serialized).not.toContain(enterprise.managerName)
  })

  it('loads all and only active records and public active offerings', async () => {
    const active = fixture.enterprises[0]
    const inactive = fixture.enterprises[1]
    if (!active || !inactive)
      throw new Error('Enterprise fixture is incomplete')
    const sourceOffering = active.offerings[0]
    if (!sourceOffering) throw new Error('Active offering fixture is missing')
    const privateOffering = {
      ...sourceOffering,
      id: '30000000-0000-4000-8000-000000000098',
      status: 'inactive' as const,
      title: 'Прихована тестова пропозиція',
    }
    const repository = createInMemoryEnterprisesRegistryRepository({
      ...fixture,
      enterprises: [
        { ...active, offerings: [...active.offerings, privateOffering] },
        inactive,
      ],
    })

    const projections = await loadEnterprisesRegistrySearchProjections(
      repository,
      municipalityId,
    )
    const serialized = JSON.stringify(projections)

    expect(projections).toHaveLength(1)
    expect(projections[0]?.recordId).toBe(active.id)
    expect(serialized).not.toContain(inactive.title)
    expect(serialized).not.toContain(privateOffering.title)
  })

  it('re-reads public visibility and deletes a stale inactive document', async () => {
    const inactive = fixture.enterprises[1]
    if (!inactive) throw new Error('Inactive enterprise fixture is missing')
    const client = createClient()

    await expect(
      syncEnterprisesRegistrySearchProjection({
        client,
        municipalityId,
        recordId: inactive.id,
        repository: createInMemoryEnterprisesRegistryRepository(fixture),
      }),
    ).resolves.toEqual({ action: 'deleted', recordId: inactive.id })
    expect(client.deleteDocuments).toHaveBeenCalledWith(
      'enterprises-registry',
      [`${municipalityId}_${inactive.id}`],
      1,
    )
    expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
  })

  it('atomically rebuilds a sorted multi-municipality public index', async () => {
    const secondFixture = createEnterprisesRegistryTestFixture(
      secondMunicipalityId,
      'Вигадана громада Веселка',
      seededAt,
    )
    const client = createClient()

    await expect(
      rebuildEnterprisesRegistrySearchIndex({
        client,
        generation: 'testseed_20260801',
        municipalities: [
          {
            id: municipalityId,
            repository: createInMemoryEnterprisesRegistryRepository(fixture),
          },
          {
            id: secondMunicipalityId,
            repository:
              createInMemoryEnterprisesRegistryRepository(secondFixture),
          },
        ],
      }),
    ).resolves.toEqual({
      liveIndexUid: 'dosvit_enterprises_registry_v1',
      indexedDocuments: 2,
    })
    const request = client.rebuildFeatureIndex.mock.calls[0]?.[0]
    expect(request?.documents.map(({ id }) => id)).toEqual(
      [...(request?.documents ?? [])]
        .map(({ id }) => id)
        .sort((left, right) => left.localeCompare(right)),
    )
  })
})
