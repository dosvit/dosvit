import type { DosvitContractClient } from '@dosvit/nuxt-orpc'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

type StaticPagesClient = DosvitContractClient['staticPages']
type StaticPagesClientSource = Pick<
  DosvitContractClient,
  'staticPages' | 'storedObjects'
>

export type StaticPagesClientFacade = StaticPagesClient & {
  readonly uploadFile: (
    file: File,
  ) => ReturnType<StaticPagesClientSource['storedObjects']['upload']>
}

/**
 * Feature browser code consumes only the shared contract. On the server the
 * host forwards the authenticated request; in the browser same-origin `/rpc`
 * keeps credentials inside the administration host.
 */
export function useStaticPagesClient(): StaticPagesClientFacade {
  const source = useDosvitContractClient()
  const rpc = source.staticPages

  // oRPC routers are dynamic proxies. Returning an explicit browser facade
  // prevents Vue/Nuxt serialization probes such as `toJSON` from becoming
  // accidental RPC procedure calls during client navigation.
  return createVueSafeClientFacade({
    list: rpc.list,
    menu: rpc.menu,
    get: rpc.get,
    resolveRedirect: rpc.resolveRedirect,
    listGroup: rpc.listGroup,
    media: {
      download: rpc.media.download,
      image: rpc.media.image,
    },
    admin: {
      list: rpc.admin.list,
      get: rpc.admin.get,
      create: rpc.admin.create,
      update: rpc.admin.update,
      setPublication: rpc.admin.setPublication,
      archive: rpc.admin.archive,
      remove: rpc.admin.remove,
    },
    groups: {
      list: rpc.groups.list,
      create: rpc.groups.create,
      update: rpc.groups.update,
      reorder: rpc.groups.reorder,
      remove: rpc.groups.remove,
    },
    uploadFile: (file) =>
      source.storedObjects.upload({
        ownerFeature: 'static-pages',
        file,
      }),
  })
}
