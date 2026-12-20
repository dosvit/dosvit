import { Client } from 'pg'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'
import { migratePlatformDatabase } from './migrate-local-databases'
import { provisionLocalDatabases } from './provision-local-databases'
import {
  seedTestMunicipalityData,
  seedTestMunicipalityRegistry,
} from './seed-test-municipality'
import { runLocalTenantMigrationFleet } from './tenant-fleet-migrator'
import { testMunicipality } from './test-municipality'
import {
  testMunicipalityObrii,
  testMunicipalityVeselka,
} from './test-municipality-fleet'

const config = loadLocalDatabaseConfig()

// Compose starts this entry point for both the application and identity.
// An imported fleet must still run migrations, but none of the demo seeders:
// they replace the registry, reset tenant tables and purge non-fixture files.
async function hasImportedData() {
  for (const identity of config.testTenants) {
    const client = new Client({
      connectionString: buildDatabaseUrl(config, identity),
      application_name: 'dosvit-bootstrap-import-check',
      connectionTimeoutMillis: 5000,
    })
    await client.connect()
    try {
      // A newly provisioned database has no tenant schema yet.
      const schema = await client.query(
        "select to_regclass('public.municipality_import_records') as records",
      )
      if (!schema.rows[0].records) continue
      const imported = await client.query(
        'select 1 from public.municipality_import_records limit 1',
      )
      if (imported.rowCount) return true
    } finally {
      await client.end()
    }
  }
  return false
}

await provisionLocalDatabases(config)
await migratePlatformDatabase(config)
const preserveImports = await hasImportedData()
if (preserveImports) {
  console.info('Preserving imported data and files, skipping demo seeding')
} else {
  await seedTestMunicipalityRegistry(config)
}
const migrationSummary = await runLocalTenantMigrationFleet(config, {
  municipalityIds: [
    testMunicipality.id,
    testMunicipalityVeselka.id,
    testMunicipalityObrii.id,
  ],
})
if (!preserveImports) {
  await seedTestMunicipalityData(config)
  if (process.argv.includes('--with-storage')) {
    await import('./seed-test-object-storage')
  }
}

console.info(
  `Bootstrapped ${config.platform.database}, isolated ${config.logto.database} identity database, and ${migrationSummary.succeededCount} fictional municipality databases`,
)
