import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  type BroadcastsClientFacade,
  type BroadcastsClientSource,
  createBroadcastsClientFacade,
} from './broadcasts-client'

/**
 * Exposes a plain facade so Vue never probes oRPC's dynamic router proxy.
 * The cast stays local until the host composes Broadcasts into the root.
 */
export function useBroadcastsClient(): BroadcastsClientFacade {
  return createBroadcastsClientFacade(
    useDosvitContractClient() as unknown as BroadcastsClientSource,
  )
}
