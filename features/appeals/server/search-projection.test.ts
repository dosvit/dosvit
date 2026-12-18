import type { RebuildFeatureIndexInput } from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import { createInMemoryAppealsRepository } from './in-memory-repository'
import {
  appealHtmlToPlainText,
  createAppealsSearchProjection,
  loadAppealsSearchProjections,
  rebuildAppealsSearchIndex,
  syncAppealsSearchProjection,
} from './search-projection'
import { createAppealsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000101'
const seededAt = new Date('2026-01-01T00:00:00.000Z')
const fixture = createAppealsTestFixture(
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
  ensureFeatureIndex: vi.fn(async () => 'dosvit_appeals_v1'),
  getIndexOrNull: vi.fn(async () => ({
    uid: 'dosvit_appeals_v1',
    primaryKey: 'id',
  })),
  rebuildFeatureIndex: vi.fn(async (input: RebuildFeatureIndexInput) => ({
    liveIndexUid: 'dosvit_appeals_v1',
    indexedDocuments: input.documents.length,
  })),
})

describe('Appeals search projection', () => {
  it('converts sanitized rich text HTML into bounded visible text', () => {
    expect(
      appealHtmlToPlainText(
        '<h2>Заголовок &amp; тест</h2><p>Рядок&nbsp;один<br>Рядок два</p>',
      ),
    ).toBe('Заголовок & тест\nРядок один\nРядок два')
  })

  it('projects only public-safe fields and omits author/private address data', async () => {
    const repository = createInMemoryAppealsRepository(fixture)
    const appeal = await repository.findPublic(fixture.ids.resolvedAppeal)
    if (!appeal) throw new Error('Public Appeal fixture is missing.')

    const projection = createAppealsSearchProjection(municipalityId, appeal)
    const retained = fixture.appeals.find(
      (record) => record.id === fixture.ids.resolvedAppeal,
    )
    if (!retained) throw new Error('Retained Appeal fixture is missing.')

    expect(projection).toMatchObject({
      id: `${municipalityId}_${appeal.id}`,
      featureKey: 'appeals',
      recordId: appeal.id,
      path: `/appeals/list/${appeal.id}`,
      title: `Звернення №${appeal.number}`,
      summary: `${appeal.topic.label} · ${appeal.status.label}`,
      publishedAtUnix: Math.floor(Date.parse(appeal.createdAt) / 1_000),
      sourceVersion: Date.parse(appeal.updatedAt),
    })
    expect(projection.text).toContain('Вигадану проблему успішно вирішено')
    expect(projection.text).toContain(appeal.publicAddress?.displayLabel)
    const serialized = JSON.stringify(projection)
    expect(serialized).not.toContain(retained.author.email)
    expect(serialized).not.toContain(retained.author.phone)
    expect(serialized).not.toContain(retained.address?.displayLabel)
    expect(serialized).not.toContain(retained.address?.street)
  })

  it('loads all and only public workflow records', async () => {
    const projections = await loadAppealsSearchProjections(
      createInMemoryAppealsRepository(fixture),
      municipalityId,
    )

    expect(projections).toHaveLength(3)
    expect(
      projections.some(
        (projection) => projection.recordId === fixture.ids.privateAppeal,
      ),
    ).toBe(false)
  })

  it('re-reads visibility and removes stale private records', async () => {
    const client = createClient()

    await expect(
      syncAppealsSearchProjection({
        client,
        municipalityId,
        recordId: fixture.ids.privateAppeal,
        repository: createInMemoryAppealsRepository(fixture),
      }),
    ).resolves.toEqual({
      action: 'deleted',
      recordId: fixture.ids.privateAppeal,
    })
    expect(client.deleteDocuments).toHaveBeenCalledWith(
      'appeals',
      [`${municipalityId}_${fixture.ids.privateAppeal}`],
      1,
    )
  })

  it('atomically rebuilds a sorted fleet index including zero-result tenants', async () => {
    const secondFixture = createAppealsTestFixture(
      secondMunicipalityId,
      'Вигадана громада Веселка',
      seededAt,
    )
    const client = createClient()

    await expect(
      rebuildAppealsSearchIndex({
        client,
        generation: 'testseed_20260801',
        municipalities: [
          {
            id: municipalityId,
            repository: createInMemoryAppealsRepository(fixture),
          },
          {
            id: secondMunicipalityId,
            repository: createInMemoryAppealsRepository(secondFixture),
          },
        ],
      }),
    ).resolves.toMatchObject({
      liveIndexUid: 'dosvit_appeals_v1',
      indexedDocuments: 3,
    })
    const request = client.rebuildFeatureIndex.mock.calls[0]?.[0]
    expect(request?.documents.map((document) => document.id)).toEqual(
      [...(request?.documents ?? [])]
        .map((document) => document.id)
        .sort((left, right) => left.localeCompare(right)),
    )
  })
})
