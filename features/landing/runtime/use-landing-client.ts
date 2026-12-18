import type { LandingContractClient } from '@dosvit/contracts/landing'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

type RootWithLanding = {
  readonly landing: LandingContractClient
  readonly storedObjects: {
    readonly upload: (input: {
      readonly ownerFeature: 'landing'
      readonly file: File
    }) => Promise<ReadyStoredObject>
  }
}

export type LandingClient = LandingContractClient & {
  readonly uploadImage: (file: File) => Promise<ReadyStoredObject>
}

/**
 * Exposes a plain facade so Vue never probes oRPC's dynamic router proxy. The
 * host remains responsible for composing Landing into the root contract.
 */
export function useLandingClient(): LandingClient {
  const root = useDosvitContractClient() as unknown as RootWithLanding
  const rpc = root.landing
  return createVueSafeClientFacade({
    page: rpc.page,
    admin: {
      getEditor: rpc.admin.getEditor,
      updateAppearance: rpc.admin.updateAppearance,
      gallery: {
        replace: rpc.admin.gallery.replace,
      },
      informers: {
        create: rpc.admin.informers.create,
        update: rpc.admin.informers.update,
        remove: rpc.admin.informers.remove,
        reorder: rpc.admin.informers.reorder,
      },
      shortcuts: {
        replace: rpc.admin.shortcuts.replace,
      },
      sections: {
        replace: rpc.admin.sections.replace,
      },
      partners: {
        create: rpc.admin.partners.create,
        update: rpc.admin.partners.update,
        setActive: rpc.admin.partners.setActive,
        remove: rpc.admin.partners.remove,
        reorder: rpc.admin.partners.reorder,
      },
      usefulLinks: {
        create: rpc.admin.usefulLinks.create,
        update: rpc.admin.usefulLinks.update,
        setActive: rpc.admin.usefulLinks.setActive,
        remove: rpc.admin.usefulLinks.remove,
        reorder: rpc.admin.usefulLinks.reorder,
      },
    },
    uploadImage: (file) =>
      root.storedObjects.upload({ ownerFeature: 'landing', file }),
  })
}
