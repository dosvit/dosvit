import type { StaticPageWrite } from '@dosvit/contracts/static-pages'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { staticPagesFeatureDefinition } from '../definition'
import type { StaticPagesServerContext } from './context'
import {
  createInMemoryStaticPagesRepository,
  type InMemoryStaticPagesRepository,
} from './repository'
import { staticPagesRouter } from './router'
import { createStaticPagesTestFixture } from './test-fixture'

const now = new Date('2026-01-01T12:00:00.000Z')
const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createStaticPagesTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const draft: StaticPageWrite = {
  slug: 'nova-testova-storinka',
  title: 'Нова тестова сторінка',
  groupId: fixture.groups[0]?.id ?? null,
  body: {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Текст' }] },
    ],
  },
  inMenu: false,
  menuIcon: null,
  sort: 50,
  gallery: [],
  documents: [],
}

let context: StaticPagesServerContext
let repository: InMemoryStaticPagesRepository

const actorWith = (scopes: readonly string[]) => ({
  actorId: '00000000-0000-4000-8000-000000000003',
  displayName: 'Вигадана адміністраторка',
  subject: 'user_test_hromada',
  organizationId,
  scopes,
})

beforeEach(() => {
  repository = createInMemoryStaticPagesRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [staticPagesFeatureDefinition.key],
    },
    requestId: 'request_static_pages_test',
    now,
    staticPagesRepository: repository,
  }
})

