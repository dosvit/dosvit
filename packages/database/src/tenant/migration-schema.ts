import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

import { tenantActors } from './actor-schema'

// Keep the latest source records, including fields without a native equivalent
// (for example anonymous voting history). Each tenant has its own database.
export const municipalityImportRecords = pgTable(
  'municipality_import_records',
  {
    feature: text().notNull(),
    collection: text().notNull(),
    ordinal: integer().notNull(),
    value: jsonb().notNull(),
    importedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex('municipality_import_record_key').on(
      table.feature,
      table.collection,
      table.ordinal,
    ),
  ],
)

/**
 * Tenant-local migration execution state.
 *
 * With one database per municipality, final target records, identity mappings,
 * reconciliation, and the completed checkpoint commit in one PostgreSQL
 * transaction. Source exports remain immutable and external; only transformed
 * target values are retained temporarily for resumable staging.
 */
export const legacyMigrationCheckpoints = pgTable(
  'legacy_migration_checkpoints',
  {
    scopeId: text().primaryKey(),
    manifestChecksum: varchar({ length: 64 }).notNull(),
    revision: integer().notNull(),
    status: varchar({ length: 20 }).notNull(),
    cursor: text(),
    extractedRecordCount: integer().notNull(),
    loadedRecordCount: integer().notNull(),
    sourceChecksum: varchar({ length: 64 }).notNull(),
    targetChecksum: varchar({ length: 64 }).notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('legacy_migration_checkpoints_status_index').on(table.status),
  ],
)

/**
 * Durable transformed rows for a resumable municipality import. Rows exist
 * only while a scope is running/ready and are deleted by the same transaction
 * that promotes and reconciles the live projection.
 */
export const legacyMigrationStagedRecords = pgTable(
  'legacy_migration_staged_records',
  {
    scopeId: text()
      .notNull()
      .references(() => legacyMigrationCheckpoints.scopeId, {
        onDelete: 'cascade',
      }),
    ordinal: integer().notNull(),
    mappingKey: text().primaryKey(),
    targetId: uuid().notNull(),
    entityType: varchar({ length: 80 }).notNull(),
    legacyId: text().notNull(),
    value: jsonb().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('legacy_migration_staged_records_scope_ordinal_unique').on(
      table.scopeId,
      table.ordinal,
    ),
    index('legacy_migration_staged_records_scope_index').on(table.scopeId),
  ],
)

export const legacyIdentityMappings = pgTable(
  'legacy_identity_mappings',
  {
    mappingKey: text().primaryKey(),
    scopeId: text().notNull(),
    targetId: uuid().notNull(),
    entityType: varchar({ length: 80 }).notNull(),
    legacyId: text().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('legacy_identity_mappings_target_unique').on(
      table.scopeId,
      table.targetId,
    ),
    index('legacy_identity_mappings_scope_index').on(table.scopeId),
  ],
)

/**
 * Identity migration aliases are intentionally separate from the generic
 * mapping table: several reviewed legacy accounts may converge on one Logto
 * actor, while every source key must still remain independently auditable.
 */
export const legacyActorSourceMappings = pgTable(
  'legacy_actor_source_mappings',
  {
    mappingKey: text().primaryKey(),
    scopeId: text().notNull(),
    sourceKey: varchar({ length: 512 }).notNull(),
    targetActorId: uuid()
      .notNull()
      .references(() => tenantActors.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    manifestChecksum: varchar({ length: 64 }).notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('legacy_actor_source_mappings_source_unique').on(
      table.scopeId,
      table.sourceKey,
    ),
    index('legacy_actor_source_mappings_target_index').on(
      table.scopeId,
      table.targetActorId,
    ),
  ],
)
