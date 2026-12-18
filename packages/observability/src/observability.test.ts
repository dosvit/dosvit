import { propagation, SpanKind, trace } from '@opentelemetry/api'
import { core, tracing } from '@opentelemetry/sdk-node'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  normalizeHttpRoute,
  readNodeObservabilityConfig,
  sanitizeTelemetryCorrelation,
  startNodeObservability,
  telemetryCorrelationAttributes,
} from './index'

const spanExporter = new tracing.InMemorySpanExporter()
const tracerProvider = new tracing.BasicTracerProvider({
  spanProcessors: [new tracing.SimpleSpanProcessor(spanExporter)],
})

beforeAll(() => {
  if (!trace.setGlobalTracerProvider(tracerProvider)) {
    throw new Error('The observability test tracer provider was not installed.')
  }
  if (!propagation.setGlobalPropagator(new core.W3CTraceContextPropagator())) {
    throw new Error('The observability test propagator was not installed.')
  }
})

afterAll(async () => {
  await tracerProvider.shutdown()
  trace.disable()
  propagation.disable()
})

describe('DOSVIT observability conventions', () => {
  it('is opt-in with a loopback Collector and bounded resource fields', () => {
    expect(readNodeObservabilityConfig({})).toEqual({
      enabled: false,
      endpoint: 'http://127.0.0.1:4318',
      deploymentEnvironment: 'local',
      metricExportIntervalMilliseconds: 5_000,
    })
  })

  it.each([
    [{ DOSVIT_OTEL_ENABLED: 'yes' }, 'true or false'],
    [{ DOSVIT_OTEL_METRIC_EXPORT_INTERVAL_MS: '0' }, 'positive integer'],
    [{ OTEL_EXPORTER_OTLP_ENDPOINT: 'file:///tmp/otel' }, 'http or https'],
    [
      { OTEL_EXPORTER_OTLP_ENDPOINT: 'https://user:secret@otel.test' },
      'must not contain credentials',
    ],
    [
      { DOSVIT_DEPLOYMENT_ENVIRONMENT: 'production cluster' },
      'letters, digits',
    ],
  ])('rejects unsafe configuration %#', (environment, message) => {
    expect(() => readNodeObservabilityConfig(environment)).toThrow(message)
  })

  it('allowlists correlation identifiers and omits content-like values', () => {
    const safe = sanitizeTelemetryCorrelation({
      requestId: 'request-42',
      jobId: 'job:91',
      municipalityId: '00000000-0000-4000-8000-000000000001',
      municipalityKey: 'test-hromada',
      featureKey: 'documents',
      migrationRunId: 'migration.123',
      migrationId: '0045_feature',
    })
    expect(telemetryCorrelationAttributes(safe)).toEqual({
      'request.id': 'request-42',
      'job.id': 'job:91',
      'dosvit.municipality.id': '00000000-0000-4000-8000-000000000001',
      'dosvit.municipality.key': 'test-hromada',
      'dosvit.feature.key': 'documents',
      'dosvit.migration.run.id': 'migration.123',
      'dosvit.migration.id': '0045_feature',
    })
    expect(
      sanitizeTelemetryCorrelation({
        requestId: 'PRIVATE-EMAIL@example.test',
        municipalityKey: '../secret',
        featureKey: 'Documents',
      }),
    ).toEqual({})
  })

  it('bounds HTTP route labels before metrics or logs see them', () => {
    expect(normalizeHttpRoute('/')).toBe('/')
    expect(normalizeHttpRoute('/health/ready')).toBe('/health/ready')
    expect(normalizeHttpRoute('/health/private-probe')).toBe('/health/other')
    expect(normalizeHttpRoute('/rpc/news/list?ignored=true')).toBe('/rpc')
    expect(normalizeHttpRoute('/news/private-article-slug')).toBe('/news')
    expect(normalizeHttpRoute('/notifications/private-request-id')).toBe(
      '/notifications',
    )
    expect(normalizeHttpRoute('/attacker-controlled-root/private')).toBe(
      '/unmatched',
    )
  })

  it('records safe operation and external outcomes without URL or header data', async () => {
    const lines: string[] = []
    const runtime = startNodeObservability({
      serviceName: 'dosvit-test',
      serviceVersion: 'test',
      environment: {},
      writeLog: (line) => lines.push(line),
    })
    const fetchSpy = vi.fn(
      async (_input: string | URL | Request, _init?: RequestInit) =>
        new Response('ok'),
    )
    const observedFetch = runtime.instrumentFetch('photon', fetchSpy)

    await runtime.runOperation(
      {
        kind: 'job',
        name: 'search.rebuild',
        correlation: {
          jobId: 'job-1',
          municipalityId: '00000000-0000-4000-8000-000000000001',
        },
      },
      () =>
        observedFetch('https://photon.internal/api?q=private-address', {
          headers: { authorization: 'Bearer private-secret' },
        }),
    )

    const serialized = lines.join('\n')
    expect(serialized).toContain('search.rebuild')
    expect(serialized).toContain('photon.request')
    expect(serialized).toContain('job-1')
    expect(serialized).not.toContain('private-address')
    expect(serialized).not.toContain('private-secret')
    const externalEntry = lines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .find((entry) => entry['operation.name'] === 'photon.request')
    expect(externalEntry?.['job.id']).toBe('job-1')
    expect(externalEntry?.['dosvit.municipality.id']).toBe(
      '00000000-0000-4000-8000-000000000001',
    )
    expect(fetchSpy).toHaveBeenCalledOnce()
    await runtime.shutdown()
  })

  it('injects the active outbound client span into request headers', async () => {
    spanExporter.reset()
    let forwardedHeaders: Headers | undefined
    const runtime = startNodeObservability({
      serviceName: 'dosvit-trace-propagation-test',
      serviceVersion: 'test',
      environment: {},
      writeLog: () => undefined,
    })
    const observedFetch = runtime.instrumentFetch(
      'photon',
      async (_input, init) => {
        forwardedHeaders = new Headers(init?.headers)
        return new Response('ok')
      },
    )

    await observedFetch('https://photon.internal/api')

    const outboundSpan = spanExporter
      .getFinishedSpans()
      .find(({ name }) => name === 'photon.request')
    if (!outboundSpan)
      throw new Error('The outbound client span was not ended.')
    const spanContext = outboundSpan.spanContext()
    expect(outboundSpan.kind).toBe(SpanKind.CLIENT)
    const traceFlags = spanContext.traceFlags.toString(16).padStart(2, '0')
    expect(forwardedHeaders?.get('traceparent')).toBe(
      `00-${spanContext.traceId}-${spanContext.spanId}-${traceFlags}`,
    )

    await runtime.shutdown()
  })

  it('finishes an HTTP observation once and keeps only a bounded route', () => {
    const lines: string[] = []
    const runtime = startNodeObservability({
      serviceName: 'dosvit-web-test',
      serviceVersion: 'test',
      environment: {},
      writeLog: (line) => lines.push(line),
    })
    const request = runtime.startServerRequest({
      method: 'GET',
      pathname: '/survey/show/private-record-id',
      requestId: 'request-1',
    })
    request.finish({ status: 200 })
    request.finish({ status: 500 })

    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('"http.route":"/survey"')
    expect(lines[0]).not.toContain('private-record-id')
  })

  it('records bounded tenant-pool saturation without tenant identifiers', () => {
    const lines: string[] = []
    const runtime = startNodeObservability({
      serviceName: 'dosvit-pool-test',
      serviceVersion: 'test',
      environment: {},
      writeLog: (line) => lines.push(line),
    })

    runtime.recordDatabasePoolState({
      event: 'acquired',
      cachedPoolCount: 2,
      busyPoolCount: 1,
      leaseCount: 1,
      maxCachedPoolCount: 8,
      connectionCount: 1,
      idleConnectionCount: 0,
      waitingRequestCount: 0,
    })
    expect(lines).toEqual([])

    runtime.recordDatabasePoolState({
      event: 'saturated',
      cachedPoolCount: 8,
      busyPoolCount: 8,
      leaseCount: 9,
      maxCachedPoolCount: 8,
      connectionCount: null,
      idleConnectionCount: null,
      waitingRequestCount: null,
    })
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0] ?? '')).toEqual({
      event: 'database.pool',
      'database.pool.event': 'saturated',
      'database.pool.cached': 8,
      'database.pool.busy': 8,
      'database.pool.leases': 9,
      'database.pool.capacity': 8,
    })
    expect(lines[0]).not.toContain('municipality')
    expect(() =>
      runtime.recordDatabasePoolState({
        event: 'released',
        cachedPoolCount: 2,
        busyPoolCount: 3,
        leaseCount: 3,
        maxCachedPoolCount: 8,
        connectionCount: null,
        idleConnectionCount: null,
        waitingRequestCount: null,
      }),
    ).toThrow('Inconsistent database pool observation')
  })
})
