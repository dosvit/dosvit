import type { ParticipationBudgetContractClient } from '@dosvit/contracts/participation-budget'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type ParticipationBudgetClientSource = {
  readonly participationBudget: ParticipationBudgetContractClient
}

/** Copies procedures before Vue can inspect oRPC's dynamic proxy. */
export const createParticipationBudgetClientFacade = (
  source: ParticipationBudgetClientSource,
): ParticipationBudgetContractClient => {
  const rpc = source.participationBudget
  return createVueSafeClientFacade({
    public: { page: rpc.public.page },
    admin: {
      overview: rpc.admin.overview,
      updateSettings: rpc.admin.updateSettings,
    },
  })
}
