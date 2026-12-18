import { Client, type ClientConfig, escapeIdentifier } from 'pg'

import {
  buildDatabaseUrl,
  type LocalDatabaseConfig,
} from './local-database-config'
import {
  type AppliedTenantMigration,
  assertLedgerChecksums,
  classifyTenantMigrationState,
  loadTenantMigrationPlan,
  type TenantMigration,
  TenantMigrationChecksumMismatchError,
  type TenantMigrationState,
} from './tenant-migration-plan'

const fleetLockNamespace = 1_164_217_406
const tenantLockNamespace = 1_297_303_766
const postgresIdentifierPattern = /^[a-z][a-z0-9_]{0,62}$/

export type TenantFleetRoute = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly databaseName: string
  readonly databaseOwner: string
  readonly databaseRole: string
  readonly clusterKey: string
}

export type TenantMigrationHookContext = {
  readonly route: TenantFleetRoute
  readonly migration: TenantMigration
  readonly attempt: number
}

export type TenantMigrationOutcomeContext = TenantMigrationHookContext & {
  readonly durationMs: number
  readonly outcome: 'ok' | 'error'
}

export type TenantFleetMigrationResult = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly databaseName: string
  readonly before: TenantMigrationState
  readonly after: TenantMigrationState
  readonly appliedMigrationIds: readonly string[]
  readonly status: 'succeeded' | 'failed'
  readonly error: string | null
}

export type TenantFleetMigrationSummary = {
  readonly expectedMigrationCount: number
  readonly tenants: readonly TenantFleetMigrationResult[]
  readonly succeededCount: number
  readonly failedCount: number
}

export type TenantFleetInspection = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly databaseName: string
  readonly state: TenantMigrationState
}

export type TenantFleetMigratorOptions = {
  readonly platform: ClientConfig
  readonly tenantAdmin: (route: TenantFleetRoute) => ClientConfig
  readonly migrationPlan?: readonly TenantMigration[]
  readonly municipalityIds?: readonly string[]
  readonly beforeMigration?: (
    context: TenantMigrationHookContext,
  ) => void | Promise<void>
  /** Best-effort operational callback; callback failures never alter SQL state. */
  readonly onMigrationOutcome?: (
    context: TenantMigrationOutcomeContext,
  ) => void | Promise<void>
  readonly throwOnFailure?: boolean
  readonly applicationName?: string
}

export type LocalTenantFleetRouteRegistration = Pick<
  TenantFleetRoute,
  'clusterKey' | 'databaseName' | 'databaseRole'
>

export type LocalTenantFleetMigratorOptions = Omit<
  TenantFleetMigratorOptions,
  'platform' | 'tenantAdmin'
> & {
  readonly registeredRoutes?: readonly LocalTenantFleetRouteRegistration[]
}

type LedgerRow = {
  readonly migrationId: string
  readonly checksum: string
}

type MigrationHistoryRow = {
  readonly hash: string
  readonly createdAt: string
}

export class TenantFleetMigrationRunError extends Error {
  readonly summary: TenantFleetMigrationSummary

  constructor(summary: TenantFleetMigrationSummary) {
    super(
      `Tenant fleet migration failed for ${summary.failedCount} database(s)`,
    )
    this.name = 'TenantFleetMigrationRunError'
    this.summary = summary
  }
}

const assertSafeRoute = (route: TenantFleetRoute): void => {
  for (const identifier of [
    route.databaseName,
    route.databaseOwner,
    route.databaseRole,
  ]) {
    if (!postgresIdentifierPattern.test(identifier)) {
      throw new Error(
        `Unsafe tenant database routing identifier for ${route.municipalityKey}`,
      )
    }
  }
}

const errorMessage = (error: unknown): string => {
  const message =
    error instanceof Error ? error.message : 'Unknown tenant migration error'
  return message.slice(0, 2_000)
}

