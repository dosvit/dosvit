import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { z } from 'zod'

import { tenantMigrationsFolder } from './migration-paths'

const journalSchema = z.object({
  entries: z.array(
    z.object({
      idx: z.number().int().nonnegative(),
      when: z.number().int().positive(),
      tag: z.string().min(1),
      breakpoints: z.boolean(),
    }),
  ),
})

export type TenantMigration = {
  readonly id: string
  readonly order: number
  readonly timestamp: number
  readonly checksum: string
  readonly statements: readonly string[]
}

export type AppliedTenantMigration = {
  readonly timestamp: number
  readonly checksum: string
}

export type TenantMigrationStateKind =
  | 'empty'
  | 'current'
  | 'behind'
  | 'diverged'
  | 'unavailable'

export type TenantMigrationState = {
  readonly kind: TenantMigrationStateKind
  readonly appliedCount: number
  readonly expectedCount: number
  readonly nextMigrationId: string | null
  readonly reason: string | null
}

export class TenantMigrationChecksumMismatchError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TenantMigrationChecksumMismatchError'
  }
}

export const computeMigrationChecksum = (sql: string): string =>
  createHash('sha256').update(sql).digest('hex')

export const loadTenantMigrationPlan = (
  migrationsFolder = tenantMigrationsFolder,
): readonly TenantMigration[] => {
  const journal = journalSchema.parse(
    JSON.parse(
      readFileSync(join(migrationsFolder, 'meta/_journal.json'), 'utf8'),
    ),
  )
  const seenIds = new Set<string>()
  const seenTimestamps = new Set<number>()

  return journal.entries.map((entry, index) => {
    if (entry.idx !== index) {
      throw new Error(
        `Tenant migration journal index ${entry.idx} is out of order at position ${index}`,
      )
    }
    if (seenIds.has(entry.tag) || seenTimestamps.has(entry.when)) {
      throw new Error(
        `Tenant migration journal contains a duplicate id or timestamp: ${entry.tag}`,
      )
    }
    seenIds.add(entry.tag)
    seenTimestamps.add(entry.when)

    const migrationSql = readFileSync(
      join(migrationsFolder, `${entry.tag}.sql`),
      'utf8',
    )
    const statements = migrationSql
      .split('--> statement-breakpoint')
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0)

    return {
      id: entry.tag,
      order: entry.idx,
      timestamp: entry.when,
      checksum: computeMigrationChecksum(migrationSql),
      statements,
    }
  })
}

export const classifyTenantMigrationState = (
  expected: readonly TenantMigration[],
  applied: readonly AppliedTenantMigration[],
): TenantMigrationState => {
  for (const [index, actual] of applied.entries()) {
    const migration = expected[index]
    if (!migration) {
      return {
        kind: 'diverged',
        appliedCount: applied.length,
        expectedCount: expected.length,
        nextMigrationId: null,
        reason: `database contains unexpected migration at position ${index}`,
      }
    }
    if (actual.timestamp !== migration.timestamp) {
      return {
        kind: 'diverged',
        appliedCount: applied.length,
        expectedCount: expected.length,
        nextMigrationId: migration.id,
        reason: `migration timestamp mismatch for ${migration.id}`,
      }
    }
    if (actual.checksum !== migration.checksum) {
      return {
        kind: 'diverged',
        appliedCount: applied.length,
        expectedCount: expected.length,
        nextMigrationId: migration.id,
        reason: `migration checksum mismatch for ${migration.id}`,
      }
    }
  }

  if (applied.length === 0) {
    return {
      kind: 'empty',
      appliedCount: 0,
      expectedCount: expected.length,
      nextMigrationId: expected[0]?.id ?? null,
      reason: null,
    }
  }
  if (applied.length < expected.length) {
    return {
      kind: 'behind',
      appliedCount: applied.length,
      expectedCount: expected.length,
      nextMigrationId: expected[applied.length]?.id ?? null,
      reason: null,
    }
  }

  return {
    kind: 'current',
    appliedCount: applied.length,
    expectedCount: expected.length,
    nextMigrationId: null,
    reason: null,
  }
}

export const assertLedgerChecksums = (
  plan: readonly TenantMigration[],
  ledger: readonly {
    readonly migrationId: string
    readonly checksum: string
  }[],
): void => {
  const expectedById = new Map(
    plan.map((migration) => [migration.id, migration.checksum]),
  )

  for (const row of ledger) {
    const expectedChecksum = expectedById.get(row.migrationId)
    if (!expectedChecksum) {
      throw new TenantMigrationChecksumMismatchError(
        `Platform ledger references unknown tenant migration ${row.migrationId}`,
      )
    }
    if (expectedChecksum !== row.checksum) {
      throw new TenantMigrationChecksumMismatchError(
        `Platform ledger checksum mismatch for ${row.migrationId}`,
      )
    }
  }
}
