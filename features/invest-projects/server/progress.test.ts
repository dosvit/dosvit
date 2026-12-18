import { describe, expect, it } from 'vitest'

import {
  calculateInvestmentProjectProgress,
  toUkrainianBusinessDate,
} from './progress'

const today = '2026-01-20' as const

describe('Investment Project progress', () => {
  it('lets completion win, including without an implementation date', () => {
    expect(
      calculateInvestmentProjectProgress(
        { implementationOn: null, completionOn: today },
        today,
      ),
    ).toBe('completed')
    expect(
      calculateInvestmentProjectProgress(
        { implementationOn: '2026-01-21', completionOn: '2026-01-19' },
        today,
      ),
    ).toBe('completed')
  })

  it('uses inclusive date-only implementation and completion boundaries', () => {
    expect(
      calculateInvestmentProjectProgress(
        { implementationOn: today, completionOn: '2026-01-21' },
        today,
      ),
    ).toBe('implementing')
    expect(
      calculateInvestmentProjectProgress(
        { implementationOn: '2026-01-21', completionOn: null },
        today,
      ),
    ).toBe('not_started')
    expect(
      calculateInvestmentProjectProgress(
        { implementationOn: null, completionOn: null },
        today,
      ),
    ).toBe('not_started')
  })

  it('derives the business day in Europe/Kyiv across UTC midnight', () => {
    expect(toUkrainianBusinessDate(new Date('2026-01-19T22:30:00.000Z'))).toBe(
      '2026-01-20',
    )
  })
})