const notifyMigrationOutcome = async (
  callback: TenantFleetMigratorOptions['onMigrationOutcome'],
  context: TenantMigrationOutcomeContext,
): Promise<void> => {
  try {
    await callback?.(context)
  } catch {
    // Observability must never affect the migration transaction or ledger.
  }
}

const acquireFleetLock = async (
  platform: Client,
  lockName: string,
): Promise<void> => {
  await platform.query("set statement_timeout = '30s'")
  await platform.query({
    text: 'select pg_advisory_lock($1::integer, hashtext($2))',
    values: [fleetLockNamespace, lockName],
  })
  await platform.query('set statement_timeout = 0')
}

const discoverFleetRoutes = async (
  platform: Client,
  municipalityIds: readonly string[] | undefined,
): Promise<readonly TenantFleetRoute[]> => {
  const result = await platform.query<TenantFleetRoute>({
    text: `
      select
        municipality.id as "municipalityId",
        municipality.key as "municipalityKey",
        database.database_name as "databaseName",
        database.database_owner as "databaseOwner",
        database.database_role as "databaseRole",
        database.cluster_key as "clusterKey"
      from tenant_databases database
      join municipalities municipality
        on municipality.id = database.municipality_id
      where database.status <> 'disabled'
        and ($1::uuid[] is null or municipality.id = any($1::uuid[]))
      order by municipality.key
    `,
    values: [municipalityIds ? [...municipalityIds] : null],
  })

  return result.rows
}

const readMigrationHistory = async (
  tenant: Client,
): Promise<readonly AppliedTenantMigration[]> => {
  const tableResult = await tenant.query<{ readonly tableName: string | null }>(
    `select to_regclass('drizzle.__drizzle_migrations')::text as "tableName"`,
  )
  if (!tableResult.rows[0]?.tableName) {
    return []
  }

  const result = await tenant.query<MigrationHistoryRow>(`
    select hash, created_at::text as "createdAt"
    from drizzle.__drizzle_migrations
    order by created_at, id
  `)

  return result.rows.map((row) => {
    const timestamp = Number(row.createdAt)
    if (!Number.isSafeInteger(timestamp)) {
      throw new Error(
        `Invalid tenant migration timestamp in database history: ${row.createdAt}`,
      )
    }
    return {
      timestamp,
      checksum: row.hash,
    }
  })
}

const readLedger = async (
  platform: Client,
  route: TenantFleetRoute,
): Promise<readonly LedgerRow[]> => {
  const result = await platform.query<LedgerRow>({
    text: `
      select
        migration_id as "migrationId",
        checksum
      from tenant_migration_ledger
      where municipality_id = $1
        and database_name = $2
      order by migration_order
    `,
    values: [route.municipalityId, route.databaseName],
  })
  return result.rows
}

const reconcileAppliedMigration = async (
  platform: Client,
  route: TenantFleetRoute,
  migration: TenantMigration,
): Promise<void> => {
  const now = new Date()
  await platform.query({
    text: `
      insert into tenant_migration_ledger (
        municipality_id,
        database_name,
        migration_id,
        migration_order,
        migration_timestamp,
        checksum,
        status,
        attempt_count,
        started_at,
        finished_at,
        last_error,
        created_at,
        updated_at
      )
      values ($1, $2, $3, $4, $5, $6, 'applied', 0, $7, $7, null, $7, $7)
      on conflict (municipality_id, database_name, migration_id)
      do update set
        migration_order = excluded.migration_order,
        migration_timestamp = excluded.migration_timestamp,
        checksum = excluded.checksum,
        status = 'applied',
        finished_at = coalesce(
          tenant_migration_ledger.finished_at,
          excluded.finished_at
        ),
        last_error = null,
        updated_at = excluded.updated_at
    `,
    values: [
      route.municipalityId,
      route.databaseName,
      migration.id,
      migration.order,
      migration.timestamp,
      migration.checksum,
      now,
    ],
  })
}

