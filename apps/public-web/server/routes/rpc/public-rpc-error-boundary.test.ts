import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const proxyRequest = vi.fn(async () => ({ forwarded: true }))
const setResponseStatus = vi.fn()
const setResponseHeader = vi.fn()
const bootstrap = vi.fn(async () => ({
  municipality: { organizationId: 'org_hromada' },
}))

vi.mock('@orpc/client', () => ({
  createORPCClient: () => ({ platform: { bootstrap } }),
}))
vi.mock('@orpc/client/fetch', () => ({
  RPCLink: class {},
}))

type LogtoClient = {
  readonly isAuthenticated: () => Promise<boolean>
  readonly getIdTokenClaims: () => Promise<{
    readonly organizations?: readonly string[]
  }>
  readonly getAccessToken: (
    resource: string,
    organizationId?: string,
  ) => Promise<string>
}

type PublicRpcEvent = {
  readonly context: { readonly logtoClient: LogtoClient }
  readonly requestUrl: URL
}

type PublicRpcHandler = (event: PublicRpcEvent) => Promise<unknown>

let handler: PublicRpcHandler

const eventFor = (logtoClient: LogtoClient): PublicRpcEvent => ({
  context: { logtoClient },
  requestUrl: new URL('https://hromada.test/rpc/platform/bootstrap'),
})

beforeAll(async () => {
  vi.stubGlobal(
    'defineEventHandler',
    (candidate: PublicRpcHandler) => candidate,
  )
  vi.stubGlobal('useRuntimeConfig', () => ({
    dosvitApiBaseUrl: 'http://dosvit-api:4000',
    dosvitMunicipalityHost: 'hromada.test',
    dosvitApiResource: 'https://api.hromada.test',
    dosvitSystemOrganizationId: 'org_dosvit_system',
    dosvitBrowserRegressionRoleTokens: {
      manager: '',
      member: '',
      admin: '',
      platformOperator: '',
    },
    public: { dosvitPublicAuthEnabled: true },
  }))
  vi.stubGlobal('getRequestURL', (event: PublicRpcEvent) => event.requestUrl)
  vi.stubGlobal('getHeader', () => undefined)
  vi.stubGlobal('proxyRequest', proxyRequest)
  vi.stubGlobal('setResponseStatus', setResponseStatus)
  vi.stubGlobal('setResponseHeader', setResponseHeader)

  handler = (await import('./[...path]')).default as unknown as PublicRpcHandler
})

beforeEach(() => {
  proxyRequest.mockClear()
  setResponseStatus.mockClear()
  setResponseHeader.mockClear()
})

describe('public RPC proxy error boundary', () => {
  it('answers a member of another municipality with a JSON 403 without reaching the API', async () => {
    const event = eventFor({
      isAuthenticated: async () => true,
      getIdTokenClaims: async () => ({ organizations: ['org_elsewhere'] }),
      getAccessToken: async () => 'unused',
    })

    await expect(handler(event)).resolves.toMatchObject({ statusCode: 403 })

    // Answered directly: a thrown error would reach Nuxt's page renderer,
    // whose server render calls this proxy again through the public origin.
    expect(setResponseStatus).toHaveBeenCalledWith(event, 403)
    expect(setResponseHeader).toHaveBeenCalledWith(
      event,
      'content-type',
      'application/json; charset=utf-8',
    )
    expect(proxyRequest).not.toHaveBeenCalled()
  })

  it('answers a failed token exchange with a JSON 502', async () => {
    const event = eventFor({
      isAuthenticated: async () => true,
      getIdTokenClaims: async () => ({ organizations: ['org_hromada'] }),
      getAccessToken: async () => {
        throw new Error('token endpoint unreachable')
      },
    })

    await expect(handler(event)).resolves.toMatchObject({ statusCode: 502 })
    expect(setResponseStatus).toHaveBeenCalledWith(event, 502)
    expect(proxyRequest).not.toHaveBeenCalled()
  })

  it('proxies a platform operator with a system-organization token', async () => {
    const getAccessToken = vi.fn(async () => 'operator.token')
    const event = eventFor({
      isAuthenticated: async () => true,
      getIdTokenClaims: async () => ({ organizations: ['org_dosvit_system'] }),
      getAccessToken,
    })

    await expect(handler(event)).resolves.toEqual({ forwarded: true })
    expect(getAccessToken).toHaveBeenCalledWith(
      'https://api.hromada.test',
      'org_dosvit_system',
    )
    expect(proxyRequest).toHaveBeenCalledWith(
      event,
      'http://dosvit-api:4000/rpc/platform/bootstrap',
      expect.objectContaining({
        headers: expect.objectContaining({
          authorization: 'Bearer operator.token',
        }),
      }),
    )
  })

  it('proxies a member of this municipality with the organization token', async () => {
    const event = eventFor({
      isAuthenticated: async () => true,
      getIdTokenClaims: async () => ({ organizations: ['org_hromada'] }),
      getAccessToken: async () => 'organization.token',
    })

    await expect(handler(event)).resolves.toEqual({ forwarded: true })
    expect(setResponseStatus).not.toHaveBeenCalled()
    expect(proxyRequest).toHaveBeenCalledWith(
      event,
      'http://dosvit-api:4000/rpc/platform/bootstrap',
      expect.objectContaining({
        headers: expect.objectContaining({
          authorization: 'Bearer organization.token',
          'x-dosvit-municipality-host': 'hromada.test',
        }),
      }),
    )
  })
})
