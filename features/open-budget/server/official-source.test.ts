import { describe, expect, it, vi } from 'vitest'

import {
  parseOfficialBudgetProjection,
  synchronizeOfficialBudgetProjection,
} from './official-source'

const projection = {
  budgetId: 'fictional-budget',
  title: 'Вигаданий бюджет',
  periodLabel: '2026',
  currency: 'UAH',
  incomePlan: '100.25',
  incomeFact: '90.125',
  expenditurePlan: '80',
  expenditureFact: '75.5',
  externalUrl: 'https://openbudget.example.test/fictional',
  sourceUpdatedAt: null,
  fetchedAt: '2026-01-01T00:00:00.000Z',
  sourcePayloadSha256: 'a'.repeat(64),
}

describe('official Open Budget source boundary', () => {
  it('parses unknown transport values and persists the normalized projection', async () => {
    const upsertOfficialProjection = vi.fn(async () => undefined)
    const result = await synchronizeOfficialBudgetProjection(
      { fetchProjection: async () => projection },
      { upsertOfficialProjection },
      projection.budgetId,
    )
    expect(result).not.toHaveProperty('sourcePayloadSha256')
    expect(upsertOfficialProjection).toHaveBeenCalledWith(projection)
  })

  it('rejects malformed money and mismatched budget IDs', async () => {
    expect(() =>
      parseOfficialBudgetProjection({ ...projection, incomePlan: 100.25 }),
    ).toThrow()
    await expect(
      synchronizeOfficialBudgetProjection(
        {
          fetchProjection: async () => ({
            ...projection,
            budgetId: 'different-budget',
          }),
        },
        { upsertOfficialProjection: async () => undefined },
        projection.budgetId,
      ),
    ).rejects.toThrow('different budget ID')
  })
})
