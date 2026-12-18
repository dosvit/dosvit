import { describe, expect, it } from 'vitest'

import {
  addEDataSpendingDecimals,
  canonicalizeEDataSpendingDecimal,
  compareEDataSpendingDecimals,
  decimalFromMinorUnits,
} from './decimal'

describe('E-data Spending exact decimals', () => {
  it('canonicalizes, compares, and adds beyond Number safe precision', () => {
    expect(canonicalizeEDataSpendingDecimal('9007199254740993.0100')).toBe(
      '9007199254740993.01',
    )
    expect(compareEDataSpendingDecimals('1.2', '1.20')).toBe(0)
    expect(addEDataSpendingDecimals('9007199254740993.01', '0.99')).toBe(
      '9007199254740994',
    )
  })

  it('recovers canonical UAH amounts from integral kopiyka', () => {
    expect(decimalFromMinorUnits('123456', 2)).toBe('1234.56')
    expect(decimalFromMinorUnits('1200', 2)).toBe('12')
  })
})
