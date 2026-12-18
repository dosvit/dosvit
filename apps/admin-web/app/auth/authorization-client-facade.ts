import type { DosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'

export type AdminAuthorizationClient = Pick<
  DosvitContractClient['authorization'],
  'current'
>

export type AdminAuthorizationClientSource = Pick<
  DosvitContractClient,
  'authorization'
>

export function createAdminAuthorizationClientFacade(
  source: AdminAuthorizationClientSource,
): AdminAuthorizationClient {
  const rpc = source.authorization
  return createVueSafeClientFacade({ current: rpc.current })
}
