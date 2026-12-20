import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const proxyRequest = vi.fn(async (..._args: unknown[]) => ({ forwarded: true }))
const sendStream = vi.fn()
const setResponseStatus = vi.fn()
const setResponseHeader = vi.fn()

type AdminRpcEvent = {
  readonly context: Record<string, unknown>
  readonly requestUrl: URL
  readonly node: {
    readonly req: {
      readonly rawHeaders: string[]
      readonly headers: Record<string, string | string[] | undefined>
    }
  }
}

type AdminRpcHandler = (event: AdminRpcEvent) => Promise<unknown>

let handler: AdminRpcHandler

const eventWithHeaders = (rawHeaders: string[]): AdminRpcEvent => ({
  context: {
    dosvitObservability: { requestId: 'request-123' },
  },
  requestUrl: new URL('https://admin.hromada.test/rpc/municipality.profile'),
  node: {
    req: {
      rawHeaders,
      headers: {
        authorization: 'Bearer browser-supplied-token',
        cookie: 'oauth2_proxy=browser-session',
        'x-forwarded-user': 'browser-user',
        'x-forwarded-email': 'browser@example.test',
        'x-auth-request-user': 'browser-user',
        'x-forwarded-access-token': 'browser-access-token',
        'x-request-id': 'request-123',
      },
    },
  },
})

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', (candidate: AdminRpcHandler) => candidate)
  vi.stubGlobal('useRuntimeConfig', () => ({
    dosvitApiBaseUrl: 'http://dosvit-api:4000',
    dosvitMunicipalityHost: '',
    dosvitAdminHostMap: JSON.stringify({
      'admin.hromada.test': 'hromada.test',
    }),
    dosvitAdminProxyAuthEnabled: true,
    dosvitBrowserRegressionRoleTokens: {
      manager: '',
      member: '',
      admin: '',
      platformOperator: '',
    },
  }))
  vi.stubGlobal('getRequestURL', (event: AdminRpcEvent) => event.requestUrl)
  vi.stubGlobal('proxyRequest', proxyRequest)
  vi.stubGlobal('sendStream', sendStream)
  vi.stubGlobal('setResponseStatus', setResponseStatus)
  vi.stubGlobal('setResponseHeader', setResponseHeader)

  handler = (await import('./[...path]')).default as unknown as AdminRpcHandler
})

beforeEach(() => {
  proxyRequest.mockClear()
  setResponseStatus.mockClear()
  setResponseHeader.mockClear()
})

describe('admin RPC security boundary', () => {
  it.each([
    { name: 'missing bearer', rawHeaders: [] },
    {
      name: 'malformed bearer',
      rawHeaders: ['Authorization', 'Basic browser-credentials'],
    },
    {
      name: 'duplicate bearer',
      rawHeaders: [
        'Authorization',
        'Bearer browser.first',
        'Authorization',
        'Bearer browser.second',
      ],
    },
    {
      name: 'unsupported proxy identity input',
      rawHeaders: [
        'Authorization',
        'Bearer verified.id.token',
        'X-Auth-Request-User',
        'browser-user',
      ],
    },
  ])(
    'answers $name with a JSON 401 without reaching the API',
    async ({ rawHeaders }) => {
      const event = eventWithHeaders(rawHeaders)

      await expect(handler(event)).resolves.toMatchObject({ statusCode: 401 })

      // Answered directly: a thrown error would reach Nuxt's page renderer.
      expect(setResponseStatus).toHaveBeenCalledWith(event, 401)
      expect(setResponseHeader).toHaveBeenCalledWith(
        event,
        'content-type',
        'application/json; charset=utf-8',
      )
      expect(proxyRequest).not.toHaveBeenCalled()
    },
  )

  it('forwards import progress without draining the response into the Nitro buffer', async () => {
    const event = eventWithHeaders([
      'Authorization',
      'Bearer verified.id.token',
    ])
    event.requestUrl.pathname = '/rpc/municipality-import'
    await handler(event)
    const options = proxyRequest.mock.calls[0]?.[2] as {
      streamRequest: boolean
      onResponse: (event: AdminRpcEvent, response: Response) => void
    }
    expect(options.streamRequest).toBe(true)
    options.onResponse(event, new Response('{}', { status: 202 }))
    expect(sendStream).not.toHaveBeenCalled()
    const progress = new Response(new ReadableStream())
    options.onResponse(event, progress)
    expect(sendStream).toHaveBeenCalledWith(event, progress.body)
    expect(progress.bodyUsed).toBe(false)
  })

  it('removes browser credentials and forwards only the trusted proxy bearer', async () => {
    const event = eventWithHeaders([
      'Authorization',
      'Bearer verified.id.token',
      'X-Forwarded-User',
      'user_123',
      'X-Forwarded-Email',
      'trusted@example.test',
    ])

    await expect(handler(event)).resolves.toEqual({ forwarded: true })

    expect(event.node.req.headers).toEqual({ 'x-request-id': 'request-123' })
    expect(proxyRequest).toHaveBeenCalledOnce()
    expect(proxyRequest).toHaveBeenCalledWith(
      event,
      'http://dosvit-api:4000/rpc/municipality.profile',
      {
        headers: {
          authorization: 'Bearer verified.id.token',
          'x-dosvit-municipality-host': 'hromada.test',
          'x-request-id': 'request-123',
        },
      },
    )
  })
})
