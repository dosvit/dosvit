import { describe, expect, it } from 'vitest'

import { buildFleetInventoryReport } from './fleet-inventory-report'
import { buildFleetMigrationReport } from './fleet-migration-report'

describe('operator fleet reporting', () => {
  it('summarizes feature enablement without physical routing or identity data', () => {
    const report = buildFleetInventoryReport([
      {
        municipalityKey: 'test-veselka',
        isTest: true,
        defaultFeatureKey: 'municipality-profile',
        databaseStatus: 'ready',
        featureKey: 'static-pages',
        enabled: true,
        navigationEnabled: true,
        navigationOrder: 20,
        adminNavigationEnabled: true,
        extendedNavigationEnabled: false,
        extendedNavigationOrder: null,
      },
      {
        municipalityKey: 'test-veselka',
        isTest: true,
        defaultFeatureKey: 'municipality-profile',
        databaseStatus: 'ready',
        featureKey: 'invest-projects',
        enabled: false,
        navigationEnabled: false,
        navigationOrder: 130,
        adminNavigationEnabled: false,
        extendedNavigationEnabled: false,
        extendedNavigationOrder: null,
      },
    ])

    expect(report.summary).toMatchObject({
      municipalityCount: 1,
      featureAssignmentCount: 2,
      enabledFeatureAssignmentCount: 1,
      disabledFeatureAssignmentCount: 1,
      databaseStatusCounts: { ready: 1 },
    })
    expect(
      report.municipalities[0]?.features.map(({ featureKey }) => featureKey),
    ).toEqual(['static-pages', 'invest-projects'])
    const serialized = JSON.stringify(report)
    expect(serialized).not.toContain('databaseName')
    expect(serialized).not.toContain('hostname')
    expect(serialized).not.toContain('organization')
  })

  it('reports drift and failed ledger attempts without raw database errors', () => {
    const report = buildFleetMigrationReport(
      [
        {
          municipalityId: 'municipality-1',
          municipalityKey: 'test-hromada',
          databaseName: 'private_database_name',
          state: {
            kind: 'diverged',
            appliedCount: 2,
            expectedCount: 3,
            nextMigrationId: '0002_feature',
            reason: 'sensitive raw database error',
          },
        },
      ],
      [
        {
          municipalityKey: 'test-hromada',
          migrationId: '0002_feature',
          status: 'failed',
          attemptCount: 2,
        },
      ],
      3,
    )

    expect(report.summary).toMatchObject({
      attentionRequiredCount: 1,
      failedLedgerCount: 1,
      stateCounts: { diverged: 1 },
    })
    expect(report.municipalities[0]).toMatchObject({
      municipalityKey: 'test-hromada',
      driftDetected: true,
      nextMigrationId: '0002_feature',
    })
    const serialized = JSON.stringify(report)
    expect(serialized).not.toContain('private_database_name')
    expect(serialized).not.toContain('sensitive raw database error')
    expect(serialized).not.toContain('municipality-1')
  })

  it('does not treat an empty active fleet as healthy', () => {
    const report = buildFleetMigrationReport([], [], 30)

    expect(report.summary).toMatchObject({
      municipalityCount: 0,
      fleetEmpty: true,
      attentionRequiredCount: 0,
    })
  })
})
