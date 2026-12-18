import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { BudgetSimulatorMigrationValue } from './budget-simulator-model'

type TargetRow = {
  readonly provider_path: string | null
  readonly revision: number
  readonly created_at: Date | string
  readonly updated_at: Date | string
}

export type BudgetSimulatorTargetValue = {
  readonly providerPath: string | null
  readonly revision: number
  readonly createdAt: string
  readonly updatedAt: string
}

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'BUDGET_SIMULATOR_TARGET_TIMESTAMP_INVALID',
      'Budget Simulator target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

export const readBudgetSimulatorTargetValue = async (
  client: Client,
): Promise<BudgetSimulatorTargetValue | null> => {
  const rows = (
    await client.query<TargetRow>(
      `select provider_path, revision, created_at, updated_at
       from budget_simulator_settings where key = 'default'`,
    )
  ).rows
  if (rows.length > 1) {
    throw new MigrationOperationalError(
      'BUDGET_SIMULATOR_TARGET_CARDINALITY_INVALID',
      'Budget Simulator target contains more than one default settings row',
    )
  }
  const row = rows[0]
  return row
    ? {
        providerPath: row.provider_path,
        revision: row.revision,
        createdAt: timestamp(row.created_at),
        updatedAt: timestamp(row.updated_at),
      }
    : null
}

export const budgetSimulatorExpectedTargetValue = (
  value: BudgetSimulatorMigrationValue,
): BudgetSimulatorTargetValue => ({
  providerPath: value.providerPath,
  revision: value.revision,
  createdAt: value.importedAt,
  updatedAt: value.importedAt,
})

export const writeBudgetSimulatorTargetRecord = async (
  client: Client,
  record: MigrationRecord<BudgetSimulatorMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readBudgetSimulatorTargetValue(client)
  const expected = budgetSimulatorExpectedTargetValue(record.value)
  if (
    current &&
    checksumJson(current as unknown as JsonValue) ===
      checksumJson(expected as unknown as JsonValue)
  ) {
    return 'unchanged'
  }

  await client.query({
    text: `insert into budget_simulator_settings
             (key, provider_path, revision, created_at, updated_at)
           values ('default', $1, $2, $3::timestamptz, $3::timestamptz)
           on conflict (key) do update set
             provider_path = excluded.provider_path,
             revision = excluded.revision,
             created_at = excluded.created_at,
             updated_at = excluded.updated_at`,
    values: [
      record.value.providerPath,
      record.value.revision,
      record.value.importedAt,
    ],
  })
  return current ? 'updated' : 'inserted'
}