const markMigrationRunning = async (
  platform: Client,
  route: TenantFleetRoute,
  migration: TenantMigration,
): Promise<number> => {
  const now = new Date()
  const result = await platform.query<{ readonly attemptCount: number }>({
    text: `
      insert into tenant_migration_ledger (
        municipality_id,
        database_name,
        migration_id,
        migration_order,
        migration_timestamp,
        checksum,
        status,
        attempt_count,
        started_at,
        finished_at,
        last_error,
        created_at,
        updated_at
      )
      values ($1, $2, $3, $4, $5, $6, 'running', 1, $7, null, null, $7, $7)
      on conflict (municipality_id, database_name, migration_id)
      do update set
        migration_order = excluded.migration_order,
        migration_timestamp = excluded.migration_timestamp,
        checksum = excluded.checksum,
        status = 'running',
        attempt_count = tenant_migration_ledger.attempt_count + 1,
        started_at = excluded.started_at,
        finished_at = null,
        last_error = null,
        updated_at = excluded.updated_at
      returning attempt_count as "attemptCount"
    `,
    values: [
      route.municipalityId,
      route.databaseName,
      migration.id,
      migration.order,
      migration.timestamp,
      migration.checksum,
      now,
    ],
  })

  const attempt = result.rows[0]?.attemptCount
  if (!attempt) {
    throw new Error(`Failed to start tenant migration ${migration.id}`)
  }
  return attempt
}

const markMigrationApplied = async (
  platform: Client,
  route: TenantFleetRoute,
  migration: TenantMigration,
): Promise<void> => {
  const result = await platform.query({
    text: `
      update tenant_migration_ledger
      set
        status = 'applied',
        finished_at = $4,
        last_error = null,
        updated_at = $4
      where municipality_id = $1
        and database_name = $2
        and migration_id = $3
    `,
    values: [
      route.municipalityId,
      route.databaseName,
      migration.id,
      new Date(),
    ],
  })
  if (result.rowCount !== 1) {
    throw new Error(`Missing running ledger row for ${migration.id}`)
  }
}

const markMigrationFailed = async (
  platform: Client,
  route: TenantFleetRoute,
  migration: TenantMigration,
  error: unknown,
): Promise<void> => {
  const now = new Date()
  await platform.query({
    text: `
      update tenant_migration_ledger
      set
        status = 'failed',
        finished_at = $4,
        last_error = $5,
        updated_at = $4
      where municipality_id = $1
        and database_name = $2
        and migration_id = $3
    `,
    values: [
      route.municipalityId,
      route.databaseName,
      migration.id,
      now,
      errorMessage(error),
    ],
  })
}

const ensureMigrationHistory = async (tenant: Client): Promise<void> => {
  await tenant.query('create schema if not exists drizzle')
  await tenant.query(`
    create table if not exists drizzle.__drizzle_migrations (
      id serial primary key,
      hash text not null,
      created_at bigint not null
    )
  `)
}

const applyMigration = async (
  tenant: Client,
  migration: TenantMigration,
): Promise<void> => {
  await ensureMigrationHistory(tenant)
  await tenant.query('begin')

  try {
    for (const statement of migration.statements) {
      await tenant.query(statement)
    }
    await tenant.query({
      text: `
        insert into drizzle.__drizzle_migrations (hash, created_at)
        values ($1, $2)
      `,
      values: [migration.checksum, migration.timestamp],
    })
    await tenant.query('commit')
  } catch (error) {
    await tenant.query('rollback')
    throw error
  }
}

