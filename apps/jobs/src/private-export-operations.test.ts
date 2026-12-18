import { describe, expect, it, vi } from 'vitest'

import {
  createPrivateExportOperations,
  type PrivateExportCleanupDataSource,
} from './private-export-operations'

describe('private export cleanup operations', () => {
  it('cleans every municipality in stable order and aggregates results', async () => {
    const now = new Date('2026-08-01T04:13:00.000Z')
    const cleanupMunicipality = vi.fn<
      PrivateExportCleanupDataSource['cleanupMunicipality']
    >(async ({ municipalityId }) =>
      municipalityId === 'municipality-a'
        ? { deleted: 2, failed: 0, failures: [], inspected: 2 }
        : {
            deleted: 1,
            failed: 1,
            failures: [
              {
                errorCode: 'test-failure',
                objectId: 'object-b',
                stage: 'storage-delete',
              },
            ],
            inspected: 3,
          },
    )
    const operations = createPrivateExportOperations({
      dataSource: {
        listMunicipalityIds: async () => ['municipality-b', 'municipality-a'],
        cleanupMunicipality,
      },
    })

    await expect(operations.cleanupFleet({ now })).resolves.toEqual({
      municipalities: 2,
      deleted: 3,
      failed: 1,
      failures: [
        {
          errorCode: 'test-failure',
          objectId: 'object-b',
          stage: 'storage-delete',
        },
      ],
      inspected: 5,
    })
    expect(cleanupMunicipality.mock.calls.map(([input]) => input)).toEqual([
      { municipalityId: 'municipality-a', now },
      { municipalityId: 'municipality-b', now },
    ])
  })
})
