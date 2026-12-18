import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createMunicipalityProfileClientFacade,
  type MunicipalityProfileClient,
} from './municipality-profile-client'

/** Copies the complete feature contract before Vue probes the oRPC proxy. */
export function useMunicipalityProfileClient(): MunicipalityProfileClient {
  return createMunicipalityProfileClientFacade(
    useDosvitContractClient().municipalityProfile,
  )
}
