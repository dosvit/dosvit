import type {
  CalendarEventCard,
  CalendarEventState,
} from '@dosvit/contracts/calendar'

export type CalendarViewMode = 'week' | 'month' | 'year'

export type CalendarViewRange = {
  readonly from: string
  readonly to: string
  readonly dayKeys: readonly string[]
}

const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/u
const dateTimePattern = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/u

const parseDateKey = (
  dateKey: string,
): { readonly year: number; readonly month: number; readonly day: number } => {
  const match = dateKey.match(datePattern)
  if (!match) {
    throw new TypeError(`Invalid calendar date ${dateKey}.`)
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new TypeError(`Invalid calendar date ${dateKey}.`)
  }
  return { year, month, day }
}

const dateKeyFromUtc = (date: Date): string =>
  [
    String(date.getUTCFullYear()).padStart(4, '0'),
    String(date.getUTCMonth() + 1).padStart(2, '0'),
    String(date.getUTCDate()).padStart(2, '0'),
  ].join('-')

const addCalendarDays = (dateKey: string, days: number): string => {
  const value = parseDateKey(dateKey)
  return dateKeyFromUtc(
    new Date(Date.UTC(value.year, value.month - 1, value.day + days)),
  )
}

const localParts = (
  instant: Date,
  timezone: string,
): {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly hour: number
  readonly minute: number
  readonly second: number
} => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant)
  const part = (type: Intl.DateTimeFormatPartTypes): number => {
    const value = parts.find((candidate) => candidate.type === type)?.value
    if (!value) {
      throw new RangeError(`Timezone ${timezone} did not produce ${type}.`)
    }
    return Number(value)
  }
  return {
    year: part('year'),
    month: part('month'),
    day: part('day'),
    hour: part('hour'),
    minute: part('minute'),
    second: part('second'),
  }
}

const localMidnightIso = (dateKey: string, timezone: string): string => {
  const target = parseDateKey(dateKey)
  const targetUtc = Date.UTC(target.year, target.month - 1, target.day)
  let instant = new Date(targetUtc)

  for (let iteration = 0; iteration < 3; iteration += 1) {
    const displayed = localParts(instant, timezone)
    const displayedUtc = Date.UTC(
      displayed.year,
      displayed.month - 1,
      displayed.day,
      displayed.hour,
      displayed.minute,
      displayed.second,
    )
    const correction = targetUtc - displayedUtc
    if (correction === 0) {
      return instant.toISOString()
    }
    instant = new Date(instant.getTime() + correction)
  }

  const displayed = localParts(instant, timezone)
  if (
    displayed.year !== target.year ||
    displayed.month !== target.month ||
    displayed.day !== target.day ||
    displayed.hour !== 0 ||
    displayed.minute !== 0
  ) {
    throw new RangeError(
      `Local midnight ${dateKey} does not exist in ${timezone}.`,
    )
  }
  return instant.toISOString()
}

export const calendarLocalDateTimeToIso = (
  value: string,
  timezone: string,
): string => {
  const match = value.match(dateTimePattern)
  if (!match) {
    throw new TypeError(`Invalid local calendar date-time ${value}.`)
  }
  const target = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
  }
  const validationDate = new Date(
    Date.UTC(
      target.year,
      target.month - 1,
      target.day,
      target.hour,
      target.minute,
    ),
  )
  if (
    validationDate.getUTCFullYear() !== target.year ||
    validationDate.getUTCMonth() !== target.month - 1 ||
    validationDate.getUTCDate() !== target.day ||
    validationDate.getUTCHours() !== target.hour ||
    validationDate.getUTCMinutes() !== target.minute
  ) {
    throw new TypeError(`Invalid local calendar date-time ${value}.`)
  }

  const targetUtc = validationDate.getTime()
  let instant = new Date(targetUtc)
  for (let iteration = 0; iteration < 3; iteration += 1) {
    const displayed = localParts(instant, timezone)
    const displayedUtc = Date.UTC(
      displayed.year,
      displayed.month - 1,
      displayed.day,
      displayed.hour,
      displayed.minute,
      displayed.second,
    )
    const correction = targetUtc - displayedUtc
    if (correction === 0) {
      return instant.toISOString()
    }
    instant = new Date(instant.getTime() + correction)
  }

  const displayed = localParts(instant, timezone)
  if (
    displayed.year !== target.year ||
    displayed.month !== target.month ||
    displayed.day !== target.day ||
    displayed.hour !== target.hour ||
    displayed.minute !== target.minute
  ) {
    throw new RangeError(
      `Local calendar date-time ${value} does not exist in ${timezone}.`,
    )
  }
  return instant.toISOString()
}

