import { describe, expect, it } from 'vitest'

import {
  createProductionTenantFleetOptions,
  formatProductionTenantFleetCompletedEvent,
  formatProductionTenantFleetFailedEvent,
  loadProductionTenantFleetConfig,
} from './production-fleet'
import { TenantFleetMigrationRunError } from './tenant-fleet-migrator'

const environment = {
  DOSVIT_PLATFORM_DATABASE_URL:
    'postgresql://platform:secret@postgres.example.test/dosvit_platform?sslmode=verify-full',
  DOSVIT_TENANT_ADMIN_DATABASE_URL:
    'postgresql://migration:secret@postgres.example.test/postgres?sslmode=verify-full',
  DOSVIT_TENANT_CLUSTER_KEY: 'production-primary',
  DOSVIT_MIGRATION_MUNICIPALITY_IDS:
    '10000000-0000-4000-8000-000000000001, 10000000-0000-4000-8000-000000000002',
}

const route = {
  municipalityId: '10000000-0000-4000-8000-000000000001',
  municipalityKey: 'veselka',
  databaseName: 'dosvit_veselka',
  databaseOwner: 'dosvit_veselka_owner',
  databaseRole: 'dosvit_veselka',
  clusterKey: 'production-primary',
}

describe('production tenant fleet configuration', () => {
  it('targets an explicit promotion cohort and rewrites only the database name', () => {
    const config = loadProductionTenantFleetConfig(environment)
    const options = createProductionTenantFleetOptions(config)
    const tenant = options.tenantAdmin(route)

    expect(config.municipalityIds).toEqual([
      '10000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000002',
    ])
    expect(tenant.connectionString).toBe(
      'postgresql://migration:secret@postgres.example.test/dosvit_veselka?sslmode=verify-full',
    )
  })

  it('fails closed when platform routing discovers another cluster', () => {
    const options = createProductionTenantFleetOptions(
      loadProductionTenantFleetConfig(environment),
    )

    expect(() =>
      options.tenantAdmin({ ...route, clusterKey: 'production-secondary' }),
    ).toThrow(/unsupported cluster production-secondary/u)
  })

  it('rejects duplicate promotion identifiers', () => {
    expect(() =>
      loadProductionTenantFleetConfig({
        ...environment,
        DOSVIT_MIGRATION_MUNICIPALITY_IDS:
          '10000000-0000-4000-8000-000000000001,10000000-0000-4000-8000-000000000001',
      }),
    ).toThrow(/contains duplicates/u)
  })

  it('formats the actual success and failure events without physical database names', () => {
    const summary = {
      expectedMigrationCount: 52,
      succeededCount: 0,
      failedCount: 1,
      tenants: [
        {
          municipalityId: route.municipalityId,
          municipalityKey: route.municipalityKey,
          databaseName: 'private_physical_database',
          before: {
            kind: 'empty' as const,
            appliedCount: 0,
            expectedCount: 52,
            nextMigrationId: '0000_initial',
            reason: null,
          },
          after: {
            kind: 'empty' as const,
            appliedCount: 0,
            expectedCount: 52,
            nextMigrationId: '0000_initial',
            reason: 'private database error',
          },
          appliedMigrationIds: [],
          status: 'failed' as const,
          error: 'private database error',
        },
      ],
    }
    const runId = '00000000-0000-4000-8000-000000000999'
    const completed = formatProductionTenantFleetCompletedEvent(summary, runId)
    const failed = formatProductionTenantFleetFailedEvent(
      new TenantFleetMigrationRunError(summary),
      runId,
    )

    expect(completed.tenants).toEqual([
      {
        municipalityKey: route.municipalityKey,
        before: 'empty',
        after: 'empty',
        appliedMigrationCount: 0,
        status: 'failed',
      },
    ])
    expect(failed.failedTenants).toEqual([
      {
        municipalityKey: route.municipalityKey,
        before: 'empty',
        after: 'empty',
      },
    ])
    const serialized = JSON.stringify({ completed, failed })
    expect(serialized).not.toContain('private_physical_database')
    expect(serialized).not.toContain('private database error')
    expect(serialized).not.toContain('databaseName')
  })
})
