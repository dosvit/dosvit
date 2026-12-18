import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { useAsyncData } from 'nuxt/app'

import {
  type AdminAuthorizationClient,
  createAdminAuthorizationClientFacade,
} from './authorization-client-facade'
import { useAdminSession } from './use-admin-session'

export function useAdminAuthorizationClient(): AdminAuthorizationClient {
  return createAdminAuthorizationClientFacade(useDosvitContractClient())
}

export type AdminAuthorizationState =
  | { readonly status: 'unrestricted' }
  | {
      readonly status: 'ready'
      readonly scopes: readonly string[]
      readonly profiles: {
        readonly citizen: boolean
        readonly staff: boolean
        readonly platformOperator: boolean
      }
    }
  | { readonly status: 'unavailable' }

export function useAdminAuthorization(
  options: { readonly immediate?: boolean } = {},
) {
  const { session } = useAdminSession()
  const client = useAdminAuthorizationClient()

  return useAsyncData<AdminAuthorizationState>(
    'dosvit-admin-authorization',
    async () => {
      if (session.value.status === 'disabled') {
        return { status: 'unrestricted' }
      }
      if (session.value.status !== 'authenticated') {
        return {
          status: 'ready',
          scopes: [],
          profiles: {
            citizen: false,
            staff: false,
            platformOperator: false,
          },
        }
      }
      try {
        const snapshot = await client.current({})
        return {
          status: 'ready',
          scopes: snapshot.scopes,
          profiles: snapshot.profiles,
        }
      } catch (error) {
        console.error('Admin authorization snapshot request failed.', error)
        return { status: 'unavailable' }
      }
    },
    { immediate: options.immediate ?? true },
  )
}
