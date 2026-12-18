import { describe, expect, it } from 'vitest'

import { createBudgetSimulatorTestFixture } from './test-fixture'

const seededAt = new Date('2026-01-01T00:00:00.000Z')

describe('Budget Simulator test fixture', () => {
  it('provides rich, sparse, and disabled-retained deterministic scenarios', () => {
    const rich = createBudgetSimulatorTestFixture(
      '00000000-0000-4000-8000-000000000001',
      seededAt,
    )
    const sparse = createBudgetSimulatorTestFixture(
      '00000000-0000-4000-8000-000000000101',
      seededAt,
    )
    const disabled = createBudgetSimulatorTestFixture(
      '00000000-0000-4000-8000-000000000201',
      seededAt,
    )

    expect(rich).toMatchObject({
      scenario: 'rich',
      featureEnabled: true,
      settings: { providerPath: 'fictional-test-hromada' },
    })
    expect(sparse).toMatchObject({
      scenario: 'sparse',
      featureEnabled: true,
      settings: { providerPath: null },
    })
    expect(disabled).toMatchObject({
      scenario: 'disabled-retained',
      featureEnabled: false,
      settings: { providerPath: 'fictional-obrii-archive' },
    })
    expect(
      createBudgetSimulatorTestFixture(rich.municipalityId, seededAt),
    ).toEqual(rich)
  })
})
