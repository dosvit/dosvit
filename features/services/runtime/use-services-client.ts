import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createServicesClientFacade,
  type ServicesClientFacade,
  type ServicesClientSource,
} from './services-client'

export type { ServicesClientFacade } from './services-client'

/**
 * Root contract composition belongs to the API host. The isolated cast is
 * removed when that host mounts Services; feature callers keep this stable,
 * explicit facade.
 */
export function useServicesClient(): ServicesClientFacade {
  const source = useDosvitContractClient() as unknown as ServicesClientSource
  return createServicesClientFacade(source)
}
