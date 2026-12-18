import { describe, expect, it } from 'vitest'

import { loadTenantMigrationPlan } from './tenant-migration-plan'

describe('Budget Simulator tenant migration', () => {
  it('creates only the singleton settings table with strict provider checks', () => {
    const migration = loadTenantMigrationPlan().find(
      ({ id }) => id === '0030_budget_simulator',
    )
    expect(migration).toBeDefined()
    const sql = migration?.statements.join('\n') ?? ''

    expect(sql).toContain('CREATE TABLE "budget_simulator_settings"')
    expect(sql).toContain('"key" = \'default\'')
    expect(sql).toContain('budget_simulator_settings_provider_path_check')
    expect(sql).toContain("'^[a-z0-9]([a-z0-9_-]{0,48}[a-z0-9])?$'")
    expect(sql).toContain('budget_simulator_settings_revision_check')
    expect(sql).not.toContain('municipality_id')
    expect(sql.match(/CREATE TABLE/gu)).toHaveLength(1)
  })
})
