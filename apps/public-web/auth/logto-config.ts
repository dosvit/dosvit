import { dosvitMemberApiScopes } from '@dosvit/auth-logto/access-policy'

/*
 * `UserScope` from `@logto/nuxt`, spelled out. This module is also bundled into
 * the Nitro server by the startup plugin that applies the runtime identity
 * settings, and Nitro refuses to import a Nuxt module's entry point from
 * there. A test pins these strings to the enum so they cannot drift.
 */
export const logtoUserScopes = {
  email: 'email',
  profile: 'profile',
  phone: 'phone',
  identities: 'identities',
  sessions: 'urn:logto:scope:sessions',
  organizations: 'urn:logto:scope:organizations',
} as const

const enabledValue = 'true'
const disabledValue = 'false'
const minimumCookieEncryptionKeyLength = 32
const minimumCookieEncryptionKeyUniqueCharacters = 8
const publicAuthPaths = {
  signIn: '/auth/login',
  signOut: '/auth/logout',
  callback: '/auth/callback',
} as const
const publicOnlySettingNames = [
  'DOSVIT_PUBLIC_LOGTO_APP_ID',
  'DOSVIT_PUBLIC_LOGTO_APP_SECRET',
  'DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY',
] as const
const publicAuthOptInSettingNames = [
  'DOSVIT_PUBLIC_PUBLIC_ORIGIN',
  ...publicOnlySettingNames,
] as const
const requiredSettingNames = [
  'DOSVIT_LOGTO_ENDPOINT',
  'DOSVIT_LOGTO_API_RESOURCE',
  'DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID',
  'DOSVIT_PUBLIC_PUBLIC_ORIGIN',
  ...publicOnlySettingNames,
] as const

type RequiredSettingName = (typeof requiredSettingNames)[number]

type PublicLogtoConfig = {
  readonly endpoint: string
  readonly appId: string
  readonly appSecret: string
  readonly cookieEncryptionKey: string
  readonly cookieName: string
  readonly cookieSecure: boolean
  readonly customRedirectBaseUrl: string
  readonly fetchUserInfo: boolean
  readonly pathnames: typeof publicAuthPaths
  readonly postCallbackRedirectUri: string
  readonly postLogoutRedirectUri: string
  readonly resources: string[]
  readonly scopes: string[]
}

export type PublicAuthConfig =
  | { readonly enabled: false }
  | {
      readonly enabled: true
      readonly callbackUri: string
      readonly logto: PublicLogtoConfig
      /** Platform operators are members here, not of any municipality. */
      readonly systemOrganizationId: string
    }

export class PublicAuthConfigurationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PublicAuthConfigurationError'
  }
}

const readRequiredSettings = (
  environment: Readonly<Record<string, string | undefined>>,
): Record<RequiredSettingName, string> => {
  const missing = requiredSettingNames.filter(
    (name) => !environment[name]?.trim(),
  )
  if (missing.length > 0) {
    throw new PublicAuthConfigurationError(
      `DOSVIT public authentication is enabled, but these settings are missing: ${missing.join(', ')}.`,
    )
  }

  return Object.fromEntries(
    requiredSettingNames.map((name) => [name, environment[name]?.trim() ?? '']),
  ) as Record<RequiredSettingName, string>
}

const readHttpUrl = (value: string, settingName: string): URL => {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new PublicAuthConfigurationError(
      `${settingName} must be an absolute HTTP(S) URL.`,
    )
  }

  const hasCredentials = url.username.length > 0 || url.password.length > 0
  if (!['http:', 'https:'].includes(url.protocol) || hasCredentials) {
    throw new PublicAuthConfigurationError(
      `${settingName} must be an absolute HTTP(S) URL without credentials.`,
    )
  }

  return url
}

const readExactOrigin = (
  value: string,
  settingName: string,
  production: boolean,
): string => {
  const url = readHttpUrl(value, settingName)
  const isLocalHttp =
    !production &&
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '::1'].includes(url.hostname)
  const hasExtraParts =
    url.pathname !== '/' || url.search.length > 0 || url.hash.length > 0
  const isExact = value === url.origin

  if (
    (!isLocalHttp && url.protocol !== 'https:') ||
    url.hostname.includes('*') ||
    hasExtraParts ||
    !isExact
  ) {
    throw new PublicAuthConfigurationError(
      `${settingName} must be an exact ${production ? 'HTTPS' : 'HTTPS or local loopback HTTP'} origin without a trailing slash, wildcard, path, query, or hash.`,
    )
  }

  return value
}

