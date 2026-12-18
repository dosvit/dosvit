import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createParticipationBudgetClientFacade,
  type ParticipationBudgetClientSource,
} from './participation-budget-client'

export const useParticipationBudgetClient = () =>
  createParticipationBudgetClientFacade(
    useDosvitContractClient() as unknown as ParticipationBudgetClientSource,
  )
