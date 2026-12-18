import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  type CalendarClientFacade,
  type CalendarClientSource,
  createCalendarClientFacade,
} from './calendar-client'

export type { CalendarContractClient } from '@dosvit/contracts/calendar'

/**
 * Root API composition is intentionally outside the feature package. The
 * isolated cast disappears when the host adds Calendar to its shared root;
 * callers still receive the same explicit, plain facade.
 */
export function useCalendarClient(): CalendarClientFacade {
  const source = useDosvitContractClient() as unknown as CalendarClientSource
  return createCalendarClientFacade(source)
}
