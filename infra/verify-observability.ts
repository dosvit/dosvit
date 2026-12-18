const readPort = (name: string, fallback: number): number => {
  const raw = Bun.env[name]
  const port = raw === undefined ? fallback : Number(raw)

  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${name} must be an integer between 1 and 65535.`)
  }

  return port
}

const endpoint = (port: number, path = ''): string =>
  `http://127.0.0.1:${port}${path}`

const collectorPort = readPort('DOSVIT_OTEL_HTTP_PORT', 4318)
const collectorHealthPort = readPort('DOSVIT_OTEL_HEALTH_PORT', 13_133)
const metricsPort = readPort('DOSVIT_VICTORIAMETRICS_PORT', 8428)
const logsPort = readPort('DOSVIT_VICTORIALOGS_PORT', 9428)
const tracesPort = readPort('DOSVIT_VICTORIATRACES_PORT', 10_428)
const alertPort = readPort('DOSVIT_VMALERT_PORT', 8_880)
const grafanaPort = readPort('DOSVIT_GRAFANA_PORT', 3002)

const sleep = (milliseconds: number): Promise<void> => Bun.sleep(milliseconds)

const responseText = async (response: Response): Promise<string> => {
  try {
    return await response.text()
  } catch {
    return '<unreadable response>'
  }
}

const fetchOk = async (url: string, init?: RequestInit): Promise<Response> => {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(2_000),
  })

  if (!response.ok) {
    throw new Error(
      `${init?.method ?? 'GET'} ${url} returned ${response.status}: ${await responseText(response)}`,
    )
  }

  return response
}

const waitFor = async (
  label: string,
  check: () => Promise<boolean>,
  timeoutMilliseconds = 30_000,
): Promise<void> => {
  const deadline = Date.now() + timeoutMilliseconds
  let lastError: unknown

  while (Date.now() < deadline) {
    try {
      if (await check()) {
        return
      }
    } catch (error) {
      lastError = error
    }

    await sleep(250)
  }

  const suffix =
    lastError instanceof Error ? ` Last error: ${lastError.message}` : ''
  throw new Error(`Timed out waiting for ${label}.${suffix}`)
}

const postOtlpJson = async (
  signal: 'metrics' | 'logs' | 'traces',
  body: unknown,
): Promise<void> => {
  await fetchOk(endpoint(collectorPort, `/v1/${signal}`), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  })
}

const nowUnixNano = (offsetMilliseconds = 0): string =>
  (BigInt(Date.now() + offsetMilliseconds) * 1_000_000n).toString()

const probeId = `dosvit-observability-${crypto.randomUUID()}`
const traceId = crypto.randomUUID().replaceAll('-', '')
const spanId = traceId.slice(0, 16)
const resourceAttributes = [
  {
    key: 'service.name',
    value: { stringValue: 'dosvit-observability-probe' },
  },
  {
    key: 'service.version',
    value: { stringValue: 'local-verifier' },
  },
]
const probeAttributes = [
  {
    key: 'probe.id',
    value: { stringValue: probeId },
  },
]

await Promise.all([
  waitFor('OpenTelemetry Collector', async () => {
    await fetchOk(endpoint(collectorHealthPort, '/'))
    return true
  }),
  waitFor('VictoriaMetrics', async () => {
    await fetchOk(endpoint(metricsPort, '/health'))
    return true
  }),
  waitFor('VictoriaLogs', async () => {
    await fetchOk(endpoint(logsPort, '/health'))
    return true
  }),
  waitFor('VictoriaTraces', async () => {
    await fetchOk(endpoint(tracesPort, '/health'))
    return true
  }),
  waitFor('vmalert', async () => {
    await fetchOk(endpoint(alertPort, '/health'))
    const response = await fetchOk(endpoint(alertPort, '/api/v1/rules'))
    const rules = (await response.json()) as {
      data?: { groups?: unknown[] }
    }
    return (rules.data?.groups?.length ?? 0) >= 8
  }),
  waitFor('Grafana', async () => {
    const response = await fetchOk(endpoint(grafanaPort, '/api/health'))
    const health = (await response.json()) as { database?: string }
    return health.database === 'ok'
  }),
])

await Promise.all([
  postOtlpJson('metrics', {
    resourceMetrics: [
      {
        resource: { attributes: resourceAttributes },
        scopeMetrics: [
          {
            scope: { name: 'dosvit.observability.verifier' },
            metrics: [
              {
                name: 'dosvit.observability.probe',
                description: 'Local end-to-end OTLP routing probe.',
                unit: '1',
                gauge: {
                  dataPoints: [
                    {
                      attributes: probeAttributes,
                      timeUnixNano: nowUnixNano(),
                      asDouble: 1,
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
    ],
  }),
  postOtlpJson('logs', {
    resourceLogs: [
      {
        resource: { attributes: resourceAttributes },
        scopeLogs: [
          {
            scope: { name: 'dosvit.observability.verifier' },
            logRecords: [
              {
                timeUnixNano: nowUnixNano(),
                observedTimeUnixNano: nowUnixNano(),
                severityNumber: 9,
                severityText: 'INFO',
                body: { stringValue: `DOSVIT local OTLP probe ${probeId}` },
                attributes: [
                  ...probeAttributes,
                  {
                    key: 'trace_id',
                    value: { stringValue: traceId },
                  },
                ],
                traceId,
                spanId,
              },
            ],
          },
        ],
      },
    ],
  }),
  postOtlpJson('traces', {
    resourceSpans: [
      {
        resource: { attributes: resourceAttributes },
        scopeSpans: [
          {
            scope: { name: 'dosvit.observability.verifier' },
            spans: [
              {
                traceId,
                spanId,
                name: 'dosvit.observability.verify',
                kind: 2,
                startTimeUnixNano: nowUnixNano(-1),
                endTimeUnixNano: nowUnixNano(),
                attributes: probeAttributes,
                status: { code: 1 },
              },
            ],
          },
        ],
      },
    ],
  }),
])

await Promise.all([
  waitFor('the metric in VictoriaMetrics', async () => {
    const query = new URLSearchParams({
      query: `dosvit_observability_probe_ratio{probe_id="${probeId}"}`,
      nocache: '1',
    })
    const response = await fetchOk(
      endpoint(metricsPort, `/api/v1/query?${query.toString()}`),
    )
    const result = (await response.json()) as {
      data?: { result?: Array<{ metric?: Record<string, string> }> }
    }
    return (
      result.data?.result?.some(
        (series) => series.metric?.probe_id === probeId,
      ) ?? false
    )
  }),
  waitFor('the log in VictoriaLogs', async () => {
    const body = new URLSearchParams({
      query: `_time:5m AND "${probeId}"`,
      limit: '1',
    })
    const response = await fetchOk(endpoint(logsPort, '/select/logsql/query'), {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
      },
      body,
    })
    return (await responseText(response)).includes(probeId)
  }),
  waitFor('the trace in VictoriaTraces', async () => {
    const response = await fetchOk(
      endpoint(tracesPort, '/select/jaeger/api/services'),
    )
    const result = (await response.json()) as { data?: string[] }
    return result.data?.includes('dosvit-observability-probe') ?? false
  }),
])

console.info(
  JSON.stringify({
    event: 'observability.verification.succeeded',
    probeId,
    traceId,
    endpoints: {
      collector: endpoint(collectorPort),
      metrics: endpoint(metricsPort),
      logs: endpoint(logsPort),
      traces: endpoint(tracesPort),
      alerts: endpoint(alertPort),
      grafana: endpoint(grafanaPort),
    },
  }),
)
