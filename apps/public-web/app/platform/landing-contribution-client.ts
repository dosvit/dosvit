import type { DosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type LandingContributionClientSource = {
  readonly survey: {
    readonly public: Pick<DosvitContractClient['survey']['public'], 'overview'>
  }
  readonly participationBudget: {
    readonly public: Pick<
      DosvitContractClient['participationBudget']['public'],
      'page'
    >
  }
}

/** Materializes only the two public procedures owned by host-local widgets. */
export const createLandingContributionClientFacade = (
  source: LandingContributionClientSource,
) =>
  createVueSafeClientFacade({
    surveyOverview: source.survey.public.overview,
    participationBudgetPage: source.participationBudget.public.page,
  })
