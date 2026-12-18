import { describe, expect, it } from 'vitest'

import {
  AdminProxyAuthConfigurationError,
  loadAdminProxyAuthConfig,
} from './proxy-auth-config'

describe('admin oauth2-proxy configuration', () => {
  it('allows explicitly unauthenticated isolated development', () => {
    expect(loadAdminProxyAuthConfig({})).toEqual({ enabled: false })
    expect(
      loadAdminProxyAuthConfig({ DOSVIT_ADMIN_AUTH_ENABLED: 'false' }),
    ).toEqual({ enabled: false })
  })

  it('enables the trusted upstream contract without a second Logto session', () => {
    expect(
      loadAdminProxyAuthConfig({
        DOSVIT_ADMIN_AUTH_ENABLED: ' TRUE ',
        NUXT_LOGTO_APP_SECRET: 'ignored-legacy-secret',
      }),
    ).toEqual({ enabled: true })
  })

  it('rejects ambiguous flags', () => {
    expect(() =>
      loadAdminProxyAuthConfig({ DOSVIT_ADMIN_AUTH_ENABLED: 'yes' }),
    ).toThrow(AdminProxyAuthConfigurationError)
  })
})
