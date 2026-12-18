import type { BudgetSimulatorContractClient } from '@dosvit/contracts/budget-simulator'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type BudgetSimulatorClientSource = {
  readonly budgetSimulator: BudgetSimulatorContractClient
}

/** Copies procedures before Vue can inspect oRPC's dynamic proxy. */
export const createBudgetSimulatorClientFacade = (
  source: BudgetSimulatorClientSource,
): BudgetSimulatorContractClient => {
  const rpc = source.budgetSimulator
  return createVueSafeClientFacade({
    public: { page: rpc.public.page },
    admin: {
      overview: rpc.admin.overview,
      updateSettings: rpc.admin.updateSettings,
    },
  })
}
