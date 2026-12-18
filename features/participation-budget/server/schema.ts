import type {
  ParticipationBudgetProjectStatus,
  ParticipationBudgetStageKey,
} from '@dosvit/contracts/participation-budget'
import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const participationBudgetStageKey = pgEnum(
  'participation_budget_stage_key',
  [
    'submission',
    'review',
    'voting',
    'decision',
    'implementation',
  ] as const satisfies readonly [
    ParticipationBudgetStageKey,
    ParticipationBudgetStageKey,
    ParticipationBudgetStageKey,
    ParticipationBudgetStageKey,
    ParticipationBudgetStageKey,
  ],
)

export const participationBudgetProjectStatus = pgEnum(
  'participation_budget_project_status',
  [
    'participant',
    'deleted',
    'rejected',
    'implementation',
    'unknown',
  ] as const satisfies readonly [
    ParticipationBudgetProjectStatus,
    ParticipationBudgetProjectStatus,
    ParticipationBudgetProjectStatus,
    ParticipationBudgetProjectStatus,
    ParticipationBudgetProjectStatus,
  ],
)

export const participationBudgetSettings = pgTable(
  'participation_budget_settings',
  {
    key: varchar({ length: 16 }).primaryKey(),
    providerBaseUrl: varchar({ length: 2_048 }),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'participation_budget_settings_singleton_check',
      sql`${table.key} = 'default'`,
    ),
    check(
      'participation_budget_settings_url_check',
      sql`${table.providerBaseUrl} is null or (
        length(${table.providerBaseUrl}) between 1 and 2048
        and ${table.providerBaseUrl} = btrim(${table.providerBaseUrl})
        and ${table.providerBaseUrl} ~ '^https://[^/?#@]+/$'
      )`,
    ),
    check(
      'participation_budget_settings_revision_check',
      sql`${table.revision} >= 1`,
    ),
    check(
      'participation_budget_settings_timestamps_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const participationBudgetSnapshots = pgTable(
  'participation_budget_snapshots',
  {
    key: varchar({ length: 16 }).primaryKey(),
    providerBaseUrl: varchar({ length: 2_048 }).notNull(),
    sessionStartsAt: timestamp({ withTimezone: true, mode: 'date' }),
    projectsCount: integer().notNull(),
    budget: numeric({ precision: 24, scale: 2 }).notNull(),
    capturedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'participation_budget_snapshots_singleton_check',
      sql`${table.key} = 'current'`,
    ),
    check(
      'participation_budget_snapshots_url_check',
      sql`length(${table.providerBaseUrl}) between 1 and 2048
        and ${table.providerBaseUrl} = btrim(${table.providerBaseUrl})
        and ${table.providerBaseUrl} ~ '^https://[^/?#@]+/$'`,
    ),
    check(
      'participation_budget_snapshots_counts_check',
      sql`${table.projectsCount} >= 0 and ${table.budget} >= 0`,
    ),
  ],
)

