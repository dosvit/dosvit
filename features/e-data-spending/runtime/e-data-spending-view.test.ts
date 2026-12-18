import { describe, expect, it } from 'vitest'

import {
  createEDataSpendingContractListInput,
  createEDataSpendingTransactionListInput,
  formatEDataSpendingMoney,
  parseEDataSpendingOwnerIds,
} from './e-data-spending-view'

describe('E-data Spending browser view policy', () => {
  it('formats exact money without converting it to Number', () => {
    expect(formatEDataSpendingMoney('9007199254740993.01', 'UAH')).toBe(
      '9 007 199 254 740 993,01 UAH',
    )
  })

  it('builds bounded transaction and contract filters', () => {
    expect(
      createEDataSpendingTransactionListInput({ search: '  освітлення ' }),
    ).toMatchObject({ search: 'освітлення', page: 1, pageSize: 30 })
    expect(
      createEDataSpendingContractListInput({
        amountFrom: '10.01',
        currency: 'uah',
      }),
    ).toMatchObject({ amountFrom: '10.01', currency: 'UAH' })
  })

  it('accepts only UUID owner IDs from the legacy JSON query key', () => {
    expect(
      parseEDataSpendingOwnerIds(
        '["70000000-0000-4000-8000-000000000001","not-an-id"]',
      ),
    ).toEqual(['70000000-0000-4000-8000-000000000001'])
    expect(parseEDataSpendingOwnerIds('{broken')).toEqual([])
  })
})
