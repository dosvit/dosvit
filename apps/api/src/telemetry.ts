import {
  type DatabasePoolStateObservation,
  type OperationObservation,
  startNodeObservability,
  type TelemetryFetch,
} from '@dosvit/observability'
import { metrics } from '@opentelemetry/api'
import { logs, SeverityNumber } from '@opentelemetry/api-logs'

import type { ApiRequestLog, ApiRequestLogSink } from './http'

type Environment = Readonly<Record<string, string | undefined>>

export type ApiTelemetryConfig = {
  readonly enabled: boolean
  readonly endpoint: string
  readonly serviceVersion: string
  readonly deploymentEnvironment: string
  readonly metricExportIntervalMilliseconds: number
}

export type ApiTelemetryRuntime = {
  readonly writeRequestLog: ApiRequestLogSink
  readonly instrumentFetch: (
    system: string,
    fetchImplementation?: TelemetryFetch,
  ) => TelemetryFetch
  readonly runOperation: <Value>(
    input: OperationObservation,
    operation: () => Promise<Value>,
  ) => Promise<Value>
  readonly recordDatabasePoolState: (
    input: DatabasePoolStateObservation,
  ) => void
  readonly shutdown: () => Promise<void>
}

const booleanValues = new Map<string, boolean>([
  ['true', true],
  ['false', false],
])
const safeServiceVersionPattern = /^[A-Za-z0-9._-]{1,64}$/

const readBoolean = (
  environment: Environment,
  name: string,
  fallback: boolean,
): boolean => {
  const raw = environment[name]
  if (raw === undefined) {
    return fallback
  }

  const parsed = booleanValues.get(raw.trim().toLowerCase())
  if (parsed === undefined) {
    throw new Error(`${name} must be either true or false.`)
  }

  return parsed
}

const readPositiveInteger = (
  environment: Environment,
  name: string,
  fallback: number,
): number => {
  const raw = environment[name]
  const value = raw === undefined ? fallback : Number(raw)

  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer.`)
  }

  return value
}

const readEndpoint = (raw: string): string => {
  const url = new URL(raw)

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('OTEL_EXPORTER_OTLP_ENDPOINT must use http or https.')
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error(
      'OTEL_EXPORTER_OTLP_ENDPOINT must not contain credentials, a query, or a fragment.',
    )
  }

  return url.toString().replace(/\/$/, '')
}

export const readApiTelemetryConfig = (
  environment: Environment,
): ApiTelemetryConfig => {
  const serviceVersion = environment.DOSVIT_API_APP_VERSION ?? 'unknown'
  if (!safeServiceVersionPattern.test(serviceVersion)) {
    throw new Error(
      'DOSVIT_API_APP_VERSION must contain only letters, digits, dots, underscores, or hyphens.',
    )
  }
  const deploymentEnvironment =
    environment.DOSVIT_DEPLOYMENT_ENVIRONMENT ?? 'local'
  if (!safeServiceVersionPattern.test(deploymentEnvironment)) {
    throw new Error(
      'DOSVIT_DEPLOYMENT_ENVIRONMENT must contain only letters, digits, dots, underscores, or hyphens.',
    )
  }

  return {
    enabled: readBoolean(environment, 'DOSVIT_OTEL_ENABLED', false),
    endpoint: readEndpoint(
      environment.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://127.0.0.1:4318',
    ),
    serviceVersion,
    deploymentEnvironment,
    metricExportIntervalMilliseconds: readPositiveInteger(
      environment,
      'DOSVIT_OTEL_METRIC_EXPORT_INTERVAL_MS',
      5_000,
    ),
  }
}

const requestAttributes = (
  entry: ApiRequestLog,
): Record<string, string | number> => ({
  'http.request.method': entry.method,
  'http.route': entry.route,
  'http.response.status_code': entry.status,
  ...(entry.municipalityKey
    ? { 'dosvit.municipality.key': entry.municipalityKey }
    : {}),
})

const logAttributes = (
  entry: ApiRequestLog,
): Record<string, string | number> => ({
  'event.name': entry.event,
  'request.id': entry.requestId,
  ...requestAttributes(entry),
  'http.server.request.duration': entry.durationMs / 1_000,
  ...(entry.subject ? { 'enduser.id': entry.subject } : {}),
  ...(entry.traceId ? { trace_id: entry.traceId } : {}),
  ...(entry.spanId ? { span_id: entry.spanId } : {}),
})

export const startApiTelemetry = (
  environment: Environment,
): ApiTelemetryRuntime => {
  const config = readApiTelemetryConfig(environment)

  const runtime = startNodeObservability({
    serviceName: 'dosvit-api',
    serviceVersion: config.serviceVersion,
    environment,
  })

  const meter = metrics.getMeter('dosvit.api.http', config.serviceVersion)
  const requestCounter = meter.createCounter('dosvit.api.http.requests', {
    description: 'Completed DOSVIT API HTTP requests.',
  })
  const requestDuration = meter.createHistogram(
    'dosvit.api.http.request.duration',
    {
      description: 'DOSVIT API HTTP request duration.',
      unit: 's',
    },
  )
  const logger = logs.getLogger('dosvit.api.http', config.serviceVersion)

  return {
    instrumentFetch: runtime.instrumentFetch,
    runOperation: runtime.runOperation,
    recordDatabasePoolState: runtime.recordDatabasePoolState,
    writeRequestLog: (entry) => {
      console.info(JSON.stringify(entry))

      const attributes = requestAttributes(entry)
      requestCounter.add(1, attributes)
      requestDuration.record(entry.durationMs / 1_000, attributes)

      const severityNumber =
        entry.status >= 500
          ? SeverityNumber.ERROR
          : entry.status >= 400
            ? SeverityNumber.WARN
            : SeverityNumber.INFO
      logger.emit({
        eventName: entry.event,
        severityNumber,
        severityText:
          severityNumber === SeverityNumber.ERROR
            ? 'ERROR'
            : severityNumber === SeverityNumber.WARN
              ? 'WARN'
              : 'INFO',
        body: 'HTTP request completed',
        attributes: logAttributes(entry),
      })
    },
    shutdown: runtime.shutdown,
  }
}
