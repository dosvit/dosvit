import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  type BudgetSimulatorClientSource,
  createBudgetSimulatorClientFacade,
} from './budget-simulator-client'

export const useBudgetSimulatorClient = () =>
  createBudgetSimulatorClientFacade(
    useDosvitContractClient() as unknown as BudgetSimulatorClientSource,
  )
