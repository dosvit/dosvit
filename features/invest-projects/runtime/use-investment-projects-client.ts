import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createInvestmentProjectsClientFacade,
  type InvestmentProjectsClientFacade,
  type InvestmentProjectsClientSource,
} from './investment-projects-client'

export type { InvestmentProjectsClientFacade } from './investment-projects-client'

export function useInvestmentProjectsClient(): InvestmentProjectsClientFacade {
  return createInvestmentProjectsClientFacade(
    useDosvitContractClient() as unknown as InvestmentProjectsClientSource,
  )
}
