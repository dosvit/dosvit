import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createOpenBudgetClientFacade,
  type OpenBudgetClientSource,
} from './open-budget-client'

export function useOpenBudgetClient() {
  return createOpenBudgetClientFacade(
    useDosvitContractClient() as unknown as OpenBudgetClientSource,
  )
}
