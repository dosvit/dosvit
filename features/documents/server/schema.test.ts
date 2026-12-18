import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import {
  documentArchiveDirectories,
  documentArchiveFiles,
  documentAttachments,
  documentBulkRows,
  documentBulkRuns,
  documentRelations,
  documents,
} from './schema'

describe('Documents Drizzle schema', () => {
  it('stores directed relation orientation as source and target columns', () => {
    const config = getTableConfig(documentRelations)
    expect(config.columns.map((column) => column.name)).toEqual([
      'sourceDocumentId',
      'targetDocumentId',
    ])
    expect(config.primaryKeys).toHaveLength(1)
    expect(config.checks.map((value) => value.name)).toContain(
      'document_relations_not_self_check',
    )
  })

  it('backs document files with stored objects and one-main/object indexes', () => {
    const config = getTableConfig(documentAttachments)
    expect(config.foreignKeys).toHaveLength(2)
    expect(config.indexes.map((value) => value.config.name)).toEqual(
      expect.arrayContaining([
        'document_attachments_one_main_unique',
        'document_attachments_object_unique',
        'document_attachments_order_index',
      ]),
    )
  })

  it('retains archive directory topology and nullable legacy file objects', () => {
    expect(getTableConfig(documentArchiveDirectories).foreignKeys).toHaveLength(
      2,
    )
    expect(getTableConfig(documentArchiveFiles).foreignKeys).toHaveLength(3)
    expect(documentArchiveFiles.storedObjectId.notNull).toBe(false)
  })

  it('keeps lifecycle and date invariants in the database schema', () => {
    expect(getTableConfig(documents).checks.map((value) => value.name)).toEqual(
      expect.arrayContaining([
        'documents_date_order_check',
        'documents_lifecycle_check',
      ]),
    )
  })

  it('persists idempotent bulk runs with constrained per-row results', () => {
    const runConfig = getTableConfig(documentBulkRuns)
    const rowConfig = getTableConfig(documentBulkRows)
    expect(runConfig.indexes.map((value) => value.config.name)).toContain(
      'document_bulk_runs_idempotency_unique',
    )
    expect(runConfig.checks.map((value) => value.name)).toContain(
      'document_bulk_runs_lifecycle_check',
    )
    expect(rowConfig.primaryKeys).toHaveLength(1)
    expect(rowConfig.checks.map((value) => value.name)).toContain(
      'document_bulk_rows_result_check',
    )
  })
})
