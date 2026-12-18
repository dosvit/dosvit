import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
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

export const tenantDatabaseStatus = pgEnum('tenant_database_status', [
  'provisioning',
  'ready',
  'failed',
  'disabled',
])

export const tenantMigrationLedgerStatus = pgEnum(
  'tenant_migration_ledger_status',
  ['running', 'applied', 'failed'],
)

export const municipalities = pgTable(
  'municipalities',
  {
    id: uuid().primaryKey(),
    key: varchar({ length: 80 }).notNull(),
    name: text().notNull(),
    shortName: text().notNull(),
    regionName: text().notNull(),
    timezone: varchar({ length: 80 }).notNull(),
    theme: varchar({ length: 40 }).notNull(),
    defaultFeatureKey: varchar({ length: 80 }).notNull(),
    logtoOrganizationId: varchar({ length: 80 }),
    menuEnabled: boolean().notNull(),
    isTest: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('municipalities_key_unique').on(table.key),
    uniqueIndex('municipalities_logto_organization_id_unique').on(
      table.logtoOrganizationId,
    ),
  ],
)

export const municipalityDomains = pgTable(
  'municipality_domains',
  {
    id: uuid().primaryKey(),
    municipalityId: uuid()
      .notNull()
      .references(() => municipalities.id, { onDelete: 'cascade' }),
    hostname: varchar({ length: 253 }).notNull(),
    isPrimary: boolean().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('municipality_domains_hostname_unique').on(table.hostname),
    uniqueIndex('municipality_domains_one_primary_per_municipality')
      .on(table.municipalityId)
      .where(sql`${table.isPrimary}`),
  ],
)

export const tenantDatabases = pgTable(
  'tenant_databases',
  {
    municipalityId: uuid()
      .primaryKey()
      .references(() => municipalities.id, { onDelete: 'cascade' }),
    clusterKey: varchar({ length: 80 }).notNull(),
    databaseName: varchar({ length: 63 }).notNull(),
    databaseOwner: varchar({ length: 63 }).notNull(),
    databaseRole: varchar({ length: 63 }).notNull(),
    status: tenantDatabaseStatus().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('tenant_databases_cluster_database_unique').on(
      table.clusterKey,
      table.databaseName,
    ),
    uniqueIndex('tenant_databases_cluster_owner_unique').on(
      table.clusterKey,
      table.databaseOwner,
    ),
    uniqueIndex('tenant_databases_cluster_role_unique').on(
      table.clusterKey,
      table.databaseRole,
    ),
  ],
)

export const municipalityFeatures = pgTable(
  'municipality_features',
  {
    municipalityId: uuid()
      .notNull()
      .references(() => municipalities.id, { onDelete: 'cascade' }),
    featureKey: varchar({ length: 80 }).notNull(),
    enabled: boolean().notNull(),
    navigationEnabled: boolean().notNull(),
    navigationOrder: integer().notNull(),
    adminNavigationEnabled: boolean().notNull().default(false),
    extendedNavigationEnabled: boolean().notNull().default(false),
    extendedNavigationOrder: integer(),
    revision: integer().notNull().default(1),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'municipality_features_primary_key',
      columns: [table.municipalityId, table.featureKey],
    }),
  ],
)

export type PlatformAuditJsonValue =
  | boolean
  | number
  | string
  | null
  | { readonly [key: string]: PlatformAuditJsonValue }
  | readonly PlatformAuditJsonValue[]

/**
 * Append-only history for fleet-wide platform mutations. It lives beside the
 * feature assignment so a toggle and its attribution commit atomically.
 */
