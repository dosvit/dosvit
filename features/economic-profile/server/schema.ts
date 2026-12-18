import type {
  EconomicProfileSectionKey,
  EconomicProfileSectionPayload,
} from '@dosvit/contracts/economic-profile'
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
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

export const economicProfileSectionKey = pgEnum(
  'economic_profile_section_key',
  [
    'general',
    'description',
    'strategy',
    'land-resources',
    'population',
    'workforce',
    'markets',
    'economic-base',
    'environment',
    'quality-of-life',
    'transport',
    'utilities',
  ] as const satisfies readonly [
    EconomicProfileSectionKey,
    EconomicProfileSectionKey,
    EconomicProfileSectionKey,
    EconomicProfileSectionKey,
    EconomicProfileSectionKey,
    EconomicProfileSectionKey,
    EconomicProfileSectionKey,
    EconomicProfileSectionKey,
    EconomicProfileSectionKey,
    EconomicProfileSectionKey,
    EconomicProfileSectionKey,
    EconomicProfileSectionKey,
  ],
)

export const economicProfileSections = pgTable(
  'economic_profile_sections',
  {
    key: economicProfileSectionKey().primaryKey(),
    payloadVersion: smallint().notNull(),
    payload: jsonb().$type<EconomicProfileSectionPayload>().notNull(),
    isVisible: boolean().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'economic_profile_sections_payload_version_check',
      sql`${table.payloadVersion} = 1`,
    ),
    check(
      'economic_profile_sections_payload_object_check',
      sql`jsonb_typeof(${table.payload}) = 'object'`,
    ),
    check(
      'economic_profile_sections_payload_kind_check',
      sql`${table.payload} ? 'kind'
        and jsonb_typeof(${table.payload} -> 'kind') = 'string'
        and ${table.payload} ->> 'kind' = ${table.key}::text`,
    ),
    check(
      'economic_profile_sections_revision_check',
      sql`${table.revision} > 0`,
    ),
  ],
)

export const economicProfileAssets = pgTable(
  'economic_profile_assets',
  {
    id: uuid().primaryKey(),
    sectionKey: economicProfileSectionKey()
      .notNull()
      .references(() => economicProfileSections.key, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    itemKey: text().notNull(),
    role: text().notNull(),
    position: integer().notNull(),
    storedObjectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    alt: text(),
    caption: text(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('economic_profile_assets_slot_unique').on(
      table.sectionKey,
      table.itemKey,
      table.role,
      table.position,
    ),
    index('economic_profile_assets_section_item_index').on(
      table.sectionKey,
      table.itemKey,
      table.id,
    ),
    index('economic_profile_assets_object_index').on(
      table.storedObjectId,
      table.id,
    ),
    check(
      'economic_profile_assets_item_key_check',
      sql`length(btrim(${table.itemKey})) between 1 and 200
        and ${table.itemKey} = btrim(${table.itemKey})`,
    ),
    check(
      'economic_profile_assets_role_check',
      sql`length(btrim(${table.role})) between 1 and 80
        and ${table.role} = btrim(${table.role})`,
    ),
    check(
      'economic_profile_assets_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
    check(
      'economic_profile_assets_alt_check',
      sql`${table.alt} is null or length(${table.alt}) <= 500`,
    ),
    check(
      'economic_profile_assets_caption_check',
      sql`${table.caption} is null or length(${table.caption}) <= 1000`,
    ),
  ],
)
