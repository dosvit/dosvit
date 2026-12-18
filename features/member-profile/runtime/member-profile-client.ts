import type { MemberProfileContractClient } from '@dosvit/contracts/member-profile'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

/** Keeps oRPC's dynamic proxy out of Vue's reactive graph. */
export const useMemberProfileClient = (): MemberProfileContractClient => {
  const rpc = useDosvitContractClient().memberProfile
  return createVueSafeClientFacade({
    me: {
      get: rpc.me.get,
      update: rpc.me.update,
    },
    admin: {
      search: rpc.admin.search,
    },
  })
}
