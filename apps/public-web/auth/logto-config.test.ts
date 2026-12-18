import {
  dosvitAdminOnlyApiScopes,
  dosvitMemberApiScopes,
} from '@dosvit/auth-logto/access-policy'
import { describe, expect, it } from 'vitest'

import {
  loadPublicAuthConfig,
  PublicAuthConfigurationError,
} from './logto-config'

const localEnvironment = {
  DOSVIT_PUBLIC_AUTH_ENABLED: 'true',
  DOSVIT_PUBLIC_PUBLIC_ORIGIN: 'http://localhost:3000',
  DOSVIT_LOGTO_ENDPOINT: 'http://localhost:3301',
  DOSVIT_LOGTO_API_RESOURCE: 'http://localhost:4000',
  DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: 'org_dosvit_system',
  DOSVIT_PUBLIC_LOGTO_APP_ID: 'dosvit-public-web',
  DOSVIT_PUBLIC_LOGTO_APP_SECRET: 'server-only-public-app-secret',
  DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY:
    'local-public-cookie-key-8fK3qP7mT2xN9vR4',
} as const

const productionEnvironment = {
  ...localEnvironment,
  NODE_ENV: 'production',
  DOSVIT_PUBLIC_PUBLIC_ORIGIN: 'https://hromada.dosvit.example',
  DOSVIT_LOGTO_ENDPOINT: 'https://id.dosvit.preview.dev.terion.pro',
  DOSVIT_LOGTO_API_RESOURCE: 'https://api.dosvit.example',
} as const

describe('public Logto configuration', () => {
  it('preserves explicit unauthenticated local guest mode', () => {
    expect(loadPublicAuthConfig({})).toEqual({ enabled: false })
    expect(
      loadPublicAuthConfig({
        ...localEnvironment,
        DOSVIT_PUBLIC_AUTH_ENABLED: 'false',
      }),
    ).toEqual({ enabled: false })
  })

  it('uses dedicated credentials, an exact callback, and member workflow scopes', () => {
    const config = loadPublicAuthConfig(localEnvironment)
    expect(config).toMatchObject({
      enabled: true,
      callbackUri: 'http://localhost:3000/auth/callback',
      logto: {
        appId: 'dosvit-public-web',
        appSecret: 'server-only-public-app-secret',
        cookieName: 'dosvit_public_session',
        cookieSecure: false,
        customRedirectBaseUrl: 'http://localhost:3000',
        pathnames: {
          signIn: '/auth/login',
          signOut: '/auth/logout',
          callback: '/auth/callback',
        },
        postCallbackRedirectUri: '/profile',
        scopes: [
          'email',
          'profile',
          'phone',
          'identities',
          'urn:logto:scope:sessions',
          'urn:logto:scope:organizations',
          ...dosvitMemberApiScopes,
        ],
      },
    })

    if (config.enabled) {
      const adminOnlyScopes = new Set<string>(dosvitAdminOnlyApiScopes)
      expect(
        config.logto.scopes.filter((scope) => adminOnlyScopes.has(scope)),
      ).toEqual([])
    }
  })

  it('fails closed for partial or implicit credential opt-in', () => {
    expect(() =>
      loadPublicAuthConfig({ DOSVIT_PUBLIC_AUTH_ENABLED: 'true' }),
    ).toThrow(PublicAuthConfigurationError)
    expect(() =>
      loadPublicAuthConfig({ DOSVIT_PUBLIC_AUTH_ENABLED: '' }),
    ).toThrow(/must be either "true" or "false"/u)
    expect(() =>
      loadPublicAuthConfig({
        DOSVIT_PUBLIC_LOGTO_APP_ID: 'partially-configured-public-app',
      }),
    ).toThrow(/DOSVIT_PUBLIC_AUTH_ENABLED is not set/u)
  })

  it('rejects shared Nuxt credential overrides', () => {
    expect(() =>
      loadPublicAuthConfig({
        ...localEnvironment,
        NUXT_LOGTO_APP_ID: 'shared-client',
      }),
    ).toThrow(/dedicated DOSVIT_PUBLIC_LOGTO_\*/u)
  })

  it('requires exact HTTPS issuer and public origin in production', () => {
    const config = loadPublicAuthConfig(productionEnvironment)
    expect(config).toMatchObject({
      enabled: true,
      callbackUri: 'https://hromada.dosvit.example/auth/callback',
      logto: {
        cookieSecure: true,
        customRedirectBaseUrl: 'https://hromada.dosvit.example',
        endpoint: 'https://id.dosvit.preview.dev.terion.pro',
      },
    })

    const invalidSettings = [
      ['DOSVIT_LOGTO_ENDPOINT', 'http://id.dosvit.example'],
      ['DOSVIT_LOGTO_ENDPOINT', 'https://id.dosvit.example/'],
      ['DOSVIT_LOGTO_ENDPOINT', 'https://id.dosvit.example/tenant'],
      ['DOSVIT_LOGTO_ENDPOINT', 'https://*.dosvit.example'],
      ['DOSVIT_LOGTO_ENDPOINT', 'not-a-url'],
      ['DOSVIT_PUBLIC_PUBLIC_ORIGIN', 'http://hromada.dosvit.example'],
      ['DOSVIT_PUBLIC_PUBLIC_ORIGIN', 'https://hromada.dosvit.example/'],
      ['DOSVIT_PUBLIC_PUBLIC_ORIGIN', 'https://user@hromada.dosvit.example'],
      ['DOSVIT_PUBLIC_PUBLIC_ORIGIN', 'https://hromada.dosvit.example/path'],
    ] as const

    for (const [settingName, value] of invalidSettings) {
      expect(() =>
        loadPublicAuthConfig({
          ...productionEnvironment,
          [settingName]: value,
        }),
      ).toThrow(PublicAuthConfigurationError)
    }
  })

  it('requires a dedicated high-entropy cookie encryption key', () => {
    for (const cookieEncryptionKey of [
      'too-short',
      'x'.repeat(64),
      productionEnvironment.DOSVIT_PUBLIC_LOGTO_APP_SECRET,
    ]) {
      expect(() =>
        loadPublicAuthConfig({
          ...productionEnvironment,
          DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY: cookieEncryptionKey,
        }),
      ).toThrow(/dedicated random value/u)
    }
  })
})
