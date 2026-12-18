import type { Client } from 'pg'
import { z } from 'zod'

import type { TenantFleetInspection } from './tenant-fleet-migrator'
import type { TenantMigrationStateKind } from './tenant-migration-plan'

const ledgerActivitySchema = z.object({
  municipalityKey: z.string().min(1),
  migrationId: z.string().min(1),
  status: z.enum(['running', 'failed']),
  attemptCount: z.number().int().positive(),
})

export type FleetMigrationLedgerActivity = z.infer<typeof ledgerActivitySchema>

export type FleetMigrationReport = {
  readonly summary: {
    readonly expectedMigrationCount: number
    readonly municipalityCount: number
    readonly fleetEmpty: boolean
    readonly attentionRequiredCount: number
    readonly stateCounts: Readonly<Record<TenantMigrationStateKind, number>>
    readonly runningLedgerCount: number
    readonly failedLedgerCount: number
  }
  readonly municipalities: readonly {
    readonly municipalityKey: string
    readonly state: TenantMigrationStateKind
    readonly appliedMigrationCount: number
    readonly expectedMigrationCount: number
    readonly nextMigrationId: string | null
    readonly driftDetected: boolean
    readonly ledgerActivity: readonly {
      readonly migrationId: string
      readonly status: 'running' | 'failed'
      readonly attemptCount: number
    }[]
  }[]
}

export const buildFleetMigrationReport = (
  inspections: readonly TenantFleetInspection[],
  ledgerActivityInput: readonly FleetMigrationLedgerActivity[],
  expectedMigrationCount: number,
): FleetMigrationReport => {
  const ledgerByMunicipality = new Map<string, FleetMigrationLedgerActivity[]>()
  for (const rawActivity of ledgerActivityInput) {
    const activity = ledgerActivitySchema.parse(rawActivity)
    const municipalityActivity =
      ledgerByMunicipality.get(activity.municipalityKey) ?? []
    municipalityActivity.push(activity)
    ledgerByMunicipality.set(activity.municipalityKey, municipalityActivity)
  }

  const municipalities = [...inspections]
    .sort((left, right) =>
      left.municipalityKey.localeCompare(right.municipalityKey),
    )
    .map((inspection) => ({
      municipalityKey: inspection.municipalityKey,
      state: inspection.state.kind,
      appliedMigrationCount: inspection.state.appliedCount,
      expectedMigrationCount: inspection.state.expectedCount,
      nextMigrationId: inspection.state.nextMigrationId,
      driftDetected: inspection.state.kind === 'diverged',
      ledgerActivity: (
        ledgerByMunicipality.get(inspection.municipalityKey) ?? []
      )
        .sort((left, right) =>
          left.migrationId.localeCompare(right.migrationId),
        )
        .map(({ migrationId, status, attemptCount }) => ({
          migrationId,
          status,
          attemptCount,
        })),
    }))
  const stateCounts: Record<TenantMigrationStateKind, number> = {
    empty: 0,
    current: 0,
    behind: 0,
    diverged: 0,
    unavailable: 0,
  }
  let runningLedgerCount = 0
  let failedLedgerCount = 0
  let attentionRequiredCount = 0
  for (const municipality of municipalities) {
    stateCounts[municipality.state] += 1
    runningLedgerCount += municipality.ledgerActivity.filter(
      ({ status }) => status === 'running',
    ).length
    failedLedgerCount += municipality.ledgerActivity.filter(
      ({ status }) => status === 'failed',
    ).length
    if (
      municipality.state !== 'current' ||
      municipality.ledgerActivity.length > 0
    ) {
      attentionRequiredCount += 1
    }
  }

  return {
    summary: {
      expectedMigrationCount,
      municipalityCount: municipalities.length,
      fleetEmpty: municipalities.length === 0,
      attentionRequiredCount,
      stateCounts,
      runningLedgerCount,
      failedLedgerCount,
    },
    municipalities,
  }
}

export const readFleetMigrationLedgerActivity = async (
  platform: Client,
): Promise<readonly FleetMigrationLedgerActivity[]> => {
  const result = await platform.query<FleetMigrationLedgerActivity>(`
    select
      municipality.key as "municipalityKey",
      ledger.migration_id as "migrationId",
      ledger.status,
      ledger.attempt_count as "attemptCount"
    from tenant_migration_ledger ledger
    join municipalities municipality
      on municipality.id = ledger.municipality_id
    join tenant_databases database
      on database.municipality_id = municipality.id
      and database.database_name = ledger.database_name
    where database.status <> 'disabled'
      and ledger.status in ('running', 'failed')
    order by municipality.key, ledger.migration_order
  `)
  return result.rows.map((row) => ledgerActivitySchema.parse(row))
}
