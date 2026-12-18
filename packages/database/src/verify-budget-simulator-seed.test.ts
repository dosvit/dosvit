import { createBudgetSimulatorTestFixture } from '@dosvit/budget-simulator/server/test-fixture'
import { describe, expect, it } from 'vitest'

import { testMunicipalities } from './test-municipality-fleet'
import { assertBudgetSimulatorSeed } from './verify-budget-simulator-seed'

const rowFor = (fixture: (typeof testMunicipalities)[number]) => {
  const budgetSimulator = createBudgetSimulatorTestFixture(
    fixture.id,
    fixture.seededAt,
  )
  return {
    budgetSimulator,
    row: {
      key: 'default',
      providerPath: budgetSimulator.settings.providerPath,
      revision: budgetSimulator.settings.revision,
      createdAt: fixture.seededAt,
      updatedAt: new Date(budgetSimulator.settings.updatedAt),
    },
  } as const
}

describe('Budget Simulator seed verification', () => {
  it('accepts exact rich, sparse, and disabled-retained settings', () => {
    for (const municipality of testMunicipalities) {
      const { budgetSimulator, row } = rowFor(municipality)
      expect(() =>
        assertBudgetSimulatorSeed({
          fixture: budgetSimulator,
          rows: { settings: [row] },
          seededAt: municipality.seededAt,
        }),
      ).not.toThrow()
    }
  })

  it('rejects missing, additional, or changed settings', () => {
    const municipality = testMunicipalities[0]
    const { budgetSimulator, row } = rowFor(municipality)
    const verify = (settings: readonly (typeof row)[]) =>
      assertBudgetSimulatorSeed({
        fixture: budgetSimulator,
        rows: { settings },
        seededAt: municipality.seededAt,
      })

    expect(() => verify([])).toThrow(/Budget Simulator seed differs/)
    expect(() => verify([row, row])).toThrow(/Budget Simulator seed differs/)
    expect(() =>
      verify([{ ...row, providerPath: 'unexpected-provider-path' }]),
    ).toThrow(/Budget Simulator seed differs/)
  })
})
