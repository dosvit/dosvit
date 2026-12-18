import { describe, expect, it } from 'vitest'

import {
  documentBulkRowState,
  documentBulkRows,
  documentBulkRunState,
  documentBulkRuns,
} from './tenant/schema'
import { loadTenantMigrationPlan } from './tenant-migration-plan'

describe('Documents bulk jobs tenant migration', () => {
  it('runs after Municipality Profile and creates only the durable bulk boundary', () => {
    const plan = loadTenantMigrationPlan()
    const profileIndex = plan.findIndex(
      ({ id }) => id === '0040_municipality_profile_contacts_feedback',
    )
    const bulkIndex = plan.findIndex(
      ({ id }) => id === '0041_documents_bulk_jobs',
    )
    expect(bulkIndex).toBe(profileIndex + 1)

    const sql = plan[bulkIndex]?.statements.join('\n') ?? ''
    expect(sql).toContain('CREATE TYPE "public"."document_bulk_run_state"')
    expect(sql).toContain('CREATE TYPE "public"."document_bulk_row_state"')
    expect(sql).toContain('CREATE TABLE "document_bulk_runs"')
    expect(sql).toContain('CREATE TABLE "document_bulk_rows"')
    expect(sql).toContain('document_bulk_runs_idempotency_unique')
    expect(sql).toContain('document_bulk_rows_result_check')
    expect(sql).toContain(
      'REFERENCES "public"."documents"("id") ON DELETE restrict',
    )
    expect(sql).not.toContain('municipality_profiles')
  })

  it('exports the run and row schema from the tenant database package', () => {
    expect(documentBulkRuns.id).toBeDefined()
    expect(documentBulkRows.runId).toBeDefined()
    expect(documentBulkRunState.enumValues).toEqual([
      'queued',
      'running',
      'completed',
      'completed-with-errors',
    ])
    expect(documentBulkRowState.enumValues).toEqual([
      'waiting',
      'creating',
      'succeeded',
      'failed',
    ])
  })
})
