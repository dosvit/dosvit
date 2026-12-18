import type { AppealsContractClient } from '@dosvit/contracts/appeals'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type AppealsClientSource = {
  readonly appeals: AppealsContractClient
  readonly storedObjects: {
    readonly upload: (input: {
      readonly ownerFeature: 'appeals'
      readonly file: File
    }) => Promise<ReadyStoredObject>
  }
}

export type AppealsClientFacade = AppealsContractClient & {
  readonly uploadObject: (file: File) => Promise<ReadyStoredObject>
}

/**
 * Copies procedures from oRPC's dynamic proxy before Vue can inspect it.
 * Only the shared contract crosses this browser boundary.
 */
export const createAppealsClientFacade = (
  source: AppealsClientSource,
): AppealsClientFacade => {
  const rpc = source.appeals
  return createVueSafeClientFacade({
    public: {
      overview: rpc.public.overview,
      topics: rpc.public.topics,
      list: rpc.public.list,
      get: rpc.public.get,
      rules: rpc.public.rules,
      terms: rpc.public.terms,
      download: rpc.public.download,
    },
    member: {
      listMine: rpc.member.listMine,
      getMine: rpc.member.getMine,
      createMine: rpc.member.createMine,
      downloadMine: rpc.member.downloadMine,
    },
    admin: {
      references: rpc.admin.references,
      list: rpc.admin.list,
      get: rpc.admin.get,
      createForMember: rpc.admin.createForMember,
      updateContent: rpc.admin.updateContent,
      transition: rpc.admin.transition,
      download: rpc.admin.download,
      topics: {
        list: rpc.admin.topics.list,
        create: rpc.admin.topics.create,
        update: rpc.admin.topics.update,
        deactivate: rpc.admin.topics.deactivate,
        reactivate: rpc.admin.topics.reactivate,
      },
      statuses: {
        list: rpc.admin.statuses.list,
        create: rpc.admin.statuses.create,
        update: rpc.admin.statuses.update,
        deactivate: rpc.admin.statuses.deactivate,
        reactivate: rpc.admin.statuses.reactivate,
      },
      workflow: { replace: rpc.admin.workflow.replace },
      settings: {
        get: rpc.admin.settings.get,
        update: rpc.admin.settings.update,
      },
      statistics: rpc.admin.statistics,
      export: rpc.admin.export,
      notifications: {
        list: rpc.admin.notifications.list,
        retry: rpc.admin.notifications.retry,
      },
    },
    uploadObject: (file) =>
      source.storedObjects.upload({ ownerFeature: 'appeals', file }),
  })
}
