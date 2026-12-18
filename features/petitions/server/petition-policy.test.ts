import { describe, expect, it } from 'vitest'

import { addKyivCalendarDays } from './petition-policy'

describe('Petitions deadline policy', () => {
  it('retains Kyiv wall time across the spring DST boundary', () => {
    const before = new Date('2026-03-28T10:00:00.000Z')
    const after = addKyivCalendarDays(before, 1)

    expect(after.toISOString()).toBe('2026-03-29T09:00:00.000Z')
    expect(after.getTime() - before.getTime()).toBe(23 * 60 * 60 * 1_000)
  })

  it('retains Kyiv wall time across the autumn DST boundary', () => {
    const before = new Date('2026-10-24T09:00:00.000Z')
    const after = addKyivCalendarDays(before, 1)

    expect(after.toISOString()).toBe('2026-10-25T10:00:00.000Z')
    expect(after.getTime() - before.getTime()).toBe(25 * 60 * 60 * 1_000)
  })
})
