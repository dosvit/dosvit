import type { MunicipalityDatabaseRuntime } from '@dosvit/database/runtime'
import { describe, expect, it, vi } from 'vitest'

import {
  createDocumentsBulkOperations,
  createRuntimeDocumentsBulkDataSource,
  type DocumentsBulkDataSource,
} from './documents-bulk-operations'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const runId = '20000000-0000-4000-8000-000000000001'

describe('Documents bulk operations', () => {
  it('passes one stable clock value to the tenant-scoped data source', async () => {
    const occurredAt = new Date('2026-08-01T06:00:00.000Z')
    const processBulk = vi.fn<DocumentsBulkDataSource['processBulk']>(
      async (input) => ({
        kind: 'not-found',
        municipalityId: input.municipalityId,
        runId: input.runId,
      }),
    )
    const operations = createDocumentsBulkOperations({
      dataSource: { processBulk },
      now: () => occurredAt,
    })

    await expect(
      operations.processBulk({ municipalityId, runId }),
    ).resolves.toEqual({ kind: 'not-found', municipalityId, runId })
    expect(processBulk).toHaveBeenCalledWith({
      municipalityId,
      runId,
      occurredAt,
    })
  })

  it('leaves a queued run untouched when Documents has been disabled', async () => {
    const withTenantDatabase = vi.fn()
    const runtime = {
      resolveReadyMunicipalityById: vi.fn(async () => ({
        id: municipalityId,
        enabledFeatures: [{ key: 'news' }],
      })),
      withTenantDatabase,
    } as unknown as MunicipalityDatabaseRuntime

    await expect(
      createRuntimeDocumentsBulkDataSource(runtime).processBulk({
        municipalityId,
        runId,
        occurredAt: new Date('2026-08-01T06:00:00.000Z'),
      }),
    ).resolves.toEqual({ kind: 'feature-disabled', municipalityId, runId })
    expect(withTenantDatabase).not.toHaveBeenCalled()
  })
})
