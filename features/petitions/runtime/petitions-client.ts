import type { PetitionsContractClient } from '@dosvit/contracts/petitions'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type PetitionsClientSource = {
  readonly petitions: PetitionsContractClient
  readonly storedObjects: {
    readonly upload: (input: {
      readonly ownerFeature: 'petitions'
      readonly file: File
    }) => Promise<ReadyStoredObject>
  }
}

export type PetitionsClientFacade = PetitionsContractClient & {
  readonly uploadObject: (file: File) => Promise<ReadyStoredObject>
}

/** Copies the oRPC procedures out of its dynamic proxy before Vue inspects it. */
export const createPetitionsClientFacade = (
  source: PetitionsClientSource,
): PetitionsClientFacade => {
  const rpc = source.petitions
  return createVueSafeClientFacade({
    public: {
      activeCategories: rpc.public.activeCategories,
      overview: rpc.public.overview,
      list: rpc.public.list,
      get: rpc.public.get,
      rules: rpc.public.rules,
      download: rpc.public.download,
    },
    member: {
      listMine: rpc.member.listMine,
      listSigned: rpc.member.listSigned,
      getMine: rpc.member.getMine,
      createMine: rpc.member.createMine,
      signatureState: rpc.member.signatureState,
      sign: rpc.member.sign,
      downloadMine: rpc.member.downloadMine,
    },
    admin: {
      references: rpc.admin.references,
      list: rpc.admin.list,
      get: rpc.admin.get,
      createForMember: rpc.admin.createForMember,
      updateContent: rpc.admin.updateContent,
      publish: rpc.admin.publish,
      reject: rpc.admin.reject,
      completeCollection: rpc.admin.completeCollection,
      answer: rpc.admin.answer,
      download: rpc.admin.download,
      categories: {
        list: rpc.admin.categories.list,
        create: rpc.admin.categories.create,
        update: rpc.admin.categories.update,
        deactivate: rpc.admin.categories.deactivate,
        reactivate: rpc.admin.categories.reactivate,
      },
      receptionPoints: {
        list: rpc.admin.receptionPoints.list,
        create: rpc.admin.receptionPoints.create,
        update: rpc.admin.receptionPoints.update,
        deactivate: rpc.admin.receptionPoints.deactivate,
        reactivate: rpc.admin.receptionPoints.reactivate,
      },
      settings: {
        get: rpc.admin.settings.get,
        update: rpc.admin.settings.update,
      },
      help: { get: rpc.admin.help.get, update: rpc.admin.help.update },
      signers: {
        list: rpc.admin.signers.list,
        export: rpc.admin.signers.export,
      },
      statistics: rpc.admin.statistics,
      notifications: {
        list: rpc.admin.notifications.list,
        retry: rpc.admin.notifications.retry,
      },
    },
    uploadObject: (file) =>
      source.storedObjects.upload({ ownerFeature: 'petitions', file }),
  })
}
