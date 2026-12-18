import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type { CalendarAdminEvent } from '@dosvit/contracts/calendar'
import { collectManagedImageObjectIds } from '@dosvit/contracts/rich-text'
import {
  documents,
  documentTagLinks,
  documentTags,
  documentTypes,
} from '@dosvit/documents/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import {
  newsArticles,
  newsArticleTags,
  newsCategories,
  newsTags,
} from '@dosvit/news/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { describe, expect, it } from 'vitest'

import { createDrizzleCalendarRepository } from './drizzle-repository'
import type { CalendarAuditEvent, CalendarMutation } from './repository'
import {
  calendarEventAttachments,
  calendarEventGalleryItems,
  calendarEventInlineImages,
  calendarEvents,
  calendarEventTagLinks,
  calendarEventTags,
  calendarEventTypes,
} from './schema'
import { createCalendarTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const territorialUnit = {
  id: '30000000-0000-4000-8000-000000000001',
  label: 'Вигадане тестове місто',
}
const fixture = createCalendarTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  territorialUnit,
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
  requestId: 'request_calendar_drizzle_test',
  occurredAt: new Date('2026-08-01T12:00:00.000Z'),
}

type Write = { readonly table: unknown; readonly values: unknown }

const rowsFromFixture = (): ReadonlyMap<unknown, readonly unknown[]> =>
  new Map<unknown, readonly unknown[]>([
    [
      calendarEventTypes,
      fixture.types.map((value) => ({
        ...value,
        createdAt: new Date(value.createdAt),
        updatedAt: new Date(value.updatedAt),
      })),
    ],
    [
      calendarEventTags,
      fixture.tags.map((value) => ({
        ...value,
        createdAt: new Date(value.createdAt),
        updatedAt: new Date(value.updatedAt),
      })),
    ],
    [
      calendarEvents,
      (fixture.events ?? []).map((event) => ({
        id: event.id,
        state: event.state,
        slug: event.slug,
        typeId: event.type.id,
        sortOrder: event.sortOrder,
        title: event.title,
        startAt: new Date(event.startAt),
        endAt: new Date(event.endAt),
        communityStructureUnitId:
          event.organizer?.kind === 'community-structure-unit'
            ? event.organizer.unit.id
            : null,
        enterpriseId:
          event.organizer?.kind === 'enterprise'
            ? event.organizer.enterprise.id
            : null,
        territorialUnitId: event.territorialUnit?.id ?? null,
        address: event.address,
        registrationUrl: event.registrationUrl,
        body: structuredClone(event.body),
        bodyHtml: event.bodyHtml,
        coverObjectId: event.cover?.id ?? null,
        newsTagId: event.newsTagId,
        documentTagId: event.documentTagId,
        createdAt: new Date(event.createdAt),
        updatedAt: new Date(event.updatedAt),
        archivedAt: event.archivedAt ? new Date(event.archivedAt) : null,
      })),
    ],
    [
      calendarEventTagLinks,
      (fixture.events ?? []).flatMap((event) =>
        event.tags.map((tag) => ({ eventId: event.id, tagId: tag.id })),
      ),
    ],
    [
      calendarEventInlineImages,
      (fixture.events ?? []).flatMap((event) =>
        collectManagedImageObjectIds(event.body).map((objectId) => ({
          eventId: event.id,
          objectId,
        })),
      ),
    ],
    [
      calendarEventGalleryItems,
      (fixture.events ?? []).flatMap((event) =>
        event.gallery.map((item) => ({
          id: item.id,
          eventId: event.id,
          objectId: item.object.id,
          caption: item.caption,
          sortOrder: item.sortOrder,
          createdAt: new Date(event.createdAt),
          updatedAt: new Date(event.updatedAt),
        })),
      ),
    ],
    [
      calendarEventAttachments,
      (fixture.events ?? []).flatMap((event) =>
        event.attachments.map((item) => ({
          id: item.id,
          eventId: event.id,
          objectId: item.object.id,
          title: item.title,
          sortOrder: item.sortOrder,
          createdAt: new Date(event.createdAt),
          updatedAt: new Date(event.updatedAt),
        })),
      ),
    ],
    [
      communityStructureUnits,
      fixture.communityStructureUnits.map((unit) => ({
        id: unit.id,
        slug: unit.slug,
        kind: unit.kind,
        title: unit.kind === 'department' ? unit.label : null,
        familyName: unit.kind === 'person' ? unit.label : null,
        givenName: null,
        patronymic: null,
        position: unit.position,
        status: fixture.selectableCommunityStructureUnitIds?.includes(unit.id)
          ? 'active'
          : 'inactive',
      })),
    ],
    [enterprises, fixture.enterprises.map((value) => ({ ...value }))],
    [newsTags, fixture.newsTags.map((value) => ({ ...value }))],
    [documentTags, fixture.documentTags.map((value) => ({ ...value }))],
    [
      storedObjects,
      fixture.storedObjects.map((object) => ({
        id: object.id,
        municipalityId: object.municipalityId,
        ownerFeature: object.ownerFeature,
        state: object.state,
        objectKey: object.objectKey,
        originalName: object.originalName,
        mediaType: object.mediaType,
        sizeBytes: object.sizeBytes,
      })),
    ],
    [newsCategories, []],
    [newsArticles, []],
    [newsArticleTags, []],
    [documentTypes, []],
    [documents, []],
    [documentTagLinks, []],
  ])

