import { describe, expect, it } from 'vitest'

import { createIdentityInitials } from './admin-session'
import {
  adminAuthPaths,
  createAdminLoginUrl,
  createAdminLogoutUrl,
  isOauth2ProxyPath,
} from './routes'

describe('admin presentation identity', () => {
  it('creates initials from the proxy-provided display name', () => {
    expect(createIdentityInitials({ displayName: 'Олена Коваль' })).toBe('ОК')
    expect(createIdentityInitials({ displayName: 'DOSVIT' })).toBe('D')
  })
})

describe('admin oauth2-proxy routes', () => {
  it('builds login and logout URLs with local return paths', () => {
    expect(createAdminLoginUrl('/settings/features?tab=enabled')).toBe(
      '/oauth2/start?rd=%2Fsettings%2Ffeatures%3Ftab%3Denabled',
    )
    expect(createAdminLogoutUrl()).toBe(
      '/oauth2/sign_out?rd=%2Foauth2%2Fsign_in',
    )
  })

  it('does not create an open redirect through oauth2-proxy', () => {
    expect(createAdminLoginUrl('https://attacker.example')).toBe(
      '/oauth2/start?rd=%2F',
    )
    expect(createAdminLogoutUrl('//attacker.example')).toBe(
      '/oauth2/sign_out?rd=%2Foauth2%2Fsign_in',
    )
  })

  it('recognizes only oauth2-proxy-owned paths', () => {
    expect(isOauth2ProxyPath(adminAuthPaths.login)).toBe(true)
    expect(isOauth2ProxyPath(adminAuthPaths.logout)).toBe(true)
    expect(isOauth2ProxyPath('/oauth2/callback')).toBe(true)
    expect(isOauth2ProxyPath('/auth/login')).toBe(false)
  })
})
