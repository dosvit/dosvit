import type { NewsArticleWrite } from '@dosvit/contracts/news'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { newsFeatureDefinition } from '../definition'
import type { NewsSearchPublisher, NewsServerContext } from './context'
import { createInMemoryNewsRepository } from './in-memory-repository'
import type { InMemoryNewsRepository } from './repository'
import { newsRouter } from './router'
import { createNewsTestFixture } from './test-fixture'

const now = new Date('2026-01-20T12:00:00.000Z')
const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createNewsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const activeCategory = fixture.categories.find((category) => category.isActive)
const inactiveCategory = fixture.categories.find(
  (category) => !category.isActive,
)
const firstTag = fixture.tags[0]
const futureOnlyTag = {
  id: '51000000-0000-4000-8000-000000000070',
  slug: 'lyshe-maibutnia-podiia',
  label: 'Лише майбутня подія',
  color: null,
} as const

if (!activeCategory || !inactiveCategory || !firstTag) {
  throw new Error('News test fixture references are incomplete.')
}

const draft: NewsArticleWrite = {
  slug: 'nova-testova-novyna',
  title: 'Нова тестова новина',
  teaser: 'Вигаданий матеріал для перевірки адміністративного сценарію.',
  categoryId: activeCategory.id,
  tagIds: [firstTag.id],
  body: {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Новий тестовий матеріал.' }],
      },
    ],
  },
  coverObjectId: null,
  gallery: [],
  documentIds: [],
  isPinned: false,
  isHighlighted: false,
}

const actorWith = (scopes: readonly string[]) => ({
  actorId: '00000000-0000-4000-8000-000000000003',
  displayName: 'Вигадана адміністраторка',
  subject: 'user_test_hromada',
  organizationId,
  scopes,
})

let context: NewsServerContext
let repository: InMemoryNewsRepository

beforeEach(() => {
  repository = createInMemoryNewsRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [newsFeatureDefinition.key],
    },
    requestId: 'request_news_test',
    now,
    newsRepository: repository,
  }
})

