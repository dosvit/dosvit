import { describe, expect, it } from 'vitest'

import { loadTenantMigrationPlan } from './tenant-migration-plan'

describe('Municipality Profile contacts and feedback tenant migration', () => {
  it('backfills existing profiles before enforcing required contact settings', () => {
    const migration = loadTenantMigrationPlan().find(
      ({ id }) => id === '0040_municipality_profile_contacts_feedback',
    )
    expect(migration).toBeDefined()
    const sql = migration?.statements.join('\n') ?? ''

    const addTitle = sql.indexOf('ADD COLUMN "contacts_title" varchar(255)')
    const backfill = sql.indexOf('"contacts_title" = "short_name"')
    const requireTitle = sql.indexOf(
      'ALTER COLUMN "contacts_title" SET NOT NULL',
    )
    expect(addTitle).toBeGreaterThanOrEqual(0)
    expect(backfill).toBeGreaterThan(addTitle)
    expect(requireTitle).toBeGreaterThan(backfill)
    expect(sql).toContain('"contacts_enabled" = true')
  })

  it('creates ordered contacts, office hours, and the attachment-safe inbox', () => {
    const migration = loadTenantMigrationPlan().find(
      ({ id }) => id === '0040_municipality_profile_contacts_feedback',
    )
    const sql = migration?.statements.join('\n') ?? ''

    expect(sql).toContain('CREATE TABLE "municipality_hotline_contacts"')
    expect(sql).toContain('CREATE TABLE "municipality_office_hours"')
    expect(sql).toContain('CREATE TABLE "municipality_feedback"')
    expect(sql).toContain('CREATE TABLE "municipality_feedback_attachments"')
    expect(sql).toContain('municipality_feedback_request_unique')
    expect(sql).toContain('municipality_feedback_attachment_object_unique')
    expect(sql).toContain('ON DELETE restrict')
  })

  it('converts existing staff comments into canonical Tiptap JSON', () => {
    const migration = loadTenantMigrationPlan().find(
      ({ id }) => id === '0043_municipality_feedback_tiptap',
    )
    expect(migration).toBeDefined()
    const sql = migration?.statements.join('\n') ?? ''

    expect(sql).toContain('SET DATA TYPE jsonb USING')
    expect(sql).toContain("'type', 'doc'")
    expect(sql).toContain("'type', 'paragraph'")
    expect(sql).toContain("'type', 'text', 'text', \"staff_comment\"")
    expect(sql).toContain('municipality_feedback_comment_document_check')
    expect(sql).not.toContain('"staff_comment"::jsonb')
  })
})
