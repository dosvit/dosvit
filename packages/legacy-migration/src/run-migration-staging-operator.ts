import { Client } from 'pg'

import {
  loadMigrationStagingTenantDatabaseUrl,
  type MigrationStagingCliContext,
  migrationStagingCliFailure,
  parseMigrationStagingArguments,
  readMigrationStagingManifest,
} from './migration-staging-cli'
import {
  assertMigrationStagingResetGuards,
  inspectMigrationStaging,
  resetMigrationStaging,
} from './migration-staging-operator'

const main = async (): Promise<void> => {
  let client: Client | null = null
  let context: MigrationStagingCliContext | null = null
  try {
    const args = parseMigrationStagingArguments(process.argv.slice(2))
    const manifest = await readMigrationStagingManifest(args.manifestPath)
    context = {
      mode: args.mode,
      municipalityKey: manifest.municipalityKey,
      featureKey: manifest.featureKey,
    }
    if (args.mode === 'reset') {
      assertMigrationStagingResetGuards({
        manifest,
        expectedRevision: args.expectedRevision,
        priorManifestChecksum: args.priorManifestChecksum,
        confirmation: args.confirmation,
      })
    }
    client = new Client({
      connectionString: loadMigrationStagingTenantDatabaseUrl(process.env),
      application_name: 'dosvit-migration-staging-operator',
      connectionTimeoutMillis: 5_000,
    })
    await client.connect()
    const result =
      args.mode === 'inspect'
        ? await inspectMigrationStaging(client, manifest)
        : await resetMigrationStaging(client, {
            manifest,
            expectedRevision: args.expectedRevision,
            priorManifestChecksum: args.priorManifestChecksum,
            confirmation: args.confirmation,
          })
    console.info(JSON.stringify(result))
  } catch (error) {
    console.error(JSON.stringify(migrationStagingCliFailure(error, context)))
    process.exitCode = 1
  } finally {
    if (client) {
      try {
        await client.end()
      } catch (error) {
        console.error(
          JSON.stringify(migrationStagingCliFailure(error, context)),
        )
        process.exitCode = 1
      }
    }
  }
}

if (import.meta.main) await main()
