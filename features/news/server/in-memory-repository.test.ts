import { describe, expect, it } from 'vitest'

import { createInMemoryNewsRepository } from './in-memory-repository'
import type { NewsMutation, PreparedNewsArticleWrite } from './repository'
import { createNewsTestFixture } from './test-fixture'

const fixture = createNewsTestFixture(
  '00000000-0000-4000-8000-000000000001',
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const category = fixture.categories[0]
const tag = fixture.tags[0]

if (!category || !tag) {
  throw new Error('News fixture references are missing.')
}

const input: PreparedNewsArticleWrite = {
  slug: 'perevirka-vidmovy-audytu',
  title: 'Перевірка відмови аудиту',
  teaser: 'Тестовий матеріал не повинен зберегтися без аудиту.',
  categoryId: category.id,
  tagIds: [tag.id],
  body: {
    type: 'doc',
    content: [{ type: 'paragraph' }],
  },
  isPinned: true,
  isHighlighted: false,
}

const mutation: NewsMutation = {
  actor: {
    id: '00000000-0000-4000-8000-000000000003',
    municipalityId: '00000000-0000-4000-8000-000000000001',
    subject: 'user_test_hromada',
    organizationId: 'org_test_hromada',
    displayName: 'Вигадана адміністраторка',
  },
  requestId: 'request_failed_news_audit',
  occurredAt: new Date('2026-01-20T12:00:00.000Z'),
}

const futureOnlyTag = {
  id: '51000000-0000-4000-8000-000000000070',
  slug: 'lyshe-maibutnia-podiia',
  label: 'Лише майбутня подія',
  color: null,
} as const

const fixtureWithFutureOnlyTag = {
  ...fixture,
  tags: [...fixture.tags, futureOnlyTag],
  articles: fixture.articles.map((article) =>
    article.slug.startsWith('zaplanovana-testova-novyna')
      ? { ...article, tags: [futureOnlyTag] }
      : article,
  ),
}

describe('in-memory News repository', () => {
  it('returns only currently discoverable references to public callers', async () => {
    const repository = createInMemoryNewsRepository(fixtureWithFutureOnlyTag)
    const now = new Date('2026-01-20T12:00:00.000Z')

    const publicReferences = await repository.listPublicReferences(now)
    expect(publicReferences.categories).not.toContainEqual(
      expect.objectContaining({ isActive: false }),
    )
    expect(publicReferences.tags.map((item) => item.id)).not.toContain(
      futureOnlyTag.id,
    )

    const adminReferences = await repository.listAdminReferences()
    expect(adminReferences.categories).toContainEqual(
      expect.objectContaining({ isActive: false }),
    )
    expect(adminReferences.tags).toContainEqual(futureOnlyTag)
    expect(adminReferences.documents).toHaveLength(2)
  })

  it('validates and projects stored images and stable Documents relations', async () => {
    const repository = createInMemoryNewsRepository(fixture)
    const cover = fixture.storedObjects[0]
    const galleryObject = fixture.storedObjects[1]
    const document = fixture.documents.find((value) => value.isPublic)
    if (!cover || !galleryObject || !document) {
      throw new Error('News media fixture is incomplete.')
    }

    const saved = await repository.create(
      {
        ...input,
        slug: 'novyna-z-media-ta-dokumentom',
        isPinned: false,
        coverObjectId: cover.id,
        gallery: [
          {
            objectId: galleryObject.id,
            caption: 'Вигадане фото.',
            sortOrder: 0,
          },
        ],
        documentIds: [document.id],
      },
      { ...mutation, requestId: 'request_news_media_create' },
    )
    expect(saved).toMatchObject({
      kind: 'saved',
      article: {
        cover: { id: cover.id },
        gallery: [
          {
            object: { id: galleryObject.id },
            caption: 'Вигадане фото.',
          },
        ],
        documents: [{ id: document.id }],
      },
    })
    if (saved.kind !== 'saved') {
      throw new Error('News media article was not saved.')
    }
    await repository.publish(
      { id: saved.article.id, publishedAt: null },
      { ...mutation, requestId: 'request_news_media_publish' },
    )
    await expect(
      repository.findPublic(saved.article.slug, mutation.occurredAt),
    ).resolves.toMatchObject({
      cover: { id: cover.id },
      gallery: [{ object: { id: galleryObject.id } }],
      documents: [{ id: document.id }],
    })
    expect(repository.listAuditEvents()[0]?.details).toMatchObject({
      objectIds: [cover.id, galleryObject.id],
      documentIds: [document.id],
    })
  })

  it('derives inline image references, renders their host URLs, and audits IDs', async () => {
    const repository = createInMemoryNewsRepository(fixture)
    const inlineImage = fixture.storedObjects[1]
    if (!inlineImage?.imageUrl) {
      throw new Error('News inline image fixture is incomplete.')
    }

    const saved = await repository.create(
      {
        ...input,
        slug: 'novyna-z-vbudovanym-zobrazhenniam',
        isPinned: false,
        body: {
          type: 'doc',
          content: [
            {
              type: 'managedImage',
              attrs: {
                objectId: inlineImage.id,
                alt: 'Вигадана світлина <центру>',
              },
            },
            {
              type: 'blockquote',
              content: [
                {
                  type: 'managedImage',
                  attrs: {
                    objectId: inlineImage.id,
                    alt: 'Повторне використання світлини',
                  },
                },
              ],
            },
          ],
        },
      },
      { ...mutation, requestId: 'request_news_inline_image_create' },
    )
    expect(saved.kind).toBe('saved')
    if (saved.kind !== 'saved') {
      throw new Error('News inline-image article was not saved.')
    }
    expect(saved.article.bodyHtml).toContain(`src="${inlineImage.imageUrl}"`)
    expect(saved.article.bodyHtml).toMatch(
      /alt="Вигадана світлина &lt;центру&gt;"/,
    )
    expect(repository.listAuditEvents()[0]?.details).toMatchObject({
      inlineImageObjectIds: [inlineImage.id],
      objectIds: [inlineImage.id],
    })
  })

  it('rejects an inline object that is not a ready News-owned image', async () => {
    const inlineImage = fixture.storedObjects[1]
    if (!inlineImage) {
      throw new Error('News inline image fixture is incomplete.')
    }
    const repository = createInMemoryNewsRepository({
      ...fixture,
      storedObjects: fixture.storedObjects.map((object) =>
        object.id === inlineImage.id
          ? { ...object, state: 'pending' as const }
          : object,
      ),
    })
    await expect(
      repository.create(
        {
          ...input,
          isPinned: false,
          body: {
            type: 'doc',
            content: [
              {
                type: 'managedImage',
                attrs: { objectId: inlineImage.id, alt: 'Тестове фото' },
              },
            ],
          },
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'object-not-ready' })
  })

  it('rejects non-ready images, private Documents, and foreign gallery row IDs', async () => {
    const object = fixture.storedObjects[0]
    const privateDocument = fixture.documents.find((value) => !value.isPublic)
    const draftArticle = fixture.articles.find(
      (article) => article.state === 'draft',
    )
    const ownedGallery = fixture.articles
      .flatMap((article) => article.gallery)
      .at(0)
    if (!object || !privateDocument || !draftArticle || !ownedGallery) {
      throw new Error('News rejection fixture is incomplete.')
    }

    const pendingRepository = createInMemoryNewsRepository({
      ...fixture,
      storedObjects: fixture.storedObjects.map((candidate) =>
        candidate.id === object.id
          ? { ...candidate, state: 'pending' as const }
          : candidate,
      ),
    })
    await expect(
      pendingRepository.create(
        { ...input, coverObjectId: object.id },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'object-not-ready' })

    const repository = createInMemoryNewsRepository(fixture)
    await expect(
      repository.create(
        { ...input, documentIds: [privateDocument.id] },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'reference-not-found' })
    await expect(
      repository.update(
        draftArticle.id,
        {
          slug: draftArticle.slug,
          title: draftArticle.title,
          teaser: draftArticle.teaser,
          categoryId: draftArticle.category.id,
          tagIds: draftArticle.tags.map((value) => value.id),
          body: draftArticle.body,
          gallery: [
            {
              id: ownedGallery.id,
              objectId: ownedGallery.object.id,
              caption: ownedGallery.caption,
              sortOrder: 0,
            },
          ],
          isPinned: false,
          isHighlighted: false,
        },
        mutation,
        true,
      ),
    ).resolves.toEqual({ kind: 'nested-id-conflict' })
  })

  it('does not mutate an article or the current pin when audit append fails', async () => {
    const priorPinned = fixture.articles.find((article) => article.isPinned)
    if (!priorPinned) {
      throw new Error('Pinned fixture article is missing.')
    }
    const repository = createInMemoryNewsRepository(fixture, async () => {
      throw new Error('audit unavailable')
    })

    await expect(repository.create(input, mutation)).rejects.toThrow(
      'audit unavailable',
    )
    const list = await repository.listAdmin({ page: 1, pageSize: 100 })
    expect(list.total).toBe(fixture.articles.length)
    expect((await repository.findAdmin(priorPinned.id))?.isPinned).toBe(true)
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('checks editorial flags against the locked current article state', async () => {
    const draftArticle = fixture.articles.find(
      (article) => article.state === 'draft',
    )
    if (!draftArticle) {
      throw new Error('Draft fixture article is missing.')
    }
    const repository = createInMemoryNewsRepository(fixture)
    const draftInput: PreparedNewsArticleWrite = {
      slug: draftArticle.slug,
      title: draftArticle.title,
      teaser: draftArticle.teaser,
      categoryId: draftArticle.category.id,
      tagIds: draftArticle.tags.map((item) => item.id),
      body: draftArticle.body,
      isPinned: true,
      isHighlighted: false,
    }

    await expect(
      repository.update(draftArticle.id, draftInput, mutation, true),
    ).resolves.toMatchObject({ kind: 'saved' })

    await expect(
      repository.update(
        draftArticle.id,
        {
          ...draftInput,
          title: 'Редагування зі застарілим станом прапорця',
          isPinned: false,
        },
        { ...mutation, requestId: 'request_stale_editorial_state' },
        false,
      ),
    ).resolves.toEqual({ kind: 'editorial-permission-required' })
    await expect(repository.findAdmin(draftArticle.id)).resolves.toMatchObject({
      title: draftArticle.title,
      isPinned: true,
    })
  })

  it('deactivates categories without deleting history and protects used values', async () => {
    const repository = createInMemoryNewsRepository(fixture)
    const visibleBefore = await repository.listPublic(
      { page: 1, pageSize: 100, categoryIds: [], tagIds: [] },
      mutation.occurredAt,
    )
    expect(
      visibleBefore.total + (visibleBefore.pinned ? 1 : 0),
    ).toBeGreaterThan(0)

    await expect(
      repository.setCategoryActive(category.id, false, mutation),
    ).resolves.toMatchObject({ kind: 'saved', value: { isActive: false } })
    const visibleAfter = await repository.listPublic(
      { page: 1, pageSize: 100, categoryIds: [], tagIds: [] },
      mutation.occurredAt,
    )
    expect(
      [visibleAfter.pinned, ...visibleAfter.items]
        .filter(Boolean)
        .some((article) => article?.category.id === category.id),
    ).toBe(false)
    await expect(
      repository.removeCategory(category.id, mutation),
    ).resolves.toEqual({ kind: 'in-use' })
    expect(repository.listAuditEvents().at(-1)?.action).toBe(
      'news.category.deactivated',
    )
  })

  it('merges tags atomically, deduplicates memberships, and records the target', async () => {
    const source = fixture.tags[0]
    const target = fixture.tags[1]
    if (!source || !target) {
      throw new Error('Tag merge fixtures are incomplete.')
    }
    const repository = createInMemoryNewsRepository({
      ...fixture,
      articles: fixture.articles.map((article, index) =>
        index === 0 ? { ...article, tags: [source, target] } : article,
      ),
    })

    await expect(
      repository.mergeTag(source.id, target.id, mutation),
    ).resolves.toEqual({ kind: 'merged', sourceId: source.id, tag: target })
    expect(
      (await repository.listTags()).map((value) => value.id),
    ).not.toContain(source.id)
    const articles = await repository.listAdmin({ page: 1, pageSize: 100 })
    expect(
      articles.items.every(
        (article) =>
          !article.tags.some((value) => value.id === source.id) &&
          new Set(article.tags.map((value) => value.id)).size ===
            article.tags.length,
      ),
    ).toBe(true)
    expect(repository.listAuditEvents().at(-1)).toMatchObject({
      action: 'news.tag.merged',
      target: { id: source.id },
      details: { mergedIntoTagId: target.id },
    })
  })

  it('does not create a dictionary value when audit append fails', async () => {
    const repository = createInMemoryNewsRepository(fixture, async () => {
      throw new Error('audit unavailable')
    })
    await expect(
      repository.createTag(
        { slug: 'novyi-teh', label: 'Новий тег', color: null },
        mutation,
      ),
    ).rejects.toThrow('audit unavailable')
    expect(
      (await repository.listTags()).map((value) => value.slug),
    ).not.toContain('novyi-teh')
  })
})
