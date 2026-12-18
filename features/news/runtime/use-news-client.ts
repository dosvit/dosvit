import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import {
  type DosvitContractClient,
  useDosvitContractClient,
} from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

type NewsClient = DosvitContractClient['news'] & {
  readonly uploadObject: (file: File) => Promise<ReadyStoredObject>
}

/**
 * Keep Vue/Nuxt serialization probes away from oRPC's dynamic proxy.
 */
export function useNewsClient(): NewsClient {
  const source = useDosvitContractClient()
  const rpc = source.news
  return createVueSafeClientFacade({
    list: rpc.list,
    get: rpc.get,
    related: rpc.related,
    references: rpc.references,
    admin: {
      references: rpc.admin.references,
      list: rpc.admin.list,
      get: rpc.admin.get,
      create: rpc.admin.create,
      update: rpc.admin.update,
      publish: rpc.admin.publish,
      unpublish: rpc.admin.unpublish,
      archive: rpc.admin.archive,
      restore: rpc.admin.restore,
      remove: rpc.admin.remove,
      categories: {
        list: rpc.admin.categories.list,
        create: rpc.admin.categories.create,
        update: rpc.admin.categories.update,
        setActive: rpc.admin.categories.setActive,
        remove: rpc.admin.categories.remove,
      },
      tags: {
        list: rpc.admin.tags.list,
        create: rpc.admin.tags.create,
        update: rpc.admin.tags.update,
        merge: rpc.admin.tags.merge,
        remove: rpc.admin.tags.remove,
      },
    },
    uploadObject: (file) =>
      source.storedObjects.upload({ ownerFeature: 'news', file }),
  })
}
