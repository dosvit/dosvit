import { describe, expect, it } from 'vitest'

import {
  formatJobFileSize,
  formatJobSalary,
  jobApplicationStatusLabels,
  jobAvailableApplicationStatuses,
  jobDaysUntil,
  jobEmploymentTypeLabels,
  jobLocalDateTime,
  jobVacancyStateLabels,
} from './jobs-view'

describe('Jobs view helpers', () => {
  it('covers every state, application status and employment type in Ukrainian', () => {
    expect(Object.keys(jobVacancyStateLabels)).toEqual([
      'draft',
      'published',
      'archived',
    ])
    expect(Object.keys(jobApplicationStatusLabels)).toHaveLength(5)
    expect(Object.keys(jobEmploymentTypeLabels)).toHaveLength(5)
  })

  it('formats lossless salary and PDF sizes for vacancy components', () => {
    expect(formatJobSalary('9223372036854775807')).toContain('грн')
    expect(formatJobFileSize(2_621_440)).toBe('2.5 МБ')
  })

  it('clamps expired deadlines while preserving an absent deadline', () => {
    const now = new Date('2026-07-31T12:00:00.000Z')
    expect(jobDaysUntil(null, now)).toBeNull()
    expect(jobDaysUntil('2026-07-30T12:00:00.000Z', now)).toBe(0)
    expect(jobDaysUntil('2026-08-02T12:00:00.000Z', now)).toBe(2)
  })

  it('offers only valid next workflow states to application components', () => {
    expect(jobAvailableApplicationStatuses('new')).toEqual([
      'new',
      'in-work',
      'rejected',
    ])
    expect(jobAvailableApplicationStatuses('participation')).toEqual([
      'participation',
      'winner',
      'rejected',
    ])
    expect(jobAvailableApplicationStatuses('winner')).toEqual(['winner'])
  })

  it('presents stored competition timestamps in Kyiv form controls', () => {
    expect(jobLocalDateTime('2026-07-31T12:30:00.000Z')).toBe(
      '2026-07-31T15:30',
    )
  })
})
