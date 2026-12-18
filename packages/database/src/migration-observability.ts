import type { ObservabilityRuntime } from '@dosvit/observability'

import type { TenantMigrationOutcomeContext } from './tenant-fleet-migrator'

export const createMigrationOutcomeObserver =
  (
    telemetry: Pick<ObservabilityRuntime, 'recordOperationOutcome'>,
    migrationRunId: string,
  ): ((context: TenantMigrationOutcomeContext) => void) =>
  (context) => {
    telemetry.recordOperationOutcome({
      kind: 'migration',
      name: 'tenant.migration.apply',
      outcome: context.outcome,
      durationMs: context.durationMs,
      correlation: {
        migrationRunId,
        migrationId: context.migration.id,
        municipalityId: context.route.municipalityId,
        municipalityKey: context.route.municipalityKey,
      },
      ...(context.outcome === 'error' ? { errorType: 'Error' } : {}),
    })
  }
