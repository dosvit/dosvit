import type { InvestmentProjectLifecycle } from '@dosvit/contracts/invest-projects'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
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

export const investmentProjectLifecycle = pgEnum(
  'investment_project_lifecycle',
  ['draft', 'published', 'archived'] as const satisfies readonly [
    InvestmentProjectLifecycle,
    InvestmentProjectLifecycle,
    InvestmentProjectLifecycle,
  ],
)

export const investmentProjectCategories = pgTable(
  'investment_project_categories',
  {
    id: uuid().primaryKey(),
    slug: varchar({ length: 160 }).notNull(),
    name: varchar({ length: 200 }).notNull(),
    color: varchar({ length: 7 }),
    isActive: boolean().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('investment_project_categories_slug_unique').on(table.slug),
    index('investment_project_categories_public_index').on(
      table.isActive,
      table.name,
      table.id,
    ),
    check(
      'investment_project_categories_slug_check',
      sql`${table.slug} = lower(btrim(${table.slug})) and ${table.slug} ~ '^[a-z0-9_-]+$'`,
    ),
    check(
      'investment_project_categories_name_check',
      sql`length(btrim(${table.name})) between 1 and 200 and ${table.name} = btrim(${table.name})`,
    ),
    check(
      'investment_project_categories_color_check',
      sql`${table.color} is null or ${table.color} ~ '^#[0-9a-f]{6}$'`,
    ),
    check(
      'investment_project_categories_revision_check',
      sql`${table.revision} >= 0`,
    ),
  ],
)

export const investmentProjectFundingSources = pgTable(
  'investment_project_funding_sources',
  {
    id: uuid().primaryKey(),
    name: varchar({ length: 200 }).notNull(),
    isActive: boolean().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('investment_project_funding_sources_name_unique').on(
      sql`lower(${table.name})`,
    ),
    index('investment_project_funding_sources_public_index').on(
      table.isActive,
      table.name,
      table.id,
    ),
    check(
      'investment_project_funding_sources_name_check',
      sql`length(btrim(${table.name})) between 1 and 200 and ${table.name} = btrim(${table.name})`,
    ),
    check(
      'investment_project_funding_sources_revision_check',
      sql`${table.revision} >= 0`,
    ),
  ],
)

export const investmentProjectTags = pgTable(
  'investment_project_tags',
  {
    id: uuid().primaryKey(),
    name: varchar({ length: 200 }).notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('investment_project_tags_name_unique').on(
      sql`lower(${table.name})`,
    ),
    index('investment_project_tags_name_index').on(table.name, table.id),
    check(
      'investment_project_tags_name_check',
      sql`length(btrim(${table.name})) between 1 and 200 and ${table.name} = btrim(${table.name})`,
    ),
    check(
      'investment_project_tags_revision_check',
      sql`${table.revision} >= 0`,
    ),
  ],
)

