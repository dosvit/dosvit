import { randomUUID } from 'node:crypto'

import { startNodeObservability } from '@dosvit/observability'

import { createMigrationOutcomeObserver } from './migration-observability'
import {
  formatProductionTenantFleetCompletedEvent,
  formatProductionTenantFleetFailedEvent,
  runProductionTenantMigrationFleet,
} from './production-fleet'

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
      runProductionTenantMigrationFleet(process.env, {
        onMigrationOutcome: createMigrationOutcomeObserver(
          telemetry,
          migrationRunId,
        ),
      }),
  )

  console.info(
    JSON.stringify(
      formatProductionTenantFleetCompletedEvent(summary, migrationRunId),
    ),
  )
} catch (error) {
  console.error(
    JSON.stringify(
      formatProductionTenantFleetFailedEvent(error, migrationRunId),
    ),
  )
  process.exitCode = 1
} finally {
  await telemetry.shutdown()
}
