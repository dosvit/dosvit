import type {
  StaticPageState,
  TiptapDocument,
} from '@dosvit/contracts/static-pages'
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
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const staticPageState = pgEnum('static_page_state', [
  'draft',
  'published',
  'archived',
] as const satisfies readonly [
  StaticPageState,
  StaticPageState,
  StaticPageState,
])

export const staticPageGroups = pgTable(
  'static_page_groups',
  {
    id: uuid().primaryKey(),
    slug: varchar({ length: 120 }).notNull(),
    title: varchar({ length: 200 }).notNull(),
    menuIcon: varchar({ length: 80 }),
    isActive: boolean().notNull(),
    sort: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('static_page_groups_slug_unique').on(table.slug),
    index('static_page_groups_public_order_index').on(
      table.isActive,
      table.sort,
    ),
    check('static_page_groups_nonnegative_sort_check', sql`${table.sort} >= 0`),
    check(
      'static_page_groups_nonblank_title_check',
      sql`length(btrim(${table.title})) > 0`,
    ),
  ],
)

export const staticPages = pgTable(
  'static_pages',
  {
    id: uuid().primaryKey(),
    groupId: uuid().references(() => staticPageGroups.id, {
      onDelete: 'set null',
      onUpdate: 'restrict',
    }),
    slug: varchar({ length: 120 }).notNull(),
    title: varchar({ length: 200 }).notNull(),
    body: jsonb().$type<TiptapDocument>().notNull(),
    bodyHtml: text().notNull(),
    state: staticPageState().notNull(),
    publishedAt: timestamp({ withTimezone: true, mode: 'date' }),
    inMenu: boolean().notNull(),
    menuIcon: varchar({ length: 80 }),
    sort: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('static_pages_slug_unique').on(table.slug),
    index('static_pages_publication_index').on(
      table.state,
      table.publishedAt,
      table.sort,
    ),
    index('static_pages_group_order_index').on(table.groupId, table.sort),
    index('static_pages_admin_title_index').on(table.title),
    check('static_pages_nonnegative_sort_check', sql`${table.sort} >= 0`),
    check(
      'static_pages_nonblank_title_check',
      sql`length(btrim(${table.title})) > 0`,
    ),
  ],
)

export const staticPageSlugRedirects = pgTable(
  'static_page_slug_redirects',
  {
    oldSlug: varchar({ length: 120 }).primaryKey(),
    pageId: uuid()
      .notNull()
      .references(() => staticPages.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('static_page_slug_redirects_page_index').on(table.pageId),
    check(
      'static_page_slug_redirects_nonblank_slug_check',
      sql`length(btrim(${table.oldSlug})) > 0`,
    ),
  ],
)

export const staticPageGalleryItems = pgTable(
  'static_page_gallery_items',
  {
    id: uuid().primaryKey(),
    pageId: uuid()
      .notNull()
      .references(() => staticPages.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    storedObjectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    altText: varchar({ length: 400 }),
    sort: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('static_page_gallery_items_object_unique').on(
      table.storedObjectId,
    ),
    index('static_page_gallery_items_page_order_index').on(
      table.pageId,
      table.sort,
      table.id,
    ),
    check(
      'static_page_gallery_items_nonnegative_sort_check',
      sql`${table.sort} >= 0`,
    ),
    check(
      'static_page_gallery_items_alt_text_check',
      sql`${table.altText} is null or length(btrim(${table.altText})) > 0`,
    ),
  ],
)

export const staticPageDocuments = pgTable(
  'static_page_documents',
  {
    id: uuid().primaryKey(),
    pageId: uuid()
      .notNull()
      .references(() => staticPages.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    storedObjectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    title: varchar({ length: 400 }),
    sort: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('static_page_documents_object_unique').on(table.storedObjectId),
    index('static_page_documents_page_order_index').on(
      table.pageId,
      table.sort,
      table.id,
    ),
    check(
      'static_page_documents_nonnegative_sort_check',
      sql`${table.sort} >= 0`,
    ),
    check(
      'static_page_documents_title_check',
      sql`${table.title} is null or length(btrim(${table.title})) > 0`,
    ),
  ],
)
