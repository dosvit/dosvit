import type { NotificationsContractClient } from '@dosvit/contracts/notifications'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export const useNotificationsClient = (): NotificationsContractClient => {
  const rpc = useDosvitContractClient().notifications
  return createVueSafeClientFacade({
    listRequests: rpc.listRequests,
    getRequest: rpc.getRequest,
    retryRequest: rpc.retryRequest,
    cancelRequest: rpc.cancelRequest,
    listSuppressions: rpc.listSuppressions,
    createSuppression: rpc.createSuppression,
    liftSuppression: rpc.liftSuppression,
  })
}
