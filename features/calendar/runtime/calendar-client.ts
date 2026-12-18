import type { CalendarContractClient } from '@dosvit/contracts/calendar'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type CalendarClientSource = {
  readonly calendar: CalendarContractClient
  readonly storedObjects: {
    readonly upload: (input: {
      readonly ownerFeature: 'calendar'
      readonly file: File
    }) => Promise<ReadyStoredObject>
  }
}

export type CalendarClientFacade = CalendarContractClient & {
  readonly uploadObject: (file: File) => Promise<ReadyStoredObject>
}

/**
 * Copies the callable Calendar surface out of oRPC's dynamic proxy. Vue can
 * safely inspect this plain object without triggering transport calls.
 */
export const createCalendarClientFacade = (
  source: CalendarClientSource,
): CalendarClientFacade => {
  const rpc = source.calendar
  return createVueSafeClientFacade({
    list: rpc.list,
    get: rpc.get,
    facets: rpc.facets,
    upcoming: rpc.upcoming,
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
      types: {
        list: rpc.admin.types.list,
        create: rpc.admin.types.create,
        update: rpc.admin.types.update,
        setActive: rpc.admin.types.setActive,
        remove: rpc.admin.types.remove,
      },
      tags: {
        list: rpc.admin.tags.list,
        create: rpc.admin.tags.create,
        update: rpc.admin.tags.update,
        setActive: rpc.admin.tags.setActive,
        remove: rpc.admin.tags.remove,
      },
    },
    uploadObject: (file) =>
      source.storedObjects.upload({ ownerFeature: 'calendar', file }),
  })
}
