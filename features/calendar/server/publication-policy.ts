import type { CalendarAdminEvent } from '@dosvit/contracts/calendar'

type CalendarPublicationState = Pick<CalendarAdminEvent, 'state'>

/** Calendar publication is independent of whether the event is past or future. */
export const isCalendarEventPublic = (
  event: CalendarPublicationState,
): boolean => event.state === 'published'

export const isCalendarSearchCandidate = isCalendarEventPublic
