export type MunicipalityWebOrigins = {
  readonly municipalityKey: string
  readonly publicOrigin: string
  readonly adminOrigin: string
}

export type LogtoApplicationRedirectPolicy = {
  readonly publicApplication: {
    readonly redirectUris: readonly string[]
    readonly postLogoutRedirectUris: readonly string[]
  }
  readonly adminApplication: {
    readonly redirectUris: readonly string[]
    readonly postLogoutRedirectUris: readonly string[]
  }
  readonly accountCenterOrigins: readonly string[]
}

const normalizeOrigin = (value: string, allowLocalHttp: boolean): string => {
  const url = new URL(value)
  const localHttp =
    allowLocalHttp &&
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '::1'].includes(url.hostname)
  if (
    (!localHttp && url.protocol !== 'https:') ||
    url.hostname.includes('*') ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      `Logto web origin must be an HTTPS origin${allowLocalHttp ? ' or local loopback HTTP origin' : ''}: ${value}`,
    )
  }
  return url.origin
}

const sortedUnique = (values: readonly string[]): readonly string[] =>
  [...new Set(values)].sort()

/**
 * Generates exact callback/logout allowlists for the public Nuxt and
 * oauth2-proxy Traditional Web applications. Wildcards are unsupported.
 */
export const createLogtoApplicationRedirectPolicy = (
  origins: readonly MunicipalityWebOrigins[],
  options: { readonly allowLocalHttp?: boolean } = {},
): LogtoApplicationRedirectPolicy => {
  if (origins.length === 0) {
    throw new Error('At least one municipality web origin is required.')
  }
  const municipalityKeys = origins.map(({ municipalityKey }) => municipalityKey)
  if (
    municipalityKeys.some((key) => !key.trim()) ||
    new Set(municipalityKeys).size !== municipalityKeys.length
  ) {
    throw new Error('Municipality web origins require unique non-empty keys.')
  }
  const allowLocalHttp = options.allowLocalHttp ?? false
  const normalized = origins.map(({ adminOrigin, publicOrigin }) => ({
    adminOrigin: normalizeOrigin(adminOrigin, allowLocalHttp),
    publicOrigin: normalizeOrigin(publicOrigin, allowLocalHttp),
  }))
  const publicOrigins = new Set(
    normalized.map(({ publicOrigin }) => publicOrigin),
  )
  const collisions = sortedUnique(
    normalized
      .map(({ adminOrigin }) => adminOrigin)
      .filter((adminOrigin) => publicOrigins.has(adminOrigin)),
  )
  if (collisions.length > 0) {
    throw new Error(
      `Logto public and oauth2-proxy origins must not overlap: ${collisions.join(', ')}.`,
    )
  }

  return {
    publicApplication: {
      redirectUris: sortedUnique(
        normalized.map(({ publicOrigin }) => `${publicOrigin}/auth/callback`),
      ),
      postLogoutRedirectUris: sortedUnique(
        normalized.map(({ publicOrigin }) => `${publicOrigin}/`),
      ),
    },
    adminApplication: {
      redirectUris: sortedUnique(
        normalized.map(({ adminOrigin }) => `${adminOrigin}/oauth2/callback`),
      ),
      postLogoutRedirectUris: sortedUnique(
        normalized.map(({ adminOrigin }) => `${adminOrigin}/oauth2/sign_in`),
      ),
    },
    accountCenterOrigins: sortedUnique(
      normalized.flatMap(({ adminOrigin, publicOrigin }) => [
        publicOrigin,
        adminOrigin,
      ]),
    ),
  }
}
