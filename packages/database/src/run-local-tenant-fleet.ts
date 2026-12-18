import { randomUUID } from 'node:crypto'
import { startNodeObservability } from '@dosvit/observability'

import { loadLocalDatabaseConfig } from './local-database-config'
import { loadAdditionalLocalTenantDatabaseCredentials } from './local-runtime'
import { createMigrationOutcomeObserver } from './migration-observability'
import { runLocalTenantMigrationFleet } from './tenant-fleet-migrator'

const migrationRunId = randomUUID()
const telemetry = startNodeObservability({
  serviceName: 'dosvit-database-tool',
  serviceVersion: process.env.DOSVIT_DATABASE_TOOL_VERSION ?? 'unknown',
})

try {
  const summary = await telemetry.runOperation(
    {
      kind: 'migration',
      name: 'tenant.fleet.migrate',
      correlation: { migrationRunId },
    },
    () =>
      runLocalTenantMigrationFleet(loadLocalDatabaseConfig(), {
        registeredRoutes: loadAdditionalLocalTenantDatabaseCredentials(
          process.env,
        ),
        onMigrationOutcome: createMigrationOutcomeObserver(
          telemetry,
          migrationRunId,
        ),
      }),
  )

  for (const tenant of summary.tenants) {
    console.info(
      `${tenant.municipalityKey}: ${tenant.before.kind} -> ${tenant.after.kind}; applied=${tenant.appliedMigrationIds.length}`,
    )
  }
  console.info(
    `Tenant fleet current: ${summary.succeededCount}; failed: ${summary.failedCount}`,
  )
} finally {
  await telemetry.shutdown()
}
