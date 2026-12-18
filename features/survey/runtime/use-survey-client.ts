import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createSurveyClientFacade,
  type SurveyClientFacade,
  type SurveyClientSource,
} from './survey-client'

export type { SurveyClientFacade } from './survey-client'

export const useSurveyClient = (): SurveyClientFacade => {
  const source = useDosvitContractClient() as unknown as SurveyClientSource
  return createSurveyClientFacade(source)
}
