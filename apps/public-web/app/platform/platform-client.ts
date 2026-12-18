import type { DosvitContractClient } from '@dosvit/nuxt-orpc'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export class MunicipalityNotFoundResponseError extends Error {
  constructor() {
    super('No municipality is assigned to the request hostname.')
    this.name = 'MunicipalityNotFoundResponseError'
  }
}

type PlatformClient = Pick<
  DosvitContractClient['platform'],
  'bootstrap' | 'legacyRedirect'
>

export function usePlatformClient(): PlatformClient {
  const rpc = useDosvitContractClient({
    fetch: async (request, init) => {
      const response = await globalThis.fetch(request, init)

      if (response.status === 404) {
        throw new MunicipalityNotFoundResponseError()
      }

      return response
    },
  }).platform
  return createVueSafeClientFacade({
    bootstrap: rpc.bootstrap,
    legacyRedirect: rpc.legacyRedirect,
  })
}
