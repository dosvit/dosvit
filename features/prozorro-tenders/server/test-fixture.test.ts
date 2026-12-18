import { describe, expect, it } from 'vitest'

import { createProzorroTendersTestFixture } from './test-fixture'

const municipalityIds = [
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000101',
  '00000000-0000-4000-8000-000000000201',
] as const

describe('Prozorro Tenders test fixtures', () => {
  it('are deterministic for all fictional municipality scenarios', () => {
    for (const municipalityId of municipalityIds) {
      const first = createProzorroTendersTestFixture(
        municipalityId,
        'Вигадана громада',
        new Date('2026-01-01T00:00:00.000Z'),
      )
      const second = createProzorroTendersTestFixture(
        municipalityId,
        'Вигадана громада',
        new Date('2026-01-01T00:00:00.000Z'),
      )
      expect(second).toEqual(first)
    }
  })

  it('covers rich, sparse, and disabled-retained states', () => {
    expect(
      municipalityIds.map(
        (id) =>
          createProzorroTendersTestFixture(
            id,
            'Вигадана громада',
            new Date('2026-01-01T00:00:00.000Z'),
          ).scenario,
      ),
    ).toEqual(['rich', 'sparse', 'disabled-retained'])
  })

  it('links seeded owners only to canonical routes that exist in the common host', () => {
    const paths = municipalityIds.map(
      (id) =>
        createProzorroTendersTestFixture(
          id,
          'Вигадана громада',
          new Date('2026-01-01T00:00:00.000Z'),
        ).tenders[0]?.owners[0]?.publicPath,
    )

    expect(paths).toEqual([
      '/cc-structure/unit/viddil-testovykh-posluh',
      '/enterprises-registry/testove-pidpryiemstvo-veselka',
      '/cc-structure/unit/viddil-testovykh-posluh',
    ])
  })
})