export const investmentProjects = pgTable(
  'investment_projects',
  {
    id: uuid().primaryKey(),
    slug: varchar({ length: 160 }).notNull(),
    projectNumber: varchar({ length: 20 }),
    title: varchar({ length: 100 }).notNull(),
    introduction: varchar({ length: 100 }),
    descriptionJson: jsonb().$type<TiptapDocument>().notNull(),
    descriptionHtml: text().notNull(),
    keyStepsJson: jsonb().$type<TiptapDocument>(),
    keyStepsHtml: text(),
    categoryId: uuid()
      .notNull()
      .references(() => investmentProjectCategories.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    fundingSourceId: uuid().references(
      () => investmentProjectFundingSources.id,
      { onDelete: 'restrict', onUpdate: 'restrict' },
    ),
    budgetAmount: bigint({ mode: 'bigint' }).notNull(),
    profitabilityPercent: integer().notNull(),
    paybackMonths: integer().notNull(),
    author: varchar({ length: 300 }),
    creationOn: date({ mode: 'string' }),
    implementationOn: date({ mode: 'string' }),
    completionOn: date({ mode: 'string' }),
    lifecycle: investmentProjectLifecycle().notNull(),
    coverObjectId: uuid().references(() => storedObjects.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('investment_projects_slug_unique').on(table.slug),
    index('investment_projects_public_order_index').on(
      table.lifecycle,
      table.creationOn,
      table.createdAt,
      table.id,
    ),
    index('investment_projects_category_filter_index').on(
      table.categoryId,
      table.lifecycle,
      table.id,
    ),
    index('investment_projects_funding_filter_index').on(
      table.fundingSourceId,
      table.lifecycle,
      table.id,
    ),
    index('investment_projects_implementation_filter_index').on(
      table.implementationOn,
      table.id,
    ),
    index('investment_projects_completion_filter_index').on(
      table.completionOn,
      table.id,
    ),
    index('investment_projects_title_search_index').on(table.title, table.id),
    index('investment_projects_number_search_index').on(
      table.projectNumber,
      table.id,
    ),
    check(
      'investment_projects_slug_check',
      sql`${table.slug} = lower(btrim(${table.slug})) and ${table.slug} ~ '^[a-z0-9_-]+$'`,
    ),
    check(
      'investment_projects_title_check',
      sql`length(btrim(${table.title})) between 1 and 100 and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'investment_projects_project_number_check',
      sql`${table.projectNumber} is null or (length(btrim(${table.projectNumber})) between 1 and 20 and ${table.projectNumber} = btrim(${table.projectNumber}))`,
    ),
    check(
      'investment_projects_introduction_check',
      sql`${table.introduction} is null or (length(btrim(${table.introduction})) between 1 and 100 and ${table.introduction} = btrim(${table.introduction}))`,
    ),
    check(
      'investment_projects_description_object_check',
      sql`jsonb_typeof(${table.descriptionJson}) = 'object'`,
    ),
    check(
      'investment_projects_key_steps_object_check',
      sql`${table.keyStepsJson} is null or jsonb_typeof(${table.keyStepsJson}) = 'object'`,
    ),
    check(
      'investment_projects_key_steps_projection_check',
      sql`(${table.keyStepsJson} is null) = (${table.keyStepsHtml} is null)`,
    ),
    check('investment_projects_budget_check', sql`${table.budgetAmount} >= 0`),
    check(
      'investment_projects_profitability_check',
      sql`${table.profitabilityPercent} >= 0`,
    ),
    check(
      'investment_projects_payback_check',
      sql`${table.paybackMonths} >= 0`,
    ),
    check(
      'investment_projects_date_order_check',
      sql`(${table.creationOn} is null or ${table.implementationOn} is null or ${table.creationOn} <= ${table.implementationOn})
        and (${table.implementationOn} is null or ${table.completionOn} is null or ${table.implementationOn} <= ${table.completionOn})
        and (${table.implementationOn} is not null or ${table.creationOn} is null or ${table.completionOn} is null or ${table.creationOn} <= ${table.completionOn})`,
    ),
    check('investment_projects_revision_check', sql`${table.revision} >= 0`),
  ],
)

export const investmentProjectAddresses = pgTable(
  'investment_project_addresses',
  {
    id: uuid().primaryKey(),
    projectId: uuid()
      .notNull()
      .references(() => investmentProjects.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    position: integer().notNull(),
    postcode: varchar({ length: 40 }),
    country: varchar({ length: 200 }),
    countryCode: varchar({ length: 2 }),
    city: varchar({ length: 300 }),
    territorialUnitId: uuid(),
    region: varchar({ length: 300 }),
    district: varchar({ length: 300 }),
    street: varchar({ length: 300 }),
    building: varchar({ length: 80 }),
    apartment: varchar({ length: 80 }),
    latitude: doublePrecision(),
    longitude: doublePrecision(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('investment_project_addresses_position_unique').on(
      table.projectId,
      table.position,
    ),
    index('investment_project_addresses_project_order_index').on(
      table.projectId,
      table.position,
      table.id,
    ),
    index('investment_project_addresses_territorial_unit_index').on(
      table.territorialUnitId,
      table.projectId,
    ),
    check(
      'investment_project_addresses_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
    check(
      'investment_project_addresses_country_code_check',
      sql`${table.countryCode} is null or ${table.countryCode} ~ '^[A-Z]{2}$'`,
    ),
    check(
      'investment_project_addresses_coordinate_pair_check',
      sql`(${table.latitude} is null) = (${table.longitude} is null)`,
    ),
    check(
      'investment_project_addresses_latitude_check',
      sql`${table.latitude} is null or ${table.latitude} between -90 and 90`,
    ),
    check(
      'investment_project_addresses_longitude_check',
      sql`${table.longitude} is null or ${table.longitude} between -180 and 180`,
    ),
    check(
      'investment_project_addresses_revision_check',
      sql`${table.revision} >= 0`,
    ),
  ],
)

export const investmentProjectProjectTags = pgTable(
  'investment_project_project_tags',
  {
    projectId: uuid()
      .notNull()
      .references(() => investmentProjects.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    tagId: uuid()
      .notNull()
      .references(() => investmentProjectTags.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
  },
  (table) => [
    primaryKey({
      name: 'investment_project_project_tags_primary',
      columns: [table.projectId, table.tagId],
    }),
    index('investment_project_project_tags_tag_index').on(
      table.tagId,
      table.projectId,
    ),
  ],
)

export const investmentProjectGalleryItems = pgTable(
  'investment_project_gallery_items',
  {
    id: uuid().primaryKey(),
    projectId: uuid()
      .notNull()
      .references(() => investmentProjects.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    objectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    caption: varchar({ length: 500 }),
    position: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('investment_project_gallery_items_position_unique').on(
      table.projectId,
      table.position,
    ),
    index('investment_project_gallery_items_project_order_index').on(
      table.projectId,
      table.position,
      table.id,
    ),
    index('investment_project_gallery_items_object_index').on(
      table.objectId,
      table.id,
    ),
    check(
      'investment_project_gallery_items_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
  ],
)

export const investmentProjectDocuments = pgTable(
  'investment_project_documents',
  {
    id: uuid().primaryKey(),
    projectId: uuid()
      .notNull()
      .references(() => investmentProjects.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    objectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    title: varchar({ length: 300 }).notNull(),
    position: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('investment_project_documents_position_unique').on(
      table.projectId,
      table.position,
    ),
    index('investment_project_documents_project_order_index').on(
      table.projectId,
      table.position,
      table.id,
    ),
    index('investment_project_documents_object_index').on(
      table.objectId,
      table.id,
    ),
    check(
      'investment_project_documents_title_check',
      sql`length(btrim(${table.title})) between 1 and 300 and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'investment_project_documents_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
  ],
)
