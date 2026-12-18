import { describe, expect, it } from 'vitest'

import { createEDataSpendingTestFixture } from './test-fixture'

const municipalityIds = [
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000101',
  '00000000-0000-4000-8000-000000000201',
] as const
const seededAt = new Date('2026-01-01T00:00:00.000Z')

describe('E-data Spending test fixtures', () => {
  it('are repeatable for every fictional municipality scenario', () => {
    for (const municipalityId of municipalityIds) {
      const first = createEDataSpendingTestFixture(
        municipalityId,
        'Вигадана громада',
        seededAt,
      )
      const repeated = createEDataSpendingTestFixture(
        municipalityId,
        'Вигадана громада',
        seededAt,
      )

      expect(repeated).toEqual(first)
    }
  })

  it('covers rich, sparse, and disabled municipalities with retained data', () => {
    const fixtures = municipalityIds.map((municipalityId) =>
      createEDataSpendingTestFixture(
        municipalityId,
        'Вигадана громада',
        seededAt,
      ),
    )

    expect(fixtures.map((fixture) => fixture.scenario)).toEqual([
      'rich',
      'sparse',
      'disabled-retained',
    ])
    expect(fixtures[0]?.featureEnabled).toBe(true)
    expect(fixtures[0]?.transactions[0]?.amount.amount).toBe(
      '9007199254740993.01',
    )
    expect(fixtures[0]?.contracts[0]?.amount.amount).toBe(
      '12345678901234567890.12',
    )
    expect(fixtures[1]).toMatchObject({
      featureEnabled: true,
      transactions: [],
      contracts: [],
    })
    expect(fixtures[2]).toMatchObject({
      featureEnabled: false,
      transactions: [{ isCurrent: true }],
      contracts: [{ isCurrent: true }],
    })
  })

  it('preserves every projection when two owners share one EDRPOU', () => {
    const fixture = createEDataSpendingTestFixture(
      municipalityIds[0],
      'Вигадана громада',
      seededAt,
    )
    const owners = fixture.transactions.find(
      (transaction) => transaction.id === fixture.ids.transaction,
    )?.owners

    expect(owners).toHaveLength(2)
    expect(new Set(owners?.map((owner) => owner.edrpou))).toEqual(
      new Set(['00000000']),
    )
    expect(owners?.map((owner) => owner.kind).sort()).toEqual([
      'community-structure',
      'enterprise',
    ])
  })

  it('rejects municipality IDs outside the repeatable fleet', () => {
    expect(() =>
      createEDataSpendingTestFixture(
        '00000000-0000-4000-8000-999999999999',
        'Невідома громада',
        seededAt,
      ),
    ).toThrow(/No E-data Spending test fixture exists/u)
  })
})
