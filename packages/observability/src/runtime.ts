import { randomUUID } from 'node:crypto'
import {
  context,
  isSpanContextValid,
  metrics,
  propagation,
  ROOT_CONTEXT,
  type Span,
  SpanKind,
  SpanStatusCode,
  trace,
} from '@opentelemetry/api'
import { logs, SeverityNumber } from '@opentelemetry/api-logs'
import { resourceFromAttributes } from '@opentelemetry/resources'
import { NodeSDK } from '@opentelemetry/sdk-node'
import {
  assertSafeResourceValue,
  type ObservabilityEnvironment,
  readNodeObservabilityConfig,
} from './config'
import {
  currentTelemetryCorrelation,
  sanitizeTelemetryCorrelation,
  type TelemetryCorrelation,
  telemetryCorrelationAttributes,
  withTelemetryCorrelation,
} from './correlation'

type OperationKind =
  | 'api'
  | 'database'
  | 'external'
  | 'job'
  | 'migration'
  | 'nuxt'

type OperationOutcome = 'ok' | 'error'

export type OperationObservation = {
  readonly kind: OperationKind
  readonly name: string
  readonly correlation?: TelemetryCorrelation
}

export type OperationOutcomeObservation = OperationObservation & {
  readonly outcome: OperationOutcome
  readonly durationMs?: number
  readonly errorType?: string
}

export type DatabasePoolStateObservation = {
  readonly event:
    | 'acquired'
    | 'closed'
    | 'evicted'
    | 'open-failed'
    | 'opened'
    | 'released'
    | 'saturated'
  readonly cachedPoolCount: number
  readonly busyPoolCount: number
  readonly leaseCount: number
  readonly maxCachedPoolCount: number
  readonly connectionCount: number | null
  readonly idleConnectionCount: number | null
  readonly waitingRequestCount: number | null
}

export type ServerRequestObservation = {
  readonly requestId: string
  readonly traceparent?: string
  readonly finish: (input: {
    readonly status: number
    readonly correlation?: TelemetryCorrelation
  }) => void
}

export type TelemetryFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>

export type ObservabilityRuntime = {
  readonly enabled: boolean
  readonly runOperation: <Value>(
    input: OperationObservation,
    operation: () => Promise<Value>,
  ) => Promise<Value>
  readonly recordOperationOutcome: (input: OperationOutcomeObservation) => void
  readonly recordDatabasePoolState: (
    input: DatabasePoolStateObservation,
  ) => void
  readonly startServerRequest: (input: {
    readonly method: string
    readonly pathname: string
    readonly requestId?: string
    readonly traceparent?: string
  }) => ServerRequestObservation
  readonly instrumentFetch: (
    system: string,
    fetchImplementation?: TelemetryFetch,
  ) => TelemetryFetch
  readonly shutdown: () => Promise<void>
}

export type StartNodeObservabilityOptions = {
  readonly serviceName: string
  readonly serviceVersion: string
  readonly environment?: ObservabilityEnvironment
  readonly writeLog?: (serialized: string) => void
}

const safeOperationNamePattern = /^[a-z][a-z0-9._-]{0,127}$/u
const validTraceparentPattern = /^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/u
const knownHttpRouteRoots = new Set([
  '_nuxt',
  'about',
  'appeals',
  'auth',
  'broadcasts',
  'budget-simulator',
  'calendar',
  'cc-structure',
  'contacts',
  'documents',
  'e-data-spending',
  'economic-profile',
  'enterprises',
  'enterprises-registry',
  'gender-equality',
  'invest-projects',
  'jobs',
  'links',
  'municipality-profile',
  'news',
  'notifications',
  'open-budget',
  'participation-budget',
  'petitions',
  'platform',
  'profile',
  'prozorro-tenders',
  'public-discussions',
  'search',
  'services',
  'settings',
  'sitemap.xml',
  'staff-profile',
  'static-pages',
  'support',
  'survey',
  'team',
  'user',
])
const requestHeaderGetter = {
  get: (carrier: Headers, key: string): string | undefined =>
    carrier.get(key) ?? undefined,
  keys: (): string[] => ['traceparent', 'tracestate', 'baggage'],
}
const requestHeaderSetter = {
  set: (carrier: Headers, key: string, value: string): void => {
    carrier.set(key, value)
  },
}

const assertOperationName = (name: string): string => {
  if (!safeOperationNamePattern.test(name)) {
    throw new Error(`Unsafe telemetry operation name: ${name}`)
  }
  return name
}

const errorType = (error: unknown): string =>
  error instanceof Error && safeOperationNamePattern.test(error.name)
    ? error.name
    : 'Error'

const normalizedMethod = (method: string): string => {
  const value = method.trim().toUpperCase()
  return /^[A-Z]{1,16}$/u.test(value) ? value : 'OTHER'
}

