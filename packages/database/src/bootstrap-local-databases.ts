import { loadLocalDatabaseConfig } from './local-database-config'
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

await provisionLocalDatabases(config)
await migratePlatformDatabase(config)
await seedTestMunicipalityRegistry(config)
const migrationSummary = await runLocalTenantMigrationFleet(config, {
  municipalityIds: [
    testMunicipality.id,
    testMunicipalityVeselka.id,
    testMunicipalityObrii.id,
  ],
})
await seedTestMunicipalityData(config)

console.info(
  `Bootstrapped ${config.platform.database}, isolated ${config.logto.database} identity database, and ${migrationSummary.succeededCount} fictional municipality databases`,
)