describe('News router', () => {
  it('publishes post-commit article and dictionary search work only after success', async () => {
    const requestArticleProjection = vi.fn<
      NewsSearchPublisher['requestArticleProjection']
    >(async () => undefined)
    const requestFullRebuild = vi.fn<NewsSearchPublisher['requestFullRebuild']>(
      async () => undefined,
    )
    context = {
      ...context,
      actor: actorWith([
        newsFeatureDefinition.permissions.write,
        newsFeatureDefinition.permissions.dictionaries,
      ]),
      newsSearchPublisher: {
        requestArticleProjection,
        requestFullRebuild,
      },
    }

    const created = await call(newsRouter.admin.create, draft, { context })
    expect(requestArticleProjection).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      action: 'create',
      targetId: created.id,
    })

    requestArticleProjection.mockClear()
    await expect(
      call(newsRouter.admin.create, draft, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(requestArticleProjection).not.toHaveBeenCalled()

    const updatedTag = await call(
      newsRouter.admin.tags.update,
      {
        id: firstTag.id,
        slug: firstTag.slug,
        label: 'Оновлені тестові новини',
        color: firstTag.color,
      },
      { context },
    )
    expect(requestFullRebuild).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      action: 'update-tag',
      targetId: updatedTag.id,
    })
  })

  it('uses one visibility predicate for list and direct detail', async () => {
    const result = await call(
      newsRouter.list,
      { page: 1, pageSize: 20, categoryIds: [], tagIds: [] },
      { context },
    )

    expect(result.pinned?.slug).toMatch(/^holovna-testova-novyna/u)
    expect(result.items.map((article) => article.slug)).toEqual([
      expect.stringMatching(/^vazhlyva-testova-novyna/u),
      expect.stringMatching(/^zvychaina-testova-novyna/u),
    ])
    expect(result.total).toBe(2)

    for (const hiddenPrefix of [
      'zaplanovana-testova-novyna',
      'novyna-neaktyvnoi-katehorii',
      'chernetka-testovoi-novyny',
      'arkhivna-testova-novyna',
    ]) {
      const hidden = fixture.articles.find((article) =>
        article.slug.startsWith(hiddenPrefix),
      )
      if (!hidden) {
        throw new Error(`Missing fixture article ${hiddenPrefix}`)
      }
      await expect(
        call(newsRouter.get, { slug: hidden.slug }, { context }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    }
  })

  it('returns a pinned article as an ordinary result when filters are active', async () => {
    const pinned = fixture.articles.find((article) => article.isPinned)
    if (!pinned) {
      throw new Error('Pinned fixture article is missing.')
    }
    const result = await call(
      newsRouter.list,
      {
        page: 1,
        pageSize: 20,
        categoryIds: [],
        tagIds: [pinned.tags[0]?.id ?? ''],
      },
      { context },
    )

    expect(result.pinned).toBeNull()
    expect(result.items.map((article) => article.id)).toContain(pinned.id)
  })

  it('returns a bounded related-News projection with the same visibility rule', async () => {
    const result = await call(
      newsRouter.related,
      { tagId: firstTag.id, limit: 2 },
      { context },
    )

    expect(result).toHaveLength(2)
    expect(
      result.every(
        (article) =>
          article.category.isActive &&
          new Date(article.publishedAt).getTime() <= now.getTime() &&
          article.tags.some((tag) => tag.id === firstTag.id),
      ),
    ).toBe(true)
    const excluding = await call(
      newsRouter.related,
      { tagId: firstTag.id, excludeArticleId: result[0]?.id, limit: 20 },
      { context },
    )
    expect(excluding.map((article) => article.id)).not.toContain(result[0]?.id)
  })

  it('separates public discovery references from complete admin dictionaries', async () => {
    const referenceRepository = createInMemoryNewsRepository({
      ...fixture,
      tags: [...fixture.tags, futureOnlyTag],
      articles: fixture.articles.map((article) =>
        article.slug.startsWith('zaplanovana-testova-novyna')
          ? { ...article, tags: [futureOnlyTag] }
          : article,
      ),
    })
    const referenceContext: NewsServerContext = {
      ...context,
      newsRepository: referenceRepository,
    }

    const publicReferences = await call(
      newsRouter.references,
      {},
      { context: referenceContext },
    )
    expect(publicReferences.categories.map((item) => item.id)).not.toContain(
      inactiveCategory.id,
    )
    expect(publicReferences.tags.map((item) => item.id)).not.toContain(
      futureOnlyTag.id,
    )

    await expect(
      call(newsRouter.admin.references, {}, { context: referenceContext }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    const adminReferences = await call(
      newsRouter.admin.references,
      {},
      {
        context: {
          ...referenceContext,
          actor: actorWith([newsFeatureDefinition.permissions.read]),
        },
      },
    )
    expect(adminReferences.categories.map((item) => item.id)).toContain(
      inactiveCategory.id,
    )
    expect(adminReferences.tags.map((item) => item.id)).toContain(
      futureOnlyTag.id,
    )
  })

  it('hides all procedures when News is disabled', async () => {
    context = {
      ...context,
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }
    await expect(
      call(
        newsRouter.list,
        { page: 1, pageSize: 20, categoryIds: [], tagIds: [] },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('requires municipality-scoped administration permission', async () => {
    await expect(
      call(newsRouter.admin.list, { page: 1, pageSize: 20 }, { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: {
        ...actorWith([newsFeatureDefinition.permissions.read]),
        organizationId: 'org_other_hromada',
      },
    }
    await expect(
      call(newsRouter.admin.list, { page: 1, pageSize: 20 }, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('creates a private draft through the renderer and audits attribution', async () => {
    context = {
      ...context,
      actor: actorWith([newsFeatureDefinition.permissions.write]),
    }
    const created = await call(newsRouter.admin.create, draft, { context })

    expect(created).toMatchObject({
      slug: draft.slug,
      state: 'draft',
      publishedAt: null,
      bodyHtml: '<p>Новий тестовий матеріал.</p>',
    })
    expect(repository.listAuditEvents()).toMatchObject([
      {
        actor: {
          id: '00000000-0000-4000-8000-000000000003',
          municipalityId,
          organizationId,
        },
        requestId: context.requestId,
        action: 'news.article.created',
        target: { id: created.id },
      },
    ])
    await expect(
      call(newsRouter.get, { slug: created.slug }, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('requires publish permission for editorial flags', async () => {
    context = {
      ...context,
      actor: actorWith([newsFeatureDefinition.permissions.write]),
    }
    await expect(
      call(
        newsRouter.admin.create,
        { ...draft, slug: 'zakriplena-bez-dozvolu', isPinned: true },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('supports explicit schedule, unpublish, edit, and publish-now transitions', async () => {
    context = {
      ...context,
      actor: actorWith([
        newsFeatureDefinition.permissions.read,
        newsFeatureDefinition.permissions.write,
        newsFeatureDefinition.permissions.publish,
      ]),
    }
    const created = await call(newsRouter.admin.create, draft, { context })
    const scheduled = await call(
      newsRouter.admin.publish,
      { id: created.id, publishedAt: '2099-02-01T09:00:00.000Z' },
      { context },
    )
    expect(scheduled.state).toBe('published')
    await expect(
      call(newsRouter.get, { slug: scheduled.slug }, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    const unpublished = await call(
      newsRouter.admin.unpublish,
      { id: created.id },
      { context },
    )
    expect(unpublished).toMatchObject({ state: 'draft', publishedAt: null })

    const updated = await call(
      newsRouter.admin.update,
      {
        ...draft,
        id: created.id,
        title: 'Відредагована тестова новина',
      },
      { context },
    )
    expect(updated.title).toBe('Відредагована тестова новина')

    const published = await call(
      newsRouter.admin.publish,
      { id: created.id, publishedAt: null },
      { context },
    )
    expect(published.publishedAt).toBe(now.toISOString())
    await expect(
      call(newsRouter.get, { slug: published.slug }, { context }),
    ).resolves.toMatchObject({ id: created.id })
    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'news.article.created',
      'news.article.scheduled',
      'news.article.unpublished',
      'news.article.updated',
      'news.article.published',
    ])
  })

  it('blocks content updates while an article is published', async () => {
    context = {
      ...context,
      actor: actorWith([
        newsFeatureDefinition.permissions.write,
        newsFeatureDefinition.permissions.publish,
      ]),
    }
    const published = fixture.articles.find(
      (article) => article.state === 'published' && article.category.isActive,
    )
    if (!published) {
      throw new Error('Published fixture article is missing.')
    }
    await expect(
      call(
        newsRouter.admin.update,
        {
          id: published.id,
          slug: published.slug,
          title: published.title,
          teaser: published.teaser,
          categoryId: published.category.id,
          tagIds: published.tags.map((tag) => tag.id),
          body: published.body,
          isPinned: published.isPinned,
          isHighlighted: published.isHighlighted,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('rejects publishing a draft assigned to an inactive category', async () => {
    context = {
      ...context,
      actor: actorWith([
        newsFeatureDefinition.permissions.write,
        newsFeatureDefinition.permissions.publish,
      ]),
    }
    const created = await call(
      newsRouter.admin.create,
      {
        ...draft,
        slug: 'novyna-v-neaktyvnii-katehorii',
        categoryId: inactiveCategory.id,
      },
      { context },
    )
    await expect(
      call(
        newsRouter.admin.publish,
        { id: created.id, publishedAt: null },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('atomically displaces the prior pin and records it in one audit event', async () => {
    context = {
      ...context,
      actor: actorWith([
        newsFeatureDefinition.permissions.read,
        newsFeatureDefinition.permissions.write,
        newsFeatureDefinition.permissions.publish,
      ]),
    }
    const priorPinned = fixture.articles.find((article) => article.isPinned)
    if (!priorPinned) {
      throw new Error('Pinned fixture article is missing.')
    }
    const created = await call(
      newsRouter.admin.create,
      {
        ...draft,
        slug: 'nova-zakriplena-testova-novyna',
        isPinned: true,
      },
      { context },
    )
    const previous = await call(
      newsRouter.admin.get,
      { id: priorPinned.id },
      { context },
    )

    expect(created.isPinned).toBe(true)
    expect(previous.isPinned).toBe(false)
    expect(repository.listAuditEvents()).toMatchObject([
      {
        action: 'news.article.created',
        details: { displacedPinnedArticleId: priorPinned.id },
      },
    ])
  })

  it('allows hard removal only after archive', async () => {
    context = {
      ...context,
      actor: actorWith([
        newsFeatureDefinition.permissions.read,
        newsFeatureDefinition.permissions.write,
      ]),
    }
    const created = await call(newsRouter.admin.create, draft, { context })
    await expect(
      call(newsRouter.admin.remove, { id: created.id }, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    await call(newsRouter.admin.archive, { id: created.id }, { context })
    await expect(
      call(newsRouter.admin.remove, { id: created.id }, { context }),
    ).resolves.toEqual({ id: created.id })
    await expect(
      call(newsRouter.admin.get, { id: created.id }, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('guards dictionary writes separately and exposes explicit category/tag workflows', async () => {
    context = {
      ...context,
      actor: actorWith([newsFeatureDefinition.permissions.read]),
    }
    await expect(
      call(
        newsRouter.admin.categories.create,
        {
          slug: 'nova-katehoriia',
          label: 'Нова категорія',
          description: null,
          color: '#123456',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = {
      ...context,
      actor: actorWith([
        newsFeatureDefinition.permissions.read,
        newsFeatureDefinition.permissions.dictionaries,
      ]),
    }
    const createdCategory = await call(
      newsRouter.admin.categories.create,
      {
        slug: 'nova-katehoriia',
        label: 'Нова категорія',
        description: null,
        color: '#123456',
      },
      { context },
    )
    await expect(
      call(
        newsRouter.admin.categories.setActive,
        { id: createdCategory.id, isActive: false },
        { context },
      ),
    ).resolves.toMatchObject({ id: createdCategory.id, isActive: false })
    await expect(
      call(
        newsRouter.admin.categories.remove,
        { id: createdCategory.id },
        { context },
      ),
    ).resolves.toEqual({ id: createdCategory.id })

    const source = await call(
      newsRouter.admin.tags.create,
      { slug: 'teh-dzherelo', label: 'Тег-джерело', color: null },
      { context },
    )
    const target = await call(
      newsRouter.admin.tags.create,
      { slug: 'teh-tsil', label: 'Тег-ціль', color: '#654321' },
      { context },
    )
    await expect(
      call(
        newsRouter.admin.tags.merge,
        { sourceId: source.id, targetId: target.id },
        { context },
      ),
    ).resolves.toEqual(target)
    expect(
      (await call(newsRouter.admin.tags.list, {}, { context })).map(
        (value) => value.id,
      ),
    ).not.toContain(source.id)
    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'news.category.created',
      'news.category.deactivated',
      'news.category.removed',
      'news.tag.created',
      'news.tag.created',
      'news.tag.merged',
    ])
  })
})
