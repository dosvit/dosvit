import type { StaticPageAdminDetail } from '@dosvit/contracts/static-pages'
import {
  type RebuildFeatureIndexInput,
  SEARCH_PROJECTION_TEXT_MAX_LENGTH,
} from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'
import {
  isStaticPagePublicAt,
  isStaticPageSearchCandidate,
} from './publication-policy'
import { createInMemoryStaticPagesRepository } from './repository'
import {
  createStaticPageSearchProjection,
  loadStaticPageSearchProjections,
  rebuildStaticPagesSearchIndex,
  staticPageDocumentToPlainText,
  syncStaticPageSearchProjection,
} from './search-projection'
import { createStaticPagesTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000101'
const seededAt = new Date('2026-01-01T00:00:00.000Z')
const fixture = createStaticPagesTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  seededAt,
)
const groupedPage = fixture.pages[0]
if (!groupedPage) {
  throw new Error('Fixture must contain a grouped page.')
}

const completedTask = {
  uid: 1,
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
} as const

const pageWithInlineText = (
  chunks: readonly string[],
): StaticPageAdminDetail => ({
  ...groupedPage,
  body: {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: chunks.map((text) => ({ type: 'text' as const, text })),
      },
    ],
  },
})

describe('Static Pages search publication policy', () => {
  const publishedPage = groupedPage as StaticPageAdminDetail

  it('uses the same state, publication-time, and active-group rule as public reads', () => {
    expect(isStaticPageSearchCandidate(publishedPage)).toBe(true)
    expect(
      isStaticPagePublicAt(publishedPage, new Date('2026-01-01T00:00:00.000Z')),
    ).toBe(true)
    expect(
      isStaticPagePublicAt(
        { ...publishedPage, publishedAt: '2099-01-01T00:00:00.000Z' },
        new Date('2026-01-01T00:00:00.000Z'),
      ),
    ).toBe(false)
    expect(
      isStaticPageSearchCandidate({
        ...publishedPage,
        group: publishedPage.group
          ? { ...publishedPage.group, isActive: false }
          : null,
      }),
    ).toBe(false)
  })

  it('keeps a future publication indexed but time-gated', () => {
    const projection = createStaticPageSearchProjection(municipalityId, {
      ...publishedPage,
      publishedAt: '2099-01-01T00:00:00.000Z',
    })

    expect(projection).toMatchObject({
      publicationState: 'published',
      visibility: 'public',
      publicFromUnix: 4_070_908_800,
      publishedAtUnix: 4_070_908_800,
    })
  })

  it('never exposes a sub-second scheduled publication early', () => {
    const publishedAt = '2099-01-01T00:00:00.999Z'
    const publishedAtMilliseconds = Date.parse(publishedAt)
    const projection = createStaticPageSearchProjection(municipalityId, {
      ...publishedPage,
      publishedAt,
    })

    expect(
      isStaticPagePublicAt(
        { ...publishedPage, publishedAt },
        new Date('2099-01-01T00:00:00.998Z'),
      ),
    ).toBe(false)
    expect(
      isStaticPagePublicAt(
        { ...publishedPage, publishedAt },
        new Date(publishedAt),
      ),
    ).toBe(true)
    expect(projection).toMatchObject({
      publishedAtUnix: Math.floor(publishedAtMilliseconds / 1_000),
      publicFromUnix: Math.ceil(publishedAtMilliseconds / 1_000),
    })
    expect((projection?.publicFromUnix ?? 0) * 1_000).toBeGreaterThanOrEqual(
      publishedAtMilliseconds,
    )
  })
})

describe('Static Pages projection shape', () => {
  it('extracts readable Tiptap text without markup or link destinations', () => {
    expect(staticPageDocumentToPlainText(groupedPage.body)).toBe(
      'Це повторюваний тестовий матеріал для Вигадана тестова громада.\nПеревірити правила тестового простору перед роботою.',
    )
  })

  it('derives stable tenant identity, canonical path, and source version', () => {
    const projection = createStaticPageSearchProjection(
      municipalityId,
      groupedPage,
    )

    expect(projection).toMatchObject({
      id: `${municipalityId}_${groupedPage.id}`,
      municipalityId,
      featureKey: 'static-pages',
      recordId: groupedPage.id,
      locale: 'uk-UA',
      path: '/useful-info/yak-otrymaty-testovu-dovidku',
      sourceVersion: seededAt.getTime(),
      updatedAtUnix: Math.floor(seededAt.getTime() / 1_000),
    })
  })

  it('keeps exact-limit multi-node text and truncates longer valid text', () => {
    const exact = createStaticPageSearchProjection(
      municipalityId,
      pageWithInlineText([
        'a'.repeat(50_000),
        'b'.repeat(SEARCH_PROJECTION_TEXT_MAX_LENGTH - 50_000),
      ]),
    )
    const over = createStaticPageSearchProjection(
      municipalityId,
      pageWithInlineText([
        'a'.repeat(50_000),
        'b'.repeat(SEARCH_PROJECTION_TEXT_MAX_LENGTH - 49_999),
      ]),
    )

    expect(exact?.text.length).toBe(SEARCH_PROJECTION_TEXT_MAX_LENGTH)
    expect(over?.text.length).toBe(SEARCH_PROJECTION_TEXT_MAX_LENGTH)
    expect(over?.text).toBe(
      `${'a'.repeat(50_000)}${'b'.repeat(
        SEARCH_PROJECTION_TEXT_MAX_LENGTH - 50_000,
      )}`,
    )
  })

  it('does not split a surrogate pair at the projection text boundary', () => {
    const prefix = 'a'.repeat(SEARCH_PROJECTION_TEXT_MAX_LENGTH - 1)
    const projection = createStaticPageSearchProjection(
      municipalityId,
      pageWithInlineText([prefix, '😀tail']),
    )

    expect(projection?.text).toBe(prefix)
    expect(projection?.text).not.toMatch(/[\uD800-\uDFFF]/u)
  })

  it('loads only published pages outside inactive groups', async () => {
    const repository = createInMemoryStaticPagesRepository(fixture)
    const projections = await loadStaticPageSearchProjections(
      repository,
      municipalityId,
    )

    expect(projections).toHaveLength(2)
    expect(projections.map((projection) => projection.title)).toEqual([
      'Як отримати тестову довідку',
      'Правила тестового простору',
    ])
    expect(
      projections.every(
        (projection) => projection.municipalityId === municipalityId,
      ),
    ).toBe(true)
  })
})

