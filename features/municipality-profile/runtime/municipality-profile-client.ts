import type { DosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type MunicipalityProfileClient =
  DosvitContractClient['municipalityProfile']

/** Copies every callable out of the dynamic oRPC proxy before Vue inspects it. */
export const createMunicipalityProfileClientFacade = (
  rpc: MunicipalityProfileClient,
): MunicipalityProfileClient =>
  createVueSafeClientFacade({
    get: rpc.get,
    update: rpc.update,
    feedback: {
      upload: rpc.feedback.upload,
      submit: rpc.feedback.submit,
      admin: {
        list: rpc.feedback.admin.list,
        get: rpc.feedback.admin.get,
        update: rpc.feedback.admin.update,
        download: rpc.feedback.admin.download,
      },
    },
  })
