import { describe, expect, it } from 'vitest'

import { createGenderEqualityTestFixture } from './test-fixture'

const municipalities = [
  ['00000000-0000-4000-8000-000000000001', 'rich', true],
  ['00000000-0000-4000-8000-000000000101', 'sparse', true],
  ['00000000-0000-4000-8000-000000000201', 'disabled-retained', false],
] as const

describe('Gender Equality fictional fixtures', () => {
  it.each(municipalities)(
    'builds the %s %s scenario',
    (municipalityId, scenario, featureEnabled) => {
      const fixture = createGenderEqualityTestFixture(
        municipalityId,
        'Вигадана тестова громада',
        new Date('2026-01-01T00:00:00.000Z'),
      )
      expect(fixture.scenario).toBe(scenario)
      expect(fixture.featureEnabled).toBe(featureEnabled)
      expect(fixture.sections).toHaveLength(10)
      expect(new Set(fixture.sections.map((section) => section.key)).size).toBe(
        10,
      )
    },
  )

  it('uses the sparse Charter-only case that broke legacy navigation', () => {
    const fixture = createGenderEqualityTestFixture(
      municipalities[1][0],
      'Вигадана Веселка',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    expect(
      fixture.sections
        .filter((section) => section.isPublished)
        .map(({ key }) => key),
    ).toEqual([
      'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
    ])
  })
})
