import type { ServicesContractClient } from '@dosvit/contracts/services'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type ServicesClientSource = {
  readonly services: ServicesContractClient
  readonly storedObjects: {
    readonly upload: (input: {
      readonly ownerFeature: 'services'
      readonly file: File
    }) => Promise<ReadyStoredObject>
  }
}

export type ServicesClientFacade = ServicesContractClient & {
  readonly uploadTemplate: (file: File) => Promise<ReadyStoredObject>
}

/**
 * Copies the callable Services surface out of oRPC's dynamic proxy. Vue can
 * inspect this plain object without accidentally turning serialization probes
 * into transport calls.
 */
export function createServicesClientFacade(
  source: ServicesClientSource,
): ServicesClientFacade {
  const rpc = source.services
  return createVueSafeClientFacade({
    catalog: rpc.catalog,
    section: rpc.section,
    get: rpc.get,
    media: {
      download: rpc.media.download,
    },
    admin: {
      settings: {
        get: rpc.admin.settings.get,
        update: rpc.admin.settings.update,
      },
      references: rpc.admin.references,
      sections: {
        list: rpc.admin.sections.list,
        get: rpc.admin.sections.get,
        create: rpc.admin.sections.create,
        update: rpc.admin.sections.update,
        publish: rpc.admin.sections.publish,
        unpublish: rpc.admin.sections.unpublish,
        archive: rpc.admin.sections.archive,
        restore: rpc.admin.sections.restore,
        remove: rpc.admin.sections.remove,
      },
      items: {
        list: rpc.admin.items.list,
        get: rpc.admin.items.get,
        create: rpc.admin.items.create,
        update: rpc.admin.items.update,
        publish: rpc.admin.items.publish,
        unpublish: rpc.admin.items.unpublish,
        archive: rpc.admin.items.archive,
        restore: rpc.admin.items.restore,
        remove: rpc.admin.items.remove,
      },
    },
    uploadTemplate: (file) =>
      source.storedObjects.upload({
        ownerFeature: 'services',
        file,
      }),
  })
}