describe('Static Pages router', () => {
  it('uses one visibility rule for root, group, and detail reads', async () => {
    const index = await call(staticPagesRouter.list, {}, { context })

    expect(index.groups).toHaveLength(1)
    expect(index.groups[0]?.pages.map((page) => page.slug)).toEqual([
      'yak-otrymaty-testovu-dovidku',
    ])
    expect(index.pages.map((page) => page.slug)).toEqual([
      'pravyla-testovoho-prostoru',
    ])

    await expect(
      call(
        staticPagesRouter.get,
        { slug: 'prykhovana-testova-storinka' },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(
        staticPagesRouter.listGroup,
        { slug: 'prykhovana-hrupa' },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('resolves only historical slugs whose canonical page is public', async () => {
    const page = fixture.pages[0]
    const redirect = fixture.redirects[0]
    if (!page || !redirect) {
      throw new Error('Static Pages redirect fixture is incomplete')
    }

    await expect(
      call(
        staticPagesRouter.resolveRedirect,
        { slug: redirect.oldSlug },
        { context },
      ),
    ).resolves.toEqual({ slug: page.slug })
    await expect(
      call(staticPagesRouter.resolveRedirect, { slug: page.slug }, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('projects only ordered, publicly visible menu entries to canonical paths', async () => {
    const menu = await call(staticPagesRouter.menu, {}, { context })

    expect(menu).toEqual({
      groups: [
        {
          id: fixture.groups[0]?.id,
          title: 'Послуги вигаданої громади',
          path: '/useful-info/group/posluhy-hromady',
          menuIcon: 'info',
          sort: 10,
          items: [
            {
              id: fixture.pages[0]?.id,
              title: 'Як отримати тестову довідку',
              path: '/useful-info/yak-otrymaty-testovu-dovidku',
              menuIcon: 'info',
              sort: 10,
            },
          ],
        },
      ],
      items: [
        {
          id: fixture.pages[1]?.id,
          title: 'Правила тестового простору',
          path: '/useful-info/pravyla-testovoho-prostoru',
          menuIcon: 'info',
          sort: 20,
        },
      ],
    })
  })

  it('projects ready page media and authorizes short-lived relation downloads', async () => {
    const publicPage = fixture.pages[0]
    const draftPage = fixture.pages.find((page) => page.state === 'draft')
    const gallery = publicPage?.gallery[0]
    const document = publicPage?.documents[0]
    const pendingDocument = draftPage?.documents[0]
    if (!publicPage || !gallery || !document || !pendingDocument) {
      throw new Error('Static Pages attachment fixture is incomplete')
    }
    const createDownloadUrl = vi.fn(
      async () => 'https://objects.example.test/private?signature=static',
    )
    const createImageUrl = vi.fn(
      async () => 'https://images.example.test/signed/detail/image.webp',
    )
    context = {
      ...context,
      staticPagesDownloadSigner: { createDownloadUrl, createImageUrl },
    }

    await expect(
      call(staticPagesRouter.get, { slug: publicPage.slug }, { context }),
    ).resolves.toMatchObject({
      gallery: [{ id: gallery.id, object: { state: 'ready' } }],
      documents: [{ id: document.id, object: { state: 'ready' } }],
    })
    await expect(
      call(
        staticPagesRouter.media.download,
        { kind: 'document', relationId: document.id },
        { context },
      ),
    ).resolves.toEqual({
      url: 'https://objects.example.test/private?signature=static',
      originalName: document.object.originalName,
      mediaType: document.object.mediaType,
      sizeBytes: document.object.sizeBytes,
      expiresAt: '2026-01-01T12:01:00.000Z',
    })
    expect(createDownloadUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'document',
        relationId: document.id,
        objectKey: expect.stringContaining(`/${municipalityId}/static-pages/`),
      }),
      60,
    )
    await expect(
      call(
        staticPagesRouter.media.image,
        { relationId: gallery.id, variant: 'detail' },
        { context },
      ),
    ).resolves.toEqual({
      url: 'https://images.example.test/signed/detail/image.webp',
    })
    expect(createImageUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'gallery',
        relationId: gallery.id,
      }),
      'detail',
    )
    await expect(
      call(
        staticPagesRouter.media.download,
        { kind: 'document', relationId: pendingDocument.id },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('rejects non-ready and non-image new attachment selections', async () => {
    const readyDocument = fixture.storedObjects.find(
      (object) =>
        object.state === 'ready' && object.mediaType === 'application/pdf',
    )
    const pendingDocument = fixture.storedObjects.find(
      (object) => object.state === 'pending',
    )
    if (!readyDocument || !pendingDocument) {
      throw new Error('Static Pages stored-object fixture is incomplete')
    }
    context = {
      ...context,
      actor: actorWith([staticPagesFeatureDefinition.permissions.write]),
    }

    await expect(
      call(
        staticPagesRouter.admin.create,
        {
          ...draft,
          gallery: [
            {
              objectId: readyDocument.id,
              altText: null,
              sort: 10,
            },
          ],
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        staticPagesRouter.admin.create,
        {
          ...draft,
          slug: 'pending-attachment',
          documents: [
            {
              objectId: pendingDocument.id,
              title: null,
              sort: 10,
            },
          ],
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('hides all procedures when the feature is disabled', async () => {
    context = {
      ...context,
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }

    await expect(
      call(staticPagesRouter.list, {}, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('requires read permission for administration', async () => {
    await expect(
      call(
        staticPagesRouter.admin.list,
        { page: 1, pageSize: 20 },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: actorWith([staticPagesFeatureDefinition.permissions.read]),
    }
    const result = await call(
      staticPagesRouter.admin.list,
      { page: 1, pageSize: 20 },
      { context },
    )
    expect(result.total).toBe(5)
  })

  it('rejects an actor from another municipality organization', async () => {
    context = {
      ...context,
      actor: {
        ...actorWith([staticPagesFeatureDefinition.permissions.read]),
        organizationId: 'org_other_hromada',
      },
    }

    await expect(
      call(
        staticPagesRouter.admin.list,
        { page: 1, pageSize: 20 },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('sanitizes rich text before a draft is saved', async () => {
    context = {
      ...context,
      actor: actorWith([staticPagesFeatureDefinition.permissions.write]),
    }
    const created = await call(
      staticPagesRouter.admin.create,
      {
        ...draft,
        body: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: '<script>alert(1)</script>',
                  marks: [
                    {
                      type: 'link',
                      attrs: { href: '/details' },
                    },
                    { type: 'bold' },
                    { type: 'bold' },
                  ],
                },
              ],
            },
          ],
        },
      },
      { context },
    )

    expect(created.bodyHtml).toBe(
      '<p><a href="/details" rel="noopener noreferrer"><strong>&lt;script&gt;alert(1)&lt;/script&gt;</strong></a></p>',
    )
    expect(created.body).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: '<script>alert(1)</script>',
              marks: [
                { type: 'bold' },
                { type: 'link', attrs: { href: '/details' } },
              ],
            },
          ],
        },
      ],
    })
    expect(repository.listAuditEvents()).toMatchObject([
      {
        actor: {
          kind: 'authenticated',
          id: '00000000-0000-4000-8000-000000000003',
          municipalityId,
          subject: 'user_test_hromada',
          organizationId,
          displayName: 'Вигадана адміністраторка',
        },
        requestId: context.requestId,
        featureKey: 'static-pages',
        action: 'static-pages.page.created',
        target: {
          type: 'static-page',
          id: created.id,
        },
        details: {
          slug: created.slug,
          state: 'draft',
        },
        occurredAt: now,
      },
    ])
  })

  it('requires publish permission for explicit lifecycle changes', async () => {
    const page = fixture.pages.find((candidate) => candidate.state === 'draft')
    if (!page) {
      throw new Error('Fixture draft page is missing')
    }
    context = {
      ...context,
      actor: actorWith([staticPagesFeatureDefinition.permissions.write]),
    }
    await expect(
      call(
        staticPagesRouter.admin.setPublication,
        { id: page.id, state: 'published', publishedAt: null },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(repository.listAuditEvents()).toEqual([])

    context = {
      ...context,
      actor: actorWith([
        staticPagesFeatureDefinition.permissions.write,
        staticPagesFeatureDefinition.permissions.publish,
      ]),
    }
    const published = await call(
      staticPagesRouter.admin.setPublication,
      { id: page.id, state: 'published', publishedAt: null },
      { context },
    )
    expect(published).toMatchObject({
      state: 'published',
      publishedAt: now.toISOString(),
    })
  })

  it('publishes, unpublishes, archives, restores, and removes explicitly', async () => {
    const page = fixture.pages.find((candidate) => candidate.state === 'draft')
    if (!page) {
      throw new Error('Fixture draft page is missing')
    }
    context = {
      ...context,
      actor: actorWith([
        staticPagesFeatureDefinition.permissions.write,
        staticPagesFeatureDefinition.permissions.publish,
      ]),
    }

    await call(
      staticPagesRouter.admin.setPublication,
      { id: page.id, state: 'published', publishedAt: null },
      { context },
    )
    await call(
      staticPagesRouter.admin.setPublication,
      { id: page.id, state: 'draft' },
      { context },
    )
    await call(staticPagesRouter.admin.archive, { id: page.id }, { context })
    await call(
      staticPagesRouter.admin.setPublication,
      { id: page.id, state: 'draft' },
      { context },
    )
    await call(staticPagesRouter.admin.archive, { id: page.id }, { context })
    await expect(
      call(staticPagesRouter.admin.remove, { id: page.id }, { context }),
    ).resolves.toEqual({ id: page.id })
    await expect(repository.findAdmin(page.id)).resolves.toBeNull()

    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'static-pages.page.published',
      'static-pages.page.unpublished',
      'static-pages.page.archived',
      'static-pages.page.restored',
      'static-pages.page.archived',
      'static-pages.page.removed',
    ])
  })

  it('rejects removal before archive without appending audit', async () => {
    const page = fixture.pages.find((candidate) => candidate.state === 'draft')
    if (!page) {
      throw new Error('Fixture draft page is missing')
    }
    context = {
      ...context,
      actor: actorWith([staticPagesFeatureDefinition.permissions.write]),
    }

    await expect(
      call(staticPagesRouter.admin.remove, { id: page.id }, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(repository.listAuditEvents()).toEqual([])
  })

  it('enforces the three-menu-page group invariant', async () => {
    context = {
      ...context,
      actor: actorWith([staticPagesFeatureDefinition.permissions.write]),
    }
    const groupId = fixture.groups[0]?.id
    if (!groupId) {
      throw new Error('Fixture group is missing')
    }

    for (const number of [2, 3]) {
      await call(
        staticPagesRouter.admin.create,
        {
          ...draft,
          slug: `menu-page-${number}`,
          title: `Сторінка меню ${number}`,
          groupId,
          inMenu: true,
        },
        { context },
      )
    }

    await expect(
      call(
        staticPagesRouter.admin.create,
        {
          ...draft,
          slug: 'menu-page-4',
          title: 'Сторінка меню 4',
          groupId,
          inMenu: true,
        },
        { context },
      ),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      message: expect.stringMatching(/at most three/u),
    })
    expect(repository.listAuditEvents()).toHaveLength(2)
  })

  it('projects page order changes into the menu without changing publication state', async () => {
    context = {
      ...context,
      actor: actorWith([
        staticPagesFeatureDefinition.permissions.write,
        staticPagesFeatureDefinition.permissions.publish,
      ]),
    }
    const groupId = fixture.groups[0]?.id
    if (!groupId) {
      throw new Error('Fixture group is missing')
    }
    const created = await call(
      staticPagesRouter.admin.create,
      {
        ...draft,
        slug: 'persha-v-menu',
        title: 'Перша в меню',
        groupId,
        inMenu: true,
        sort: 5,
      },
      { context },
    )
    await call(
      staticPagesRouter.admin.setPublication,
      { id: created.id, state: 'published', publishedAt: null },
      { context },
    )
    expect(
      (
        await call(staticPagesRouter.menu, {}, { context })
      ).groups[0]?.items.map((item) => item.title),
    ).toEqual(['Перша в меню', 'Як отримати тестову довідку'])

    const updated = await call(
      staticPagesRouter.admin.update,
      {
        id: created.id,
        slug: created.slug,
        title: created.title,
        groupId,
        body: created.body,
        inMenu: true,
        menuIcon: created.menuIcon,
        sort: 20,
      },
      { context },
    )
    expect(updated.state).toBe('published')
    expect(
      (
        await call(staticPagesRouter.menu, {}, { context })
      ).groups[0]?.items.map((item) => item.title),
    ).toEqual(['Як отримати тестову довідку', 'Перша в меню'])
  })

  it('creates, updates, reorders, and removes groups without losing pages', async () => {
    context = {
      ...context,
      actor: actorWith([
        staticPagesFeatureDefinition.permissions.read,
        staticPagesFeatureDefinition.permissions.write,
        staticPagesFeatureDefinition.permissions.groups,
      ]),
    }
    const created = await call(
      staticPagesRouter.groups.create,
      {
        slug: 'novyi-rozdil',
        title: 'Новий розділ',
        menuIcon: 'book-open',
        isActive: true,
      },
      { context },
    )
    const page = await call(
      staticPagesRouter.admin.create,
      {
        ...draft,
        slug: 'storinka-novoho-rozdilu',
        groupId: created.id,
      },
      { context },
    )
    const updated = await call(
      staticPagesRouter.groups.update,
      {
        id: created.id,
        slug: created.slug,
        title: 'Оновлений розділ',
        menuIcon: created.menuIcon,
        isActive: false,
      },
      { context },
    )
    expect(updated).toMatchObject({
      id: created.id,
      title: 'Оновлений розділ',
      isActive: false,
    })

    const allGroups = await call(staticPagesRouter.groups.list, {}, { context })
    const reordered = await call(
      staticPagesRouter.groups.reorder,
      {
        orderedIds: [
          created.id,
          ...allGroups
            .filter((group) => group.id !== created.id)
            .map((group) => group.id),
        ],
      },
      { context },
    )
    expect(reordered[0]).toMatchObject({ id: created.id, sort: 10 })

    await expect(
      call(staticPagesRouter.groups.remove, { id: created.id }, { context }),
    ).resolves.toEqual({
      id: created.id,
      ungroupedPageCount: 1,
    })
    await expect(repository.findAdmin(page.id)).resolves.toMatchObject({
      group: null,
    })
    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'static-pages.group.created',
      'static-pages.page.created',
      'static-pages.group.updated',
      'static-pages.groups.reordered',
      'static-pages.group.removed',
    ])
  })

  it('does not audit conflicting or stale group mutations', async () => {
    context = {
      ...context,
      actor: actorWith([staticPagesFeatureDefinition.permissions.groups]),
    }
    const existing = fixture.groups[0]
    if (!existing) {
      throw new Error('Fixture group is missing')
    }

    await expect(
      call(
        staticPagesRouter.groups.create,
        {
          slug: existing.slug,
          title: 'Дублікат',
          menuIcon: null,
          isActive: true,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        staticPagesRouter.groups.reorder,
        { orderedIds: [existing.id] },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(repository.listAuditEvents()).toEqual([])
  })

  it('audits a successful update with the same request attribution', async () => {
    context = {
      ...context,
      actor: actorWith([staticPagesFeatureDefinition.permissions.write]),
    }
    const page = fixture.pages.find((candidate) => candidate.state === 'draft')
    if (!page) {
      throw new Error('Fixture draft page is missing')
    }

    const updated = await call(
      staticPagesRouter.admin.update,
      {
        id: page.id,
        slug: page.slug,
        title: 'Оновлена майбутня тестова сторінка',
        groupId: page.group?.id ?? null,
        body: page.body,
        inMenu: page.inMenu,
        menuIcon: page.menuIcon,
        sort: page.sort,
      },
      { context },
    )

    expect(updated.updatedAt).toBe(now.toISOString())
    expect(repository.listAuditEvents()).toMatchObject([
      {
        requestId: context.requestId,
        featureKey: 'static-pages',
        action: 'static-pages.page.updated',
        target: {
          type: 'static-page',
          id: page.id,
        },
        details: {
          slug: page.slug,
          state: 'draft',
        },
        occurredAt: now,
      },
    ])
  })

  it('preserves every changed public slug and allows a canonical reversion', async () => {
    context = {
      ...context,
      actor: actorWith([staticPagesFeatureDefinition.permissions.write]),
    }
    const page = fixture.pages[0]
    if (!page) {
      throw new Error('Fixture page is missing')
    }
    const write = {
      id: page.id,
      title: page.title,
      groupId: page.group?.id ?? null,
      body: page.body,
      inMenu: page.inMenu,
      menuIcon: page.menuIcon,
      sort: page.sort,
      gallery: page.gallery.map((item) => ({
        id: item.id,
        objectId: item.object.id,
        altText: item.altText,
        sort: item.sort,
      })),
      documents: page.documents.map((item) => ({
        id: item.id,
        objectId: item.object.id,
        title: item.title,
        sort: item.sort,
      })),
    }

    await call(
      staticPagesRouter.admin.update,
      { ...write, slug: 'nova-kanonichna-dovidka' },
      { context },
    )
    await expect(
      call(staticPagesRouter.resolveRedirect, { slug: page.slug }, { context }),
    ).resolves.toEqual({ slug: 'nova-kanonichna-dovidka' })

    await call(
      staticPagesRouter.admin.update,
      { ...write, slug: page.slug },
      { context },
    )
    await expect(
      call(
        staticPagesRouter.resolveRedirect,
        { slug: 'nova-kanonichna-dovidka' },
        { context },
      ),
    ).resolves.toEqual({ slug: page.slug })
    await expect(
      call(staticPagesRouter.resolveRedirect, { slug: page.slug }, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('does not audit a not-found or conflicting update', async () => {
    context = {
      ...context,
      actor: actorWith([staticPagesFeatureDefinition.permissions.write]),
    }
    const page = fixture.pages.find((candidate) => candidate.state === 'draft')
    const existingSlug = fixture.pages[0]?.slug
    if (!page || !existingSlug) {
      throw new Error('Fixture pages are missing')
    }
    const input = {
      id: page.id,
      slug: existingSlug,
      title: page.title,
      groupId: page.group?.id ?? null,
      body: page.body,
      inMenu: page.inMenu,
      menuIcon: page.menuIcon,
      sort: page.sort,
    }

    await expect(
      call(staticPagesRouter.admin.update, input, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        staticPagesRouter.admin.update,
        {
          ...input,
          id: '00000000-0000-4000-8000-000000009999',
          slug: 'neisnuiucha-storinka',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(repository.listAuditEvents()).toEqual([])
  })

  it('rolls back a page create when audit append fails', async () => {
    repository = createInMemoryStaticPagesRepository(fixture, async () => {
      throw new Error('injected audit failure')
    })
    context = {
      ...context,
      actor: actorWith([staticPagesFeatureDefinition.permissions.write]),
      staticPagesRepository: repository,
    }

    await expect(
      call(staticPagesRouter.admin.create, draft, { context }),
    ).rejects.toThrow(/injected audit failure/u)
    await expect(
      repository.listAdmin({ page: 1, pageSize: 100 }),
    ).resolves.toMatchObject({ total: fixture.pages.length })
    expect(repository.listAuditEvents()).toEqual([])
  })

  it('rolls back a page update when audit append fails', async () => {
    repository = createInMemoryStaticPagesRepository(fixture, async () => {
      throw new Error('injected audit failure')
    })
    context = {
      ...context,
      actor: actorWith([staticPagesFeatureDefinition.permissions.write]),
      staticPagesRepository: repository,
    }
    const page = fixture.pages.find((candidate) => candidate.state === 'draft')
    if (!page) {
      throw new Error('Fixture draft page is missing')
    }

    await expect(
      call(
        staticPagesRouter.admin.update,
        {
          id: page.id,
          slug: page.slug,
          title: 'Ця назва має бути відкочена',
          groupId: page.group?.id ?? null,
          body: page.body,
          inMenu: page.inMenu,
          menuIcon: page.menuIcon,
          sort: page.sort,
        },
        { context },
      ),
    ).rejects.toThrow(/injected audit failure/u)
    await expect(repository.findAdmin(page.id)).resolves.toEqual(page)
    expect(repository.listAuditEvents()).toEqual([])
  })

  it('rolls back lifecycle and group mutations when audit append fails', async () => {
    repository = createInMemoryStaticPagesRepository(fixture, async () => {
      throw new Error('injected audit failure')
    })
    context = {
      ...context,
      actor: actorWith([
        staticPagesFeatureDefinition.permissions.write,
        staticPagesFeatureDefinition.permissions.publish,
        staticPagesFeatureDefinition.permissions.groups,
      ]),
      staticPagesRepository: repository,
    }
    const page = fixture.pages.find((candidate) => candidate.state === 'draft')
    if (!page) {
      throw new Error('Fixture draft page is missing')
    }

    await expect(
      call(
        staticPagesRouter.admin.setPublication,
        { id: page.id, state: 'published', publishedAt: null },
        { context },
      ),
    ).rejects.toThrow(/injected audit failure/u)
    await expect(repository.findAdmin(page.id)).resolves.toEqual(page)

    await expect(
      call(
        staticPagesRouter.groups.create,
        {
          slug: 'ne-zberezhena-hrupa',
          title: 'Незбережена група',
          menuIcon: null,
          isActive: true,
        },
        { context },
      ),
    ).rejects.toThrow(/injected audit failure/u)
    await expect(repository.listGroups()).resolves.toEqual(fixture.groups)
    expect(repository.listAuditEvents()).toEqual([])
  })
})
