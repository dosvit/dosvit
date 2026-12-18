import type { OrganizationMembershipContractClient } from '@dosvit/contracts/organization-membership'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export const useOrganizationMembershipClient =
  (): OrganizationMembershipContractClient => {
    const rpc = useDosvitContractClient().organizationMembership

    return createVueSafeClientFacade({
      list: rpc.list,
      invite: rpc.invite,
      updateRole: rpc.updateRole,
      removeMember: rpc.removeMember,
      revokeInvitation: rpc.revokeInvitation,
      resendInvitation: rpc.resendInvitation,
    })
  }
