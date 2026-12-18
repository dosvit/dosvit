import type { PlatformBootstrap } from '@dosvit/contracts/platform'
import { useAsyncData, useRequestURL } from 'nuxt/app'

import {
  MunicipalityNotFoundResponseError,
  usePlatformClient,
} from './platform-client'

export type PlatformBootstrapState =
  | {
      readonly status: 'ready'
      readonly bootstrap: PlatformBootstrap
    }
  | {
      readonly status: 'unknown-municipality'
      readonly hostname: string
    }
  | {
      readonly status: 'unavailable'
      readonly hostname: string
    }

function isUnknownMunicipalityError(error: unknown): boolean {
  let currentError = error

  while (currentError instanceof Error) {
    if (currentError instanceof MunicipalityNotFoundResponseError) {
      return true
    }

    currentError = currentError.cause
  }

  return false
}

/**
 * One SSR-safe request is shared by app chrome, pages, and route middleware
 * through Nuxt's keyed async-data cache.
 */
export function usePlatformBootstrap(
  options: { readonly immediate?: boolean } = {},
) {
  const client = usePlatformClient()
  const requestHostname = useRequestURL().hostname

  return useAsyncData<PlatformBootstrapState>(
    'dosvit-platform-bootstrap',
    async () => {
      try {
        return {
          status: 'ready',
          bootstrap: await client.bootstrap({}),
        }
      } catch (error) {
        if (isUnknownMunicipalityError(error)) {
          return {
            status: 'unknown-municipality',
            hostname: requestHostname,
          }
        }

        console.error('Platform bootstrap request failed.', error)

        return {
          status: 'unavailable',
          hostname: requestHostname,
        }
      }
    },
    {
      dedupe: 'defer',
      immediate: options.immediate ?? true,
    },
  )
}
