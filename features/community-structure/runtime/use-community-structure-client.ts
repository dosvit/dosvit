import type { DocumentReference } from '@dosvit/contracts/documents'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import type { DosvitContractClient } from '@dosvit/nuxt-orpc'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

type CommunityStructureClient = DosvitContractClient['communityStructure'] & {
  readonly uploadObject: (file: File) => Promise<ReadyStoredObject>
  readonly searchDocuments: (input: {
    readonly search?: string
    readonly limit?: number
  }) => Promise<DocumentReference[]>
}

export function useCommunityStructureClient(): CommunityStructureClient {
  const source = useDosvitContractClient()
  const rpc = source.communityStructure

  // The router is a dynamic proxy. The explicit facade prevents Vue/Nuxt
  // serialization probes from turning properties such as `toJSON` into calls.
  return createVueSafeClientFacade({
    tree: rpc.tree,
    get: rpc.get,
    admin: {
      list: rpc.admin.list,
      get: rpc.admin.get,
      create: rpc.admin.create,
      update: rpc.admin.update,
      dictionaries: {
        list: rpc.admin.dictionaries.list,
        create: rpc.admin.dictionaries.create,
        update: rpc.admin.dictionaries.update,
        remove: rpc.admin.dictionaries.remove,
      },
    },
    references: rpc.references,
    uploadObject: (file) =>
      source.storedObjects.upload({
        ownerFeature: 'community-structure',
        file,
      }),
    searchDocuments: (input) => source.documents.references.search(input),
  })
}
