import type { PublicDiscussionsContractClient } from '@dosvit/contracts/public-discussions'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type PublicDiscussionsClientSource = {
  readonly publicDiscussions: PublicDiscussionsContractClient
  readonly storedObjects: {
    readonly upload: (input: {
      readonly ownerFeature: 'public-discussions'
      readonly file: File
    }) => Promise<ReadyStoredObject>
  }
}

export type PublicDiscussionsClientFacade = PublicDiscussionsContractClient & {
  readonly uploadObject: (file: File) => Promise<ReadyStoredObject>
}

/**
 * Copies callable procedures from oRPC's dynamic proxy into a Vue-safe object.
 * Vue may inspect reactive values; keeping the proxy out of component state
 * prevents those inspections from becoming accidental network calls.
 */
export const createPublicDiscussionsClientFacade = (
  source: PublicDiscussionsClientSource,
): PublicDiscussionsClientFacade => {
  const rpc = source.publicDiscussions
  return createVueSafeClientFacade({
    overview: rpc.overview,
    acts: { list: rpc.acts.list, get: rpc.acts.get },
    consultations: {
      list: rpc.consultations.list,
      get: rpc.consultations.get,
    },
    comments: {
      list: rpc.comments.list,
      create: rpc.comments.create,
      react: rpc.comments.react,
      removeReaction: rpc.comments.removeReaction,
    },
    admin: {
      references: rpc.admin.references,
      settings: {
        get: rpc.admin.settings.get,
        update: rpc.admin.settings.update,
      },
      acts: {
        list: rpc.admin.acts.list,
        get: rpc.admin.acts.get,
        create: rpc.admin.acts.create,
        update: rpc.admin.acts.update,
        schedule: rpc.admin.acts.schedule,
        close: rpc.admin.acts.close,
        visibility: rpc.admin.acts.visibility,
        archive: rpc.admin.acts.archive,
      },
      consultations: {
        list: rpc.admin.consultations.list,
        get: rpc.admin.consultations.get,
        create: rpc.admin.consultations.create,
        update: rpc.admin.consultations.update,
        archive: rpc.admin.consultations.archive,
      },
      comments: { list: rpc.admin.comments.list },
      moderation: rpc.admin.moderation,
      categories: {
        list: rpc.admin.categories.list,
        create: rpc.admin.categories.create,
        update: rpc.admin.categories.update,
        deactivate: rpc.admin.categories.deactivate,
        reactivate: rpc.admin.categories.reactivate,
      },
      types: {
        list: rpc.admin.types.list,
        create: rpc.admin.types.create,
        update: rpc.admin.types.update,
        deactivate: rpc.admin.types.deactivate,
        reactivate: rpc.admin.types.reactivate,
      },
      tags: {
        list: rpc.admin.tags.list,
        create: rpc.admin.tags.create,
        update: rpc.admin.tags.update,
        deactivate: rpc.admin.tags.deactivate,
        reactivate: rpc.admin.tags.reactivate,
      },
    },
    uploadObject: (file) =>
      source.storedObjects.upload({ ownerFeature: 'public-discussions', file }),
  })
}
