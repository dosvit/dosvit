import { describe, expect, it } from 'vitest'

import { isMappableCoordinate } from './model'

describe('shared map coordinates', () => {
  it('accepts valid coordinates and rejects placeholders or invalid values', () => {
    expect(isMappableCoordinate(49.123, 31.456)).toBe(true)
    expect(isMappableCoordinate(0, 31.456)).toBe(true)
    expect(isMappableCoordinate(0, 0)).toBe(false)
    expect(isMappableCoordinate(null, 31.456)).toBe(false)
    expect(isMappableCoordinate(91, 31.456)).toBe(false)
    expect(isMappableCoordinate(49.123, 181)).toBe(false)
  })
})
