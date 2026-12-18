import { randomUUID } from 'node:crypto'
import { LogtoTokenError } from '@dosvit/auth-logto'
import { withTelemetryCorrelation } from '@dosvit/observability'
import {
  isSpanContextValid,
  context as otelContext,
  propagation,
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  trace,
} from '@opentelemetry/api'
import { RPCHandler } from '@orpc/server/fetch'

import type { Context } from './context'
import { MunicipalityNotFoundError } from './database-context'
import { municipalityImportResponse } from './municipality-import/http'
import { router } from './router'

export const requestIdHeader = 'x-request-id'

const liveHealthPath = '/health/live'
const readyHealthPath = '/health/ready'
const tracer = trace.getTracer('dosvit.api.http')
const requestHeaderGetter = {
  get: (carrier: Headers, key: string): string | undefined =>
    carrier.get(key) ?? undefined,
  keys: (): string[] => ['traceparent', 'tracestate', 'baggage'],
}
const validRequestIdPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/
const responseSecurityHeaders = {
  'content-security-policy':
    "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), geolocation=(), microphone=()',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'x-permitted-cross-domain-policies': 'none',
} as const

const canonicalApiRoute = (pathname: string): string => {
  if (pathname === liveHealthPath || pathname === readyHealthPath) {
    return pathname
  }
  if (pathname === '/rpc' || pathname.startsWith('/rpc/')) return '/rpc'
  return '/unmatched'
}

export type ContextFactory = (
  request: Request,
  requestId: string,
) => Context | Promise<Context>

export type ReadinessCheck = () => void | Promise<void>

export type ApiRequestLog = {
  readonly event: 'http.request'
  readonly requestId: string
  readonly method: string
  readonly route: string
  readonly status: number
  readonly durationMs: number
  readonly municipalityKey?: string
  readonly subject?: string
  readonly traceId?: string
  readonly spanId?: string
}

export type ApiRequestLogSink = (entry: ApiRequestLog) => void

export type RpcFetchOptions = {
  readonly generateRequestId?: () => string
  readonly writeRequestLog?: ApiRequestLogSink
}

const defaultRequestLogSink: ApiRequestLogSink = (entry) => {
  console.info(JSON.stringify(entry))
}

const resolveRequestId = (
  request: Request,
  generateRequestId: () => string,
): string => {
  const providedRequestId = request.headers.get(requestIdHeader)
  return providedRequestId && validRequestIdPattern.test(providedRequestId)
    ? providedRequestId
    : generateRequestId()
}

const applyOperationalHeaders = (
  response: Response,
  requestId: string,
): Response => {
  const headers = new Headers(response.headers)
  headers.set(requestIdHeader, requestId)

  for (const [name, value] of Object.entries(responseSecurityHeaders)) {
    headers.set(name, value)
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

const jsonResponse = (
  request: Request,
  body: Readonly<Record<string, string>>,
  status = 200,
): Response =>
  new Response(request.method === 'HEAD' ? null : JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
    },
  })

const methodNotAllowedResponse = (): Response =>
  new Response('Method not allowed', {
    status: 405,
    headers: {
      allow: 'GET, HEAD',
    },
  })

