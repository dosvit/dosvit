import { describe, expect, it } from 'vitest'

import {
  discussionReferenceLabel,
  fromDateTimeLocal,
  lifecycleLabels,
  toDateTimeLocal,
} from './public-discussions-view'

describe('Public Discussions view helpers', () => {
  it('covers every lifecycle with a Ukrainian label', () => {
    expect(Object.keys(lifecycleLabels)).toEqual([
      'draft',
      'scheduled',
      'open',
      'closed',
      'archived',
    ])
  })

  it('round-trips local form timestamps as valid ISO values', () => {
    const local = toDateTimeLocal('2030-06-12T10:30:00.000Z')
    expect(Date.parse(fromDateTimeLocal(local))).not.toBeNaN()
  })

  it('labels both municipality reference kinds', () => {
    expect(
      discussionReferenceLabel({
        kind: 'community-structure-unit',
        unit: { label: 'Виконавчий комітет' },
      }),
    ).toBe('Виконавчий комітет')
    expect(
      discussionReferenceLabel({
        kind: 'enterprise',
        enterprise: { title: 'Тепломережа' },
      }),
    ).toBe('Тепломережа')
  })
})
