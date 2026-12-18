import type { contract } from '@dosvit/contracts'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'
import type { ContractRouterClient } from '@orpc/contract'
import { useRequestHeaders, useRequestURL, useRuntimeConfig } from 'nuxt/app'

import { rpcSucceededEvent, withRpcSuccessSignal } from './rpc-success-signal'
import { withAdminSessionRecovery } from './session-recovery'
import { resolveDosvitTransportPolicy } from './transport-policy'

export { rpcSucceededEvent } from './rpc-success-signal'
export {
  type DosvitTransportPolicy,
  type DosvitTransportPolicyInput,
  resolveDosvitTransportPolicy,
} from './transport-policy'

export type DosvitContractClient = ContractRouterClient<typeof contract>

export type DosvitContractFetch = (
  request: Request,
  init: { redirect?: Request['redirect'] },
) => Promise<Response>

export type DosvitContractClientOptions = {
  readonly fetch?: DosvitContractFetch
}

/**
 * Owns the Nuxt transport boundary for DOSVIT's shared oRPC contract.
 *
 * Browser calls always use the host's same-origin proxy. Public SSR may call
 * the API directly, while authenticated admin SSR forwards only the encrypted
 * Logto session cookie to the admin proxy; that proxy exchanges it for an
 * organization token and strips the cookie before the API request.
 *
 * The returned oRPC router is a dynamic proxy. Feature composables must expose
 * plain, explicit procedure facades rather than returning a router proxy to a
 * Vue component, because framework serialization probes properties such as
 * `toJSON`.
 */
/*
 * This module is compiled for the server as well, where the DOM library is
 * not loaded and `window` does not exist as a name. The browser-only paths
 * below reach it through `globalThis`, typed for exactly what they use.
 */
const browserGlobals = globalThis as typeof globalThis & {
  readonly location: { reload(): void }
  readonly sessionStorage: Storage
  dispatchEvent(event: Event): boolean
}

const readSessionStorage = (): Storage | null => {
  try {
    return browserGlobals.sessionStorage
  } catch {
    // Blocked storage throws on access rather than returning null.
    return null
  }
}

export function useDosvitContractClient(
  options: DosvitContractClientOptions = {},
): DosvitContractClient {
  const publicConfig = useRuntimeConfig().public
  const requestUrl = useRequestURL()
  const sessionAuthEnabled =
    publicConfig.dosvitAdminAuthEnabled === true ||
    publicConfig.dosvitPublicAuthEnabled === true
  const configuredBaseUrl = publicConfig.dosvitApiBaseUrl
  const apiBaseUrl =
    typeof configuredBaseUrl === 'string' && configuredBaseUrl.length > 0
      ? configuredBaseUrl
      : 'http://127.0.0.1:4000'
  const configuredMunicipalityHost = publicConfig.dosvitMunicipalityHost
  const municipalityHost =
    typeof configuredMunicipalityHost === 'string' &&
    configuredMunicipalityHost.length > 0
      ? configuredMunicipalityHost
      : requestUrl.hostname
  const transport = resolveDosvitTransportPolicy({
    server: import.meta.server,
    adminAuthEnabled: sessionAuthEnabled,
    apiBaseUrl,
    requestOrigin: requestUrl.origin,
  })
  const forwardedHeaders =
    import.meta.server && transport.forwardedHeaderNames.length > 0
      ? useRequestHeaders([...transport.forwardedHeaderNames])
      : {}
  /*
   * Only the administration host sits behind oauth2-proxy, and only a browser
   * can be sent back through it to sign in again.
   */
  /*
   * Only the administration host sits behind oauth2-proxy, and only a browser
   * can be sent back through it to sign in again. The success signal is the
   * administration's too: it is what lets the host confirm a save.
   */
  const administrationBrowser =
    import.meta.client &&
    (publicConfig.dosvitAdminAuthEnabled === true ||
      publicConfig.dosvitAdministration === true)
  const baseFetch =
    options.fetch ?? ((request, init) => globalThis.fetch(request, init))
  const fetch = administrationBrowser
    ? withRpcSuccessSignal(
        publicConfig.dosvitAdminAuthEnabled === true
          ? withAdminSessionRecovery(baseFetch, {
              now: () => Date.now(),
              reload: () => browserGlobals.location.reload(),
              storage: readSessionStorage(),
            })
          : baseFetch,
        (procedure) =>
          browserGlobals.dispatchEvent(
            new CustomEvent(rpcSucceededEvent, { detail: procedure }),
          ),
      )
    : options.fetch
  const link = new RPCLink({
    url: transport.url,
    headers: {
      ...forwardedHeaders,
      'x-dosvit-municipality-host': municipalityHost,
    },
    ...(fetch ? { fetch } : {}),
  })

  return createORPCClient(link)
}
