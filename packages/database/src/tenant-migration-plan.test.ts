import { describe, expect, it } from 'vitest'

import {
  assertLedgerChecksums,
  classifyTenantMigrationState,
  computeMigrationChecksum,
  type TenantMigration,
  TenantMigrationChecksumMismatchError,
} from './tenant-migration-plan'

const migration = (
  id: string,
  order: number,
  sql: string,
): TenantMigration => ({
  id,
  order,
  timestamp: 1_000 + order,
  checksum: computeMigrationChecksum(sql),
  statements: [sql],
})

const plan = [
  migration('0000_initial', 0, 'create table first_table (id int)'),
  migration('0001_next', 1, 'create table second_table (id int)'),
] as const

describe('classifyTenantMigrationState', () => {
  it('distinguishes empty, behind, and current databases', () => {
    expect(classifyTenantMigrationState(plan, []).kind).toBe('empty')
    expect(
      classifyTenantMigrationState(plan, [
        {
          timestamp: plan[0].timestamp,
          checksum: plan[0].checksum,
        },
      ]).kind,
    ).toBe('behind')
    expect(
      classifyTenantMigrationState(
        plan,
        plan.map(({ timestamp, checksum }) => ({ timestamp, checksum })),
      ).kind,
    ).toBe('current')
  })

  it('detects a database-side checksum mismatch', () => {
    const state = classifyTenantMigrationState(plan, [
      {
        timestamp: plan[0].timestamp,
        checksum: '0'.repeat(64),
      },
    ])

    expect(state.kind).toBe('diverged')
    expect(state.reason).toMatch(/checksum mismatch/)
  })
})

describe('assertLedgerChecksums', () => {
  it('rejects a platform ledger checksum mismatch', () => {
    expect(() =>
      assertLedgerChecksums(plan, [
        { migrationId: plan[0].id, checksum: 'f'.repeat(64) },
      ]),
    ).toThrow(TenantMigrationChecksumMismatchError)
  })
})
