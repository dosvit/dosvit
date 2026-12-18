export type LogtoSessionIdentityClient = {
  readonly isAuthenticated: () => Promise<boolean>
  readonly getIdTokenClaims: () => Promise<{
    readonly organizations?: readonly string[]
  }>
  readonly getAccessToken: (
    resource: string,
    organizationId?: string,
  ) => Promise<string>
}

export class LogtoSessionAuthorizationError extends Error {
  readonly code: 'WRONG_ORGANIZATION' | 'TOKEN_UNAVAILABLE'

  constructor(
    code: LogtoSessionAuthorizationError['code'],
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'LogtoSessionAuthorizationError'
    this.code = code
  }
}

/**
 * Omits the Authorization header for anonymous proxy requests. An empty
 * Authorization value is still an authentication attempt and must not be
 * forwarded because the API correctly rejects it as a malformed bearer token.
 */
export const createBearerAuthorizationHeaders = (
  token: string | null,
): Readonly<Record<string, string>> =>
  token ? { authorization: `Bearer ${token}` } : {}

/**
 * Exchanges a server-side Logto browser session for an organization-scoped
 * API token. The token must remain inside the Nuxt-to-API proxy boundary.
 *
 * Municipality members get a token for the municipality. Platform operators
 * belong only to the system organization, so their token is scoped there and
 * the API maps it onto the municipality it is presented to. Any other account
 * is refused before a token is requested.
 */
export async function resolveLogtoSessionBearerToken(
  client: LogtoSessionIdentityClient,
  resource: string,
  organizationId: string | null,
  systemOrganizationId: string | null = null,
): Promise<string | null> {
  if (!(await client.isAuthenticated()) || !organizationId) return null

  const memberships = (await client.getIdTokenClaims()).organizations ?? []
  const tokenOrganizationId = memberships.includes(organizationId)
    ? organizationId
    : systemOrganizationId !== null &&
        memberships.includes(systemOrganizationId)
      ? systemOrganizationId
      : null
  if (tokenOrganizationId === null) {
    throw new LogtoSessionAuthorizationError(
      'WRONG_ORGANIZATION',
      'The signed-in account is neither a member of the selected municipality nor a platform operator.',
    )
  }

  try {
    const token = await client.getAccessToken(resource, tokenOrganizationId)
    if (!token) throw new Error('Logto returned an empty access token.')
    return token
  } catch (cause) {
    throw new LogtoSessionAuthorizationError(
      'TOKEN_UNAVAILABLE',
      'An organization-scoped API token could not be obtained.',
      { cause },
    )
  }
}