export const createRpcFetch = (
  createContext: ContextFactory,
  checkReadiness: ReadinessCheck,
  options: RpcFetchOptions = {},
) => {
  const handler = new RPCHandler(router)
  const generateRequestId = options.generateRequestId ?? randomUUID
  const writeRequestLog = options.writeRequestLog ?? defaultRequestLogSink

  return async (request: Request): Promise<Response> => {
    const startedAt = performance.now()
    const pathname = new URL(request.url).pathname
    const route = canonicalApiRoute(pathname)
    const requestId = resolveRequestId(request, generateRequestId)
    const parentContext = propagation.extract(
      ROOT_CONTEXT,
      request.headers,
      requestHeaderGetter,
    )
    const span = tracer.startSpan(
      `${request.method} ${route}`,
      {
        kind: SpanKind.SERVER,
        attributes: {
          'http.request.method': request.method,
          'http.route': route,
          'server.address': new URL(request.url).hostname,
        },
      },
      parentContext,
    )
    return withTelemetryCorrelation({ requestId }, () =>
      otelContext.with(trace.setSpan(parentContext, span), async () => {
        let context: Context | undefined
        let response: Response | undefined

        try {
          if (pathname === liveHealthPath) {
            response =
              request.method === 'GET' || request.method === 'HEAD'
                ? jsonResponse(request, { status: 'ok' })
                : methodNotAllowedResponse()
          } else if (pathname === readyHealthPath) {
            if (request.method !== 'GET' && request.method !== 'HEAD') {
              response = methodNotAllowedResponse()
            } else {
              try {
                await checkReadiness()
                response = jsonResponse(request, { status: 'ready' })
              } catch {
                response = jsonResponse(request, { status: 'not_ready' }, 503)
              }
            }
          } else if (pathname !== '/rpc' && !pathname.startsWith('/rpc/')) {
            response = new Response('Not found', { status: 404 })
          } else {
            try {
              context = await createContext(request, requestId)
            } catch (error) {
              if (error instanceof MunicipalityNotFoundError) {
                response = new Response('Municipality not found', {
                  status: 404,
                })
              } else if (error instanceof LogtoTokenError) {
                const status = error.code === 'WRONG_ORGANIZATION' ? 403 : 401
                const headers = new Headers()

                if (status === 401) {
                  headers.set('www-authenticate', 'Bearer realm="dosvit-api"')
                }

                response = new Response(
                  status === 401 ? 'Unauthorized' : 'Forbidden',
                  {
                    status,
                    headers,
                  },
                )
              } else {
                throw error
              }
            }

            if (!response) {
              if (!context) {
                throw new Error(
                  'Request context was not resolved for an RPC request',
                )
              }
              const resolvedContext = context

              const result = await withTelemetryCorrelation(
                {
                  municipalityId: resolvedContext.municipality.id,
                  municipalityKey: resolvedContext.municipality.key,
                },
                async () =>
                  pathname === '/rpc/municipality-import'
                    ? {
                        matched: true,
                        response: await municipalityImportResponse(
                          request,
                          resolvedContext,
                        ),
                      }
                    : handler.handle(request, {
                        prefix: '/rpc',
                        context: resolvedContext,
                      }),
              )

              response = result.matched
                ? result.response
                : new Response('Not found', { status: 404 })
            }
          }
        } catch {
          response = new Response('Internal server error', { status: 500 })
        }

        const operationalResponse = applyOperationalHeaders(
          response ?? new Response('Internal server error', { status: 500 }),
          requestId,
        )
        span.setAttribute(
          'http.response.status_code',
          operationalResponse.status,
        )
        if (context) {
          span.setAttribute('dosvit.municipality.key', context.municipality.key)
        }
        if (operationalResponse.status >= 500) {
          span.setStatus({ code: SpanStatusCode.ERROR })
        } else {
          span.setStatus({ code: SpanStatusCode.OK })
        }
        const spanContext = span.spanContext()
        const logEntry: ApiRequestLog = {
          event: 'http.request',
          requestId,
          method: request.method,
          route,
          status: operationalResponse.status,
          durationMs: Math.max(
            0,
            Math.round((performance.now() - startedAt) * 100) / 100,
          ),
          ...(context ? { municipalityKey: context.municipality.key } : {}),
          ...(context?.actor ? { subject: context.actor.subject } : {}),
          ...(isSpanContextValid(spanContext)
            ? { traceId: spanContext.traceId, spanId: spanContext.spanId }
            : {}),
        }

        try {
          writeRequestLog(logEntry)
        } catch {
          // Logging must never change the request outcome.
        }

        span.end()

        return operationalResponse
      }),
    )
  }
}
