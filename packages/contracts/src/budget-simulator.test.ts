import { describe, expect, it } from 'vitest'

import {
  budgetSimulatorPageSchema,
  budgetSimulatorProviderPathSchema,
  budgetSimulatorSettingsUpdateSchema,
} from './budget-simulator'

describe('Budget Simulator contract', () => {
  it.each(['test-hromada', 'community_2026', 'a'])(
    'accepts safe path %s',
    (path) => {
      expect(budgetSimulatorProviderPathSchema.parse(path)).toBe(path)
    },
  )

  it.each([
    'https://attacker.example/path',
    '../escape',
    'two/segments',
    'MixedCase',
    '-leading',
    'trailing-',
  ])('rejects unsafe provider path %s', (path) => {
    expect(() => budgetSimulatorProviderPathSchema.parse(path)).toThrow()
  })

  it('allows an administrator to clear a provider path', () => {
    expect(
      budgetSimulatorSettingsUpdateSchema.parse({
        expectedRevision: 1,
        providerPath: null,
      }),
    ).toEqual({ expectedRevision: 1, providerPath: null })
  })

  it('rejects presentation URLs outside the fixed provider origin', () => {
    expect(() =>
      budgetSimulatorPageSchema.parse({
        settings: {
          providerPath: 'test-hromada',
          revision: 1,
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        presentation: {
          status: 'external-link-only',
          providerHost: 'simulator.cost.ua',
          externalUrl: 'https://attacker.example/test-hromada/',
          embedUrl: null,
          embedAllowed: false,
          reason: 'provider-unverified',
        },
      }),
    ).toThrow()
  })
})
