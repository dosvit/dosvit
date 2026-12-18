import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import { createLandingContributionClientFacade } from './landing-contribution-client'

export const useLandingContributionClient = () =>
  createLandingContributionClientFacade(useDosvitContractClient())
