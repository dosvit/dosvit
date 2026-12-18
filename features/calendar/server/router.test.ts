import type {
  CalendarAdminEvent,
  CalendarEventWrite,
} from '@dosvit/contracts/calendar'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { calendarFeatureDefinition } from '../definition'
import type { CalendarServerContext } from './context'
import { createInMemoryCalendarRepository } from './in-memory-repository'
import type { InMemoryCalendarRepository } from './repository'
import { calendarRouter } from './router'
import { createCalendarTestFixture } from './test-fixture'

const now = new Date('2026-07-20T12:00:00.000Z')
const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createCalendarTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  {
    id: '30000000-0000-4000-8000-000000000001',
    label: 'Вигадане тестове місто',
  },
  new Date('2026-01-01T00:00:00.000Z'),
)

const actorWith = (scopes: readonly string[]) => ({
  actorId: '00000000-0000-4000-8000-000000000003',
  displayName: 'Вигадана адміністраторка',
  subject: 'user_test_hromada',
  organizationId,
  scopes,
})

const eventWrite = (
  event: CalendarAdminEvent,
  slug = event.slug,
): CalendarEventWrite => ({
  slug,
  title: event.title,
  typeId: event.type.id,
  tagIds: event.tags.map((tag) => tag.id),
  sortOrder: event.sortOrder,
  startAt: event.startAt,
  endAt: event.endAt,
  organizer: event.organizer
    ? {
        kind: event.organizer.kind,
        id:
          event.organizer.kind === 'community-structure-unit'
            ? event.organizer.unit.id
            : event.organizer.enterprise.id,
      }
    : null,
  territorialUnitId: event.territorialUnit?.id ?? null,
  address: event.address ? { ...event.address } : null,
  registrationUrl: event.registrationUrl,
  body: structuredClone(event.body),
  coverObjectId: event.cover?.id ?? null,
  gallery: event.gallery.map((item) => ({
    id: item.id,
    objectId: item.object.id,
    caption: item.caption,
    sortOrder: item.sortOrder,
  })),
  attachments: event.attachments.map((item) => ({
    id: item.id,
    objectId: item.object.id,
    title: item.title,
    sortOrder: item.sortOrder,
  })),
  newsTagId: event.newsTagId,
  documentTagId: event.documentTagId,
})

let context: CalendarServerContext
let repository: InMemoryCalendarRepository

beforeEach(() => {
  repository = createInMemoryCalendarRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [calendarFeatureDefinition.key, 'news', 'documents'],
    },
    requestId: 'request_calendar_router_test',
    now,
    calendarRepository: repository,
  }
})

