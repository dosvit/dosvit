import type { EDataSpendingImportRun } from '@dosvit/contracts/e-data-spending'
import type { EDataSpendingUpstream } from '@dosvit/e-data-spending/server'
import { describe, expect, it, vi } from 'vitest'

import {
  createEDataSpendingSyncOperations,
  type EDataSpendingSyncDataSource,
} from './e-data-spending-operations'

const municipalityOne = '10000000-0000-4000-8000-000000000001'
const municipalityTwo = '10000000-0000-4000-8000-000000000002'

const upstream: EDataSpendingUpstream = {
  capabilities: {
    adapterContractVersion: 'test-v1',
    evidence: { kind: 'fictional', fixture: 'jobs-operations' },
    currencyScales: { UAH: 2 },
    transactions: {
      pagination: 'none',
      maximumWindowDays: 31,
      dateBoundary: 'closed',
    },
    contracts: { pagination: 'none' },
  },
  fetchTransactions: async () => ({
    items: [],
    nextToken: null,
    complete: true,
  }),
  fetchContracts: async () => ({ items: [], nextToken: null, complete: true }),
}

const completedRun = (
  id: string,
  sourceKind: 'transaction' | 'contract',
): EDataSpendingImportRun => ({
  id,
  sourceKind,
  trigger: 'scheduled',
  state: 'succeeded',
  startedAt: '2026-08-01T12:00:00.000Z',
  finishedAt: '2026-08-01T12:00:01.000Z',
  fetched: 0,
  accepted: 0,
  updated: 0,
  unchanged: 0,
  rejected: 0,
  adapterContractVersion: 'test-v1',
  failureCode: null,
})

const createDataSource = (): EDataSpendingSyncDataSource => ({
  findTarget: vi.fn<EDataSpendingSyncDataSource['findTarget']>(
    async (municipalityId) =>
      municipalityId === municipalityOne
        ? { kind: 'ready', municipalityId }
        : { kind: 'municipality-not-found', municipalityId },
  ),
  listTargets: vi.fn<EDataSpendingSyncDataSource['listTargets']>(async () => [
    municipalityOne,
    municipalityTwo,
  ]),
  runTargetImport: vi.fn<EDataSpendingSyncDataSource['runTargetImport']>(
    async (input) => ({
      kind: 'synchronized',
      municipalityId: input.municipalityId,
      sourceKind: input.sourceKind,
      run: completedRun(input.runId, input.sourceKind),
    }),
  ),
})

describe('E-data Spending synchronization operations', () => {
  it('runs a bounded 31-day transaction window for one municipality', async () => {
    const dataSource = createDataSource()
    const operations = createEDataSpendingSyncOperations({
      dataSource,
      upstream,
      now: () => new Date('2026-08-01T12:00:00.000Z'),
      createRunId: () => '20000000-0000-4000-8000-000000000001',
    })

    await expect(
      operations.synchronizeMunicipality({
        municipalityId: municipalityOne,
        sourceKind: 'transaction',
        idempotencyKey: 'manual:e-data:001',
      }),
    ).resolves.toMatchObject({
      targets: [{ kind: 'synchronized', sourceKind: 'transaction' }],
    })
    expect(dataSource.runTargetImport).toHaveBeenCalledWith(
      expect.objectContaining({
        municipalityId: municipalityOne,
        sourceKind: 'transaction',
        trigger: 'manual',
        dateFrom: '2026-07-02',
        dateTo: '2026-08-01',
        idempotencyKey: 'manual:e-data:001',
      }),
    )
  })

  it('synchronizes both sources for every enabled municipality with scoped keys', async () => {
    const dataSource = createDataSource()
    const operations = createEDataSpendingSyncOperations({
      dataSource,
      upstream,
      now: () => new Date('2026-08-01T12:00:00.000Z'),
      createRunId: () => crypto.randomUUID(),
    })

    const result = await operations.synchronizeFleet({
      idempotencyKey: 'scheduled:run-001',
    })
    expect(result.targets).toHaveLength(4)
    expect(dataSource.runTargetImport).toHaveBeenCalledTimes(4)
    const keys = vi
      .mocked(dataSource.runTargetImport)
      .mock.calls.map(([input]) => input.idempotencyKey)
    expect(new Set(keys)).toHaveLength(4)
    expect(keys.every((key) => /^sync:[a-f0-9]{64}$/u.test(key))).toBe(true)
  })

  it('does not run a missing municipality', async () => {
    const dataSource = createDataSource()
    const operations = createEDataSpendingSyncOperations({
      dataSource,
      upstream,
    })
    await expect(
      operations.synchronizeMunicipality({
        municipalityId: municipalityTwo,
        sourceKind: 'contract',
        idempotencyKey: 'manual:e-data:missing',
      }),
    ).resolves.toEqual({
      targets: [
        {
          kind: 'municipality-not-found',
          municipalityId: municipalityTwo,
          sourceKind: 'contract',
        },
      ],
    })
    expect(dataSource.runTargetImport).not.toHaveBeenCalled()
  })
})
