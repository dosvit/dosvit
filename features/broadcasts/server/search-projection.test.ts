import type { RebuildFeatureIndexInput } from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import { createInMemoryBroadcastsRepository } from './in-memory-repository'
import {
  createBroadcastsSearchProjection,
  loadBroadcastsSearchProjections,
  rebuildBroadcastsSearchIndex,
  syncBroadcastsSearchProjection,
} from './search-projection'
import { createBroadcastsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000101'
const seededAt = new Date('2026-08-01T00:00:00.000Z')
const fixture = createBroadcastsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  seededAt,
)
const visible = fixture.videos.find(
  (video) => video.kind === 'board_meeting' && video.state === 'published',
)
const draft = fixture.videos.find((video) => video.state === 'draft')
if (!visible || !draft) {
  throw new Error('Broadcasts fixture must cover published and draft videos.')
}

const task = {
  uid: 1,
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
} as const

const createClient = () => ({
  addOrUpdateDocuments: vi.fn(async () => task),
  deleteDocuments: vi.fn(async () => task),
  ensureFeatureIndex: vi.fn(async () => 'dosvit_broadcasts_v1'),
  getIndexOrNull: vi.fn(async () => ({
    uid: 'dosvit_broadcasts_v1',
    primaryKey: 'id',
  })),
  rebuildFeatureIndex: vi.fn(async (input: RebuildFeatureIndexInput) => ({
    liveIndexUid: 'dosvit_broadcasts_v1',
    indexedDocuments: input.documents.length,
  })),
})

describe('Broadcasts search projection', () => {
  it('projects stable public identity, route, dates, and governance labels', () => {
    const projection = createBroadcastsSearchProjection(municipalityId, visible)

    expect(projection).toMatchObject({
      id: `${municipalityId}_${visible.id}`,
      municipalityId,
      featureKey: 'broadcasts',
      recordId: visible.id,
      path: `/broadcasts/${visible.id}`,
      title: visible.title,
      summary: 'Засідання ради',
      publishedAtUnix: Math.floor(Date.parse(visible.eventAt) / 1_000),
      updatedAtUnix: Math.floor(Date.parse(visible.updatedAt) / 1_000),
      sourceVersion: Date.parse(visible.updatedAt),
    })
    expect(projection.text).toContain(visible.description)
    expect(projection.keywords).toEqual(
      expect.arrayContaining([
        'board_meeting',
        'Засідання ради',
        visible.convocation?.title,
      ]),
    )
  })

  it('loads both kinds while excluding every private lifecycle state', async () => {
    const projections = await loadBroadcastsSearchProjections(
      createInMemoryBroadcastsRepository(fixture),
      municipalityId,
    )

    expect(projections).toHaveLength(3)
    expect(
      projections.some((projection) => projection.recordId === draft.id),
    ).toBe(false)
    expect(
      new Set(projections.map((projection) => projection.summary)),
    ).toEqual(new Set(['Засідання ради', 'Оглядова камера']))
  })

  it('re-reads current public state and removes stale documents', async () => {
    const client = createClient()

    await expect(
      syncBroadcastsSearchProjection({
        client,
        municipalityId,
        recordId: draft.id,
        repository: createInMemoryBroadcastsRepository(fixture),
      }),
    ).resolves.toEqual({ action: 'deleted', recordId: draft.id })
    expect(client.deleteDocuments).toHaveBeenCalledWith(
      'broadcasts',
      [`${municipalityId}_${draft.id}`],
      1,
    )
  })

  it('upserts a public record into the canonical live index', async () => {
    const client = createClient()

    await expect(
      syncBroadcastsSearchProjection({
        client,
        municipalityId,
        recordId: visible.id,
        repository: createInMemoryBroadcastsRepository(fixture),
      }),
    ).resolves.toEqual({ action: 'upserted', recordId: visible.id })
    expect(client.ensureFeatureIndex).toHaveBeenCalledWith({
      featureKey: 'broadcasts',
      version: 1,
    })
  })

  it('atomically rebuilds a sorted multi-municipality index', async () => {
    const secondFixture = createBroadcastsTestFixture(
      secondMunicipalityId,
      'Вигадана громада Веселка',
      seededAt,
    )
    const client = createClient()

    await expect(
      rebuildBroadcastsSearchIndex({
        client,
        generation: 'testseed_20260801',
        municipalities: [
          {
            id: municipalityId,
            repository: createInMemoryBroadcastsRepository(fixture),
          },
          {
            id: secondMunicipalityId,
            repository: createInMemoryBroadcastsRepository(secondFixture),
          },
        ],
      }),
    ).resolves.toMatchObject({
      liveIndexUid: 'dosvit_broadcasts_v1',
      indexedDocuments: 6,
    })
    const request = client.rebuildFeatureIndex.mock.calls[0]?.[0]
    expect(request?.definition).toEqual({
      featureKey: 'broadcasts',
      version: 1,
    })
    expect(request?.documents.map((document) => document.id)).toEqual(
      [...(request?.documents ?? [])]
        .map((document) => document.id)
        .sort((left, right) => left.localeCompare(right)),
    )
  })
})
