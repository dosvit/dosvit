import type { GenderEqualityContractClient } from '@dosvit/contracts/gender-equality'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type GenderEqualityClientSource = {
  readonly genderEquality: GenderEqualityContractClient
}

/** Copies procedures before Vue can inspect oRPC's dynamic proxy. */
export const createGenderEqualityClientFacade = (
  source: GenderEqualityClientSource,
): GenderEqualityContractClient => {
  const rpc = source.genderEquality
  return createVueSafeClientFacade({
    public: { content: rpc.public.content },
    admin: {
      overview: rpc.admin.overview,
      updateSection: rpc.admin.updateSection,
      updateSettings: rpc.admin.updateSettings,
    },
  })
}
