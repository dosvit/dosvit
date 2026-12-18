import {
  parseTrustedAdminProxyAssertion,
  readTrustedAdminBearerToken,
  TrustedAdminProxyAuthenticationError,
} from '../utils/trusted-admin-proxy'

type AdminRpcAuthorizationInput = {
  readonly rawHeaders: readonly string[]
  readonly proxyAuthEnabled: boolean
  readonly browserRegressionTokens: readonly string[]
}

export const resolveAdminRpcBearerToken = (
  input: AdminRpcAuthorizationInput,
): string => {
  if (input.proxyAuthEnabled) {
    return parseTrustedAdminProxyAssertion(input.rawHeaders).bearerToken
  }

  const bearerToken = readTrustedAdminBearerToken(input.rawHeaders)
  const matchesBrowserRegressionToken = input.browserRegressionTokens.some(
    (token) => token.length > 0 && token === bearerToken,
  )
  if (!matchesBrowserRegressionToken) {
    throw new TrustedAdminProxyAuthenticationError(
      'The request does not contain an allowed local browser-regression token.',
    )
  }

  return bearerToken
}
