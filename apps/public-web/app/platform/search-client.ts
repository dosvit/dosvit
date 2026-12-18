import type { DosvitContractClient } from '@dosvit/nuxt-orpc'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type PublicSearchClient = Pick<DosvitContractClient['search'], 'public'>

export function usePublicSearchClient(): PublicSearchClient {
  const search = useDosvitContractClient().search
  return createVueSafeClientFacade({
    public: search.public,
  })
}