const grantRuntimePrivileges = async (
  tenant: Client,
  route: TenantFleetRoute,
): Promise<void> => {
  const runtimeRole = escapeIdentifier(route.databaseRole)
  const ownerRole = escapeIdentifier(route.databaseOwner)

  await tenant.query(
    `revoke all on all tables in schema public from ${runtimeRole}`,
  )
  await tenant.query(
    `grant select, insert, update, delete on all tables in schema public to ${runtimeRole}`,
  )
  await tenant.query(
    `revoke all on all sequences in schema public from ${runtimeRole}`,
  )
  await tenant.query(
    `grant usage, select on all sequences in schema public to ${runtimeRole}`,
  )
  await tenant.query(
    `alter default privileges for role ${ownerRole} in schema public revoke all on tables from ${runtimeRole}`,
  )
  await tenant.query(
    `alter default privileges for role ${ownerRole} in schema public grant select, insert, update, delete on tables to ${runtimeRole}`,
  )
  await tenant.query(
    `alter default privileges for role ${ownerRole} in schema public revoke all on sequences from ${runtimeRole}`,
  )
  await tenant.query(
    `alter default privileges for role ${ownerRole} in schema public grant usage, select on sequences to ${runtimeRole}`,
  )
}

const connectTenant = async (
  options: TenantFleetMigratorOptions,
  route: TenantFleetRoute,
): Promise<Client> => {
  assertSafeRoute(route)
  const tenant = new Client(options.tenantAdmin(route))
  try {
    await tenant.connect()
    await tenant.query("set statement_timeout = '30s'")
    await tenant.query({
      text: 'select pg_advisory_lock($1::integer, hashtext($2))',
      values: [tenantLockNamespace, route.databaseName],
    })
    await tenant.query('set statement_timeout = 0')
    await tenant.query(`set role ${escapeIdentifier(route.databaseOwner)}`)
    return tenant
  } catch (error) {
    await tenant.end().catch(() => undefined)
    throw error
  }
}

const inspectRoute = async (
  options: TenantFleetMigratorOptions,
  route: TenantFleetRoute,
  plan: readonly TenantMigration[],
  platform: Client,
): Promise<TenantFleetInspection> => {
  let tenant: Client
  try {
    tenant = await connectTenant(options, route)
  } catch {
    return {
      municipalityId: route.municipalityId,
      municipalityKey: route.municipalityKey,
      databaseName: route.databaseName,
      state: {
        kind: 'unavailable',
        appliedCount: 0,
        expectedCount: plan.length,
        nextMigrationId: null,
        reason: 'tenant database connection unavailable',
      },
    }
  }

  try {
    const history = await readMigrationHistory(tenant)
    try {
      const ledger = await readLedger(platform, route)
      assertLedgerChecksums(plan, ledger)
    } catch (error) {
      if (error instanceof TenantMigrationChecksumMismatchError) {
        return {
          municipalityId: route.municipalityId,
          municipalityKey: route.municipalityKey,
          databaseName: route.databaseName,
          state: {
            kind: 'diverged',
            appliedCount: history.length,
            expectedCount: plan.length,
            nextMigrationId: null,
            reason: 'platform migration ledger checksum mismatch',
          },
        }
      }
      throw error
    }
    return {
      municipalityId: route.municipalityId,
      municipalityKey: route.municipalityKey,
      databaseName: route.databaseName,
      state: classifyTenantMigrationState(plan, history),
    }
  } catch {
    return {
      municipalityId: route.municipalityId,
      municipalityKey: route.municipalityKey,
      databaseName: route.databaseName,
      state: {
        kind: 'unavailable',
        appliedCount: 0,
        expectedCount: plan.length,
        nextMigrationId: null,
        reason: 'tenant migration status unavailable',
      },
    }
  } finally {
    await tenant.end()
  }
}