export const calendarIsoToLocalDateTime = (
  value: string,
  timezone: string,
): string => {
  const instant = new Date(value)
  if (Number.isNaN(instant.getTime())) {
    throw new TypeError(`Invalid calendar instant ${value}.`)
  }
  const displayed = localParts(instant, timezone)
  return [
    String(displayed.year).padStart(4, '0'),
    '-',
    String(displayed.month).padStart(2, '0'),
    '-',
    String(displayed.day).padStart(2, '0'),
    'T',
    String(displayed.hour).padStart(2, '0'),
    ':',
    String(displayed.minute).padStart(2, '0'),
  ].join('')
}

const startDateFor = (anchor: string, mode: CalendarViewMode): string => {
  const date = parseDateKey(anchor)
  if (mode === 'year') {
    return `${String(date.year).padStart(4, '0')}-01-01`
  }
  if (mode === 'month') {
    return `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-01`
  }
  const weekday = new Date(
    Date.UTC(date.year, date.month - 1, date.day),
  ).getUTCDay()
  return addCalendarDays(anchor, -(weekday === 0 ? 6 : weekday - 1))
}

const endDateFor = (start: string, mode: CalendarViewMode): string => {
  const date = parseDateKey(start)
  if (mode === 'week') {
    return addCalendarDays(start, 7)
  }
  if (mode === 'month') {
    return dateKeyFromUtc(new Date(Date.UTC(date.year, date.month, 1)))
  }
  return `${String(date.year + 1).padStart(4, '0')}-01-01`
}

export const createCalendarViewRange = (
  anchorDate: string,
  mode: CalendarViewMode,
  timezone: string,
): CalendarViewRange => {
  const start = startDateFor(anchorDate, mode)
  const end = endDateFor(start, mode)
  const dayKeys: string[] = []
  for (let day = start; day !== end; day = addCalendarDays(day, 1)) {
    dayKeys.push(day)
  }
  return {
    from: localMidnightIso(start, timezone),
    to: localMidnightIso(end, timezone),
    dayKeys,
  }
}

export const shiftCalendarAnchor = (
  anchorDate: string,
  mode: CalendarViewMode,
  direction: -1 | 1,
): string => {
  const date = parseDateKey(anchorDate)
  if (mode === 'week') {
    return addCalendarDays(anchorDate, direction * 7)
  }
  const monthOffset = mode === 'month' ? direction : direction * 12
  const shifted = new Date(Date.UTC(date.year, date.month - 1 + monthOffset, 1))
  return dateKeyFromUtc(shifted)
}

export const eventDayKeys = (
  event: Pick<CalendarEventCard, 'startAt' | 'endAt'>,
  timezone: string,
): readonly string[] => {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const toDateKey = (instant: string): string => {
    const parts = formatter.formatToParts(new Date(instant))
    const value = (type: Intl.DateTimeFormatPartTypes): string => {
      const part = parts.find((candidate) => candidate.type === type)?.value
      if (!part) {
        throw new RangeError(`Missing ${type} for ${instant}.`)
      }
      return part
    }
    return `${value('year')}-${value('month')}-${value('day')}`
  }
  const start = toDateKey(event.startAt)
  const end = toDateKey(event.endAt)
  const days: string[] = []
  for (let day = start; ; day = addCalendarDays(day, 1)) {
    days.push(day)
    if (day === end) {
      return days
    }
  }
}

export const calendarStateLabel = (state: CalendarEventState): string => {
  if (state === 'published') {
    return 'Опубліковано'
  }
  return state === 'archived' ? 'Архів' : 'Чернетка'
}
