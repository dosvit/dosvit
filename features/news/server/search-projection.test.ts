import type { NewsAdminArticle } from '@dosvit/contracts/news'
import type { RebuildFeatureIndexInput } from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import { createInMemoryNewsRepository } from './in-memory-repository'
import { isNewsPublicAt, isNewsSearchCandidate } from './publication-policy'
import {
  createNewsSearchProjection,
  loadNewsSearchProjections,
  newsDocumentToPlainText,
  rebuildNewsSearchIndex,
  syncNewsSearchProjection,
} from './search-projection'
import { createNewsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000101'
const now = new Date('2026-01-01T00:00:00.000Z')
const fixture = createNewsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  now,
)
const visible = fixture.articles.find(
  (article) => article.state === 'published' && article.category.isActive,
)
const scheduled = fixture.articles.find(
  (article) =>
    article.state === 'published' &&
    article.publishedAt !== null &&
    new Date(article.publishedAt) > now,
)
const inactiveCategory = fixture.articles.find(
  (article) => article.state === 'published' && !article.category.isActive,
)
if (!visible || !scheduled || !inactiveCategory) {
  throw new Error('News fixture must cover projection visibility states.')
}

const task = {
  uid: 1,
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
} as const

const createClient = () => ({
  addOrUpdateDocuments: vi.fn(async () => task),
  deleteDocuments: vi.fn(async () => task),
  ensureFeatureIndex: vi.fn(async () => 'dosvit_news_v1'),
  getIndexOrNull: vi.fn(async () => ({
    uid: 'dosvit_news_v1',
    primaryKey: 'id',
  })),
  rebuildFeatureIndex: vi.fn(async (input: RebuildFeatureIndexInput) => ({
    liveIndexUid: 'dosvit_news_v1',
    indexedDocuments: input.documents.length,
  })),
})

describe('News search publication policy', () => {
  it('uses the public state/category rule while keeping future rows time-gated', () => {
    expect(isNewsSearchCandidate(visible)).toBe(true)
    expect(isNewsPublicAt(visible, now)).toBe(true)
    expect(isNewsSearchCandidate(scheduled)).toBe(true)
    expect(isNewsPublicAt(scheduled, now)).toBe(false)
    expect(isNewsSearchCandidate(inactiveCategory)).toBe(false)

    const projection = createNewsSearchProjection(municipalityId, scheduled)
    const publicationMilliseconds = Date.parse(scheduled.publishedAt as string)
    expect(projection).toMatchObject({
      publicationState: 'published',
      publicFromUnix: Math.ceil(publicationMilliseconds / 1_000),
      publishedAtUnix: Math.floor(publicationMilliseconds / 1_000),
    })
  })

  it('does not expose a sub-second scheduled publication early', () => {
    const article: NewsAdminArticle = {
      ...scheduled,
      publishedAt: '2099-01-01T00:00:00.999Z',
    }
    const projection = createNewsSearchProjection(municipalityId, article)

    expect(isNewsPublicAt(article, new Date('2099-01-01T00:00:00.998Z'))).toBe(
      false,
    )
    expect(
      isNewsPublicAt(article, new Date(article.publishedAt as string)),
    ).toBe(true)
    expect((projection?.publicFromUnix ?? 0) * 1_000).toBeGreaterThanOrEqual(
      Date.parse(article.publishedAt as string),
    )
  })
})

describe('News search projection', () => {
  it('projects readable content, labels, stable IDs, and canonical paths', () => {
    const projection = createNewsSearchProjection(municipalityId, visible)

    expect(newsDocumentToPlainText(visible.body)).not.toContain('<')
    expect(projection).toMatchObject({
      id: `${municipalityId}_${visible.id}`,
      municipalityId,
      featureKey: 'news',
      recordId: visible.id,
      path: `/news/${visible.slug}`,
      title: visible.title,
      summary: visible.teaser,
      sourceVersion: Date.parse(visible.updatedAt),
    })
    expect(projection?.keywords).toEqual(
      expect.arrayContaining([
        visible.category.label,
        `category:${visible.category.id}`,
        ...visible.tags.flatMap((tag) => [tag.label, `tag:${tag.id}`]),
      ]),
    )
  })

  it('indexes text and image alternatives nested in managed tables', () => {
    expect(
      newsDocumentToPlainText({
        type: 'doc',
        content: [
          {
            type: 'table',
            content: [
              {
                type: 'tableRow',
                content: [
                  {
                    type: 'tableHeader',
                    attrs: { colspan: 1, rowspan: 1, colwidth: null },
                    content: [
                      {
                        type: 'paragraph',
                        content: [{ type: 'text', text: 'Новина' }],
                      },
                    ],
                  },
                  {
                    type: 'tableCell',
                    attrs: { colspan: 1, rowspan: 1, colwidth: null },
                    content: [
                      {
                        type: 'managedImage',
                        attrs: {
                          objectId: '31000000-0000-4000-8000-000000000032',
                          alt: 'Схема новини',
                        },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    ).toBe('Новина Схема новини')
  })

  it('loads published active-category articles including scheduled candidates', async () => {
    const projections = await loadNewsSearchProjections(
      createInMemoryNewsRepository(fixture),
      municipalityId,
    )

    expect(projections.some((item) => item.recordId === scheduled.id)).toBe(
      true,
    )
    expect(
      projections.some((item) => item.recordId === inactiveCategory.id),
    ).toBe(false)
    expect(projections).toHaveLength(4)
  })

  it('re-reads current state and removes a stale projection', async () => {
    const repository = createInMemoryNewsRepository(fixture)
    const client = createClient()
    const archived = fixture.articles.find(
      (article) => article.state === 'archived',
    )
    if (!archived) throw new Error('Fixture must include an archived article.')

    await expect(
      syncNewsSearchProjection({
        client,
        municipalityId,
        recordId: archived.id,
        repository,
      }),
    ).resolves.toEqual({ action: 'deleted', recordId: archived.id })
    expect(client.deleteDocuments).toHaveBeenCalledWith(
      'news',
      [`${municipalityId}_${archived.id}`],
      1,
    )
  })

  it('atomically rebuilds a sorted fleet projection', async () => {
    const secondFixture = createNewsTestFixture(
      secondMunicipalityId,
      'Вигадана громада Веселка',
      now,
    )
    const client = createClient()

    await expect(
      rebuildNewsSearchIndex({
        client,
        generation: 'testseed_20260101',
        municipalities: [
          {
            id: municipalityId,
            repository: createInMemoryNewsRepository(fixture),
          },
          {
            id: secondMunicipalityId,
            repository: createInMemoryNewsRepository(secondFixture),
          },
        ],
      }),
    ).resolves.toMatchObject({
      liveIndexUid: 'dosvit_news_v1',
      indexedDocuments: 8,
    })
    const request = client.rebuildFeatureIndex.mock.calls[0]?.[0]
    expect(request?.definition).toEqual({ featureKey: 'news', version: 1 })
    expect(request?.documents.map((item) => item.id)).toEqual(
      [...(request?.documents ?? [])]
        .map((item) => item.id)
        .sort((left, right) => left.localeCompare(right)),
    )
  })
})
