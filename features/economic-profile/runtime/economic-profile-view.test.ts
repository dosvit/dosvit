import { describe, expect, it } from 'vitest'

import {
  calculateLandAreas,
  categoryForSection,
  formatPreservedValue,
  formatProfileNumber,
  formatSquareKilometres,
  initialOpenSection,
  moveOrderedItem,
  parseEconomicProfileCategory,
  parseEconomicProfileSection,
  readPreservedFieldPath,
} from './economic-profile-view'

describe('Economic Profile view model', () => {
  it('accepts only the four categories and twelve fixed sections', () => {
    expect(parseEconomicProfileCategory('economy')).toBe('economy')
    expect(parseEconomicProfileCategory('resources')).toBeNull()
    expect(parseEconomicProfileSection('quality-of-life')).toBe(
      'quality-of-life',
    )
    expect(parseEconomicProfileSection('unknown')).toBeNull()
    expect(categoryForSection('utilities')).toBe('infrastructure')
  })

  it('opens a valid fragment target or the first available section', () => {
    const available = ['population', 'workforce'] as const
    expect(
      initialOpenSection(
        'economy',
        available,
        '#economic-profile-workforce--salary',
      ),
    ).toBe('workforce')
    expect(initialOpenSection('economy', available, '')).toBe('population')
    expect(initialOpenSection('economy', available, '#markets')).toBe(
      'population',
    )
    expect(initialOpenSection('economy', available, '#%E0%A4%A')).toBe(
      'population',
    )
    expect(initialOpenSection('society', [], '')).toBeNull()
  })

  it('preserves zero and the evidenced square-kilometre unit', () => {
    expect(formatProfileNumber(0)).toBe('0')
    expect(formatSquareKilometres('12.5')).toContain('12,5')
    expect(formatSquareKilometres('12.5')).toContain('км²')
    expect(formatSquareKilometres(Number.NaN)).toBe('—')
  })

  it('derives land totals without persisting or dividing by zero', () => {
    expect(
      calculateLandAreas([
        {
          fallbackAreaHectares: '99',
          groups: [{ areaHectares: '4' }, { areaHectares: '6' }],
        },
        { fallbackAreaHectares: '10', groups: [] },
      ]),
    ).toEqual({
      effectiveAreas: [10, 10],
      totalArea: 20,
      percentages: [50, 50],
    })
    expect(
      calculateLandAreas([{ fallbackAreaHectares: null, groups: [] }])
        .percentages,
    ).toEqual([0])
  })

  it('reorders explicitly and leaves boundary moves unchanged', () => {
    expect(moveOrderedItem(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
    expect(moveOrderedItem(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
  })

  it('reads server-declared preserved fields without driving the editor', () => {
    const payload = {
      timeline: [{ excerpt: 'Перший уривок' }, { excerpt: 'Другий уривок' }],
    }
    expect(readPreservedFieldPath(payload, 'timeline[].excerpt')).toEqual([
      'Перший уривок',
      'Другий уривок',
    ])
    expect(formatPreservedValue(null)).toBe('Не заповнено')
  })
})
