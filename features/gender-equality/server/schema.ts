import type { GenderEqualitySectionKey } from '@dosvit/contracts/gender-equality'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { documentTags } from '@dosvit/documents/server/schema'
import { newsTags } from '@dosvit/news/server/schema'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const genderEqualitySections = pgTable(
  'gender_equality_sections',
  {
    key: varchar({ length: 96 }).$type<GenderEqualitySectionKey>().primaryKey(),
    body: jsonb('body_json').$type<TiptapDocument>().notNull(),
    bodyHtml: text().notNull(),
    isPublished: boolean().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('gender_equality_sections_public_index').on(
      table.isPublished,
      table.key,
    ),
    check(
      'gender_equality_sections_body_check',
      sql`jsonb_typeof(${table.body}) = 'object'`,
    ),
    check(
      'gender_equality_sections_html_size_check',
      sql`octet_length(${table.bodyHtml}) <= 1000000`,
    ),
    check(
      'gender_equality_sections_revision_check',
      sql`${table.revision} >= 1`,
    ),
    check(
      'gender_equality_sections_key_check',
      sql`${table.key} in (
        'what-is-gender-equality',
        'ukrainian-legislation',
        'international-obligations',
        'gender-passport-of-the-community',
        'videos',
        'action-plan-to-improve-gender-equality',
        'gender-accessibility-audit',
        'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
        'government-support-for-citizens-initiatives-aimed-at-achieving-gender-equality',
        'useful-resources'
      )`,
    ),
  ],
)

export const genderEqualitySettings = pgTable(
  'gender_equality_settings',
  {
    key: varchar({ length: 16 }).primaryKey(),
    newsTagId: uuid().references(() => newsTags.id, {
      onDelete: 'set null',
      onUpdate: 'restrict',
    }),
    documentsTagId: uuid().references(() => documentTags.id, {
      onDelete: 'set null',
      onUpdate: 'restrict',
    }),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'gender_equality_settings_singleton_check',
      sql`${table.key} = 'default'`,
    ),
    check(
      'gender_equality_settings_revision_check',
      sql`${table.revision} >= 1`,
    ),
  ],
)
