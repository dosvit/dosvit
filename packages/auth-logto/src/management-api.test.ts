import { afterEach, describe, expect, it, vi } from 'vitest'

import { createRemoteLogtoManagementPort } from './management-api'

const jsonResponse = (value: unknown, status = 200): Response =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  })

const createPort = () =>
  createRemoteLogtoManagementPort({
    endpoint: 'https://identity.example.test',
    apiIndicator: 'https://identity.example.test/api',
    clientId: 'management-client',
    clientSecret: 'private-client-secret',
  })

afterEach(() => vi.unstubAllGlobals())

describe('Logto Management API identity control-plane adapter', () => {
  it('maps applications without retaining the returned legacy secret', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'private-management-token',
          expires_in: 3600,
          token_type: 'Bearer',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'public-app',
          name: 'Public Web',
          description: null,
          type: 'Traditional',
          secret: { value: 'legacy-secret' },
          oidcClientMetadata: {
            redirectUris: ['https://city.example.test/auth/callback'],
            postLogoutRedirectUris: ['https://city.example.test/'],
          },
          customClientMetadata: {
            corsAllowedOrigins: ['https://city.example.test'],
          },
          customData: { managedBy: 'dosvit-identity-bootstrap' },
        }),
      )
    vi.stubGlobal('fetch', fetch)

    const application = await createPort().getApplication('public-app')

    expect(application).toEqual({
      id: 'public-app',
      name: 'Public Web',
      description: null,
      type: 'Traditional',
      redirectUris: ['https://city.example.test/auth/callback'],
      postLogoutRedirectUris: ['https://city.example.test/'],
      corsAllowedOrigins: ['https://city.example.test'],
      alwaysIssueRefreshToken: false,
      customData: { managedBy: 'dosvit-identity-bootstrap' },
    })
    expect(JSON.stringify(application)).not.toContain('legacy-secret')
    expect(JSON.stringify(application)).not.toContain(
      'private-management-token',
    )
  })

  it('updates only non-secret application fields', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'private-management-token',
          expires_in: 3600,
          token_type: 'Bearer',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'public-app',
          name: 'Public Web',
          description: 'DOSVIT Public Web OIDC application.',
          type: 'Traditional',
          oidcClientMetadata: { redirectUris: [], postLogoutRedirectUris: [] },
          customClientMetadata: {},
          customData: {},
        }),
      )
    vi.stubGlobal('fetch', fetch)

    await createPort().updateApplication('public-app', {
      name: 'Public Web',
      description: 'DOSVIT Public Web OIDC application.',
      redirectUris: ['https://city.example.test/auth/callback'],
      postLogoutRedirectUris: ['https://city.example.test/'],
      corsAllowedOrigins: ['https://city.example.test'],
      alwaysIssueRefreshToken: true,
      customData: { managedBy: 'dosvit-identity-bootstrap' },
    })

    const applicationRequest = fetch.mock.calls.find(([input]) => {
      const url = input instanceof Request ? input.url : String(input)
      return url.endsWith('/api/applications/public-app')
    })
    const input = applicationRequest?.[0]
    const request =
      input instanceof Request
        ? input
        : new Request(String(input), applicationRequest?.[1])
    const body = (await request.clone().json()) as Record<string, unknown>
    expect(body).toEqual({
      name: 'Public Web',
      description: 'DOSVIT Public Web OIDC application.',
      oidcClientMetadata: {
        redirectUris: ['https://city.example.test/auth/callback'],
        postLogoutRedirectUris: ['https://city.example.test/'],
      },
      customClientMetadata: {
        corsAllowedOrigins: ['https://city.example.test'],
        alwaysIssueRefreshToken: true,
      },
      customData: { managedBy: 'dosvit-identity-bootstrap' },
    })
    expect(body).not.toHaveProperty('secret')
  })
})