const migrateRoute = async (
  options: TenantFleetMigratorOptions,
  route: TenantFleetRoute,
  plan: readonly TenantMigration[],
  platform: Client,
): Promise<TenantFleetMigrationResult> => {
  const appliedMigrationIds: string[] = []
  let before: TenantMigrationState = {
    kind: 'empty',
    appliedCount: 0,
    expectedCount: plan.length,
    nextMigrationId: plan[0]?.id ?? null,
    reason: null,
  }
  let activeMigration: TenantMigration | null = null
  let tenant: Client

  try {
    tenant = await connectTenant(options, route)
  } catch (error) {
    const unavailable: TenantMigrationState = {
      kind: 'unavailable',
      appliedCount: 0,
      expectedCount: plan.length,
      nextMigrationId: null,
      reason: errorMessage(error),
    }
    return {
      municipalityId: route.municipalityId,
      municipalityKey: route.municipalityKey,
      databaseName: route.databaseName,
      before: unavailable,
      after: unavailable,
      appliedMigrationIds,
      status: 'failed',
      error: errorMessage(error),
    }
  }

  try {
    const ledger = await readLedger(platform, route)
    assertLedgerChecksums(plan, ledger)
    const initialHistory = await readMigrationHistory(tenant)
    before = classifyTenantMigrationState(plan, initialHistory)
    if (before.kind === 'diverged') {
      throw new Error(
        `Tenant database ${route.databaseName} diverged: ${before.reason}`,
      )
    }

    for (const migration of plan.slice(0, initialHistory.length)) {
      await reconcileAppliedMigration(platform, route, migration)
    }

    for (const migration of plan.slice(initialHistory.length)) {
      activeMigration = migration
      const attempt = await markMigrationRunning(platform, route, migration)
      const startedAt = performance.now()
      try {
        await options.beforeMigration?.({ route, migration, attempt })
        await applyMigration(tenant, migration)
        await markMigrationApplied(platform, route, migration)
        appliedMigrationIds.push(migration.id)
        activeMigration = null
        await notifyMigrationOutcome(options.onMigrationOutcome, {
          route,
          migration,
          attempt,
          durationMs: performance.now() - startedAt,
          outcome: 'ok',
        })
      } catch (error) {
        await notifyMigrationOutcome(options.onMigrationOutcome, {
          route,
          migration,
          attempt,
          durationMs: performance.now() - startedAt,
          outcome: 'error',
        })
        throw error
      }
    }

    await grantRuntimePrivileges(tenant, route)
    const finalHistory = await readMigrationHistory(tenant)
    const after = classifyTenantMigrationState(plan, finalHistory)
    if (after.kind !== 'current') {
      throw new Error(
        `Tenant database ${route.databaseName} remained ${after.kind}`,
      )
    }

    return {
      municipalityId: route.municipalityId,
      municipalityKey: route.municipalityKey,
      databaseName: route.databaseName,
      before,
      after,
      appliedMigrationIds,
      status: 'succeeded',
      error: null,
    }
  } catch (error) {
    if (activeMigration) {
      await markMigrationFailed(platform, route, activeMigration, error)
    }
    const history = await readMigrationHistory(tenant).catch(() => [])

    return {
      municipalityId: route.municipalityId,
      municipalityKey: route.municipalityKey,
      databaseName: route.databaseName,
      before,
      after: classifyTenantMigrationState(plan, history),
      appliedMigrationIds,
      status: 'failed',
      error: errorMessage(error),
    }
  } finally {
    await tenant.end()
  }
}

const summarize = (
  plan: readonly TenantMigration[],
  tenants: readonly TenantFleetMigrationResult[],
): TenantFleetMigrationSummary => {
  const failedCount = tenants.filter(
    (tenant) => tenant.status === 'failed',
  ).length
  return {
    expectedMigrationCount: plan.length,
    tenants,
    succeededCount: tenants.length - failedCount,
    failedCount,
  }
}

const resolvePlan = (
  options: TenantFleetMigratorOptions,
): readonly TenantMigration[] => {
  const plan = options.migrationPlan ?? loadTenantMigrationPlan()
  if (plan.length === 0) {
    throw new Error('Tenant migration plan is empty')
  }
  return plan
}

export const inspectTenantMigrationFleet = async (
  options: TenantFleetMigratorOptions,
): Promise<readonly TenantFleetInspection[]> => {
  const plan = resolvePlan(options)
  const platform = new Client(options.platform)
  await platform.connect()

  try {
    await acquireFleetLock(platform, 'dosvit:tenant-migration-fleet')
    const routes = await discoverFleetRoutes(platform, options.municipalityIds)
    const inspections: TenantFleetInspection[] = []
    for (const route of routes) {
      inspections.push(await inspectRoute(options, route, plan, platform))
    }
    return inspections
  } finally {
    await platform.end()
  }
}

