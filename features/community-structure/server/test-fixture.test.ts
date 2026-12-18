import { describe, expect, it } from 'vitest'

import { createCommunityStructureTestFixture } from './test-fixture'

const seededAt = new Date('2026-01-01T00:00:00.000Z')

describe('Community Structure fictional fixture', () => {
  it('is deterministic and covers hierarchy, current terms, and history', () => {
    const first = createCommunityStructureTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )
    const second = createCommunityStructureTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )

    expect(second).toEqual(first)
    expect(first.units).toHaveLength(8)
    expect(
      first.units.filter((unit) => unit.status === 'inactive'),
    ).toHaveLength(1)
    expect(
      first.units
        .filter((unit) => unit.kind === 'person')
        .flatMap((unit) => unit.electedTerms),
    ).toHaveLength(3)
    expect(
      first.units.filter(
        (unit) =>
          unit.kind === 'person' &&
          unit.officeStatus === 'former' &&
          unit.displayAfterDeparture,
      ),
    ).toHaveLength(1)
  })

  it('uses tenant-unique IDs for all three fictional municipalities', () => {
    const municipalityIds = [
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000101',
      '00000000-0000-4000-8000-000000000201',
    ]
    const unitIds = municipalityIds.flatMap((municipalityId) =>
      createCommunityStructureTestFixture(
        municipalityId,
        'Вигадана громада',
        seededAt,
      ).units.map((unit) => unit.id),
    )
    expect(new Set(unitIds).size).toBe(unitIds.length)
  })

  it('refuses an unknown municipality rather than inventing IDs', () => {
    expect(() =>
      createCommunityStructureTestFixture(
        '00000000-0000-4000-8000-000000009999',
        'Невідома',
        seededAt,
      ),
    ).toThrow(/No Community Structure test fixture/u)
  })
})
