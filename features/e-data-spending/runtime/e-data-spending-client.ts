import type { EDataSpendingContractClient } from '@dosvit/contracts/e-data-spending'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type EDataSpendingClientSource = {
  readonly eDataSpending: EDataSpendingContractClient
}

/** Copies procedures before Vue can inspect oRPC's dynamic proxy. */
export const createEDataSpendingClientFacade = (
  source: EDataSpendingClientSource,
): EDataSpendingContractClient => {
  const rpc = source.eDataSpending
  return createVueSafeClientFacade({
    public: {
      listTransactions: rpc.public.listTransactions,
      transactionFacets: rpc.public.transactionFacets,
      listContracts: rpc.public.listContracts,
      contractFacets: rpc.public.contractFacets,
      about: rpc.public.about,
    },
    admin: {
      overview: rpc.admin.overview,
      getAbout: rpc.admin.getAbout,
      updateAbout: rpc.admin.updateAbout,
      requestSync: rpc.admin.requestSync,
    },
  })
}
