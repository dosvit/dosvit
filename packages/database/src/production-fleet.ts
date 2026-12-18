import type { ClientConfig } from 'pg'
import { z } from 'zod'

import { assertProductionPostgresUrl } from './production-runtime'
import {
  runTenantMigrationFleet,
  TenantFleetMigrationRunError,
  type TenantFleetMigrationSummary,
  type TenantFleetMigratorOptions,
  type TenantFleetRoute,
} from './tenant-fleet-migrator'

const clusterKeyPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u

const environmentSchema = z.object({
  DOSVIT_PLATFORM_DATABASE_URL: z.string().trim().min(1),
  DOSVIT_TENANT_ADMIN_DATABASE_URL: z.string().trim().min(1),
  DOSVIT_TENANT_CLUSTER_KEY: z.string().regex(clusterKeyPattern),
  DOSVIT_MIGRATION_MUNICIPALITY_IDS: z.string().trim().min(1),
})

export type ProductionTenantFleetConfig = {
  readonly platformDatabaseUrl: string
  readonly tenantAdminDatabaseUrl: string
  readonly tenantClusterKey: string
  readonly municipalityIds: readonly string[]
}

const parseMunicipalityIds = (value: string): string[] => {
  const ids = value
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
  if (ids.length === 0) {
    throw new Error('DOSVIT_MIGRATION_MUNICIPALITY_IDS must not be empty.')
  }
  if (new Set(ids).size !== ids.length) {
    throw new Error('DOSVIT_MIGRATION_MUNICIPALITY_IDS contains duplicates.')
  }
  return z.array(z.uuid()).parse(ids)
}

export const loadProductionTenantFleetConfig = (
  environment: Readonly<Record<string, string | undefined>>,
): ProductionTenantFleetConfig => {
  const parsed = environmentSchema.parse(environment)
  const municipalityIds = parseMunicipalityIds(
    parsed.DOSVIT_MIGRATION_MUNICIPALITY_IDS,
  )

  return {
    platformDatabaseUrl: assertProductionPostgresUrl(
      parsed.DOSVIT_PLATFORM_DATABASE_URL,
      'DOSVIT_PLATFORM_DATABASE_URL',
    ),
    tenantAdminDatabaseUrl: assertProductionPostgresUrl(
      parsed.DOSVIT_TENANT_ADMIN_DATABASE_URL,
      'DOSVIT_TENANT_ADMIN_DATABASE_URL',
    ),
    tenantClusterKey: parsed.DOSVIT_TENANT_CLUSTER_KEY,
    municipalityIds,
  }
}

export const createProductionTenantFleetOptions = (
  config: ProductionTenantFleetConfig,
  callbacks: Pick<
    TenantFleetMigratorOptions,
    'beforeMigration' | 'onMigrationOutcome'
  > = {},
): TenantFleetMigratorOptions => {
  const applicationName = 'dosvit-production-fleet-migrator'

  return {
    ...callbacks,
    applicationName,
    platform: {
      connectionString: config.platformDatabaseUrl,
      application_name: `${applicationName}-platform`,
      connectionTimeoutMillis: 5_000,
    },
    municipalityIds: config.municipalityIds,
    tenantAdmin(route: TenantFleetRoute): ClientConfig {
      if (route.clusterKey !== config.tenantClusterKey) {
        throw new Error(
          `Tenant route ${route.municipalityKey} belongs to unsupported cluster ${route.clusterKey}.`,
        )
      }

      const url = new URL(config.tenantAdminDatabaseUrl)
      url.pathname = `/${route.databaseName}`
      return {
        connectionString: url.toString(),
        application_name: `${applicationName}-tenant`,
        connectionTimeoutMillis: 5_000,
      }
    },
  }
}

export const runProductionTenantMigrationFleet = (
  environment: Readonly<Record<string, string | undefined>> = process.env,
  callbacks: Pick<
    TenantFleetMigratorOptions,
    'beforeMigration' | 'onMigrationOutcome'
  > = {},
): Promise<TenantFleetMigrationSummary> =>
  runTenantMigrationFleet(
    createProductionTenantFleetOptions(
      loadProductionTenantFleetConfig(environment),
      callbacks,
    ),
  )

export const formatProductionTenantFleetCompletedEvent = (
  summary: TenantFleetMigrationSummary,
  migrationRunId: string,
) => ({
  event: 'tenant.fleet.migration.completed' as const,
  migrationRunId,
  expectedMigrationCount: summary.expectedMigrationCount,
  succeededCount: summary.succeededCount,
  failedCount: summary.failedCount,
  tenants: summary.tenants.map((tenant) => ({
    municipalityKey: tenant.municipalityKey,
    before: tenant.before.kind,
    after: tenant.after.kind,
    appliedMigrationCount: tenant.appliedMigrationIds.length,
    status: tenant.status,
  })),
})

export const formatProductionTenantFleetFailedEvent = (
  error: unknown,
  migrationRunId: string,
) => ({
  event: 'tenant.fleet.migration.failed' as const,
  migrationRunId,
  failedTenants:
    error instanceof TenantFleetMigrationRunError
      ? error.summary.tenants
          .filter((tenant) => tenant.status === 'failed')
          .map((tenant) => ({
            municipalityKey: tenant.municipalityKey,
            before: tenant.before.kind,
            after: tenant.after.kind,
          }))
      : [],
})