/** Keeps request metrics bounded to shell/feature roots, never record slugs. */
export const normalizeHttpRoute = (pathname: string): string => {
  if (pathname === '/') return '/'
  const segments = pathname.split('/').filter(Boolean)
  if (segments[0] === 'health') {
    return segments[1] === 'live' || segments[1] === 'ready'
      ? `/health/${segments[1]}`
      : '/health/other'
  }
  if (segments[0] === 'rpc') return '/rpc'
  return segments[0] && knownHttpRouteRoots.has(segments[0])
    ? `/${segments[0]}`
    : '/unmatched'
}

const spanTraceparent = (span: Span): string | undefined => {
  const spanContext = span.spanContext()
  if (!isSpanContextValid(spanContext)) return undefined
  const flags = spanContext.traceFlags.toString(16).padStart(2, '0')
  return `00-${spanContext.traceId}-${spanContext.spanId}-${flags}`
}

export const startNodeObservability = (
  options: StartNodeObservabilityOptions,
): ObservabilityRuntime => {
  const environment = options.environment ?? process.env
  const config = readNodeObservabilityConfig(environment)
  const serviceName = assertSafeResourceValue(
    'observability serviceName',
    options.serviceName,
  )
  const serviceVersion = assertSafeResourceValue(
    'observability serviceVersion',
    options.serviceVersion,
  )
  const writeLog =
    options.writeLog ?? ((serialized: string) => console.info(serialized))
  let sdk: NodeSDK | undefined

  if (config.enabled) {
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = config.endpoint
    process.env.OTEL_EXPORTER_OTLP_PROTOCOL = 'http/protobuf'
    process.env.OTEL_TRACES_EXPORTER = 'otlp'
    process.env.OTEL_METRICS_EXPORTER = 'otlp'
    process.env.OTEL_LOGS_EXPORTER = 'otlp'
    process.env.OTEL_METRIC_EXPORT_INTERVAL = String(
      config.metricExportIntervalMilliseconds,
    )
    sdk = new NodeSDK({
      autoDetectResources: false,
      resource: resourceFromAttributes({
        'service.name': serviceName,
        'service.version': serviceVersion,
        'deployment.environment.name': config.deploymentEnvironment,
      }),
    })
    sdk.start()
  }

  const instrumentationName = `${serviceName}.operations`
  const tracer = trace.getTracer(instrumentationName, serviceVersion)
  const meter = metrics.getMeter(instrumentationName, serviceVersion)
  const logger = logs.getLogger(instrumentationName, serviceVersion)
  const operationCounter = meter.createCounter('dosvit.operation.executions', {
    description: 'Completed DOSVIT runtime operations.',
  })
  const operationDuration = meter.createHistogram('dosvit.operation.duration', {
    description: 'DOSVIT runtime operation duration.',
    unit: 's',
  })
  const serverRequestCounter = meter.createCounter(
    'dosvit.server.http.requests',
    { description: 'Completed DOSVIT Nuxt server requests.' },
  )
  const serverRequestDuration = meter.createHistogram(
    'dosvit.server.http.request.duration',
    {
      description: 'DOSVIT Nuxt server request duration.',
      unit: 's',
    },
  )
  const databasePoolEventCounter = meter.createCounter(
    'dosvit.database.tenant_pool.events',
    { description: 'Bounded tenant database pool lifecycle events.' },
  )
  const databasePoolCached = meter.createHistogram(
    'dosvit.database.tenant_pool.cached',
    { description: 'Tenant database pools currently held in the LRU cache.' },
  )
  const databasePoolBusy = meter.createHistogram(
    'dosvit.database.tenant_pool.busy',
    { description: 'Cached tenant database pools with active leases.' },
  )
  const databasePoolLeases = meter.createHistogram(
    'dosvit.database.tenant_pool.leases',
    { description: 'Active tenant database pool leases.' },
  )
  const databasePoolUtilization = meter.createHistogram(
    'dosvit.database.tenant_pool.cache_utilization',
    {
      description: 'Fraction of configured tenant pool-cache capacity in use.',
      unit: '1',
    },
  )
  const databasePoolConnections = meter.createHistogram(
    'dosvit.database.tenant_pool.connections',
    { description: 'PostgreSQL connections in the observed tenant pool.' },
  )
  const databasePoolIdleConnections = meter.createHistogram(
    'dosvit.database.tenant_pool.connections_idle',
    { description: 'Idle PostgreSQL connections in the observed tenant pool.' },
  )
  const databasePoolWaitingRequests = meter.createHistogram(
    'dosvit.database.tenant_pool.waiting_requests',
    { description: 'Requests waiting for a PostgreSQL tenant connection.' },
  )

  const safePoolCount = (name: string, value: number): number => {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`Invalid ${name} database pool observation.`)
    }
    return value
  }

  const recordDatabasePoolState: ObservabilityRuntime['recordDatabasePoolState'] =
    (input) => {
      const cached = safePoolCount('cached', input.cachedPoolCount)
      const busy = safePoolCount('busy', input.busyPoolCount)
      const leases = safePoolCount('lease', input.leaseCount)
      const capacity = safePoolCount('capacity', input.maxCachedPoolCount)
      if (
        capacity === 0 ||
        busy > cached ||
        cached > capacity ||
        leases < busy
      ) {
        throw new Error('Inconsistent database pool observation.')
      }
      const attributes = { 'database.pool.event': input.event }
      databasePoolEventCounter.add(1, attributes)
      databasePoolCached.record(cached, attributes)
      databasePoolBusy.record(busy, attributes)
      databasePoolLeases.record(leases, attributes)
      databasePoolUtilization.record(cached / capacity, attributes)

      const optionalCounts = [
        [databasePoolConnections, 'connection', input.connectionCount],
        [
          databasePoolIdleConnections,
          'idle connection',
          input.idleConnectionCount,
        ],
        [
          databasePoolWaitingRequests,
          'waiting request',
          input.waitingRequestCount,
        ],
      ] as const
      for (const [instrument, name, value] of optionalCounts) {
        if (value !== null)
          instrument.record(safePoolCount(name, value), attributes)
      }

      if (input.event !== 'saturated' && input.event !== 'open-failed') return
      const entry = {
        event: 'database.pool',
        'database.pool.event': input.event,
        'database.pool.cached': cached,
        'database.pool.busy': busy,
        'database.pool.leases': leases,
        'database.pool.capacity': capacity,
      } as const
      writeLog(JSON.stringify(entry))
      logger.emit({
        eventName: entry.event,
        severityNumber:
          input.event === 'open-failed'
            ? SeverityNumber.ERROR
            : SeverityNumber.WARN,
        severityText: input.event === 'open-failed' ? 'ERROR' : 'WARN',
        body: 'Tenant database pool requires attention',
        attributes: { ...entry, 'event.name': entry.event },
      })
    }

  const recordOperationOutcome = (input: OperationOutcomeObservation): void => {
    const name = assertOperationName(input.name)
    const attributes = {
      'operation.kind': input.kind,
      'operation.name': name,
      'operation.outcome': input.outcome,
    } as const
    operationCounter.add(1, attributes)
    if (input.durationMs !== undefined) {
      operationDuration.record(input.durationMs / 1_000, attributes)
    }
    const correlation = telemetryCorrelationAttributes(input.correlation)
    const entry = {
      event: 'operation.completed',
      ...attributes,
      ...correlation,
      ...(input.durationMs === undefined
        ? {}
        : { 'operation.duration_ms': input.durationMs }),
      ...(input.errorType ? { 'error.type': input.errorType } : {}),
    }
    writeLog(JSON.stringify(entry))
    logger.emit({
      eventName: entry.event,
      severityNumber:
        input.outcome === 'error' ? SeverityNumber.ERROR : SeverityNumber.INFO,
      severityText: input.outcome === 'error' ? 'ERROR' : 'INFO',
      body: 'Runtime operation completed',
      attributes: { ...entry, 'event.name': entry.event },
    })
  }

  const runOperation = async <Value>(
    input: OperationObservation,
    operation: () => Promise<Value>,
  ): Promise<Value> => {
    const name = assertOperationName(input.name)
    const correlation = sanitizeTelemetryCorrelation(input.correlation)
    const startedAt = performance.now()
    const span = tracer.startSpan(name, {
      kind: SpanKind.INTERNAL,
      attributes: {
        'operation.kind': input.kind,
        'operation.name': name,
        ...telemetryCorrelationAttributes(correlation),
      },
    })
    return withTelemetryCorrelation(correlation, () =>
      context.with(trace.setSpan(context.active(), span), async () => {
        try {
          const result = await operation()
          span.setStatus({ code: SpanStatusCode.OK })
          recordOperationOutcome({
            ...input,
            correlation,
            outcome: 'ok',
            durationMs: performance.now() - startedAt,
          })
          return result
        } catch (error) {
          const type = errorType(error)
          span.setAttribute('error.type', type)
          span.setStatus({ code: SpanStatusCode.ERROR })
          recordOperationOutcome({
            ...input,
            correlation,
            outcome: 'error',
            durationMs: performance.now() - startedAt,
            errorType: type,
          })
          throw error
        } finally {
          span.end()
        }
      }),
    )
  }

  const startServerRequest: ObservabilityRuntime['startServerRequest'] = (
    input,
  ) => {
    const method = normalizedMethod(input.method)
    const route = normalizeHttpRoute(input.pathname)
    const requestId =
      sanitizeTelemetryCorrelation(
        input.requestId ? { requestId: input.requestId } : undefined,
      ).requestId ?? randomUUID()
    const carrier = new Headers()
    if (input.traceparent && validTraceparentPattern.test(input.traceparent)) {
      carrier.set('traceparent', input.traceparent)
    }
    const parent = propagation.extract(
      ROOT_CONTEXT,
      carrier,
      requestHeaderGetter,
    )
    const span = tracer.startSpan(
      `${method} ${route}`,
      {
        kind: SpanKind.SERVER,
        attributes: {
          'http.request.method': method,
          'http.route': route,
          'request.id': requestId,
        },
      },
      parent,
    )
    const startedAt = performance.now()
    let finished = false

    const traceparent = spanTraceparent(span) ?? input.traceparent
    return {
      requestId,
      ...(traceparent ? { traceparent } : {}),
      finish(finishInput) {
        if (finished) return
        finished = true
        const status = finishInput.status
        const durationMs = performance.now() - startedAt
        const metricAttributes = {
          'http.request.method': method,
          'http.route': route,
          'http.response.status_code': status,
        }
        serverRequestCounter.add(1, metricAttributes)
        serverRequestDuration.record(durationMs / 1_000, metricAttributes)
        const correlation = sanitizeTelemetryCorrelation({
          ...finishInput.correlation,
          requestId,
        })
        const entry = {
          event: 'http.request',
          'request.id': requestId,
          ...metricAttributes,
          'http.server.request.duration': durationMs / 1_000,
          ...telemetryCorrelationAttributes(correlation),
          ...(spanTraceparent(span)
            ? {
                trace_id: span.spanContext().traceId,
                span_id: span.spanContext().spanId,
              }
            : {}),
        }
        writeLog(JSON.stringify(entry))
        logger.emit({
          eventName: entry.event,
          severityNumber:
            status >= 500
              ? SeverityNumber.ERROR
              : status >= 400
                ? SeverityNumber.WARN
                : SeverityNumber.INFO,
          body: 'HTTP request completed',
          attributes: { ...entry, 'event.name': entry.event },
        })
        span.setAttribute('http.response.status_code', status)
        span.setAttributes(telemetryCorrelationAttributes(correlation))
        span.setStatus({
          code: status >= 500 ? SpanStatusCode.ERROR : SpanStatusCode.OK,
        })
        span.end()
      },
    }
  }

  const instrumentFetch: ObservabilityRuntime['instrumentFetch'] = (
    system,
    fetchImplementation = globalThis.fetch,
  ) => {
    const safeSystem = assertOperationName(system)
    const observedFetch: TelemetryFetch = async (input, init) => {
      const request = input instanceof Request ? input : undefined
      const method = normalizedMethod(init?.method ?? request?.method ?? 'GET')
      const headers = new Headers(init?.headers ?? request?.headers)
      const correlation = currentTelemetryCorrelation()
      if (correlation.requestId) {
        headers.set('x-request-id', correlation.requestId)
      }
      const startedAt = performance.now()
      const name = `${safeSystem}.request`
      const span = tracer.startSpan(name, {
        kind: SpanKind.CLIENT,
        attributes: {
          'operation.kind': 'external',
          'operation.name': name,
          'server.address': safeSystem,
          'http.request.method': method,
          ...telemetryCorrelationAttributes(correlation),
        },
      })
      const clientContext = trace.setSpan(context.active(), span)
      propagation.inject(clientContext, headers, requestHeaderSetter)

      return context.with(clientContext, async () => {
        try {
          const response = await fetchImplementation(input, {
            ...init,
            headers,
          })
          const outcome = response.ok ? 'ok' : 'error'
          span.setAttribute('http.response.status_code', response.status)
          span.setStatus({
            code: response.ok ? SpanStatusCode.OK : SpanStatusCode.ERROR,
          })
          recordOperationOutcome({
            kind: 'external',
            name,
            correlation,
            outcome,
            durationMs: performance.now() - startedAt,
          })
          return response
        } catch (error) {
          const type = errorType(error)
          span.setAttribute('error.type', type)
          span.setStatus({ code: SpanStatusCode.ERROR })
          recordOperationOutcome({
            kind: 'external',
            name,
            correlation,
            outcome: 'error',
            durationMs: performance.now() - startedAt,
            errorType: type,
          })
          throw error
        } finally {
          span.end()
        }
      })
    }
    return observedFetch
  }

  return {
    enabled: config.enabled,
    runOperation,
    recordOperationOutcome,
    recordDatabasePoolState,
    startServerRequest,
    instrumentFetch,
    async shutdown() {
      try {
        await sdk?.shutdown()
      } catch {
        // Telemetry shutdown must not block service termination.
      }
    },
  }
}
