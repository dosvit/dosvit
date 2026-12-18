import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createPublicDiscussionsClientFacade,
  type PublicDiscussionsClientSource,
} from './public-discussions-client'

export function usePublicDiscussionsClient() {
  return createPublicDiscussionsClientFacade(
    useDosvitContractClient() as unknown as PublicDiscussionsClientSource,
  )
}
