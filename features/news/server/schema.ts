import type { NewsArticleState } from '@dosvit/contracts/news'
import type { TiptapManagedDocument } from '@dosvit/contracts/rich-text'
import { documents } from '@dosvit/documents/server/schema'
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

export const newsArticleState = pgEnum('news_article_state', [
  'draft',
  'published',
  'archived',
] as const satisfies readonly [
  NewsArticleState,
  NewsArticleState,
  NewsArticleState,
])

export const newsCategories = pgTable(
  'news_categories',
  {
    id: uuid().primaryKey(),
    slug: varchar({ length: 160 }).notNull(),
    label: varchar({ length: 200 }).notNull(),
    description: text(),
    color: varchar({ length: 7 }),
    isActive: boolean().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('news_categories_slug_unique').on(table.slug),
    index('news_categories_public_index').on(table.isActive, table.label),
    check(
      'news_categories_slug_check',
      sql`${table.slug} = lower(btrim(${table.slug})) and ${table.slug} ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'`,
    ),
    check(
      'news_categories_nonblank_label_check',
      sql`length(btrim(${table.label})) > 0`,
    ),
    check(
      'news_categories_color_check',
      sql`${table.color} is null or ${table.color} ~ '^#[0-9a-f]{6}$'`,
    ),
  ],
)

export const newsTags = pgTable(
  'news_tags',
  {
    id: uuid().primaryKey(),
    slug: varchar({ length: 160 }).notNull(),
    label: varchar({ length: 200 }).notNull(),
    color: varchar({ length: 7 }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('news_tags_slug_unique').on(table.slug),
    index('news_tags_label_index').on(table.label),
    check(
      'news_tags_slug_check',
      sql`${table.slug} = lower(btrim(${table.slug})) and ${table.slug} ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'`,
    ),
    check(
      'news_tags_nonblank_label_check',
      sql`length(btrim(${table.label})) > 0`,
    ),
    check(
      'news_tags_color_check',
      sql`${table.color} is null or ${table.color} ~ '^#[0-9a-f]{6}$'`,
    ),
  ],
)

export const newsArticles = pgTable(
  'news_articles',
  {
    id: uuid().primaryKey(),
    slug: varchar({ length: 160 }).notNull(),
    title: varchar({ length: 300 }).notNull(),
    teaser: varchar({ length: 600 }).notNull(),
    categoryId: uuid()
      .notNull()
      .references(() => newsCategories.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    body: jsonb().$type<TiptapManagedDocument>().notNull(),
    bodyHtml: text().notNull(),
    coverObjectId: uuid().references(() => storedObjects.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    state: newsArticleState().notNull(),
    publishedAt: timestamp({ withTimezone: true, mode: 'date' }),
    isPinned: boolean().notNull(),
    isHighlighted: boolean().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('news_articles_slug_unique').on(table.slug),
    uniqueIndex('news_articles_one_pinned_unique')
      .on(table.isPinned)
      .where(sql`${table.isPinned} = true`),
    index('news_articles_publication_index').on(
      table.state,
      table.publishedAt,
      table.categoryId,
    ),
    index('news_articles_admin_state_updated_index').on(
      table.state,
      table.updatedAt,
    ),
    index('news_articles_category_index').on(table.categoryId),
    check(
      'news_articles_slug_check',
      sql`${table.slug} = lower(btrim(${table.slug})) and ${table.slug} ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'`,
    ),
    check(
      'news_articles_nonblank_title_check',
      sql`length(btrim(${table.title})) > 0`,
    ),
    check(
      'news_articles_nonblank_teaser_check',
      sql`length(btrim(${table.teaser})) > 0`,
    ),
    check(
      'news_articles_publication_check',
      sql`${table.state} <> 'published' or ${table.publishedAt} is not null`,
    ),
    check(
      'news_articles_editorial_flags_check',
      sql`not (${table.isPinned} and ${table.isHighlighted})`,
    ),
  ],
)

export const newsArticleTags = pgTable(
  'news_article_tags',
  {
    articleId: uuid()
      .notNull()
      .references(() => newsArticles.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    tagId: uuid()
      .notNull()
      .references(() => newsTags.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
  },
  (table) => [
    primaryKey({
      name: 'news_article_tags_primary',
      columns: [table.articleId, table.tagId],
    }),
    index('news_article_tags_tag_index').on(table.tagId, table.articleId),
  ],
)

export const newsArticleGalleryItems = pgTable(
  'news_article_gallery_items',
  {
    id: uuid().primaryKey(),
    articleId: uuid()
      .notNull()
      .references(() => newsArticles.id, {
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
    uniqueIndex('news_article_gallery_order_unique').on(
      table.articleId,
      table.sortOrder,
    ),
    uniqueIndex('news_article_gallery_object_unique').on(
      table.articleId,
      table.objectId,
    ),
    index('news_article_gallery_object_index').on(
      table.objectId,
      table.articleId,
    ),
    check(
      'news_article_gallery_caption_check',
      sql`${table.caption} is null or (length(btrim(${table.caption})) > 0 and ${table.caption} = btrim(${table.caption}))`,
    ),
    check('news_article_gallery_sort_check', sql`${table.sortOrder} >= 0`),
  ],
)

export const newsArticleInlineImages = pgTable(
  'news_article_inline_images',
  {
    articleId: uuid()
      .notNull()
      .references(() => newsArticles.id, {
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
      name: 'news_article_inline_images_primary',
      columns: [table.articleId, table.objectId],
    }),
    index('news_article_inline_images_object_index').on(
      table.objectId,
      table.articleId,
    ),
  ],
)

export const newsArticleDocuments = pgTable(
  'news_article_documents',
  {
    articleId: uuid()
      .notNull()
      .references(() => newsArticles.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    documentId: uuid()
      .notNull()
      .references(() => documents.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
  },
  (table) => [
    primaryKey({
      name: 'news_article_documents_primary',
      columns: [table.articleId, table.documentId],
    }),
    index('news_article_documents_document_index').on(
      table.documentId,
      table.articleId,
    ),
  ],
)
