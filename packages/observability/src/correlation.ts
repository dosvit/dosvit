import { AsyncLocalStorage } from 'node:async_hooks'

export type TelemetryCorrelation = {
  readonly requestId?: string
  readonly jobId?: string
  readonly municipalityId?: string
  readonly municipalityKey?: string
  readonly featureKey?: string
  readonly migrationRunId?: string
  readonly migrationId?: string
}

const identifierPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u
const municipalityKeyPattern = /^[a-z][a-z0-9-]{0,62}$/u
const featureKeyPattern = /^[a-z][a-z0-9-]{0,62}$/u
const correlationStorage = new AsyncLocalStorage<TelemetryCorrelation>()

const safeIdentifier = (value: string | undefined): string | undefined => {
  const normalized = value?.trim()
  return normalized && identifierPattern.test(normalized)
    ? normalized
    : undefined
}

export const sanitizeTelemetryCorrelation = (
  correlation: TelemetryCorrelation | undefined,
): TelemetryCorrelation => {
  if (!correlation) return {}
  const requestId = safeIdentifier(correlation.requestId)
  const jobId = safeIdentifier(correlation.jobId)
  const municipalityId = safeIdentifier(correlation.municipalityId)
  const municipalityKey = correlation.municipalityKey?.trim()
  const featureKey = correlation.featureKey?.trim()
  const migrationRunId = safeIdentifier(correlation.migrationRunId)
  const migrationId = safeIdentifier(correlation.migrationId)
  return {
    ...(requestId ? { requestId } : {}),
    ...(jobId ? { jobId } : {}),
    ...(municipalityId ? { municipalityId } : {}),
    ...(municipalityKey && municipalityKeyPattern.test(municipalityKey)
      ? { municipalityKey }
      : {}),
    ...(featureKey && featureKeyPattern.test(featureKey) ? { featureKey } : {}),
    ...(migrationRunId ? { migrationRunId } : {}),
    ...(migrationId ? { migrationId } : {}),
  }
}

export const telemetryCorrelationAttributes = (
  correlation: TelemetryCorrelation | undefined,
): Readonly<Record<string, string>> => {
  const safe = sanitizeTelemetryCorrelation(correlation)
  return {
    ...(safe.requestId ? { 'request.id': safe.requestId } : {}),
    ...(safe.jobId ? { 'job.id': safe.jobId } : {}),
    ...(safe.municipalityId
      ? { 'dosvit.municipality.id': safe.municipalityId }
      : {}),
    ...(safe.municipalityKey
      ? { 'dosvit.municipality.key': safe.municipalityKey }
      : {}),
    ...(safe.featureKey ? { 'dosvit.feature.key': safe.featureKey } : {}),
    ...(safe.migrationRunId
      ? { 'dosvit.migration.run.id': safe.migrationRunId }
      : {}),
    ...(safe.migrationId ? { 'dosvit.migration.id': safe.migrationId } : {}),
  }
}

export const currentTelemetryCorrelation = (): TelemetryCorrelation =>
  correlationStorage.getStore() ?? {}

export const withTelemetryCorrelation = <Value>(
  correlation: TelemetryCorrelation,
  operation: () => Value,
): Value => {
  const merged = sanitizeTelemetryCorrelation({
    ...currentTelemetryCorrelation(),
    ...correlation,
  })
  return correlationStorage.run(merged, operation)
}
