import type { LinksContractClient } from '@dosvit/contracts/links'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

type RootWithLinks = {
  readonly links: LinksContractClient
}

/**
 * Exposes a plain facade so Vue never probes oRPC's dynamic router proxy.
 * The cast is local until the host composes Links into the root contract.
 */
export function useLinksClient(): LinksContractClient {
  const rpc = (useDosvitContractClient() as unknown as RootWithLinks).links
  return createVueSafeClientFacade({
    list: rpc.list,
    admin: {
      list: rpc.admin.list,
      create: rpc.admin.create,
      update: rpc.admin.update,
      setActive: rpc.admin.setActive,
      remove: rpc.admin.remove,
    },
  })
}
