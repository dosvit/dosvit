import type {
  OpenBudgetClassifierType,
  OpenBudgetMode,
} from '@dosvit/contracts/open-budget'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const openBudgetMode = pgEnum('open_budget_mode', [
  'local',
  'official',
] as const satisfies readonly [OpenBudgetMode, OpenBudgetMode])

export const openBudgetClassifierType = pgEnum('open_budget_classifier_type', [
  'income',
  'expenditure',
] as const satisfies readonly [
  OpenBudgetClassifierType,
  OpenBudgetClassifierType,
])

export const openBudgetSettings = pgTable(
  'open_budget_settings',
  {
    singleton: boolean().primaryKey().default(true),
    mode: openBudgetMode().notNull(),
    officialBudgetId: varchar({ length: 200 }),
    titleText: varchar({ length: 200 }),
    /** Documents owns this optional projection; intentionally not a FK. */
    relatedDocumentsTagId: uuid(),
    /** Community Structure owns this optional projection; not a FK. */
    responsibleUnitId: uuid(),
    showParticipationBudget: boolean().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'open_budget_settings_singleton_check',
      sql`${table.singleton} = true`,
    ),
    check(
      'open_budget_settings_mode_check',
      sql`${table.mode} <> 'official' or ${table.officialBudgetId} is not null`,
    ),
    check(
      'open_budget_settings_official_id_check',
      sql`${table.officialBudgetId} is null or (
        length(btrim(${table.officialBudgetId})) between 1 and 200
        and ${table.officialBudgetId} = btrim(${table.officialBudgetId})
      )`,
    ),
    check(
      'open_budget_settings_title_check',
      sql`${table.titleText} is null or (
        length(btrim(${table.titleText})) between 1 and 200
        and ${table.titleText} = btrim(${table.titleText})
      )`,
    ),
    check('open_budget_settings_revision_check', sql`${table.revision} >= 0`),
    check(
      'open_budget_settings_timestamps_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

/**
 * Settings owns at most ten ordered files. The relation is explicit so a
 * migrated or freshly uploaded object cannot become reachable merely by
 * carrying the `open-budget` owner key.
 */
export const openBudgetAttachments = pgTable(
  'open_budget_attachments',
  {
    storedObjectId: uuid()
      .primaryKey()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    sort: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('open_budget_attachments_sort_unique').on(table.sort),
    check(
      'open_budget_attachments_sort_check',
      sql`${table.sort} between 0 and 9`,
    ),
    check(
      'open_budget_attachments_timestamps_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const openBudgetClassifiers = pgTable(
  'open_budget_classifiers',
  {
    id: uuid().primaryKey(),
    type: openBudgetClassifierType().notNull(),
    code: varchar({ length: 100 }),
    name: varchar({ length: 500 }).notNull(),
    alias: varchar({ length: 500 }),
    isDefault: boolean().notNull(),
    isTotal: boolean().notNull(),
    isProfitable: boolean().notNull(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('open_budget_classifiers_order_index').on(
      table.type,
      table.sortOrder,
      table.id,
    ),
    check(
      'open_budget_classifiers_strings_check',
      sql`length(btrim(${table.name})) between 1 and 500
        and ${table.name} = btrim(${table.name})
        and (${table.code} is null or (
          length(btrim(${table.code})) between 1 and 100
          and ${table.code} = btrim(${table.code})
        ))
        and (${table.alias} is null or (
          length(btrim(${table.alias})) between 1 and 500
          and ${table.alias} = btrim(${table.alias})
        ))`,
    ),
    check('open_budget_classifiers_order_check', sql`${table.sortOrder} >= 0`),
    check(
      'open_budget_classifiers_timestamps_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const openBudgetEntries = pgTable(
  'open_budget_entries',
  {
    id: uuid().primaryKey(),
    classifierId: uuid()
      .notNull()
      .references(() => openBudgetClassifiers.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    code: varchar({ length: 100 }),
    name: varchar({ length: 500 }).notNull(),
    groupCode: varchar({ length: 100 }),
    groupName: varchar({ length: 500 }),
    isTransfer: boolean().notNull(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('open_budget_entries_classifier_order_index').on(
      table.classifierId,
      table.sortOrder,
      table.id,
    ),
    check(
      'open_budget_entries_strings_check',
      sql`length(btrim(${table.name})) between 1 and 500
        and ${table.name} = btrim(${table.name})
        and (${table.code} is null or (
          length(btrim(${table.code})) between 1 and 100
          and ${table.code} = btrim(${table.code})
        ))`,
    ),
    check(
      'open_budget_entries_group_check',
      sql`(
        ${table.groupCode} is null and ${table.groupName} is null
      ) or (
        ${table.groupCode} is not null
        and length(btrim(${table.groupCode})) between 1 and 100
        and ${table.groupCode} = btrim(${table.groupCode})
        and ${table.groupName} is not null
        and length(btrim(${table.groupName})) between 1 and 500
        and ${table.groupName} = btrim(${table.groupName})
      )`,
    ),
    check('open_budget_entries_order_check', sql`${table.sortOrder} >= 0`),
    check(
      'open_budget_entries_timestamps_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const openBudgetPeriods = pgTable(
  'open_budget_periods',
  {
    id: uuid().primaryKey(),
    year: integer().notNull(),
    quarter: integer().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('open_budget_periods_year_quarter_unique').on(
      table.year,
      table.quarter,
    ),
    index('open_budget_periods_order_index').on(
      table.year,
      table.quarter,
      table.id,
    ),
    check(
      'open_budget_periods_year_check',
      sql`${table.year} between 1970 and 2200`,
    ),
    check(
      'open_budget_periods_quarter_check',
      sql`${table.quarter} between 1 and 4`,
    ),
    check('open_budget_periods_revision_check', sql`${table.revision} >= 0`),
    check(
      'open_budget_periods_timestamps_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const openBudgetValues = pgTable(
  'open_budget_values',
  {
    periodId: uuid()
      .notNull()
      .references(() => openBudgetPeriods.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    entryId: uuid()
      .notNull()
      .references(() => openBudgetEntries.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    /** PostgreSQL numeric is returned as a string and preserves exact money. */
    plan: numeric().notNull(),
    fact: numeric().notNull(),
  },
  (table) => [
    primaryKey({
      name: 'open_budget_values_primary_key',
      columns: [table.periodId, table.entryId],
    }),
    index('open_budget_values_entry_index').on(table.entryId, table.periodId),
    check(
      'open_budget_values_money_check',
      sql`${table.plan} >= 0 and ${table.fact} >= 0`,
    ),
  ],
)

export const openBudgetOfficialProjections = pgTable(
  'open_budget_official_projections',
  {
    budgetId: varchar({ length: 200 }).primaryKey(),
    title: varchar({ length: 1_000 }).notNull(),
    periodLabel: varchar({ length: 200 }).notNull(),
    currency: varchar({ length: 16 }).notNull(),
    incomePlan: numeric().notNull(),
    incomeFact: numeric().notNull(),
    expenditurePlan: numeric().notNull(),
    expenditureFact: numeric().notNull(),
    externalUrl: varchar({ length: 4_096 }).notNull(),
    sourceUpdatedAt: timestamp({ withTimezone: true, mode: 'date' }),
    fetchedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    sourcePayloadSha256: varchar({ length: 64 }).notNull(),
  },
  (table) => [
    index('open_budget_official_projections_fetched_index').on(
      table.fetchedAt,
      table.budgetId,
    ),
    check(
      'open_budget_official_projections_strings_check',
      sql`length(btrim(${table.budgetId})) between 1 and 200
        and ${table.budgetId} = btrim(${table.budgetId})
        and length(btrim(${table.title})) between 1 and 1000
        and ${table.title} = btrim(${table.title})
        and length(btrim(${table.periodLabel})) between 1 and 200
        and ${table.periodLabel} = btrim(${table.periodLabel})
        and length(btrim(${table.currency})) between 1 and 16
        and ${table.currency} = btrim(${table.currency})`,
    ),
    check(
      'open_budget_official_projections_money_check',
      sql`${table.incomePlan} >= 0
        and ${table.incomeFact} >= 0
        and ${table.expenditurePlan} >= 0
        and ${table.expenditureFact} >= 0`,
    ),
    check(
      'open_budget_official_projections_url_check',
      sql`length(${table.externalUrl}) between 1 and 4096
        and ${table.externalUrl} ~ '^https://'
        and ${table.externalUrl} !~ '^https://[^/@]+@'`,
    ),
    check(
      'open_budget_official_projections_sha_check',
      sql`${table.sourcePayloadSha256} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
