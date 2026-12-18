import type { StaffProfileContractClient } from '@dosvit/contracts/staff-profile'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export const useStaffProfileClient = (): StaffProfileContractClient => {
  const rpc = useDosvitContractClient().staffProfile
  return createVueSafeClientFacade({
    me: { get: rpc.me.get, update: rpc.me.update },
  })
}
