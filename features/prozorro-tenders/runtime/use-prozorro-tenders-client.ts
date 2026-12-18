import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createProzorroTendersClientFacade,
  type ProzorroTendersClientSource,
} from './prozorro-tenders-client'

export function useProzorroTendersClient() {
  return createProzorroTendersClientFacade(
    useDosvitContractClient() as unknown as ProzorroTendersClientSource,
  )
}
