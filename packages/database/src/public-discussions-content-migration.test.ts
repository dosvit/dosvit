import { describe, expect, it } from 'vitest'

import { loadTenantMigrationPlan } from './tenant-migration-plan'

describe('Public Discussions managed-content tenant migration', () => {
  it('upgrades existing municipality databases with object membership and source hashes', () => {
    const plan = loadTenantMigrationPlan()
    const migration = plan.find(({ id }) => id === '0038_special_diamondback')
    expect(migration).toBeDefined()
    const sql = migration?.statements.join('\n') ?? ''

    expect(sql).toContain('CREATE TABLE "public_discussion_content_objects"')
    expect(sql).toContain('PRIMARY KEY("owner_kind","owner_id","position")')
    expect(sql).not.toContain(
      'public_discussion_content_objects_position_unique',
    )
    expect(sql).toContain('REFERENCES "public"."stored_objects"("id")')
    expect(sql).toContain('ON DELETE restrict ON UPDATE restrict')
    expect(sql).toContain(
      "\"owner_kind\" in ('about', 'act-intro', 'section', 'consultation')",
    )
    expect(
      sql.match(/ADD COLUMN "source_html_sha256" varchar\(64\)/gu),
    ).toHaveLength(4)
    expect(sql.match(/source_html_sha256_check/gu)).toHaveLength(4)
    expect(sql.match(/CREATE TABLE/gu)).toHaveLength(1)
    expect(sql).not.toContain('participation_budget_legacy_')

    const originalSql =
      plan
        .find(({ id }) => id === '0019_public_discussions')
        ?.statements.join('\n') ?? ''
    expect(originalSql).not.toContain('public_discussion_content_objects')
    expect(originalSql).not.toContain('source_html_sha256')
  })
})
