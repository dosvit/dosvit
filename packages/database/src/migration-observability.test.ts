import { describe, expect, it, vi } from 'vitest'

import { createMigrationOutcomeObserver } from './migration-observability'

describe('tenant migration observability', () => {
  it('records only stable fleet and migration identifiers', () => {
    const recordOperationOutcome = vi.fn()
    const observe = createMigrationOutcomeObserver(
      { recordOperationOutcome },
      'migration-run-1',
    )

    observe({
      attempt: 2,
      durationMs: 125,
      migration: {
        checksum: 'checksum',
        id: '0042_documents',
        order: 42,
        statements: ['private sql is intentionally excluded'],
        timestamp: 42,
      },
      outcome: 'error',
      route: {
        clusterKey: 'local',
        databaseName: 'tenant_private',
        databaseOwner: 'owner_private',
        databaseRole: 'role_private',
        municipalityId: '00000000-0000-4000-8000-000000000001',
        municipalityKey: 'test-hromada',
      },
    })

    expect(recordOperationOutcome).toHaveBeenCalledWith({
      kind: 'migration',
      name: 'tenant.migration.apply',
      outcome: 'error',
      durationMs: 125,
      errorType: 'Error',
      correlation: {
        migrationRunId: 'migration-run-1',
        migrationId: '0042_documents',
        municipalityId: '00000000-0000-4000-8000-000000000001',
        municipalityKey: 'test-hromada',
      },
    })
    expect(JSON.stringify(recordOperationOutcome.mock.calls)).not.toContain(
      'private sql',
    )
    expect(JSON.stringify(recordOperationOutcome.mock.calls)).not.toContain(
      'tenant_private',
    )
  })
})