describe('Static Pages projection reconciliation', () => {
  it('re-reads authoritative current state instead of trusting an event payload', async () => {
    const repository = createInMemoryStaticPagesRepository(fixture)
    const addOrUpdateDocuments = vi.fn(async () => completedTask)
    const ensureFeatureIndex = vi.fn(async () => 'dosvit_static_pages_v1')
    const client = {
      addOrUpdateDocuments,
      deleteDocuments: vi.fn(async () => completedTask),
      ensureFeatureIndex,
      getIndexOrNull: vi.fn(async () => ({ uid: 'unused', primaryKey: 'id' })),
      rebuildFeatureIndex: vi.fn(),
    }

    await expect(
      syncStaticPageSearchProjection({
        client,
        municipalityId,
        recordId: groupedPage.id,
        repository,
      }),
    ).resolves.toEqual({
      action: 'upserted',
      recordId: groupedPage.id,
    })
    expect(addOrUpdateDocuments).toHaveBeenCalledWith(
      'static-pages',
      [
        expect.objectContaining({
          title: groupedPage.title,
          sourceVersion: seededAt.getTime(),
        }),
      ],
      1,
    )
    expect(ensureFeatureIndex).toHaveBeenCalledWith({
      featureKey: 'static-pages',
      version: 1,
    })
    expect(ensureFeatureIndex.mock.invocationCallOrder[0]).toBeLessThan(
      addOrUpdateDocuments.mock.invocationCallOrder[0] ?? 0,
    )
  })

  it('removes a projection when the authoritative row is no longer public', async () => {
    const repository = createInMemoryStaticPagesRepository(fixture)
    const deleteDocuments = vi.fn(async () => completedTask)
    const client = {
      addOrUpdateDocuments: vi.fn(async () => completedTask),
      deleteDocuments,
      ensureFeatureIndex: vi.fn(async () => 'dosvit_static_pages_v1'),
      getIndexOrNull: vi.fn(async () => ({
        uid: 'dosvit_static_pages_v1',
        primaryKey: 'id',
      })),
      rebuildFeatureIndex: vi.fn(),
    }
    const archived = fixture.pages.find((page) => page.state === 'archived')
    if (!archived) {
      throw new Error('Fixture must contain an archived page.')
    }

    await expect(
      syncStaticPageSearchProjection({
        client,
        municipalityId,
        recordId: archived.id,
        repository,
      }),
    ).resolves.toEqual({ action: 'deleted', recordId: archived.id })
    expect(deleteDocuments).toHaveBeenCalledWith(
      'static-pages',
      [`${municipalityId}_${archived.id}`],
      1,
    )
  })

  it('publishes one deterministic replacement containing all municipalities', async () => {
    const repository = createInMemoryStaticPagesRepository(fixture)
    const secondFixture = createStaticPagesTestFixture(
      secondMunicipalityId,
      'Вигадана громада Веселка',
      seededAt,
    )
    const secondRepository = createInMemoryStaticPagesRepository(secondFixture)
    const rebuildFeatureIndex = vi.fn(
      async (_input: RebuildFeatureIndexInput) => ({
        liveIndexUid: 'dosvit_static_pages_v1',
        indexedDocuments: 4,
      }),
    )
    const client = {
      addOrUpdateDocuments: vi.fn(async () => completedTask),
      deleteDocuments: vi.fn(async () => completedTask),
      ensureFeatureIndex: vi.fn(async () => 'dosvit_static_pages_v1'),
      getIndexOrNull: vi.fn(async () => null),
      rebuildFeatureIndex,
    }

    await expect(
      rebuildStaticPagesSearchIndex({
        client,
        generation: 'testseed_20260101',
        municipalities: [
          { id: municipalityId, repository },
          { id: secondMunicipalityId, repository: secondRepository },
        ],
      }),
    ).resolves.toEqual({
      liveIndexUid: 'dosvit_static_pages_v1',
      indexedDocuments: 4,
    })
    const request = rebuildFeatureIndex.mock.calls[0]?.[0]
    expect(request?.definition).toEqual({
      featureKey: 'static-pages',
      version: 1,
    })
    expect(request?.documents).toHaveLength(4)
    expect(
      new Set(
        request?.documents.map(
          (document: { readonly municipalityId: string }) =>
            document.municipalityId,
        ),
      ),
    ).toEqual(new Set([municipalityId, secondMunicipalityId]))
  })
})
