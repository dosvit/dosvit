import { describe, expect, it } from 'vitest'

import { addOpenBudgetDecimals, compareOpenBudgetDecimals } from './decimal'

describe('Open Budget decimal arithmetic', () => {
  it('adds beyond JavaScript safe integer range without rounding', () => {
    expect(addOpenBudgetDecimals('9007199254740993.125', '0.875')).toBe(
      '9007199254740994',
    )
  })

  it('compares differently scaled values exactly', () => {
    expect(compareOpenBudgetDecimals('10.100', '10.1')).toBe(0)
    expect(compareOpenBudgetDecimals('10.0001', '10')).toBeGreaterThan(0)
  })
})
