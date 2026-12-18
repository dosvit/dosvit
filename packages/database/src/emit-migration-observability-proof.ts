import { startNodeObservability } from '@dosvit/observability'

import { createMigrationOutcomeObserver } from './migration-observability'
import { loadTenantMigrationPlan } from './tenant-migration-plan'
import { testMunicipality } from './test-municipality'

const identifierPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u
const migrationRunId = process.argv[2]?.trim()

if (!migrationRunId || !identifierPattern.test(migrationRunId)) {
  throw new Error('Migration run ID must be a safe telemetry identifier.')
}
if (process.env.DOSVIT_OTEL_ENABLED !== 'true') {
  throw new Error(
    'The migration observability proof requires DOSVIT_OTEL_ENABLED=true.',
  )
}

const migrationPlan = await loadTenantMigrationPlan()
const migration = migrationPlan.at(-1)
if (!migration) throw new Error('The tenant migration plan is empty.')

const telemetry = startNodeObservability({
  serviceName: 'dosvit-database-tool',
  serviceVersion: process.env.DOSVIT_DATABASE_TOOL_VERSION ?? 'local-proof',
})
const observeMigration = createMigrationOutcomeObserver(
  telemetry,
  migrationRunId,
)

try {
  await telemetry.runOperation(
    {
      kind: 'migration',
      name: 'tenant.fleet.migrate',
      correlation: { migrationRunId },
    },
    async () => {
      observeMigration({
        attempt: 1,
        durationMs: 1,
        migration,
        outcome: 'ok',
        route: {
          clusterKey: 'private-cluster-must-not-appear',
          databaseName: 'private_database_must_not_appear',
          databaseOwner: 'private_owner_must_not_appear',
          databaseRole: 'private_role_must_not_appear',
          municipalityId: testMunicipality.id,
          municipalityKey: testMunicipality.key,
        },
      })
    },
  )
} finally {
  await telemetry.shutdown()
}

console.info(
  JSON.stringify({
    event: 'migration.observability.proof.emitted',
    migrationId: migration.id,
    migrationRunId,
  }),
)