export const runTenantMigrationFleet = async (
  options: TenantFleetMigratorOptions,
): Promise<TenantFleetMigrationSummary> => {
  const plan = resolvePlan(options)
  const platform = new Client(options.platform)
  await platform.connect()

  try {
    await acquireFleetLock(platform, 'dosvit:tenant-migration-fleet')
    const routes = await discoverFleetRoutes(platform, options.municipalityIds)
    const results: TenantFleetMigrationResult[] = []
    for (const route of routes) {
      results.push(await migrateRoute(options, route, plan, platform))
    }

    const summary = summarize(plan, results)
    if (summary.failedCount > 0 && options.throwOnFailure !== false) {
      throw new TenantFleetMigrationRunError(summary)
    }
    return summary
  } finally {
    await platform.end()
  }
}

const localFleetOptions = (
  config: LocalDatabaseConfig,
  options: LocalTenantFleetMigratorOptions = {},
): TenantFleetMigratorOptions => {
  const { registeredRoutes = [], ...overrides } = options
  const knownTargets = new Map(
    config.testTenants.map((target) => [target.database, target]),
  )
  const registeredRouteKeys = new Set<string>()
  for (const route of registeredRoutes) {
    if (
      route.clusterKey !== 'local-primary' ||
      !postgresIdentifierPattern.test(route.databaseName) ||
      !postgresIdentifierPattern.test(route.databaseRole)
    ) {
      throw new Error('Invalid registered local tenant fleet route')
    }
    const routeKey = [
      route.clusterKey,
      route.databaseName,
      route.databaseRole,
    ].join('\u0000')
    const testTarget = knownTargets.get(route.databaseName)
    if (testTarget?.user === route.databaseRole) {
      throw new Error(
        `Registered local tenant fleet route duplicates a test database: ${route.databaseName}`,
      )
    }
    if (registeredRouteKeys.has(routeKey)) {
      throw new Error(
        `Duplicate registered local tenant fleet route: ${route.databaseName}`,
      )
    }
    registeredRouteKeys.add(routeKey)
  }

  return {
    ...overrides,
    applicationName: overrides.applicationName ?? 'dosvit-local-fleet-migrator',
    platform: {
      connectionString: buildDatabaseUrl(config, config.platform),
      application_name:
        overrides.applicationName ?? 'dosvit-local-fleet-migrator',
      connectionTimeoutMillis: 5_000,
    },
    tenantAdmin(route) {
      const target = knownTargets.get(route.databaseName)
      const isTestDatabase =
        route.clusterKey === 'local-primary' &&
        target?.owner === route.databaseOwner &&
        target.user === route.databaseRole
      const isRegisteredRoute = registeredRouteKeys.has(
        [route.clusterKey, route.databaseName, route.databaseRole].join(
          '\u0000',
        ),
      )
      if (!isTestDatabase && !isRegisteredRoute) {
        throw new Error(
          `Local fleet route is not a configured database: ${route.databaseName}`,
        )
      }
      return {
        connectionString: buildDatabaseUrl(config, {
          ...config.admin,
          database: route.databaseName,
        }),
        application_name:
          overrides.applicationName ?? 'dosvit-local-fleet-migrator',
        connectionTimeoutMillis: 5_000,
      }
    },
  }
}

export const inspectLocalTenantMigrationFleet = (
  config: LocalDatabaseConfig,
  options: LocalTenantFleetMigratorOptions = {},
): Promise<readonly TenantFleetInspection[]> =>
  inspectTenantMigrationFleet(localFleetOptions(config, options))

export const runLocalTenantMigrationFleet = (
  config: LocalDatabaseConfig,
  options: LocalTenantFleetMigratorOptions = {},
): Promise<TenantFleetMigrationSummary> =>
  runTenantMigrationFleet(localFleetOptions(config, options))
