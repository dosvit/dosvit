import { describe, expect, it } from 'vitest'

import { resolveDosvitTransportPolicy } from './transport-policy'

describe('resolveDosvitTransportPolicy', () => {
  it('keeps browser calls on the host origin without forwarding server headers', () => {
    expect(
      resolveDosvitTransportPolicy({
        server: false,
        adminAuthEnabled: true,
        apiBaseUrl: 'http://127.0.0.1:4010/',
        requestOrigin: 'https://admin.example.test/',
      }),
    ).toEqual({
      url: 'https://admin.example.test/rpc',
      forwardedHeaderNames: [],
    })
  })

  it('uses the direct API and forwards only authorization during public SSR', () => {
    expect(
      resolveDosvitTransportPolicy({
        server: true,
        adminAuthEnabled: false,
        apiBaseUrl: 'http://127.0.0.1:4010/',
        requestOrigin: 'https://public.example.test/',
      }),
    ).toEqual({
      url: 'http://127.0.0.1:4010/rpc',
      forwardedHeaderNames: ['authorization'],
    })
  })

  it('uses the same-origin token exchange and forwards only the cookie during admin SSR', () => {
    expect(
      resolveDosvitTransportPolicy({
        server: true,
        adminAuthEnabled: true,
        apiBaseUrl: 'http://127.0.0.1:4010/',
        requestOrigin: 'https://admin.example.test/',
      }),
    ).toEqual({
      url: 'https://admin.example.test/rpc',
      forwardedHeaderNames: ['cookie'],
    })
  })
})
