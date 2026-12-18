import { describe, expect, it } from 'vitest'

import { readApiTelemetryConfig } from './telemetry'

describe('API telemetry configuration', () => {
  it('is opt-in and uses the loopback Collector defaults', () => {
    expect(
      readApiTelemetryConfig({ DOSVIT_API_APP_VERSION: 'local-dev' }),
    ).toEqual({
      enabled: false,
      endpoint: 'http://127.0.0.1:4318',
      serviceVersion: 'local-dev',
      deploymentEnvironment: 'local',
      metricExportIntervalMilliseconds: 5_000,
    })
  })

  it('accepts an explicit HTTPS collector and export interval', () => {
    expect(
      readApiTelemetryConfig({
        DOSVIT_OTEL_ENABLED: 'true',
        DOSVIT_API_APP_VERSION: '2026.07.31',
        DOSVIT_DEPLOYMENT_ENVIRONMENT: 'integration',
        DOSVIT_OTEL_METRIC_EXPORT_INTERVAL_MS: '1000',
        OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.example.test/root/',
      }),
    ).toEqual({
      enabled: true,
      endpoint: 'https://otel.example.test/root',
      serviceVersion: '2026.07.31',
      deploymentEnvironment: 'integration',
      metricExportIntervalMilliseconds: 1_000,
    })
  })

  it.each([
    [{ DOSVIT_OTEL_ENABLED: 'yes' }, 'true or false'],
    [{ DOSVIT_OTEL_METRIC_EXPORT_INTERVAL_MS: '0' }, 'positive integer'],
    [{ OTEL_EXPORTER_OTLP_ENDPOINT: 'file:///tmp/telemetry' }, 'http or https'],
    [
      { OTEL_EXPORTER_OTLP_ENDPOINT: 'https://user:secret@otel.test' },
      'must not contain credentials',
    ],
    [{ DOSVIT_API_APP_VERSION: 'contains spaces' }, 'letters, digits'],
    [
      { DOSVIT_DEPLOYMENT_ENVIRONMENT: 'contains spaces' },
      'DOSVIT_DEPLOYMENT_ENVIRONMENT',
    ],
  ])('rejects invalid configuration %#', (environment, message) => {
    expect(() => readApiTelemetryConfig(environment)).toThrow(message)
  })
})
