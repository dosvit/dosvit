import type { ProzorroTendersContractClient } from '@dosvit/contracts/prozorro-tenders'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type ProzorroTendersClientSource = {
  readonly prozorroTenders: ProzorroTendersContractClient
}

/** Copies procedures before Vue can inspect oRPC's dynamic proxy. */
export const createProzorroTendersClientFacade = (
  source: ProzorroTendersClientSource,
): ProzorroTendersContractClient => {
  const rpc = source.prozorroTenders
  return createVueSafeClientFacade({
    public: {
      list: rpc.public.list,
      facets: rpc.public.facets,
      statistics: rpc.public.statistics,
    },
    admin: {
      overview: rpc.admin.overview,
      updateSettings: rpc.admin.updateSettings,
    },
  })
}
