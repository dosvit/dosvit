export type ObservabilityEnvironment = Readonly<
  Record<string, string | undefined>
>

export type NodeObservabilityConfig = {
  readonly enabled: boolean
  readonly endpoint: string
  readonly deploymentEnvironment: string
  readonly metricExportIntervalMilliseconds: number
}

const safeResourceValuePattern = /^[A-Za-z0-9._-]{1,64}$/u

const readBoolean = (
  environment: ObservabilityEnvironment,
  name: string,
  fallback: boolean,
): boolean => {
  const raw = environment[name]
  if (raw === undefined) return fallback
  if (raw.trim().toLowerCase() === 'true') return true
  if (raw.trim().toLowerCase() === 'false') return false
  throw new Error(`${name} must be either true or false.`)
}

const readPositiveInteger = (
  environment: ObservabilityEnvironment,
  name: string,
  fallback: number,
): number => {
  const raw = environment[name]
  const value = raw === undefined ? fallback : Number(raw)
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer.`)
  }
  return value
}

const readEndpoint = (raw: string): string => {
  const endpoint = new URL(raw)
  if (endpoint.protocol !== 'http:' && endpoint.protocol !== 'https:') {
    throw new Error('OTEL_EXPORTER_OTLP_ENDPOINT must use http or https.')
  }
  if (
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  ) {
    throw new Error(
      'OTEL_EXPORTER_OTLP_ENDPOINT must not contain credentials, a query, or a fragment.',
    )
  }
  return endpoint.toString().replace(/\/$/u, '')
}

export const assertSafeResourceValue = (
  name: string,
  value: string,
): string => {
  if (!safeResourceValuePattern.test(value)) {
    throw new Error(
      `${name} must contain only letters, digits, dots, underscores, or hyphens.`,
    )
  }
  return value
}

export const readNodeObservabilityConfig = (
  environment: ObservabilityEnvironment,
): NodeObservabilityConfig => ({
  enabled: readBoolean(environment, 'DOSVIT_OTEL_ENABLED', false),
  endpoint: readEndpoint(
    environment.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://127.0.0.1:4318',
  ),
  deploymentEnvironment: assertSafeResourceValue(
    'DOSVIT_DEPLOYMENT_ENVIRONMENT',
    environment.DOSVIT_DEPLOYMENT_ENVIRONMENT ?? 'local',
  ),
  metricExportIntervalMilliseconds: readPositiveInteger(
    environment,
    'DOSVIT_OTEL_METRIC_EXPORT_INTERVAL_MS',
    5_000,
  ),
})
