import { describe, expect, it } from 'vitest'

import { addProzorroDecimals, compareProzorroDecimals } from './decimal'

describe('Prozorro decimal policy', () => {
  it('adds differently scaled amounts without floating point loss', () => {
    expect(addProzorroDecimals('10434000.10', '0.20')).toBe('10434000.3')
    expect(addProzorroDecimals('999999999999999999.99', '0.01')).toBe(
      '1000000000000000000',
    )
  })

  it('compares normalized decimal values', () => {
    expect(compareProzorroDecimals('10.00', '10')).toBe(0)
    expect(compareProzorroDecimals('9.999', '10')).toBeLessThan(0)
  })
})