export const platformAuditEvents = pgTable(
  'platform_audit_events',
  {
    id: uuid().primaryKey(),
    municipalityId: uuid()
      .notNull()
      .references(() => municipalities.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    actorId: uuid().notNull(),
    actorSubject: varchar({ length: 255 }).notNull(),
    actorOrganizationId: varchar({ length: 80 }).notNull(),
    actorDisplayName: text(),
    requestId: varchar({ length: 128 }).notNull(),
    action: varchar({ length: 120 }).notNull(),
    targetFeatureKey: varchar({ length: 80 }).notNull(),
    details: jsonb().$type<PlatformAuditJsonValue>().notNull(),
    occurredAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    recordedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('platform_audit_events_municipality_index').on(
      table.municipalityId,
      table.occurredAt,
    ),
    index('platform_audit_events_request_index').on(table.requestId),
  ],
)

/**
 * Durable dispatch journal for Logto organization-membership mutations.
 *
 * A row is committed before an external request is sent. The salted input
 * digest lets a retry prove that an operation UUID still names the same
 * logical request without retaining an invitee email or member identifier.
 * `pending` deliberately means "may have been dispatched"; it is never safe
 * to infer that the external mutation did not happen after a process failure.
 */
export const logtoMembershipOperations = pgTable(
  'logto_membership_operations',
  {
    id: uuid().primaryKey(),
    municipalityId: uuid()
      .notNull()
      .references(() => municipalities.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    organizationId: varchar({ length: 80 }).notNull(),
    actorId: uuid().notNull(),
    actorSubject: varchar({ length: 255 }).notNull(),
    actorOrganizationId: varchar({ length: 80 }).notNull(),
    actorDisplayName: text(),
    requestId: varchar({ length: 128 }).notNull(),
    kind: varchar({ length: 40 }).notNull(),
    status: varchar({ length: 20 }).notNull(),
    desiredRole: varchar({ length: 20 }),
    invitationExpiresAt: timestamp({ withTimezone: true, mode: 'date' }),
    remoteTargetId: varchar({ length: 200 }),
    inputSalt: varchar({ length: 64 }).notNull(),
    inputDigest: varchar({ length: 64 }).notNull(),
    failureCode: varchar({ length: 80 }),
    occurredAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    completedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    check(
      'logto_membership_operations_kind_check',
      sql`${table.kind} in ('invite', 'update-role', 'remove-member', 'revoke-invitation', 'resend-invitation')`,
    ),
    check(
      'logto_membership_operations_status_check',
      sql`${table.status} in ('pending', 'applied', 'rejected', 'ambiguous')`,
    ),
    check(
      'logto_membership_operations_input_shape_check',
      sql`(
        (${table.kind} = 'invite' and ${table.desiredRole} is not null and ${table.invitationExpiresAt} is not null)
        or (${table.kind} = 'update-role' and ${table.desiredRole} is not null and ${table.invitationExpiresAt} is null)
        or (${table.kind} in ('remove-member', 'revoke-invitation', 'resend-invitation') and ${table.desiredRole} is null and ${table.invitationExpiresAt} is null)
      )`,
    ),
    check(
      'logto_membership_operations_role_check',
      sql`${table.desiredRole} is null or ${table.desiredRole} in ('member', 'manager', 'admin')`,
    ),
    check(
      'logto_membership_operations_outcome_shape_check',
      sql`(
        (${table.status} = 'pending' and ${table.failureCode} is null and ${table.completedAt} is null)
        or (${table.status} = 'applied' and ${table.failureCode} is null and ${table.completedAt} is not null)
        or (${table.status} = 'rejected' and ${table.failureCode} is not null and ${table.completedAt} is not null)
        or (${table.status} = 'ambiguous' and ${table.failureCode} is not null and ${table.completedAt} is null)
      )`,
    ),
    check(
      'logto_membership_operations_remote_target_check',
      sql`${table.remoteTargetId} is null or ${table.kind} = 'invite'`,
    ),
    index('logto_membership_operations_municipality_status_index').on(
      table.municipalityId,
      table.status,
      table.updatedAt,
    ),
    index('logto_membership_operations_request_index').on(table.requestId),
  ],
)

/**
 * Legacy Core geography is fleet-wide reference data. These tables stay in
 * the platform database so a district or settlement type is represented once,
 * while application-owned content remains in each municipality database.
 */
export const regions = pgTable('regions', {
  id: uuid().primaryKey(),
  name: text().notNull(),
  createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
})

export const settlementTypes = pgTable('settlement_types', {
  id: uuid().primaryKey(),
  name: text().notNull(),
  createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
})

export const territorialDistricts = pgTable(
  'territorial_districts',
  {
    id: uuid().primaryKey(),
    regionId: uuid()
      .notNull()
      .references(() => regions.id, { onDelete: 'restrict' }),
    name: text().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [index('territorial_districts_region_index').on(table.regionId)],
)

export const territorialUnits = pgTable(
  'territorial_units',
  {
    id: uuid().primaryKey(),
    municipalityId: uuid()
      .notNull()
      .references(() => municipalities.id, { onDelete: 'cascade' }),
    districtId: uuid()
      .notNull()
      .references(() => territorialDistricts.id, { onDelete: 'restrict' }),
    settlementTypeId: uuid()
      .notNull()
      .references(() => settlementTypes.id, { onDelete: 'restrict' }),
    name: text().notNull(),
    legacySlug: text().notNull(),
    areaSquareKilometers: doublePrecision(),
    population: integer(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('territorial_units_municipality_index').on(table.municipalityId),
    index('territorial_units_district_index').on(table.districtId),
  ],
)

export const municipalityGeography = pgTable('municipality_geography', {
  municipalityId: uuid()
    .primaryKey()
    .references(() => municipalities.id, { onDelete: 'cascade' }),
  regionId: uuid()
    .notNull()
    .references(() => regions.id, { onDelete: 'restrict' }),
  administrativeCenterId: uuid().references(() => territorialUnits.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
})

export const municipalityBranding = pgTable('municipality_branding', {
  municipalityId: uuid()
    .primaryKey()
    .references(() => municipalities.id, { onDelete: 'cascade' }),
  metaTitle: text(),
  metaDescription: text(),
  logoObjectId: uuid(),
  shareImageObjectId: uuid(),
  legacyLogoSourcePath: text(),
  legacyShareImageSourcePath: text(),
  createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
})

export const municipalityLegacyRoutes = pgTable(
  'municipality_legacy_routes',
  {
    id: uuid().primaryKey(),
    municipalityId: uuid()
      .notNull()
      .references(() => municipalities.id, { onDelete: 'cascade' }),
    featureKey: varchar({ length: 80 }).notNull(),
    fromPath: text().notNull(),
    toPath: text().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('municipality_legacy_routes_path_unique').on(
      table.municipalityId,
      table.fromPath,
    ),
  ],
)

/**
 * The migration runner commits target writes, mappings, and its checkpoint in
 * one PostgreSQL transaction. Mappings intentionally contain no source row
 * payloads, credentials, signing keys, or personal fields.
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

export const identityReconciliationJournal = pgTable(
  'identity_reconciliation_journal',
  {
    checksum: varchar({ length: 64 }).primaryKey(),
    status: varchar({ length: 20 }).notNull(),
    outcome: varchar({ length: 20 }).notNull(),
    changeCount: integer().notNull(),
    startedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    finishedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'identity_reconciliation_journal_status_check',
      sql`${table.status} in ('applied')`,
    ),
    check(
      'identity_reconciliation_journal_outcome_check',
      sql`${table.outcome} in ('changed', 'unchanged')`,
    ),
  ],
)

export const tenantMigrationLedger = pgTable(
  'tenant_migration_ledger',
  {
    municipalityId: uuid()
      .notNull()
      .references(() => municipalities.id, { onDelete: 'cascade' }),
    databaseName: varchar({ length: 63 }).notNull(),
    migrationId: varchar({ length: 200 }).notNull(),
    migrationOrder: integer().notNull(),
    migrationTimestamp: bigint({ mode: 'number' }).notNull(),
    checksum: varchar({ length: 64 }).notNull(),
    status: tenantMigrationLedgerStatus().notNull(),
    attemptCount: integer().notNull(),
    startedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    finishedAt: timestamp({ withTimezone: true, mode: 'date' }),
    lastError: text(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'tenant_migration_ledger_primary_key',
      columns: [table.municipalityId, table.databaseName, table.migrationId],
    }),
    index('tenant_migration_ledger_status_index').on(table.status),
    index('tenant_migration_ledger_municipality_index').on(
      table.municipalityId,
    ),
  ],
)
