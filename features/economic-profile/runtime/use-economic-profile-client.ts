import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createEconomicProfileClientFacade,
  type EconomicProfileClientFacade,
  type EconomicProfileClientSource,
} from './economic-profile-client'

export type { EconomicProfileContractClient } from '@dosvit/contracts/economic-profile'

/**
 * Root API composition is owned by the host. The narrow cast stays isolated
 * here until that host adds Economic Profile to its shared root contract.
 */
export function useEconomicProfileClient(): EconomicProfileClientFacade {
  const source =
    useDosvitContractClient() as unknown as EconomicProfileClientSource
  return createEconomicProfileClientFacade(source)
}
