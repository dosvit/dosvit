import { parseDate } from '@internationalized/date'
import type { DateRange } from 'reka-ui'

export type { DateRange }

/**
 * Builds a calendar range from plain ISO `YYYY-MM-DD` strings.
 *
 * Calendar values are constructed here rather than by callers so that every
 * consumer shares this package's single copy of `@internationalized/date`.
 * A host that instantiates `CalendarDate` from its own resolution of the
 * library gets a structurally identical but nominally different type, and
 * `RangeCalendar` then rejects the value.
 *
 * An empty string means an open bound.
 */
export const isoDateRange = (from: string, to: string): DateRange => ({
  start: from ? parseDate(from) : undefined,
  end: to ? parseDate(to) : undefined,
})
