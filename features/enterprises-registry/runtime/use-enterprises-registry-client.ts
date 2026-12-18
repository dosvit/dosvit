import type { DocumentReference } from '@dosvit/contracts/documents'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import type { DosvitContractClient } from '@dosvit/nuxt-orpc'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

type EnterprisesRegistryClient = DosvitContractClient['enterprisesRegistry'] & {
  readonly uploadObject: (file: File) => Promise<ReadyStoredObject>
  readonly searchDocuments: (input: {
    readonly search?: string
    readonly limit?: number
  }) => Promise<DocumentReference[]>
}

export function useEnterprisesRegistryClient(): EnterprisesRegistryClient {
  const source = useDosvitContractClient()
  const rpc = source.enterprisesRegistry

  // oRPC uses a dynamic proxy. A plain facade prevents Vue serialization
  // probes (notably `toJSON`) from becoming accidental procedure calls.
  return createVueSafeClientFacade({
    list: rpc.list,
    get: rpc.get,
    facets: rpc.facets,
    references: rpc.references,
    admin: {
      list: rpc.admin.list,
      get: rpc.admin.get,
      create: rpc.admin.create,
      update: rpc.admin.update,
      setStatus: rpc.admin.setStatus,
      archive: rpc.admin.archive,
      statistics: rpc.admin.statistics,
    },
    dictionaries: {
      sectors: {
        list: rpc.dictionaries.sectors.list,
        create: rpc.dictionaries.sectors.create,
        update: rpc.dictionaries.sectors.update,
        setState: rpc.dictionaries.sectors.setState,
        reorder: rpc.dictionaries.sectors.reorder,
      },
      ownershipTypes: {
        list: rpc.dictionaries.ownershipTypes.list,
        create: rpc.dictionaries.ownershipTypes.create,
        update: rpc.dictionaries.ownershipTypes.update,
        setState: rpc.dictionaries.ownershipTypes.setState,
        reorder: rpc.dictionaries.ownershipTypes.reorder,
      },
    },
    uploadObject: (file) =>
      source.storedObjects.upload({
        ownerFeature: 'enterprises-registry',
        file,
      }),
    searchDocuments: (input) => source.documents.references.search(input),
  })
}