export const participationBudgetStages = pgTable(
  'participation_budget_stages',
  {
    snapshotKey: varchar({ length: 16 })
      .notNull()
      .references(() => participationBudgetSnapshots.key, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    key: participationBudgetStageKey().notNull(),
    endsAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    sortOrder: integer().notNull(),
  },
  (table) => [
    primaryKey({
      name: 'participation_budget_stages_primary_key',
      columns: [table.snapshotKey, table.key],
    }),
    index('participation_budget_stages_order_index').on(
      table.snapshotKey,
      table.sortOrder,
      table.key,
    ),
    check(
      'participation_budget_stages_order_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)

export const participationBudgetProjects = pgTable(
  'participation_budget_projects',
  {
    id: uuid().primaryKey(),
    snapshotKey: varchar({ length: 16 })
      .notNull()
      .references(() => participationBudgetSnapshots.key, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    code: varchar({ length: 100 }).notNull(),
    name: varchar({ length: 500 }).notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    categoryName: varchar({ length: 200 }),
    categoryColor: varchar({ length: 7 }),
    status: participationBudgetProjectStatus().notNull(),
    authorDisplayName: varchar({ length: 300 }),
    budget: numeric({ precision: 24, scale: 2 }).notNull(),
    externalUrl: varchar({ length: 2_048 }).notNull(),
    sortOrder: integer().notNull(),
  },
  (table) => [
    index('participation_budget_projects_order_index').on(
      table.snapshotKey,
      table.sortOrder,
      table.id,
    ),
    check(
      'participation_budget_projects_strings_check',
      sql`length(btrim(${table.code})) between 1 and 100
        and ${table.code} = btrim(${table.code})
        and length(btrim(${table.name})) between 1 and 500
        and ${table.name} = btrim(${table.name})
        and (${table.authorDisplayName} is null or (
          length(btrim(${table.authorDisplayName})) between 1 and 300
          and ${table.authorDisplayName} = btrim(${table.authorDisplayName})
        ))`,
    ),
    check(
      'participation_budget_projects_category_check',
      sql`(
        ${table.categoryName} is null and ${table.categoryColor} is null
      ) or (
        ${table.categoryName} is not null
        and length(btrim(${table.categoryName})) between 1 and 200
        and ${table.categoryName} = btrim(${table.categoryName})
        and ${table.categoryColor} ~ '^#[0-9A-Fa-f]{6}$'
      )`,
    ),
    check(
      'participation_budget_projects_values_check',
      sql`${table.budget} >= 0 and ${table.sortOrder} between 0 and 3`,
    ),
    check(
      'participation_budget_projects_url_check',
      sql`length(${table.externalUrl}) between 1 and 2048
        and ${table.externalUrl} = btrim(${table.externalUrl})
        and ${table.externalUrl} ~ '^https://[^/?#@]+/'`,
    ),
  ],
)

/**
 * Immutable provenance for one reviewed legacy import. The product runtime
 * reads the normalized singleton tables above; this row records why that
 * projection exists and which incomplete legacy histories were available.
 */
export const participationBudgetLegacyImports = pgTable(
  'participation_budget_legacy_imports',
  {
    id: uuid().primaryKey(),
    scopeId: text().notNull(),
    sourceVersion: varchar({ length: 120 }).notNull(),
    sourceCommit: varchar({ length: 40 }).notNull(),
    schemaFingerprint: varchar({ length: 64 }).notNull(),
    assignmentState: varchar({ length: 16 }).notNull(),
    linkHistoryCoverage: varchar({ length: 16 }).notNull(),
    providerSnapshotCoverage: varchar({ length: 16 }).notNull(),
    providerState: jsonb().notNull(),
    sourceCapturedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    recordsChecksum: varchar({ length: 64 }).notNull(),
    importedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('participation_budget_legacy_imports_scope_unique').on(
      table.scopeId,
    ),
    check(
      'participation_budget_legacy_imports_values_check',
      sql`${table.sourceCommit} ~ '^[0-9a-f]{40}$'
        and ${table.schemaFingerprint} ~ '^[0-9a-f]{64}$'
        and ${table.recordsChecksum} ~ '^[0-9a-f]{64}$'
        and ${table.assignmentState} in ('active', 'inactive')
        and ${table.linkHistoryCoverage} in ('unavailable', 'partial')
        and ${table.providerSnapshotCoverage} in ('none', 'sampled')`,
    ),
  ],
)

/**
 * Exact, ordered beta.3 evidence. JSONB is deliberate here: the historical
 * provider shape is wider and more permissive than the safe public contract.
 * Each source entity still has a stable row/UUID and identity mapping.
 */
export const participationBudgetLegacyRecords = pgTable(
  'participation_budget_legacy_records',
  {
    id: uuid().primaryKey(),
    importId: uuid()
      .notNull()
      .references(() => participationBudgetLegacyImports.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    parentId: uuid(),
    recordType: varchar({ length: 32 }).notNull(),
    legacyId: text().notNull(),
    position: integer().notNull(),
    payload: jsonb().notNull(),
    recordedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('participation_budget_legacy_records_identity_unique').on(
      table.importId,
      table.recordType,
      table.legacyId,
    ),
    index('participation_budget_legacy_records_order_index').on(
      table.importId,
      table.recordType,
      table.position,
      table.id,
    ),
    index('participation_budget_legacy_records_parent_index').on(
      table.parentId,
    ),
    check(
      'participation_budget_legacy_records_values_check',
      sql`${table.position} >= 0 and ${table.recordType} in (
        'link-current', 'link-change', 'provider-snapshot',
        'provider-stage', 'provider-project'
      )`,
    ),
  ],
)
