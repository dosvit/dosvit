import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createEDataSpendingClientFacade,
  type EDataSpendingClientSource,
} from './e-data-spending-client'

export function useEDataSpendingClient() {
  return createEDataSpendingClientFacade(
    useDosvitContractClient() as unknown as EDataSpendingClientSource,
  )
}