describe('Calendar router', () => {
  it('keeps past and future published Events public while hiding private lifecycle states', async () => {
    const list = await call(
      calendarRouter.list,
      {
        page: 1,
        pageSize: 100,
        typeIds: [],
        tagIds: [],
        organizers: [],
        territorialUnitIds: [],
      },
      { context },
    )
    expect(list.items.some((event) => event.startAt.startsWith('2025'))).toBe(
      true,
    )
    expect(list.items.some((event) => event.startAt.startsWith('2099'))).toBe(
      true,
    )

    for (const state of ['draft', 'archived'] as const) {
      const hidden = fixture.events?.find((event) => event.state === state)
      if (!hidden) {
        throw new Error(`Calendar ${state} fixture is missing.`)
      }
      await expect(
        call(calendarRouter.get, { slug: hidden.slug }, { context }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    }
  })

  it('hides every procedure when Calendar is disabled', async () => {
    context = {
      ...context,
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }
    await expect(
      call(
        calendarRouter.list,
        {
          page: 1,
          pageSize: 20,
          typeIds: [],
          tagIds: [],
          organizers: [],
          territorialUnitIds: [],
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(calendarRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('requires municipality-scoped administration permissions', async () => {
    await expect(
      call(calendarRouter.admin.list, { page: 1, pageSize: 20 }, { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: {
        ...actorWith([calendarFeatureDefinition.permissions.read]),
        organizationId: 'org_other_hromada',
      },
    }
    await expect(
      call(calendarRouter.admin.list, { page: 1, pageSize: 20 }, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('creates a private sanitized draft, publishes explicitly, and audits both writes', async () => {
    const draft = fixture.events?.find((event) => event.state === 'draft')
    if (!draft) {
      throw new Error('Calendar draft fixture is missing.')
    }
    context = {
      ...context,
      actor: actorWith([
        calendarFeatureDefinition.permissions.write,
        calendarFeatureDefinition.permissions.publish,
      ]),
    }
    const created = await call(
      calendarRouter.admin.create,
      {
        ...eventWrite(draft, 'nova-testova-podiia'),
        title: 'Нова тестова подія',
        coverObjectId: null,
        gallery: [],
        attachments: [],
        body: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Безпечний тестовий опис.' }],
            },
          ],
        },
      },
      { context },
    )
    expect(created).toMatchObject({
      slug: 'nova-testova-podiia',
      state: 'draft',
      bodyHtml: '<p>Безпечний тестовий опис.</p>',
    })
    await expect(
      call(calendarRouter.get, { slug: created.slug }, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    const published = await call(
      calendarRouter.admin.publish,
      { id: created.id },
      { context },
    )
    expect(published.state).toBe('published')
    await expect(
      call(calendarRouter.get, { slug: created.slug }, { context }),
    ).resolves.toMatchObject({ id: created.id })
    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'calendar.event.created',
      'calendar.event.published',
    ])
  })

  it('publishes search work only after successful event and dictionary writes', async () => {
    const requestEventProjection = vi.fn(async () => undefined)
    const requestFullRebuild = vi.fn(async () => undefined)
    const draft = fixture.events?.find((event) => event.state === 'draft')
    if (!draft) {
      throw new Error('Calendar search publisher fixtures are incomplete.')
    }
    context = {
      ...context,
      actor: actorWith([
        calendarFeatureDefinition.permissions.write,
        calendarFeatureDefinition.permissions.dictionaries,
      ]),
      calendarSearchPublisher: {
        requestEventProjection,
        requestFullRebuild,
      },
    }

    const updated = await call(
      calendarRouter.admin.update,
      {
        id: draft.id,
        ...eventWrite(draft, 'onovlena-testova-podiia'),
      },
      { context },
    )
    expect(requestEventProjection).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      action: 'update',
      targetId: updated.id,
    })

    const changedType = await call(
      calendarRouter.admin.types.create,
      {
        slug: 'onovlenyi-testovyi-typ',
        label: 'Оновлений тестовий тип',
        color: '#123456',
      },
      { context },
    )
    expect(requestFullRebuild).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      action: 'create-type',
      targetId: changedType.id,
    })

    await expect(
      call(
        calendarRouter.admin.update,
        {
          id: draft.id,
          ...eventWrite(draft, updated.slug),
          typeId: '71000000-0000-4000-8000-000000009999',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(requestEventProjection).toHaveBeenCalledTimes(1)
  })

  it('removes related projections when their owning features are disabled', async () => {
    const related = fixture.events?.find(
      (event) => event.newsTagId && event.documentTagId,
    )
    if (!related) {
      throw new Error('Calendar related-content fixture is missing.')
    }
    context = {
      ...context,
      municipality: {
        ...context.municipality,
        enabledFeatureKeys: [calendarFeatureDefinition.key],
      },
    }

    await expect(
      call(calendarRouter.get, { slug: related.slug }, { context }),
    ).resolves.toMatchObject({
      relatedNews: [],
      relatedDocuments: [],
    })
  })

  it('does not offer or newly assign references owned by disabled features', async () => {
    const related = fixture.events?.find(
      (event) => event.newsTagId && event.documentTagId,
    )
    const draft = fixture.events?.find((event) => event.state === 'draft')
    if (!related || !draft) {
      throw new Error('Calendar related-content fixtures are incomplete.')
    }
    context = {
      ...context,
      actor: actorWith([
        calendarFeatureDefinition.permissions.read,
        calendarFeatureDefinition.permissions.write,
      ]),
      municipality: {
        ...context.municipality,
        enabledFeatureKeys: [calendarFeatureDefinition.key],
      },
    }

    await expect(
      call(calendarRouter.admin.references, {}, { context }),
    ).resolves.toMatchObject({ newsTags: [], documentTags: [] })
    await expect(
      call(
        calendarRouter.admin.update,
        {
          id: draft.id,
          ...eventWrite(draft),
          newsTagId: related.newsTagId,
          documentTagId: related.documentTagId,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        calendarRouter.admin.update,
        {
          id: related.id,
          ...eventWrite(related),
        },
        { context },
      ),
    ).resolves.toMatchObject({
      newsTagId: related.newsTagId,
      documentTagId: related.documentTagId,
    })
  })

  it('keeps dictionary deactivation independent from Event visibility and protects used values', async () => {
    const event = fixture.events?.find(
      (value) => value.state === 'published' && value.type.isActive,
    )
    if (!event) {
      throw new Error('Calendar published Event fixture is missing.')
    }
    context = {
      ...context,
      actor: actorWith([calendarFeatureDefinition.permissions.dictionaries]),
    }

    await expect(
      call(
        calendarRouter.admin.types.setActive,
        { id: event.type.id, isActive: false },
        { context },
      ),
    ).resolves.toMatchObject({ id: event.type.id, isActive: false })
    await expect(
      call(calendarRouter.get, { slug: event.slug }, { context }),
    ).resolves.toMatchObject({ id: event.id })
    await expect(
      call(
        calendarRouter.admin.types.remove,
        { id: event.type.id },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('maps write failures to standard NOT_FOUND and CONFLICT codes', async () => {
    const draft = fixture.events?.find((event) => event.state === 'draft')
    if (!draft) {
      throw new Error('Calendar draft fixture is missing.')
    }
    context = {
      ...context,
      actor: actorWith([calendarFeatureDefinition.permissions.write]),
    }

    await expect(
      call(
        calendarRouter.admin.update,
        {
          id: draft.id,
          ...eventWrite(draft),
          typeId: '71000000-0000-4000-8000-000000009999',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const publicEvent = fixture.events?.find(
      (event) => event.state === 'published',
    )
    if (!publicEvent) {
      throw new Error('Calendar published Event fixture is missing.')
    }
    await expect(
      call(
        calendarRouter.admin.update,
        {
          id: draft.id,
          ...eventWrite(draft),
          slug: publicEvent.slug,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })
})
