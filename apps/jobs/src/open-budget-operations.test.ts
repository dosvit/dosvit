import type { OfficialBudgetSource } from '@dosvit/open-budget/server'
import { describe, expect, it, vi } from 'vitest'

import {
  createOpenBudgetSyncOperations,
  type OpenBudgetSyncDataSource,
  type OpenBudgetSyncTarget,
} from './open-budget-operations'

const municipalityOne = '10000000-0000-4000-8000-000000000001'
const municipalityTwo = '10000000-0000-4000-8000-000000000002'
const targetOne: OpenBudgetSyncTarget = {
  municipalityId: municipalityOne,
  budgetId: '2551600000',
}
const targetTwo: OpenBudgetSyncTarget = {
  municipalityId: municipalityTwo,
  budgetId: '2551700000',
}
const source: OfficialBudgetSource = {
  fetchProjection: vi.fn(async () => ({})),
}

const createDataSource = (): OpenBudgetSyncDataSource => ({
  findTarget: vi.fn<OpenBudgetSyncDataSource['findTarget']>(
    async (municipalityId) =>
      municipalityId === municipalityOne
        ? { kind: 'ready', target: targetOne }
        : { kind: 'not-configured', municipalityId },
  ),
  listTargets: vi.fn<OpenBudgetSyncDataSource['listTargets']>(async () => [
    targetOne,
    targetTwo,
  ]),
  synchronizeTarget: vi.fn<OpenBudgetSyncDataSource['synchronizeTarget']>(
    async ({ target }) => ({
      kind: 'synchronized',
      municipalityId: target.municipalityId,
      budgetId: target.budgetId,
      fetchedAt: '2026-08-01T12:00:00.000Z',
    }),
  ),
})

describe('Open Budget synchronization operations', () => {
  it('routes one configured municipality without putting its budget id in the event', async () => {
    const dataSource = createDataSource()
    const operations = createOpenBudgetSyncOperations({ dataSource, source })
    await expect(
      operations.synchronizeMunicipality({
        municipalityId: municipalityOne,
        idempotencyKey: 'manual:open-budget:001',
      }),
    ).resolves.toEqual({
      targets: [
        {
          kind: 'synchronized',
          municipalityId: municipalityOne,
          budgetId: targetOne.budgetId,
          fetchedAt: '2026-08-01T12:00:00.000Z',
        },
      ],
    })
    expect(dataSource.synchronizeTarget).toHaveBeenCalledWith({
      target: targetOne,
      source,
    })
  })

  it('skips a municipality until official mode has a valid budget id', async () => {
    const dataSource = createDataSource()
    const operations = createOpenBudgetSyncOperations({ dataSource, source })
    await expect(
      operations.synchronizeMunicipality({
        municipalityId: municipalityTwo,
        idempotencyKey: 'manual:open-budget:missing',
      }),
    ).resolves.toEqual({
      targets: [{ kind: 'not-configured', municipalityId: municipalityTwo }],
    })
    expect(dataSource.synchronizeTarget).not.toHaveBeenCalled()
  })

  it('synchronizes every configured fleet target once', async () => {
    const dataSource = createDataSource()
    const operations = createOpenBudgetSyncOperations({ dataSource, source })
    const result = await operations.synchronizeFleet({
      idempotencyKey: 'scheduled:open-budget:001',
    })
    expect(result.targets).toHaveLength(2)
    expect(dataSource.synchronizeTarget).toHaveBeenCalledTimes(2)
  })
})
