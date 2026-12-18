import type { CalendarEventState } from '@dosvit/contracts/calendar'
import { describe, expect, it } from 'vitest'

import {
  calendarIsoToLocalDateTime,
  calendarLocalDateTimeToIso,
  calendarStateLabel,
  createCalendarViewRange,
  eventDayKeys,
  shiftCalendarAnchor,
} from './calendar-view'

describe('Calendar UI view logic', () => {
  it('creates Kyiv week, month, and year half-open ranges', () => {
    expect(
      createCalendarViewRange('2026-07-29', 'week', 'Europe/Kyiv'),
    ).toMatchObject({
      from: '2026-07-26T21:00:00.000Z',
      to: '2026-08-02T21:00:00.000Z',
    })
    const month = createCalendarViewRange('2026-03-15', 'month', 'Europe/Kyiv')
    expect(month.from).toBe('2026-02-28T22:00:00.000Z')
    expect(month.to).toBe('2026-03-31T21:00:00.000Z')
    expect(month.dayKeys).toHaveLength(31)
    expect(
      createCalendarViewRange('2026-07-29', 'year', 'Europe/Kyiv').dayKeys,
    ).toHaveLength(365)
  })

  it('shifts anchors by the selected calendar period', () => {
    expect(shiftCalendarAnchor('2026-07-29', 'week', 1)).toBe('2026-08-05')
    expect(shiftCalendarAnchor('2026-01-31', 'month', -1)).toBe('2025-12-01')
    expect(shiftCalendarAnchor('2026-07-29', 'year', 1)).toBe('2027-07-01')
  })

  it('expands multi-day Events inclusively in municipality time', () => {
    expect(
      eventDayKeys(
        {
          startAt: '2026-07-31T21:30:00.000Z',
          endAt: '2026-08-02T20:30:00.000Z',
        },
        'Europe/Kyiv',
      ),
    ).toEqual(['2026-08-01', '2026-08-02'])
  })

  it('round-trips editor values in municipality time across DST', () => {
    expect(calendarLocalDateTimeToIso('2026-01-15T09:30', 'Europe/Kyiv')).toBe(
      '2026-01-15T07:30:00.000Z',
    )
    expect(calendarLocalDateTimeToIso('2026-07-15T09:30', 'Europe/Kyiv')).toBe(
      '2026-07-15T06:30:00.000Z',
    )
    expect(
      calendarIsoToLocalDateTime('2026-07-15T06:30:00.000Z', 'Europe/Kyiv'),
    ).toBe('2026-07-15T09:30')
  })

  it('uses stable Ukrainian lifecycle labels', () => {
    const states: CalendarEventState[] = ['draft', 'published', 'archived']
    expect(states.map(calendarStateLabel)).toEqual([
      'Чернетка',
      'Опубліковано',
      'Архів',
    ])
  })
})
