import { describe, expect, it, vi } from 'vitest'

import { resolveAdminRpcBearerToken } from './trusted-proxy-authorization'

const enabledInput = {
  rawHeaders: [
    'Authorization',
    'Bearer verified.id.token',
    'X-Forwarded-User',
    'user_123',
  ],
  proxyAuthEnabled: true,
  browserRegressionTokens: [],
} as const

describe('admin RPC trusted upstream authorization', () => {
  it('forwards the exact oauth2-proxy bearer token', () => {
    expect(resolveAdminRpcBearerToken(enabledInput)).toBe('verified.id.token')
  })

  it('rejects anonymous, malformed, and duplicate bearer requests before forwarding', () => {
    const forward = vi.fn()

    for (const rawHeaders of [
      [],
      ['Authorization', 'Basic credentials'],
      [
        'Authorization',
        'Bearer first.token',
        'Authorization',
        'Bearer second.token',
      ],
    ]) {
      expect(() => {
        const token = resolveAdminRpcBearerToken({
          ...enabledInput,
          rawHeaders,
        })
        forward(token)
      }).toThrow()
    }

    expect(forward).not.toHaveBeenCalled()
  })

  it('keeps local browser regression explicit and never falls back to anonymous', () => {
    expect(
      resolveAdminRpcBearerToken({
        rawHeaders: ['Authorization', 'Bearer manager-regression-token'],
        proxyAuthEnabled: false,
        browserRegressionTokens: ['manager-regression-token'],
      }),
    ).toBe('manager-regression-token')
    expect(() =>
      resolveAdminRpcBearerToken({
        rawHeaders: ['Authorization', 'Bearer arbitrary-browser-token'],
        proxyAuthEnabled: false,
        browserRegressionTokens: ['manager-regression-token'],
      }),
    ).toThrow('allowed local browser-regression token')
  })
})
