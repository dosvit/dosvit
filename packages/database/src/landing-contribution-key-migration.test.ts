import { describe, expect, it } from 'vitest'

import { loadTenantMigrationPlan } from './tenant-migration-plan'

describe('Landing Participation Budget contribution migration', () => {
  it('renames the enum value in place so existing section rows remain valid', () => {
    const migration = loadTenantMigrationPlan().find(
      ({ id }) => id === '0037_remarkable_wendell_vaughn',
    )
    expect(migration).toBeDefined()
    const sql = migration?.statements.join('\n') ?? ''

    expect(sql).toContain('ALTER TYPE "public"."landing_contribution_key"')
    expect(sql).toContain("RENAME VALUE 'pb-integration.participation-budget'")
    expect(sql).toContain("TO 'participation-budget.participation-budget'")
    expect(sql).not.toContain('DROP TYPE')
    expect(sql).not.toContain('ALTER TABLE')
  })
})
