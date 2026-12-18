import { describe, expect, it } from 'vitest'

import {
  clampPercentage,
  surveyDurationLabel,
  surveyIsoDateTime,
  surveyLifecycleLabels,
  surveyLocalDateTime,
} from './survey-view'

describe('Survey view helpers', () => {
  it('labels lifecycle and open-ended date ranges in Ukrainian', () => {
    expect(surveyLifecycleLabels.active).toBe('Триває')
    expect(surveyDurationLabel(null, null)).toBe('Термін не визначено')
    expect(
      surveyDurationLabel(null, '2026-04-12T18:00:00.000+03:00'),
    ).toContain('до ')
  })

  it('clamps result bars and round-trips Kyiv datetime-local values', () => {
    expect(clampPercentage(-3)).toBe(0)
    expect(clampPercentage(120)).toBe(100)
    expect(surveyLocalDateTime('2026-04-12T18:30:00.000+03:00')).toBe(
      '2026-04-12T18:30',
    )
    expect(surveyIsoDateTime('2026-04-12T15:30')).toMatch(/^2026-04-12T/u)
  })
})