const readApiResource = (value: string, production: boolean): string => {
  const url = readHttpUrl(value, 'DOSVIT_LOGTO_API_RESOURCE')
  const isLocalHttp =
    !production &&
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '::1'].includes(url.hostname)
  if (
    (!isLocalHttp && url.protocol !== 'https:') ||
    url.search.length > 0 ||
    url.hash.length > 0
  ) {
    throw new PublicAuthConfigurationError(
      'DOSVIT_LOGTO_API_RESOURCE must be an absolute HTTPS URL without a query or hash (local loopback HTTP is allowed outside production).',
    )
  }

  return value.replace(/\/+$/u, '')
}

const validateCookieEncryptionKey = (
  cookieEncryptionKey: string,
  appSecret: string,
): void => {
  const uniqueCharacters = new Set(cookieEncryptionKey).size
  if (
    cookieEncryptionKey.length < minimumCookieEncryptionKeyLength ||
    uniqueCharacters < minimumCookieEncryptionKeyUniqueCharacters ||
    cookieEncryptionKey === appSecret
  ) {
    throw new PublicAuthConfigurationError(
      `DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY must be a dedicated random value with at least ${minimumCookieEncryptionKeyLength} characters and ${minimumCookieEncryptionKeyUniqueCharacters} unique characters.`,
    )
  }
}

/**
 * Public login is optional for local guest mode. Once any public credentials
 * opt in, partial or unsafe identity configuration is a startup error.
 */
export const loadPublicAuthConfig = (
  environment: Readonly<Record<string, string | undefined>>,
): PublicAuthConfig => {
  const rawEnabled =
    environment.DOSVIT_PUBLIC_AUTH_ENABLED?.trim().toLocaleLowerCase('en-US')
  const hasPublicAuthSettings = publicAuthOptInSettingNames.some((name) =>
    Boolean(environment[name]?.trim()),
  )

  if (rawEnabled === undefined) {
    if (hasPublicAuthSettings) {
      throw new PublicAuthConfigurationError(
        'DOSVIT public authentication settings are configured, but DOSVIT_PUBLIC_AUTH_ENABLED is not set.',
      )
    }
    return { enabled: false }
  }
  if (rawEnabled === disabledValue) {
    return { enabled: false }
  }
  if (rawEnabled !== enabledValue) {
    throw new PublicAuthConfigurationError(
      'DOSVIT_PUBLIC_AUTH_ENABLED must be either "true" or "false".',
    )
  }

  const logtoRuntimeOverrides = Object.entries(environment)
    .filter(
      ([name, value]) =>
        name.startsWith('NUXT_LOGTO_') && Boolean(value?.trim()),
    )
    .map(([name]) => name)
    .sort()
  if (logtoRuntimeOverrides.length > 0) {
    throw new PublicAuthConfigurationError(
      `Public authentication must use validated DOSVIT_* settings and dedicated DOSVIT_PUBLIC_LOGTO_* credentials; remove these Nuxt runtime overrides: ${logtoRuntimeOverrides.join(', ')}.`,
    )
  }

  const production = environment.NODE_ENV === 'production'
  const settings = readRequiredSettings(environment)
  const endpoint = readExactOrigin(
    settings.DOSVIT_LOGTO_ENDPOINT,
    'DOSVIT_LOGTO_ENDPOINT',
    production,
  )
  const publicOrigin = readExactOrigin(
    settings.DOSVIT_PUBLIC_PUBLIC_ORIGIN,
    'DOSVIT_PUBLIC_PUBLIC_ORIGIN',
    production,
  )
  const apiResource = readApiResource(
    settings.DOSVIT_LOGTO_API_RESOURCE,
    production,
  )
  const appSecret = settings.DOSVIT_PUBLIC_LOGTO_APP_SECRET
  const cookieEncryptionKey = settings.DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY
  validateCookieEncryptionKey(cookieEncryptionKey, appSecret)

  return {
    enabled: true,
    callbackUri: `${publicOrigin}${publicAuthPaths.callback}`,
    systemOrganizationId: settings.DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID,
    logto: {
      endpoint,
      appId: settings.DOSVIT_PUBLIC_LOGTO_APP_ID,
      appSecret,
      cookieEncryptionKey,
      cookieName: 'dosvit_public_session',
      cookieSecure: production || publicOrigin.startsWith('https://'),
      customRedirectBaseUrl: publicOrigin,
      fetchUserInfo: false,
      pathnames: publicAuthPaths,
      postCallbackRedirectUri: '/profile',
      postLogoutRedirectUri: '/',
      resources: [apiResource],
      scopes: [
        logtoUserScopes.email,
        logtoUserScopes.profile,
        logtoUserScopes.phone,
        logtoUserScopes.identities,
        logtoUserScopes.sessions,
        logtoUserScopes.organizations,
        ...dosvitMemberApiScopes,
      ],
    },
  }
}
