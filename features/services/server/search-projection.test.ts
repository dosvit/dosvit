import type { RebuildFeatureIndexInput } from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import { createInMemoryServicesRepository } from './in-memory-repository'
import {
  createServicesSearchProjection,
  loadServicesSearchProjections,
  rebuildServicesSearchIndex,
  servicesDocumentToPlainText,
  syncServicesSearchProjection,
} from './search-projection'
import { createServicesTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000101'
const seededAt = new Date('2026-08-01T00:00:00.000Z')
const fixture = createServicesTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  seededAt,
)
const repository = createInMemoryServicesRepository(fixture)

const task = {
  uid: 1,
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
} as const

const createClient = () => ({
  addOrUpdateDocuments: vi.fn(async () => task),
  deleteDocuments: vi.fn(async () => task),
  ensureFeatureIndex: vi.fn(async () => 'dosvit_services_v1'),
  getIndexOrNull: vi.fn(async () => ({
    uid: 'dosvit_services_v1',
    primaryKey: 'id',
  })),
  rebuildFeatureIndex: vi.fn(async (input: RebuildFeatureIndexInput) => ({
    liveIndexUid: 'dosvit_services_v1',
    indexedDocuments: input.documents.length,
  })),
})

describe('Services search projection', () => {
  it('extracts readable Tiptap text without link destinations', () => {
    expect(
      servicesDocumentToPlainText({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Подати заяву',
                marks: [
                  {
                    type: 'link',
                    attrs: { href: 'https://private.example.test/token' },
                  },
                ],
              },
              { type: 'hardBreak' },
              { type: 'text', text: 'особисто' },
            ],
          },
        ],
      }),
    ).toBe('Подати заяву\nособисто')
  })

  it('projects stable identity and only safe public service fields', async () => {
    const item = fixture.items.find(
      (candidate) =>
        candidate.state === 'published' && candidate.kind === 'internal',
    )
    if (!item?.slug) throw new Error('Public fixture item is missing.')
    const detail = await repository.findPublic(item.section.slug, item.slug)
    const section = await repository.findPublicSection(item.section.slug)
    if (!detail || !section) throw new Error('Public fixture view is missing.')

    expect(
      createServicesSearchProjection(municipalityId, item, detail, section),
    ).toMatchObject({
      id: `${municipalityId}_${item.id}`,
      municipalityId,
      featureKey: 'services',
      recordId: item.id,
      path: detail.publicPath,
      title: item.title,
      summary: `${detail.root.title} · ${detail.section.title}`,
      sourceVersion: Date.parse(item.updatedAt),
      keywords: expect.arrayContaining([
        detail.root.title,
        detail.section.title,
      ]),
    })
  })

  it('loads only published internal items with a public section path', async () => {
    const projections = await loadServicesSearchProjections(
      repository,
      municipalityId,
    )

    expect(projections).toHaveLength(1)
    expect(projections[0]?.title).toBe('Отримання тестового витягу')
    expect(
      projections.some((projection) => projection.title.includes('Зовнішній')),
    ).toBe(false)
    expect(
      projections.some((projection) => projection.title.includes('Чернетка')),
    ).toBe(false)
  })

  it('removes stale projections after re-reading current public state', async () => {
    const draft = fixture.items.find((item) => item.state === 'draft')
    if (!draft) throw new Error('Services fixture draft is missing.')
    const client = createClient()

    await expect(
      syncServicesSearchProjection({
        client,
        municipalityId,
        recordId: draft.id,
        repository,
      }),
    ).resolves.toEqual({ action: 'deleted', recordId: draft.id })
    expect(client.deleteDocuments).toHaveBeenCalledWith(
      'services',
      [`${municipalityId}_${draft.id}`],
      1,
    )
  })

  it('atomically rebuilds one sorted multi-municipality index', async () => {
    const secondFixture = createServicesTestFixture(
      secondMunicipalityId,
      'Вигадана громада Веселка',
      seededAt,
    )
    const client = createClient()

    await expect(
      rebuildServicesSearchIndex({
        client,
        generation: 'testseed_20260801',
        municipalities: [
          { id: municipalityId, repository },
          {
            id: secondMunicipalityId,
            repository: createInMemoryServicesRepository(secondFixture),
          },
        ],
      }),
    ).resolves.toEqual({
      liveIndexUid: 'dosvit_services_v1',
      indexedDocuments: 2,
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
