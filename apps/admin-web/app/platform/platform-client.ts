import type { DosvitContractClient } from '@dosvit/nuxt-orpc'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export class MunicipalityNotFoundResponseError extends Error {
  constructor() {
    super('No municipality is assigned to the request hostname.')
    this.name = 'MunicipalityNotFoundResponseError'
  }
}

type PlatformClient = DosvitContractClient['platform']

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
    geography: rpc.geography,
    legacyRedirect: rpc.legacyRedirect,
    features: {
      configureNavigation: rpc.features.configureNavigation,
      list: rpc.features.list,
      setEnabled: rpc.features.setEnabled,
    },
    administration: {
      list: rpc.administration.list,
      get: rpc.administration.get,
      referenceData: rpc.administration.referenceData,
      create: rpc.administration.create,
      registerDatabase: rpc.administration.registerDatabase,
      update: rpc.administration.update,
      updateDomains: rpc.administration.updateDomains,
      updateBranding: rpc.administration.updateBranding,
      updateGeography: rpc.administration.updateGeography,
      upsertTerritorialUnit: rpc.administration.upsertTerritorialUnit,
      removeTerritorialUnit: rpc.administration.removeTerritorialUnit,
    },
  })
}
