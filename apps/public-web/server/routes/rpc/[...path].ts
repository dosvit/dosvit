import {
  createBearerAuthorizationHeaders,
  LogtoSessionAuthorizationError,
  resolveLogtoSessionBearerToken,
} from '@dosvit/auth-logto/session-authorization'
import type { contract } from '@dosvit/contracts'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'
import type { ContractRouterClient } from '@orpc/contract'

import { getForwardedObservabilityHeaders } from '../../utils/observability'
import { sendRpcProxyError } from '../../utils/rpc-proxy-error'

const platformClient = (
  apiBaseUrl: string,
  municipalityHost: string,
  observabilityHeaders: Readonly<Record<string, string>>,
): ContractRouterClient<typeof contract>['platform'] => {
  const link = new RPCLink({
    url: `${apiBaseUrl.replace(/\/+$/u, '')}/rpc`,
    headers: {
      'x-dosvit-municipality-host': municipalityHost,
      ...observabilityHeaders,
    },
  })
  const client: ContractRouterClient<typeof contract> = createORPCClient(link)
  return client.platform
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const requestUrl = getRequestURL(event)
  const apiBaseUrl = config.dosvitApiBaseUrl
  const municipalityHost = config.dosvitMunicipalityHost || requestUrl.hostname
  const authEnabled = config.public.dosvitPublicAuthEnabled === true
  const browserAuthorization = getHeader(event, 'authorization')
  const browserRegressionToken = [
    config.dosvitBrowserRegressionRoleTokens.manager,
    config.dosvitBrowserRegressionRoleTokens.member,
    config.dosvitBrowserRegressionRoleTokens.admin,
    config.dosvitBrowserRegressionRoleTokens.platformOperator,
  ].find(
    (token) => token.length > 0 && browserAuthorization === `Bearer ${token}`,
  )
  let bearerToken: string | null =
    !authEnabled && browserRegressionToken ? browserRegressionToken : null

  if (authEnabled && (await event.context.logtoClient.isAuthenticated())) {
    let organizationId: string | null = null
    try {
      const bootstrap = await platformClient(
        apiBaseUrl,
        municipalityHost,
        getForwardedObservabilityHeaders(event),
      ).bootstrap({})
      organizationId = bootstrap.municipality.organizationId
    } catch {
      // The proxied call below remains authoritative for routing failures.
    }

    try {
      bearerToken = await resolveLogtoSessionBearerToken(
        event.context.logtoClient,
        config.dosvitApiResource,
        organizationId,
        config.dosvitSystemOrganizationId || null,
      )
    } catch (error) {
      if (
        error instanceof LogtoSessionAuthorizationError &&
        error.code === 'WRONG_ORGANIZATION'
      ) {
        return sendRpcProxyError(
          event,
          403,
          'Обліковий запис не належить цій громаді',
        )
      }
      return sendRpcProxyError(
        event,
        502,
        'Не вдалося підтвердити доступ до API громади',
      )
    }
  }

  /*
   * Concatenated, not resolved against a base. `new URL('/rpc/x', base)`
   * treats the leading slash as absolute and throws away any path the base
   * carries, which is invisible while the API sits at the root of its own
   * origin and wrong the moment it does not — as when a deploy preview mounts
   * it under `/.netlify/functions/api`.
   */
  const target = `${apiBaseUrl.replace(/\/+$/u, '')}${requestUrl.pathname}${requestUrl.search}`
  return proxyRequest(event, target, {
    headers: {
      ...createBearerAuthorizationHeaders(bearerToken),
      cookie: '',
      'x-dosvit-municipality-host': municipalityHost,
      ...getForwardedObservabilityHeaders(event),
    },
  })
})
