import type { CalendarAdminEvent } from '@dosvit/contracts/calendar'
import { collectManagedImageObjectIds } from '@dosvit/contracts/rich-text'
import { describe, expect, it } from 'vitest'

import { createInMemoryCalendarRepository } from './in-memory-repository'
import type { CalendarMutation, PreparedCalendarEventWrite } from './repository'
import { createCalendarTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createCalendarTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  {
    id: '30000000-0000-4000-8000-000000000001',
    label: 'Вигадане тестове місто',
  },
  new Date('2026-01-01T00:00:00.000Z'),
)
const mutation: CalendarMutation = {
  actor: {
    id: '00000000-0000-4000-8000-000000000003',
    municipalityId,
    subject: 'user_test_hromada',
    organizationId: 'org_test_hromada',
    displayName: 'Вигадана адміністраторка',
  },
  requestId: 'request_calendar_repository_test',
  occurredAt: new Date('2026-07-20T12:00:00.000Z'),
}

const toWrite = (event: CalendarAdminEvent): PreparedCalendarEventWrite => ({
  slug: event.slug,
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

describe('in-memory Calendar repository', () => {
  it('uses one publication predicate for past, future, list, and direct detail', async () => {
    const repository = createInMemoryCalendarRepository(fixture)
    const result = await repository.listPublic({
      page: 1,
      pageSize: 100,
      typeIds: [],
      tagIds: [],
      organizers: [],
      territorialUnitIds: [],
    })

    expect(result.items.some((event) => event.startAt.startsWith('2025'))).toBe(
      true,
    )
    expect(result.items.some((event) => event.startAt.startsWith('2099'))).toBe(
      true,
    )
    const draft = fixture.events?.find((event) => event.state === 'draft')
    const archived = fixture.events?.find((event) => event.state === 'archived')
    if (!draft || !archived) {
      throw new Error('Calendar lifecycle fixtures are incomplete.')
    }
    await expect(
      repository.findPublic(draft.slug, mutation.occurredAt),
    ).resolves.toBeNull()
    await expect(
      repository.findPublic(archived.slug, mutation.occurredAt),
    ).resolves.toBeNull()
  })

  it('uses half-open overlap and keeps inactive dictionaries visible on published events', async () => {
    const repository = createInMemoryCalendarRepository(fixture)
    const multiDay = fixture.events?.find((event) =>
      event.slug.startsWith('bahatodenna'),
    )
    const inactive = fixture.events?.find((event) =>
      event.slug.startsWith('podiia-neaktyvnoho'),
    )
    if (!multiDay || !inactive) {
      throw new Error('Calendar interval fixtures are incomplete.')
    }

    const touching = await repository.listPublic({
      page: 1,
      pageSize: 100,
      typeIds: [],
      tagIds: [],
      organizers: [],
      territorialUnitIds: [],
      from: multiDay.endAt,
      to: '2026-08-03T00:00:00.000Z',
    })
    expect(touching.items.map((event) => event.id)).toContain(multiDay.id)

    const facets = await repository.publicFacets({})
    expect(facets.types.map((value) => value.id)).toContain(inactive.type.id)
    expect(facets.tags.map((value) => value.id)).toContain(inactive.tags[0]?.id)
  })

  it('replaces and clears Event tags without connect-only residue', async () => {
    const repository = createInMemoryCalendarRepository(fixture)
    const draft = fixture.events?.find((event) => event.state === 'draft')
    if (!draft) {
      throw new Error('Calendar draft fixture is missing.')
    }
    const replacement = fixture.tags.find(
      (tag) => tag.isActive && !draft.tags.some((value) => value.id === tag.id),
    )
    if (!replacement) {
      throw new Error('Calendar replacement tag is missing.')
    }

    await expect(
      repository.update(
        draft.id,
        { ...toWrite(draft), tagIds: [replacement.id] },
        mutation,
      ),
    ).resolves.toMatchObject({
      kind: 'saved',
      event: { tags: [{ id: replacement.id }] },
    })
    const updated = await repository.findAdmin(draft.id)
    if (!updated) {
      throw new Error('Updated Calendar draft is missing.')
    }
    await expect(
      repository.update(
        draft.id,
        {
          ...toWrite(updated),
          tagIds: [],
        },
        mutation,
      ),
    ).resolves.toMatchObject({ kind: 'saved', event: { tags: [] } })
  })

  it('rejects cross-municipality objects and nested IDs owned by another Event', async () => {
    const repository = createInMemoryCalendarRepository(fixture)
    const draft = fixture.events?.find((event) => event.state === 'draft')
    const mediaEvent = fixture.events?.find((event) => event.gallery.length > 0)
    if (!draft || !mediaEvent?.gallery[0]) {
      throw new Error('Calendar media fixtures are incomplete.')
    }
    const foreignFixture = createCalendarTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Вигадана Веселка',
      {
        id: '30000000-0000-4000-8000-000000000101',
        label: 'Вигадане місто Веселка',
      },
      new Date('2026-01-01T00:00:00.000Z'),
    )

    await expect(
      repository.update(
        draft.id,
        {
          ...toWrite(draft),
          coverObjectId: foreignFixture.storedObjects[0]?.id ?? null,
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'object-not-ready' })
    await expect(
      repository.update(
        draft.id,
        {
          ...toWrite(draft),
          gallery: [
            {
              id: mediaEvent.gallery[0].id,
              objectId: fixture.storedObjects[3]?.id ?? '',
              caption: null,
              sortOrder: 0,
            },
          ],
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'nested-id-conflict' })
  })

  it('derives managed description images, renders safe URLs, and audits unique IDs', async () => {
    const repository = createInMemoryCalendarRepository(fixture)
    const draft = fixture.events?.find((event) => event.state === 'draft')
    const inlineImage = fixture.storedObjects.find(
      (object) => object.imageUrl !== null,
    )
    if (!draft || !inlineImage?.imageUrl) {
      throw new Error('Calendar inline-image fixtures are incomplete.')
    }

    const result = await repository.update(
      draft.id,
      {
        ...toWrite(draft),
        body: {
          type: 'doc',
          content: [
            {
              type: 'managedImage',
              attrs: {
                objectId: inlineImage.id,
                alt: 'Вигадана <сцена> події',
              },
            },
            {
              type: 'managedImage',
              attrs: {
                objectId: inlineImage.id,
                alt: 'Повторне використання',
              },
            },
          ],
        },
      },
      mutation,
    )

    expect(result).toMatchObject({
      kind: 'saved',
      event: {
        bodyHtml: expect.stringContaining(
          `src="${inlineImage.imageUrl}" alt="Вигадана &lt;сцена&gt; події"`,
        ),
      },
    })
    expect(repository.listAuditEvents().at(-1)?.details).toMatchObject({
      inlineImageObjectIds: [inlineImage.id],
      objectIds: [inlineImage.id],
    })
  })

  it('rejects a managed description image that is not a ready Calendar-owned image', async () => {
    const inlineImageObjectId = collectManagedImageObjectIds(
      fixture.events?.[0]?.body ?? { type: 'doc', content: [] },
    )[0]
    const draft = fixture.events?.find((event) => event.state === 'draft')
    if (!draft || !inlineImageObjectId) {
      throw new Error('Calendar inline-image fixtures are incomplete.')
    }
    const repository = createInMemoryCalendarRepository({
      ...fixture,
      storedObjects: fixture.storedObjects.map((object) =>
        object.id === inlineImageObjectId
          ? { ...object, state: 'pending' as const }
          : object,
      ),
    })

    await expect(
      repository.update(
        draft.id,
        {
          ...toWrite(draft),
          body: {
            type: 'doc',
            content: [
              {
                type: 'managedImage',
                attrs: {
                  objectId: inlineImageObjectId,
                  alt: 'Неготове зображення',
                },
              },
            ],
          },
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'object-not-ready' })
  })

  it('does not mutate Event or dictionary state when audit append fails', async () => {
    const repository = createInMemoryCalendarRepository(fixture, async () => {
      throw new Error('audit unavailable')
    })
    const draft = fixture.events?.find((event) => event.state === 'draft')
    if (!draft) {
      throw new Error('Calendar draft fixture is missing.')
    }

    await expect(repository.publish(draft.id, mutation)).rejects.toThrow(
      'audit unavailable',
    )
    await expect(repository.findAdmin(draft.id)).resolves.toMatchObject({
      state: 'draft',
    })
    await expect(
      repository.setDictionaryActive('type', draft.type.id, false, mutation),
    ).rejects.toThrow('audit unavailable')
    await expect(repository.listDictionaries('type')).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: draft.type.id, isActive: true }),
      ]),
    )
    expect(repository.listAuditEvents()).toHaveLength(0)
  })
})
