import { describe, expect, it } from 'vitest'
import { featureIcon, featureIconKeys, featureIconNames } from './feature-icons'
import { adminFeatureRegistry } from './features'

describe('admin feature icon vocabulary', () => {
  it('gives every compiled feature one intentional Lucide icon', () => {
    expect([...featureIconKeys].sort()).toEqual(
      [...adminFeatureRegistry.keys()].sort(),
    )
    expect(
      new Set([...adminFeatureRegistry.keys()].map((key) => featureIcon(key)))
        .size,
    ).toBe(adminFeatureRegistry.size)
  })

  it('keeps an explicit fallback for an unknown compiled key', () => {
    expect(featureIcon('future-feature')).toBe('i-lucide-layout-grid')
  })

  it('exposes unique registry icons for the local Nuxt bundle', () => {
    expect(new Set(featureIconNames).size).toBe(featureIconNames.length)
    expect(featureIconNames).toContain('i-lucide-files')
    expect(featureIconNames).toContain('i-lucide-chart-pie')
  })
})