const createDatabaseDouble = (
  rows: ReadonlyMap<unknown, readonly unknown[]>,
) => {
  const writes: Write[] = []
  const deletes: unknown[] = []
  const transactionOptions: unknown[] = []

  const executor = {
    select() {
      let table: unknown
      const resolve = () => Promise.resolve(rows.get(table) ?? [])
      const builder = {
        from(nextTable: unknown) {
          table = nextTable
          return builder
        },
        // biome-ignore lint/suspicious/noThenProperty: Drizzle query builders are intentionally thenable.
        then<ResultOne = readonly unknown[], ResultTwo = never>(
          fulfilled?:
            | ((
                value: readonly unknown[],
              ) => ResultOne | PromiseLike<ResultOne>)
            | null,
          rejected?:
            | ((reason: unknown) => ResultTwo | PromiseLike<ResultTwo>)
            | null,
        ) {
          return resolve().then(fulfilled, rejected)
        },
      }
      return builder
    },
    execute() {
      return Promise.resolve({ rows: [] })
    },
    insert(table: unknown) {
      return {
        values(values: unknown) {
          writes.push({ table, values })
          const complete = Promise.resolve()
          return {
            onConflictDoUpdate() {
              return complete
            },
            // biome-ignore lint/suspicious/noThenProperty: Drizzle insert builders are intentionally thenable.
            then: complete.then.bind(complete),
          }
        },
      }
    },
    delete(table: unknown) {
      return {
        where() {
          deletes.push(table)
          return Promise.resolve()
        },
      }
    },
  }

  const database = {
    ...executor,
    transaction<Result>(
      operation: (transaction: typeof executor) => Promise<Result>,
      options?: unknown,
    ) {
      transactionOptions.push(options)
      return operation(executor)
    },
  } as unknown as NodePgDatabase<Record<string, unknown>>

  return { database, deletes, transactionOptions, writes }
}

const toWrite = (event: CalendarAdminEvent) => ({
  slug: event.slug,
  title: event.title,
  typeId: event.type.id,
  tagIds: event.tags.map((tag) => tag.id),
  sortOrder: event.sortOrder,
  startAt: event.startAt,
  endAt: event.endAt,
  organizer: null,
  territorialUnitId: event.territorialUnit?.id ?? null,
  address: event.address ? { ...event.address } : null,
  registrationUrl: event.registrationUrl,
  body: structuredClone(event.body),
  coverObjectId: null,
  gallery: [],
  attachments: [],
  newsTagId: null,
  documentTagId: null,
})

describe('Calendar Drizzle repository inline images', () => {
  it('persists body-derived object relations and Imagor HTML in one transaction', async () => {
    const draft = fixture.events?.find((event) => event.state === 'draft')
    const sourceEvent = fixture.events?.find(
      (event) => collectManagedImageObjectIds(event.body).length > 0,
    )
    const inlineImageObjectId = sourceEvent
      ? collectManagedImageObjectIds(sourceEvent.body)[0]
      : undefined
    if (!draft || !inlineImageObjectId) {
      throw new Error('Calendar Drizzle fixtures are incomplete.')
    }
    const auditEvents: CalendarAuditEvent[] = []
    const databaseDouble = createDatabaseDouble(rowsFromFixture())
    const repository = createDrizzleCalendarRepository(
      databaseDouble.database,
      {
        municipalityId,
        territorialUnits: [territorialUnit],
        objectDownloadUrl: (_objectId, objectKey) =>
          `https://objects.example.test/${objectKey}`,
        objectImageUrl: (_objectId, objectKey) =>
          `https://imagor.example.test/unsafe/fit-in/1600x0/${objectKey}`,
        createAuditWriter: () => ({
          append: async (event) => {
            auditEvents.push(event)
          },
        }),
      },
    )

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
                objectId: inlineImageObjectId,
                alt: 'Вигаданий простір події',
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
          'https://imagor.example.test/unsafe/fit-in/1600x0/',
        ),
      },
    })
    expect(
      databaseDouble.writes.find(
        (write) => write.table === calendarEventInlineImages,
      )?.values,
    ).toEqual([{ eventId: draft.id, objectId: inlineImageObjectId }])
    expect(databaseDouble.deletes).toContain(calendarEventInlineImages)
    expect(auditEvents.at(-1)?.details).toMatchObject({
      inlineImageObjectIds: [inlineImageObjectId],
      objectIds: [inlineImageObjectId],
    })
    expect(databaseDouble.transactionOptions.at(-1)).toEqual({
      isolationLevel: 'serializable',
    })
  })

  it('fails closed when persisted relations drift from description JSON', async () => {
    const rows = new Map(rowsFromFixture())
    rows.set(calendarEventInlineImages, [])
    const repository = createDrizzleCalendarRepository(
      createDatabaseDouble(rows).database,
      {
        municipalityId,
        territorialUnits: [territorialUnit],
        objectDownloadUrl: () => null,
        objectImageUrl: (_objectId, objectKey) =>
          `https://imagor.example.test/unsafe/fit-in/1600x0/${objectKey}`,
        createAuditWriter: () => ({ append: async () => undefined }),
      },
    )

    await expect(
      repository.listAdmin({ page: 1, pageSize: 20 }),
    ).rejects.toThrow(/inline-image relations do not match its body/u)
  })
})
