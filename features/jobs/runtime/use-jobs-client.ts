import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createJobsClientFacade,
  type JobsClientFacade,
  type JobsClientSource,
} from './jobs-client'

export type { JobsClientFacade } from './jobs-client'

export const useJobsClient = (): JobsClientFacade => {
  const source = useDosvitContractClient() as unknown as JobsClientSource
  return createJobsClientFacade(source)
}
