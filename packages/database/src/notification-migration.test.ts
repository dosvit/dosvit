import { describe, expect, it } from 'vitest'

import { loadTenantMigrationPlan } from './tenant-migration-plan'

describe('notification delivery migration', () => {
  it('keeps the generated schema and custom history protections together', () => {
    const migration = loadTenantMigrationPlan().find(
      ({ id }) => id === '0028_notification_delivery',
    )

    expect(migration).toBeDefined()
    const sql = migration?.statements.join('\n') ?? ''
    expect(sql).toContain('CREATE TABLE "notification_requests"')
    expect(sql).toContain('CREATE TABLE "notification_attempts"')
    expect(sql).toContain('CREATE TABLE "notification_suppressions"')
    expect(sql).toContain('notification_requests_immutable_content')
    expect(sql).toContain('notification_attempts_no_update_or_delete')
    expect(sql).toContain('notification_attempts_no_truncate')
    expect(sql).toContain('notification_suppressions_immutable_identity')
  })
})
