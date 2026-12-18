import type { OpenBudgetContractClient } from '@dosvit/contracts/open-budget'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type OpenBudgetClientSource = {
  readonly openBudget: OpenBudgetContractClient
  readonly storedObjects: {
    readonly upload: (input: {
      readonly ownerFeature: 'open-budget'
      readonly file: File
    }) => Promise<ReadyStoredObject>
  }
}

export type OpenBudgetClientFacade = OpenBudgetContractClient & {
  readonly uploadFile: (file: File) => Promise<ReadyStoredObject>
}

/** Copies procedures before Vue can inspect oRPC's dynamic proxy. */
export const createOpenBudgetClientFacade = (
  source: OpenBudgetClientSource,
): OpenBudgetClientFacade => {
  const rpc = source.openBudget
  return createVueSafeClientFacade({
    public: {
      page: rpc.public.page,
      downloadAttachment: rpc.public.downloadAttachment,
    },
    admin: {
      overview: rpc.admin.overview,
      updateSettings: rpc.admin.updateSettings,
      replaceLocalPeriod: rpc.admin.replaceLocalPeriod,
      deleteLocalPeriod: rpc.admin.deleteLocalPeriod,
      requestOfficialSync: rpc.admin.requestOfficialSync,
    },
    uploadFile: (file) =>
      source.storedObjects.upload({ ownerFeature: 'open-budget', file }),
  })
}
