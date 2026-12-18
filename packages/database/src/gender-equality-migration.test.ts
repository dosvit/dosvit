import { describe, expect, it } from 'vitest'

import { loadTenantMigrationPlan } from './tenant-migration-plan'

const longestSectionKey =
  'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities'

describe('Gender Equality tenant migration', () => {
  it('uses bounded text instead of a PostgreSQL enum for long section keys', () => {
    const migration = loadTenantMigrationPlan().find(
      ({ id }) => id === '0029_gender_equality',
    )
    expect(migration).toBeDefined()
    const sql = migration?.statements.join('\n') ?? ''

    expect(sql).toContain('"key" varchar(96) PRIMARY KEY NOT NULL')
    expect(sql).toContain('gender_equality_sections_key_check')
    expect(sql).toContain(`'${longestSectionKey}'`)
    expect(sql).not.toContain('gender_equality_section_key')
    expect(sql).not.toContain('CREATE TYPE')
  })
})
