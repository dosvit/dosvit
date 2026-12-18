import type { StaticPageWrite } from '@dosvit/contracts/static-pages'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest'

import { staticPagesFeatureDefinition } from '../definition'
import type {
  StaticPagesSearchPublisher,
  StaticPagesServerContext,
} from './context'
import {
  createInMemoryStaticPagesRepository,
  type InMemoryStaticPagesRepository,
} from './repository'
import { staticPagesRouter } from './router'
import { createStaticPagesTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const now = new Date('2026-01-01T12:00:00.000Z')
const fixture = createStaticPagesTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const draft: StaticPageWrite = {
  slug: 'poshukova-testova-storinka',
  title: 'Пошукова тестова сторінка',
  groupId: null,
  body: {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Текст для пошуку' }],
      },
    ],
  },
  inMenu: false,
  menuIcon: null,
  sort: 500,
  gallery: [],
  documents: [],
}

const actor = {
  actorId: '00000000-0000-4000-8000-000000000003',
  displayName: 'Вигадана адміністраторка',
  subject: 'user_test_hromada',
  organizationId,
  scopes: [
    staticPagesFeatureDefinition.permissions.write,
    staticPagesFeatureDefinition.permissions.publish,
    staticPagesFeatureDefinition.permissions.groups,
  ],
}

let repository: InMemoryStaticPagesRepository
let context: StaticPagesServerContext
let requestPageProjection: Mock<
  StaticPagesSearchPublisher['requestPageProjection']
>
let requestFullRebuild: Mock<StaticPagesSearchPublisher['requestFullRebuild']>

beforeEach(() => {
  repository = createInMemoryStaticPagesRepository(fixture)
  requestPageProjection = vi.fn<
    StaticPagesSearchPublisher['requestPageProjection']
  >(async () => {})
  requestFullRebuild = vi.fn<StaticPagesSearchPublisher['requestFullRebuild']>(
    async () => {},
  )
  const staticPagesSearchPublisher: StaticPagesSearchPublisher = {
    requestPageProjection,
    requestFullRebuild,
  }
  context = {
    actor,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [staticPagesFeatureDefinition.key],
    },
    requestId: 'request_static_pages_search_projection',
    now,
    staticPagesRepository: repository,
    staticPagesSearchPublisher,
  }
})

describe('Static Pages search publishing', () => {
  it('requests record reconciliation after every successful page mutation', async () => {
    const created = await call(staticPagesRouter.admin.create, draft, {
      context,
    })
    const updated = await call(
      staticPagesRouter.admin.update,
      {
        id: created.id,
        slug: created.slug,
        title: `${created.title} · оновлено`,
        groupId: created.group?.id ?? null,
        body: created.body,
        inMenu: created.inMenu,
        menuIcon: created.menuIcon,
        sort: created.sort,
        gallery: [],
        documents: [],
      },
      { context },
    )
    await call(
      staticPagesRouter.admin.setPublication,
      { id: updated.id, state: 'published', publishedAt: null },
      { context },
    )
    await call(staticPagesRouter.admin.archive, { id: updated.id }, { context })
    await call(staticPagesRouter.admin.remove, { id: updated.id }, { context })

    expect(
      requestPageProjection.mock.calls.map(([mutation]) => mutation),
    ).toEqual(
      ['create', 'update', 'set-publication', 'archive', 'remove'].map(
        (action) => ({
          municipalityId,
          requestId: context.requestId,
          action,
          targetId: created.id,
        }),
      ),
    )
    expect(requestFullRebuild).not.toHaveBeenCalled()
  })

  it('requests one full rebuild after every successful group mutation', async () => {
    const created = await call(
      staticPagesRouter.groups.create,
      {
        slug: 'poshukova-hrupa',
        title: 'Пошукова група',
        menuIcon: 'search',
        isActive: true,
      },
      { context },
    )
    await call(
      staticPagesRouter.groups.update,
      {
        id: created.id,
        slug: created.slug,
        title: `${created.title} · оновлено`,
        menuIcon: created.menuIcon,
        isActive: false,
      },
      { context },
    )
    const groups = await repository.listGroups()
    await call(
      staticPagesRouter.groups.reorder,
      {
        orderedIds: [
          created.id,
          ...groups
            .filter((group) => group.id !== created.id)
            .map((group) => group.id),
        ],
      },
      { context },
    )
    await call(staticPagesRouter.groups.remove, { id: created.id }, { context })

    expect(requestFullRebuild.mock.calls.map(([mutation]) => mutation)).toEqual(
      [
        {
          municipalityId,
          requestId: context.requestId,
          action: 'create-group',
          targetId: created.id,
        },
        {
          municipalityId,
          requestId: context.requestId,
          action: 'update-group',
          targetId: created.id,
        },
        {
          municipalityId,
          requestId: context.requestId,
          action: 'reorder-groups',
          targetId: municipalityId,
        },
        {
          municipalityId,
          requestId: context.requestId,
          action: 'remove-group',
          targetId: created.id,
        },
      ],
    )
    expect(requestPageProjection).not.toHaveBeenCalled()
  })

  it('does not publish for rejected or rolled-back repository mutations', async () => {
    const existingPage = fixture.pages[0]
    const existingGroup = fixture.groups[0]
    const draftPage = fixture.pages.find((page) => page.state === 'draft')
    if (!existingPage || !existingGroup || !draftPage) {
      throw new Error('Static Pages search fixture is incomplete')
    }

    await expect(
      call(
        staticPagesRouter.admin.create,
        { ...draft, slug: existingPage.slug },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(staticPagesRouter.admin.remove, { id: draftPage.id }, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        staticPagesRouter.groups.create,
        {
          slug: existingGroup.slug,
          title: 'Дублікат групи',
          menuIcon: null,
          isActive: true,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        staticPagesRouter.groups.reorder,
        { orderedIds: [existingGroup.id] },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    repository = createInMemoryStaticPagesRepository(fixture, async () => {
      throw new Error('injected audit failure')
    })
    context = { ...context, staticPagesRepository: repository }
    await expect(
      call(staticPagesRouter.admin.create, draft, { context }),
    ).rejects.toThrow(/injected audit failure/u)

    expect(requestPageProjection).not.toHaveBeenCalled()
    expect(requestFullRebuild).not.toHaveBeenCalled()
  })

  it('keeps the feature usable when a host intentionally omits publishing', async () => {
    const {
      staticPagesSearchPublisher: _publisher,
      ...contextWithoutPublisher
    } = context

    await expect(
      call(staticPagesRouter.admin.create, draft, {
        context: contextWithoutPublisher,
      }),
    ).resolves.toMatchObject({ slug: draft.slug })
  })
})
