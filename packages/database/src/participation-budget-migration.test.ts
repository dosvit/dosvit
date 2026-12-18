import { describe, expect, it } from 'vitest'

import { loadTenantMigrationPlan } from './tenant-migration-plan'

describe('Participation Budget tenant migration', () => {
  it('creates only the bounded settings and retained-summary model', () => {
    const migration = loadTenantMigrationPlan().find(
      ({ id }) => id === '0031_participation_budget',
    )
    expect(migration).toBeDefined()
    const sql = migration?.statements.join('\n') ?? ''

    expect(sql).toContain('CREATE TABLE "participation_budget_settings"')
    expect(sql).toContain('CREATE TABLE "participation_budget_snapshots"')
    expect(sql).toContain('CREATE TABLE "participation_budget_stages"')
    expect(sql).toContain('CREATE TABLE "participation_budget_projects"')
    expect(sql).toContain('numeric(24, 2)')
    expect(sql).toContain('participation_budget_projects_values_check')
    expect(sql).toContain('"sort_order" between 0 and 3')
    expect(sql).toContain("'^https://[^/?#@]+/$'")
    expect(sql).not.toContain('municipality_id')
    expect(sql.match(/CREATE TABLE/gu)).toHaveLength(4)
  })

  it('adds immutable beta.3 import evidence without widening the public model', () => {
    const migration = loadTenantMigrationPlan().find(
      ({ id }) => id === '0039_participation_budget_legacy_history',
    )
    expect(migration).toBeDefined()
    const sql = migration?.statements.join('\n') ?? ''

    expect(sql).toContain('CREATE TABLE "participation_budget_legacy_imports"')
    expect(sql).toContain('CREATE TABLE "participation_budget_legacy_records"')
    expect(sql).toContain('"payload" jsonb NOT NULL')
    expect(sql).toContain("'link-current', 'link-change', 'provider-snapshot'")
    expect(sql).toContain('participation_budget_legacy_records_identity_unique')
    expect(sql).not.toContain('public_discussion')
    expect(sql.match(/CREATE TABLE/gu)).toHaveLength(2)
  })
})
