import { economicProfileSectionKeys } from '@dosvit/contracts/economic-profile'
import { describe, expect, it } from 'vitest'

import {
  createEconomicProfileTestFixture,
  economicProfileFixtureTimestamp,
} from './test-fixture'

const municipalities = {
  full: {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Вигадана тестова громада',
    unitId: '30000000-0000-4000-8000-000000000001',
  },
  sparse: {
    id: '00000000-0000-4000-8000-000000000101',
    name: 'Вигадана тестова громада Веселка',
    unitId: '30000000-0000-4000-8000-000000000101',
  },
  disabled: {
    id: '00000000-0000-4000-8000-000000000201',
    name: 'Вигадана тестова громада Обрій',
    unitId: '30000000-0000-4000-8000-000000000201',
  },
} as const

const fixture = (key: keyof typeof municipalities) => {
  const municipality = municipalities[key]
  return createEconomicProfileTestFixture(municipality.id, municipality.name, {
    id: municipality.unitId,
    name: municipality.name,
  })
}

describe('Economic Profile deterministic fixtures', () => {
  it('covers all sections, asset roles, dormant fields, and fixed years', () => {
    const full = fixture('full')

    expect(full.featureEnabled).toBe(true)
    expect(full.host).toBe('test.dosvit.localhost')
    expect(full.sections.map((section) => section.key)).toEqual(
      economicProfileSectionKeys,
    )
    expect(full.sections.every((section) => section.isVisible)).toBe(true)
    expect(new Set(full.assets.map((asset) => asset.role))).toEqual(
      new Set([
        'timeline-image',
        'brother-city-image',
        'strategy-document',
        'local-economic-development-document',
        'service-improvement-document',
        'financial-source-logo',
        'free-land-document',
      ]),
    )
    expect(
      [...full.assets, ...full.storedObjects].every(
        (value) => value.id.split('-')[2]?.startsWith('5') === true,
      ),
    ).toBe(true)

    const general = full.sections.find(
      (section) => section.payload.kind === 'general',
    )?.payload
    const population = full.sections.find(
      (section) => section.payload.kind === 'population',
    )?.payload
    if (general?.kind !== 'general' || population?.kind !== 'population') {
      throw new Error('Full fixture must include General and Population.')
    }
    expect(general.areas?.agriculturalSquareKilometres).toBe('123.45')
    expect(population.yearly.map((value) => value.year)).toEqual([
      2014, 2020, 2026,
    ])
    expect(population.migration?.destinations).toHaveLength(1)
  })

  it('keeps sparse zeroes and hidden utility data without fake rows', () => {
    const sparse = fixture('sparse')

    expect(sparse.sections.map((section) => section.key)).toEqual([
      'general',
      'utilities',
    ])
    expect(sparse.host).toBe('veselka.dosvit.localhost')
    const general = sparse.sections[0]?.payload
    const utilities = sparse.sections[1]?.payload
    if (general?.kind !== 'general' || utilities?.kind !== 'utilities') {
      throw new Error('Sparse fixture shape is invalid.')
    }
    expect(general.legalEntitiesCount).toBe(0)
    expect(general.areas?.agriculturalSquareKilometres).toBe('0')
    expect(utilities.water?.drinkingConsumption?.total).toBe('0')
    expect(utilities.electricityYearly).toEqual([])
  })

  it('retains complete data while the platform feature is disabled', () => {
    const disabled = fixture('disabled')

    expect(disabled.featureEnabled).toBe(false)
    expect(disabled.host).toBe('obrii.dosvit.localhost')
    expect(disabled.sections).toHaveLength(12)
    expect(disabled.assets).toHaveLength(8)
    expect(disabled.storedObjects).toHaveLength(8)
  })

  it('is repeatable and tenant-disjoint at the fixed timestamp', () => {
    const first = fixture('full')
    const second = fixture('full')
    const sparse = fixture('sparse')
    const disabled = fixture('disabled')

    expect(first).toEqual(second)
    expect(first.sections[0]?.createdAt).toBe(
      economicProfileFixtureTimestamp.toISOString(),
    )
    const fullIds = new Set([
      ...first.assets.map((value) => value.id),
      ...first.storedObjects.map((value) => value.id),
    ])
    expect(
      [...sparse.assets, ...disabled.assets].every(
        (value) => !fullIds.has(value.id),
      ),
    ).toBe(true)
  })

  it('refuses a moving fixture clock', () => {
    const municipality = municipalities.full
    expect(() =>
      createEconomicProfileTestFixture(
        municipality.id,
        municipality.name,
        { id: municipality.unitId, name: municipality.name },
        new Date('2026-01-02T00:00:00.000Z'),
      ),
    ).toThrow('must use 2026-01-01')
  })
})
