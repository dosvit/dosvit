import type { RebuildFeatureIndexInput } from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import { createInMemoryDocumentsRepository } from './in-memory-repository'
import {
  createDocumentsSearchProjection,
  loadDocumentsSearchProjections,
  rebuildDocumentsSearchIndex,
  syncDocumentsSearchProjection,
} from './search-projection'
import { createDocumentsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000101'
const seededAt = new Date('2026-08-01T00:00:00.000Z')
const fixture = createDocumentsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  seededAt,
)
const repository = createInMemoryDocumentsRepository(fixture)

const task = {
  uid: 1,
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
} as const

const createClient = () => ({
  addOrUpdateDocuments: vi.fn(async () => task),
  deleteDocuments: vi.fn(async () => task),
  ensureFeatureIndex: vi.fn(async () => 'dosvit_documents_v1'),
  getIndexOrNull: vi.fn(async () => ({
    uid: 'dosvit_documents_v1',
    primaryKey: 'id',
  })),
  rebuildFeatureIndex: vi.fn(async (input: RebuildFeatureIndexInput) => ({
    liveIndexUid: 'dosvit_documents_v1',
    indexedDocuments: input.documents.length,
  })),
})

describe('Documents search projection', () => {
  it('projects stable identity, route, dates, and searchable taxonomy', async () => {
    const visible = await repository.findPublic(fixture.documents[0]?.id ?? '')
    if (!visible)
      throw new Error('Documents fixture must contain a public row.')

    expect(
      createDocumentsSearchProjection(municipalityId, visible),
    ).toMatchObject({
      id: `${municipalityId}_${visible.id}`,
      municipalityId,
      featureKey: 'documents',
      recordId: visible.id,
      path: visible.publicPath,
      title: visible.title,
      publishedAtUnix:
        Date.parse(`${visible.publicationDate}T00:00:00.000Z`) / 1_000,
      sourceVersion: Date.parse(visible.updatedAt),
      keywords: expect.arrayContaining([
        visible.type.title,
        `type:${visible.type.id}`,
        visible.businessStatus.title,
      ]),
    })
  })

  it('loads only rows satisfying the authoritative public file policy', async () => {
    const projections = await loadDocumentsSearchProjections(
      repository,
      municipalityId,
    )

    expect(projections).toHaveLength(2)
    expect(
      projections.some((projection) => projection.title.includes('Чернетка')),
    ).toBe(false)
  })

  it('removes stale documents after re-reading current public state', async () => {
    const draft = fixture.documents.find(
      (document) => document.state === 'draft',
    )
    if (!draft) throw new Error('Documents fixture must contain a draft.')
    const client = createClient()

    await expect(
      syncDocumentsSearchProjection({
        client,
        municipalityId,
        recordId: draft.id,
        repository,
      }),
    ).resolves.toEqual({ action: 'deleted', recordId: draft.id })
    expect(client.deleteDocuments).toHaveBeenCalledWith(
      'documents',
      [`${municipalityId}_${draft.id}`],
      1,
    )
  })

  it('atomically rebuilds one sorted multi-municipality index', async () => {
    const secondFixture = createDocumentsTestFixture(
      secondMunicipalityId,
      'Вигадана громада Веселка',
      seededAt,
    )
    const client = createClient()

    await expect(
      rebuildDocumentsSearchIndex({
        client,
        generation: 'testseed_20260801',
        municipalities: [
          { id: municipalityId, repository },
          {
            id: secondMunicipalityId,
            repository: createInMemoryDocumentsRepository(secondFixture),
          },
        ],
      }),
    ).resolves.toEqual({
      liveIndexUid: 'dosvit_documents_v1',
      indexedDocuments: 4,
    })
    const documents =
      client.rebuildFeatureIndex.mock.calls[0]?.[0].documents ?? []
    expect(documents.map((document) => document.id)).toEqual(
      [...documents]
        .map((document) => document.id)
        .sort((left, right) => left.localeCompare(right)),
    )
  })
})
