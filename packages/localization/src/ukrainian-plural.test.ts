import { describe, expect, it } from 'vitest'

import { ukrainianPlural } from './ukrainian-plural'

const recordForms = {
  one: 'запис',
  few: 'записи',
  many: 'записів',
} as const

describe('ukrainianPlural', () => {
  it.each([
    [0, 'записів'],
    [1, 'запис'],
    [2, 'записи'],
    [4, 'записи'],
    [5, 'записів'],
    [11, 'записів'],
    [14, 'записів'],
    [21, 'запис'],
    [22, 'записи'],
    [25, 'записів'],
    [101, 'запис'],
    [111, 'записів'],
  ])('selects the Ukrainian cardinal form for %s', (count, expected) => {
    expect(ukrainianPlural(count, recordForms)).toBe(expected)
  })

  it('uses the explicit other form for fractional values', () => {
    expect(
      ukrainianPlural(1.5, {
        ...recordForms,
        other: 'запису',
      }),
    ).toBe('запису')
  })

  it('falls back to the many form when other is omitted', () => {
    expect(ukrainianPlural(1.5, recordForms)).toBe('записів')
  })
})
