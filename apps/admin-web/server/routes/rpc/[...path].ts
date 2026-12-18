import { resolveAdminMunicipalityHost } from '../../rpc/municipality-routing'
import { resolveAdminRpcBearerToken } from '../../rpc/trusted-proxy-authorization'
import { getForwardedObservabilityHeaders } from '../../utils/observability'
import { sendRpcProxyError } from '../../utils/rpc-proxy-error'
import {
  stripAdminApiIdentityHeaders,
  TrustedAdminProxyAuthenticationError,
} from '../../utils/trusted-admin-proxy'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const requestUrl = getRequestURL(event)
  const apiBaseUrl = config.dosvitApiBaseUrl
  const municipalityHost = resolveAdminMunicipalityHost(
    config.dosvitMunicipalityHost,
    requestUrl.hostname,
    config.dosvitAdminHostMap,
  )
  let bearerToken: string

  try {
    bearerToken = resolveAdminRpcBearerToken({
      rawHeaders: event.node.req.rawHeaders,
      proxyAuthEnabled: config.dosvitAdminProxyAuthEnabled === true,
      browserRegressionTokens: [
        config.dosvitBrowserRegressionRoleTokens.manager,
        config.dosvitBrowserRegressionRoleTokens.member,
        config.dosvitBrowserRegressionRoleTokens.admin,
        config.dosvitBrowserRegressionRoleTokens.platformOperator,
      ],
    })
  } catch (error) {
    if (error instanceof TrustedAdminProxyAuthenticationError) {
      return sendRpcProxyError(
        event,
        401,
        'Потрібна автентифікація через захищений проксі',
      )
    }

    throw error
  }

  /*
   * proxyRequest starts from the browser request headers. Remove every
   * credential and proxy identity input before adding the one trusted bearer
   * assertion and municipality selected from server-side host configuration.
   */
  stripAdminApiIdentityHeaders(event.node.req.headers)

  /*
   * Concatenated, not resolved against a base. `new URL('/rpc/x', base)`
   * treats the leading slash as absolute and throws away any path the base
   * carries, which is invisible while the API sits at the root of its own
   * origin and wrong the moment it does not — as when a deploy preview mounts
   * it under `/.netlify/functions/api`.
   */
  const target = `${apiBaseUrl.replace(/\/+$/u, '')}${requestUrl.pathname}${requestUrl.search}`

  return proxyRequest(event, target, {
    ...(requestUrl.pathname === '/rpc/municipality-import'
      ? { streamRequest: true }
      : {}),
    headers: {
      authorization: `Bearer ${bearerToken}`,
      'x-dosvit-municipality-host': municipalityHost,
      ...getForwardedObservabilityHeaders(event),
    },
  })
})
