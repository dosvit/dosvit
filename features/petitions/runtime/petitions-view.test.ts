import type { PetitionResponsible } from '@dosvit/contracts/petitions'
import { describe, expect, it } from 'vitest'

import {
  petitionIsoDateTime,
  petitionLifecycleLabels,
  petitionLocalDateTime,
  petitionProgress,
  petitionRemainingDays,
  petitionResponsibleLabel,
  petitionSignatureReasonLabels,
} from './petitions-view'

describe('Petitions view helpers', () => {
  it('covers every lifecycle and signing outcome in Ukrainian', () => {
    expect(Object.keys(petitionLifecycleLabels)).toEqual([
      'pending-moderation',
      'collecting',
      'insufficient-support',
      'awaiting-response',
      'answered',
      'rejected',
    ])
    expect(petitionSignatureReasonLabels['already-signed']).toContain('вже')
  })

  it('clamps signature progress to a safe visual percentage', () => {
    expect(petitionProgress(0, 100)).toBe(0)
    expect(petitionProgress(51, 100)).toBe(51)
    expect(petitionProgress(200, 100)).toBe(100)
  })

  it('uses the stored deadline without the legacy extra-day adjustment', () => {
    expect(
      petitionRemainingDays(
        '2026-04-12T12:00:00.000Z',
        new Date('2026-04-11T12:00:01.000Z'),
      ),
    ).toBe(1)
    expect(
      petitionRemainingDays(
        '2026-04-12T12:00:00.000Z',
        new Date('2026-04-12T12:00:01.000Z'),
      ),
    ).toBe(0)
  })

  it('round-trips Kyiv datetime-local values', () => {
    expect(petitionLocalDateTime('2026-04-12T18:30:00.000+03:00')).toBe(
      '2026-04-12T18:30',
    )
    expect(petitionIsoDateTime('2026-04-12T18:30')).toMatch(/^2026-04-12T/u)
  })

  it('keeps responsible snapshots visible when live references disappear', () => {
    expect(
      petitionResponsibleLabel({
        kind: 'enterprise',
        enterprise: null,
        title: 'Історичне підприємство',
        publicPath: null,
        isHistorical: true,
      } as PetitionResponsible),
    ).toBe('Історичне підприємство')
  })
})
