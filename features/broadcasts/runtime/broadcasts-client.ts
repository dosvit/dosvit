import type { BroadcastsContractClient } from '@dosvit/contracts/broadcasts'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type BroadcastsClientSource = {
  readonly broadcasts: BroadcastsContractClient
  readonly storedObjects: {
    readonly upload: (input: {
      readonly ownerFeature: 'broadcasts'
      readonly file: File
    }) => Promise<ReadyStoredObject>
  }
}

export type BroadcastsClientFacade = BroadcastsContractClient & {
  readonly uploadObject: (file: File) => Promise<ReadyStoredObject>
}

/** Materializes the oRPC proxy and pins every cover upload to Broadcasts. */
export const createBroadcastsClientFacade = (
  source: BroadcastsClientSource,
): BroadcastsClientFacade => {
  const rpc = source.broadcasts
  return createVueSafeClientFacade({
    list: rpc.list,
    get: rpc.get,
    facets: rpc.facets,
    about: rpc.about,
    admin: {
      list: rpc.admin.list,
      get: rpc.admin.get,
      references: rpc.admin.references,
      create: rpc.admin.create,
      update: rpc.admin.update,
      publish: rpc.admin.publish,
      unpublish: rpc.admin.unpublish,
      archive: rpc.admin.archive,
      restore: rpc.admin.restore,
      remove: rpc.admin.remove,
      updateAbout: rpc.admin.updateAbout,
    },
    uploadObject: (file) =>
      source.storedObjects.upload({ ownerFeature: 'broadcasts', file }),
  })
}
