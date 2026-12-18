import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  type AppealsClientSource,
  createAppealsClientFacade,
} from './appeals-client'

export function useAppealsClient() {
  return createAppealsClientFacade(
    useDosvitContractClient() as unknown as AppealsClientSource,
  )
}
