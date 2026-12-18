import type { RebuildFeatureIndexInput } from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import { createInMemoryPetitionsRepository } from './in-memory-repository'
import {
  createPetitionsSearchProjection,
  loadPetitionsSearchProjections,
  rebuildPetitionsSearchIndex,
  syncPetitionsSearchProjection,
} from './search-projection'
import { createPetitionsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000101'
const fixture = createPetitionsTestFixture(municipalityId)

const task = {
  uid: 1,
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
} as const

const createClient = () => ({
  addOrUpdateDocuments: vi.fn(async () => task),
  deleteDocuments: vi.fn(async () => task),
  ensureFeatureIndex: vi.fn(async () => 'dosvit_petitions_v1'),
  getIndexOrNull: vi.fn(async () => ({
    uid: 'dosvit_petitions_v1',
    primaryKey: 'id',
  })),
  rebuildFeatureIndex: vi.fn(async (input: RebuildFeatureIndexInput) => ({
    liveIndexUid: 'dosvit_petitions_v1',
    indexedDocuments: input.documents.length,
  })),
})

describe('Petitions search projection', () => {
  it('projects public content, lifecycle, count, and responsible snapshots', async () => {
    const repository = createInMemoryPetitionsRepository(fixture)
    const petition = await repository.findPublic(
      fixture.ids.answeredPetition,
      fixture.clock,
    )
    if (!petition) throw new Error('Public Petition fixture is missing.')

    const projection = createPetitionsSearchProjection(municipalityId, petition)

    expect(projection).toMatchObject({
      id: `${municipalityId}_${petition.id}`,
      featureKey: 'petitions',
      recordId: petition.id,
      path: `/petitions/show/${petition.id}`,
      title: petition.title,
      summary: `${petition.category.label} · Отримала відповідь`,
      publishedAtUnix: Math.floor(Date.parse(petition.publishedAt) / 1_000),
      sourceVersion: Date.parse(petition.updatedAt),
    })
    expect(projection.text).toContain(
      'Повністю вигадана петиція з оприлюдненою відповіддю',
    )
    expect(projection.text).toContain('офіційна вигадана відповідь')
    expect(projection.text).toContain('Підписи: 3 із 3')
    expect(projection.text).toContain(petition.responsible?.title)
  })

  it('never copies author, submitter, or signer identity data', async () => {
    const petition = await createInMemoryPetitionsRepository(
      fixture,
    ).findPublic(fixture.ids.collectingPetition, fixture.clock)
    if (!petition) throw new Error('Public Petition fixture is missing.')

    const serialized = JSON.stringify(
      createPetitionsSearchProjection(municipalityId, petition),
    )
    const retained = fixture.petitions.find(
      ({ id }) => id === fixture.ids.collectingPetition,
    )
    if (!retained) throw new Error('Retained Petition fixture is missing.')

    for (const identity of [
      retained.author.displayName,
      retained.author.email,
      retained.author.phone,
      retained.submittedBy.displayName,
      retained.submittedBy.email,
      retained.submittedBy.phone,
      ...retained.votes.flatMap(({ actor }) => [
        actor.displayName,
        actor.email,
        actor.phone,
      ]),
    ]) {
      if (identity) expect(serialized).not.toContain(identity)
    }
  })

  it('loads all and only public lifecycle records', async () => {
    const projections = await loadPetitionsSearchProjections(
      createInMemoryPetitionsRepository(fixture),
      municipalityId,
      fixture.clock,
    )

    expect(projections).toHaveLength(5)
    expect(
      projections.some(
        ({ recordId }) => recordId === fixture.ids.pendingPetition,
      ),
    ).toBe(false)
    expect(
      projections.some(
        ({ recordId }) => recordId === fixture.ids.rejectedPetition,
      ),
    ).toBe(false)
  })

  it('re-reads visibility and removes stale private records', async () => {
    const client = createClient()

    await expect(
      syncPetitionsSearchProjection({
        client,
        municipalityId,
        now: fixture.clock,
        recordId: fixture.ids.pendingPetition,
        repository: createInMemoryPetitionsRepository(fixture),
      }),
    ).resolves.toEqual({
      action: 'deleted',
      recordId: fixture.ids.pendingPetition,
    })
    expect(client.deleteDocuments).toHaveBeenCalledWith(
      'petitions',
      [`${municipalityId}_${fixture.ids.pendingPetition}`],
      1,
    )
  })

  it('atomically rebuilds a sorted fleet index at one fixed clock', async () => {
    const client = createClient()

    await expect(
      rebuildPetitionsSearchIndex({
        client,
        generation: 'testseed_20260801',
        municipalities: [
          {
            id: municipalityId,
            repository: createInMemoryPetitionsRepository(fixture),
          },
          {
            id: secondMunicipalityId,
            repository: createInMemoryPetitionsRepository(
              createPetitionsTestFixture(secondMunicipalityId),
            ),
          },
        ],
        now: fixture.clock,
      }),
    ).resolves.toMatchObject({
      liveIndexUid: 'dosvit_petitions_v1',
      indexedDocuments: 8,
    })
    const request = client.rebuildFeatureIndex.mock.calls[0]?.[0]
    expect(request?.documents.map((document) => document.id)).toEqual(
      [...(request?.documents ?? [])]
        .map((document) => document.id)
        .sort((left, right) => left.localeCompare(right)),
    )
  })
})
