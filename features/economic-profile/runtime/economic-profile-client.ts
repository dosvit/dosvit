import type { EconomicProfileContractClient } from '@dosvit/contracts/economic-profile'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type EconomicProfileClientSource = {
  readonly economicProfile: EconomicProfileContractClient
  readonly storedObjects: {
    readonly upload: (input: {
      readonly ownerFeature: 'economic-profile'
      readonly file: File
    }) => Promise<ReadyStoredObject>
  }
}

export type EconomicProfileClientFacade = EconomicProfileContractClient & {
  readonly uploadObject: (file: File) => Promise<ReadyStoredObject>
}

/**
 * Copies the callable feature surface out of oRPC's dynamic proxy. Vue can
 * inspect this plain object without accidentally probing transport properties.
 */
export function createEconomicProfileClientFacade(
  source: EconomicProfileClientSource,
): EconomicProfileClientFacade {
  const rpc = source.economicProfile
  return createVueSafeClientFacade({
    getCategory: rpc.getCategory,
    admin: {
      listSections: rpc.admin.listSections,
      getSection: rpc.admin.getSection,
      saveSection: rpc.admin.saveSection,
      setSectionVisibility: rpc.admin.setSectionVisibility,
      assets: {
        attach: rpc.admin.assets.attach,
        remove: rpc.admin.assets.remove,
        reorder: rpc.admin.assets.reorder,
        updateMetadata: rpc.admin.assets.updateMetadata,
      },
    },
    uploadObject: (file) =>
      source.storedObjects.upload({ ownerFeature: 'economic-profile', file }),
  })
}
