import { describe, expect, it } from 'vitest'

import { createParticipationBudgetTestFixture } from './test-fixture'

const seededAt = new Date('2026-01-01T00:00:00.000Z')

describe('Participation Budget fixtures', () => {
  it.each([
    ['00000000-0000-4000-8000-000000000001', 'rich', true, 4],
    ['00000000-0000-4000-8000-000000000101', 'sparse', true, 0],
    ['00000000-0000-4000-8000-000000000201', 'disabled-retained', false, 1],
  ] as const)(
    'creates deterministic %s data',
    (municipalityId, scenario, featureEnabled, projectCount) => {
      const first = createParticipationBudgetTestFixture(
        municipalityId,
        seededAt,
      )
      const second = createParticipationBudgetTestFixture(
        municipalityId,
        seededAt,
      )
      expect(first).toEqual(second)
      expect(first).toMatchObject({ scenario, featureEnabled })
      expect(first.snapshot?.projects.length ?? 0).toBe(projectCount)
    },
  )
})
