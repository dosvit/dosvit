import { describe, expect, it } from 'vitest'

import { createSurveyTestFixture } from './test-fixture'

const seededAt = new Date('2026-01-01T00:00:00.000Z')

describe('Survey municipality fixtures', () => {
  it('is deterministic and entirely fictional', () => {
    const first = createSurveyTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Тестова громада',
      seededAt,
    )
    const second = createSurveyTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Тестова громада',
      seededAt,
    )
    expect(first).toEqual(second)
    expect(JSON.stringify(first)).toContain('Вигадан')
    expect(JSON.stringify(first)).toContain('example.test')
    expect(first.scenario).toBe('rich')
    expect(first.surveys).toHaveLength(3)
  })

  it('contains enabled sparse and disabled retained scenarios', () => {
    const sparse = createSurveyTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Веселківська громада',
      seededAt,
    )
    const disabled = createSurveyTestFixture(
      '00000000-0000-4000-8000-000000000201',
      'Обріївська громада',
      seededAt,
    )
    expect(sparse).toMatchObject({
      featureEnabled: true,
      scenario: 'sparse',
      submissions: [],
      comments: [],
    })
    expect(sparse.surveys).toHaveLength(2)
    expect(
      sparse.surveys.some(
        (survey) =>
          survey.id === sparse.ids.scheduledSurvey &&
          survey.lifecycle === 'scheduled',
      ),
    ).toBe(true)
    expect(disabled.featureEnabled).toBe(false)
    expect(disabled.scenario).toBe('disabled-retained')
    expect(disabled.surveys.length).toBeGreaterThan(0)
    expect(disabled.submissions.length).toBeGreaterThan(0)
  })

  it('rejects accidental use for an unknown municipality', () => {
    expect(() =>
      createSurveyTestFixture(
        '00000000-0000-4000-8000-999999999999',
        'Невідома громада',
        seededAt,
      ),
    ).toThrow('No Survey test fixture is defined')
  })
})
