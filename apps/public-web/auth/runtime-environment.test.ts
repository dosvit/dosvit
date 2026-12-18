import { UserScope } from '@logto/nuxt'
import { describe, expect, it } from 'vitest'

import { logtoUserScopes } from './logto-config'
import { publicAuthRuntimeOverrides } from './runtime-environment'

const enabled = {
  NODE_ENV: 'production',
  DOSVIT_PUBLIC_AUTH_ENABLED: 'true',
  DOSVIT_LOGTO_ENDPOINT: 'https://id.hromada.example.org',
  DOSVIT_LOGTO_API_RESOURCE: 'https://api.hromada.example.org',
  DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: 'org_dosvit_system',
  DOSVIT_PUBLIC_PUBLIC_ORIGIN: 'https://hromada.example.org',
  DOSVIT_PUBLIC_LOGTO_APP_ID: 'public00000000000001',
  DOSVIT_PUBLIC_LOGTO_APP_SECRET: 'public-secret-0123456789',
  DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY:
    'cookie-key-with-plenty-of-unique-characters-0123456789',
}

describe('publicAuthRuntimeOverrides', () => {
  it('derives the Nitro overrides the Logto module reads per request', () => {
    expect(publicAuthRuntimeOverrides(enabled)).toEqual({
      NUXT_LOGTO_ENDPOINT: 'https://id.hromada.example.org',
      NUXT_LOGTO_APP_ID: 'public00000000000001',
      NUXT_LOGTO_APP_SECRET: 'public-secret-0123456789',
      NUXT_LOGTO_COOKIE_ENCRYPTION_KEY:
        'cookie-key-with-plenty-of-unique-characters-0123456789',
      NUXT_LOGTO_COOKIE_SECURE: 'true',
      NUXT_LOGTO_CUSTOM_REDIRECT_BASE_URL: 'https://hromada.example.org',
      NUXT_LOGTO_RESOURCES: '["https://api.hromada.example.org"]',
      NUXT_DOSVIT_API_RESOURCE: 'https://api.hromada.example.org',
      NUXT_DOSVIT_SYSTEM_ORGANIZATION_ID: 'org_dosvit_system',
      NUXT_PUBLIC_DOSVIT_LOGTO_ACCOUNT_CENTER_ENDPOINT:
        'https://id.hromada.example.org',
      NUXT_PUBLIC_DOSVIT_LOGTO_ACCOUNT_CENTER_RETURN_ORIGIN:
        'https://hromada.example.org',
    })
  })

  it('produces nothing when public authentication is off', () => {
    expect(
      publicAuthRuntimeOverrides({ DOSVIT_PUBLIC_AUTH_ENABLED: 'false' }),
    ).toEqual({})
    expect(publicAuthRuntimeOverrides({})).toEqual({})
  })

  it('still refuses hand-set Nuxt overrides and incomplete settings', () => {
    expect(() =>
      publicAuthRuntimeOverrides({
        ...enabled,
        NUXT_LOGTO_ENDPOINT: 'https://elsewhere.example.org',
      }),
    ).toThrow(/NUXT_LOGTO_ENDPOINT/u)
    expect(() =>
      publicAuthRuntimeOverrides({
        ...enabled,
        DOSVIT_PUBLIC_LOGTO_APP_SECRET: undefined,
      }),
    ).toThrow(/DOSVIT_PUBLIC_LOGTO_APP_SECRET/u)
  })
})

describe('logtoUserScopes', () => {
  it('matches the scopes the Logto module defines', () => {
    expect(logtoUserScopes).toEqual({
      email: UserScope.Email,
      profile: UserScope.Profile,
      phone: UserScope.Phone,
      identities: UserScope.Identities,
      sessions: UserScope.Sessions,
      organizations: UserScope.Organizations,
    })
  })
})
