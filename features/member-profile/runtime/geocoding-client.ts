import type { GeocodingContractClient } from '@dosvit/contracts/geocoding'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

/** Keeps oRPC's dynamic proxy out of Vue's reactive graph. */
export const useMemberAddressGeocodingClient = (): GeocodingContractClient => {
  const rpc = useDosvitContractClient().geocoding
  return createVueSafeClientFacade({
    search: rpc.search,
    reverse: rpc.reverse,
  })
}
