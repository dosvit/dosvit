import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type {
  CalendarAddress,
  CalendarEventState,
} from '@dosvit/contracts/calendar'
import type { TiptapManagedDocument } from '@dosvit/contracts/rich-text'
import { documentTags } from '@dosvit/documents/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import { newsTags } from '@dosvit/news/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const calendarEventState = pgEnum('calendar_event_state', [
  'draft',
  'published',
  'archived',
] as const satisfies readonly [
  CalendarEventState,
  CalendarEventState,
  CalendarEventState,
])

const calendarDictionaryColumns = () => ({
  id: uuid().primaryKey(),
  slug: varchar({ length: 300 }).notNull(),
  label: varchar({ length: 100 }).notNull(),
  color: varchar({ length: 7 }).notNull(),
  isActive: boolean().notNull(),
  createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
})

export const calendarEventTypes = pgTable(
  'calendar_event_types',
  calendarDictionaryColumns(),
  (table) => [
    uniqueIndex('calendar_event_types_slug_unique').on(table.slug),
    index('calendar_event_types_active_label_index').on(
      table.isActive,
      table.label,
      table.id,
    ),
    check(
      'calendar_event_types_slug_check',
      sql`${table.slug} = lower(btrim(${table.slug})) and ${table.slug} ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'`,
    ),
    check(
      'calendar_event_types_label_check',
      sql`length(btrim(${table.label})) > 0 and ${table.label} = btrim(${table.label})`,
    ),
    check(
      'calendar_event_types_color_check',
      sql`${table.color} ~ '^#[0-9a-f]{6}$'`,
    ),
  ],
)

export const calendarEventTags = pgTable(
  'calendar_event_tags',
  calendarDictionaryColumns(),
  (table) => [
    uniqueIndex('calendar_event_tags_slug_unique').on(table.slug),
    index('calendar_event_tags_active_label_index').on(
      table.isActive,
      table.label,
      table.id,
    ),
    check(
      'calendar_event_tags_slug_check',
      sql`${table.slug} = lower(btrim(${table.slug})) and ${table.slug} ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'`,
    ),
    check(
      'calendar_event_tags_label_check',
      sql`length(btrim(${table.label})) > 0 and ${table.label} = btrim(${table.label})`,
    ),
    check(
      'calendar_event_tags_color_check',
      sql`${table.color} ~ '^#[0-9a-f]{6}$'`,
    ),
  ],
)

export const calendarEvents = pgTable(
  'calendar_events',
  {
    id: uuid().primaryKey(),
    state: calendarEventState().notNull(),
    slug: varchar({ length: 300 }).notNull(),
    typeId: uuid()
      .notNull()
      .references(() => calendarEventTypes.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    sortOrder: integer(),
    title: varchar({ length: 100 }).notNull(),
    startAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    endAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    communityStructureUnitId: uuid().references(
      () => communityStructureUnits.id,
      { onDelete: 'restrict', onUpdate: 'restrict' },
    ),
    enterpriseId: uuid().references(() => enterprises.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    territorialUnitId: uuid(),
    address: jsonb().$type<CalendarAddress>(),
    registrationUrl: varchar({ length: 2_048 }),
    body: jsonb('body_json').$type<TiptapManagedDocument>().notNull(),
    bodyHtml: text().notNull(),
    coverObjectId: uuid().references(() => storedObjects.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    newsTagId: uuid().references(() => newsTags.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    documentTagId: uuid().references(() => documentTags.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('calendar_events_slug_unique').on(table.slug),
    index('calendar_events_public_interval_index').on(
      table.state,
      table.startAt,
      table.endAt,
      table.id,
    ),
    index('calendar_events_type_interval_index').on(
      table.typeId,
      table.state,
      table.startAt,
      table.id,
    ),
    index('calendar_events_territorial_interval_index').on(
      table.territorialUnitId,
      table.state,
      table.startAt,
      table.id,
    ),
    index('calendar_events_admin_index').on(
      table.state,
      table.updatedAt,
      table.id,
    ),
    check(
      'calendar_events_slug_check',
      sql`${table.slug} = lower(btrim(${table.slug})) and ${table.slug} ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'`,
    ),
    check(
      'calendar_events_title_check',
      sql`length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'calendar_events_interval_check',
      sql`${table.endAt} >= ${table.startAt}`,
    ),
    check(
      'calendar_events_organizer_check',
      sql`not (${table.communityStructureUnitId} is not null and ${table.enterpriseId} is not null)`,
    ),
    check(
      'calendar_events_archive_state_check',
      sql`(
        (${table.state} = 'archived' and ${table.archivedAt} is not null)
        or
        (${table.state} <> 'archived' and ${table.archivedAt} is null)
      )`,
    ),
    check(
      'calendar_events_body_check',
      sql`jsonb_typeof(${table.body}) = 'object'`,
    ),
    check(
      'calendar_events_html_size_check',
      sql`octet_length(${table.bodyHtml}) <= 1000000`,
    ),
  ],
)

export const calendarEventTagLinks = pgTable(
  'calendar_event_tag_links',
  {
    eventId: uuid()
      .notNull()
      .references(() => calendarEvents.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    tagId: uuid()
      .notNull()
      .references(() => calendarEventTags.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
  },
  (table) => [
    primaryKey({
      name: 'calendar_event_tag_links_primary',
      columns: [table.eventId, table.tagId],
    }),
    index('calendar_event_tag_links_tag_index').on(table.tagId, table.eventId),
  ],
)

export const calendarEventInlineImages = pgTable(
  'calendar_event_inline_images',
  {
    eventId: uuid()
      .notNull()
      .references(() => calendarEvents.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    objectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
  },
  (table) => [
    primaryKey({
      name: 'calendar_event_inline_images_primary',
      columns: [table.eventId, table.objectId],
    }),
    index('calendar_event_inline_images_object_index').on(
      table.objectId,
      table.eventId,
    ),
  ],
)

export const calendarEventGalleryItems = pgTable(
  'calendar_event_gallery_items',
  {
    id: uuid().primaryKey(),
    eventId: uuid()
      .notNull()
      .references(() => calendarEvents.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    objectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    caption: varchar({ length: 300 }),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('calendar_event_gallery_order_unique').on(
      table.eventId,
      table.sortOrder,
    ),
    check(
      'calendar_event_gallery_caption_check',
      sql`${table.caption} is null or (length(btrim(${table.caption})) > 0 and ${table.caption} = btrim(${table.caption}))`,
    ),
    check('calendar_event_gallery_sort_check', sql`${table.sortOrder} >= 0`),
  ],
)

export const calendarEventAttachments = pgTable(
  'calendar_event_attachments',
  {
    id: uuid().primaryKey(),
    eventId: uuid()
      .notNull()
      .references(() => calendarEvents.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    objectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    title: varchar({ length: 300 }),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('calendar_event_attachments_order_unique').on(
      table.eventId,
      table.sortOrder,
    ),
    check(
      'calendar_event_attachments_title_check',
      sql`${table.title} is null or (length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title}))`,
    ),
    check(
      'calendar_event_attachments_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)
