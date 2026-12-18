import { Client } from 'pg'

import {
  buildFleetMigrationReport,
  readFleetMigrationLedgerActivity,
} from './fleet-migration-report'
import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'
import { loadAdditionalLocalTenantDatabaseCredentials } from './local-runtime'
import { inspectLocalTenantMigrationFleet } from './tenant-fleet-migrator'
import { loadTenantMigrationPlan } from './tenant-migration-plan'

const main = async (): Promise<void> => {
  const config = loadLocalDatabaseConfig()
  const inspections = await inspectLocalTenantMigrationFleet(config, {
    registeredRoutes: loadAdditionalLocalTenantDatabaseCredentials(process.env),
  })
  const platform = new Client({
    connectionString: buildDatabaseUrl(config, config.platform),
    application_name: 'dosvit-operator-migration-report',
    connectionTimeoutMillis: 5_000,
  })

  try {
    await platform.connect()
    const ledgerActivity = await readFleetMigrationLedgerActivity(platform)
    const report = buildFleetMigrationReport(
      inspections,
      ledgerActivity,
      loadTenantMigrationPlan().length,
    )
    console.info(JSON.stringify(report, null, 2))
    if (
      report.summary.fleetEmpty ||
      report.summary.attentionRequiredCount > 0
    ) {
      process.exitCode = 1
    }
  } finally {
    await platform.end()
  }
}

if (import.meta.main) {
  main().catch(() => {
    console.error(
      JSON.stringify({
        status: 'failed',
        code: 'FLEET_MIGRATION_REPORT_FAILED',
        message: 'Local fleet migration status could not be inspected',
      }),
    )
    process.exitCode = 1
  })
}
