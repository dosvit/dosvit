import { loadLocalDatabaseConfig } from './local-database-config'
import { loadAdditionalLocalTenantDatabaseCredentials } from './local-runtime'
import { inspectLocalTenantMigrationFleet } from './tenant-fleet-migrator'

const inspections = await inspectLocalTenantMigrationFleet(
  loadLocalDatabaseConfig(),
  {
    registeredRoutes: loadAdditionalLocalTenantDatabaseCredentials(process.env),
  },
)

for (const tenant of inspections) {
  console.info(
    `${tenant.municipalityKey}: ${tenant.state.kind} (${tenant.state.appliedCount}/${tenant.state.expectedCount})`,
  )
}

if (inspections.some(({ state }) => state.kind !== 'current')) {
  process.exitCode = 1
}
