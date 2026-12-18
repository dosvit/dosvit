import { describe, expect, it } from 'vitest'

import {
  changePublicFontScale,
  nextPublicAccessibilityMode,
  normalizePublicAccessibilityMode,
  normalizePublicFontScale,
  publicAccessibilityCookieName,
  publicFontScaleCookieName,
} from './use-public-accessibility'

describe('public accessibility preference', () => {
  it('keeps the stable cookie name used by the public shell', () => {
    expect(publicAccessibilityCookieName).toBe('dosvit-accessibility')
    expect(publicFontScaleCookieName).toBe('dosvit-font-scale')
  })

  it.each([undefined, null, '', 'contrast', 'HIGH-CONTRAST'])(
    'falls back safely for unsupported stored value %s',
    (storedValue) => {
      expect(normalizePublicAccessibilityMode(storedValue)).toBe('default')
    },
  )

  it('restores the supported high-contrast preference', () => {
    expect(normalizePublicAccessibilityMode('high-contrast')).toBe(
      'high-contrast',
    )
  })

  it('toggles symmetrically between the two public modes', () => {
    expect(nextPublicAccessibilityMode('default')).toBe('high-contrast')
    expect(nextPublicAccessibilityMode('high-contrast')).toBe('default')
  })

  it.each([
    [undefined, 0],
    [null, 0],
    ['', 0],
    ['2', 2],
    [3, 3],
    ['5', 0],
    [-1, 0],
    ['1.5', 0],
  ] as const)('normalizes stored font scale %s to %s', (value, expected) => {
    expect(normalizePublicFontScale(value)).toBe(expected)
  })

  it('bounds font-size changes at the supported endpoints', () => {
    expect(changePublicFontScale(0, -1)).toBe(0)
    expect(changePublicFontScale(0, 1)).toBe(1)
    expect(changePublicFontScale(3, 1)).toBe(4)
    expect(changePublicFontScale(4, 1)).toBe(4)
  })
})
