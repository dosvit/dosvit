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

const apiPort = readPort('DOSVIT_API_PORT', 4000)
const metricsPort = readPort('DOSVIT_VICTORIAMETRICS_PORT', 8428)
const logsPort = readPort('DOSVIT_VICTORIALOGS_PORT', 9428)
const tracesPort = readPort('DOSVIT_VICTORIATRACES_PORT', 10_428)

const fetchOk = async (url: string, init?: RequestInit): Promise<Response> => {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(2_000),
  })

  if (!response.ok) {
    throw new Error(
      `${init?.method ?? 'GET'} ${url} returned ${response.status}: ${await response.text()}`,
    )
  }

  return response
}

const waitFor = async <T>(
  label: string,
  check: () => Promise<T | undefined>,
  timeoutMilliseconds = 30_000,
): Promise<T> => {
  const deadline = Date.now() + timeoutMilliseconds
  let lastError: unknown

  while (Date.now() < deadline) {
    try {
      const result = await check()
      if (result !== undefined) {
        return result
      }
    } catch (error) {
      lastError = error
    }

    await Bun.sleep(250)
  }

  const suffix =
    lastError instanceof Error ? ` Last error: ${lastError.message}` : ''
  throw new Error(`Timed out waiting for ${label}.${suffix}`)
}

const traceId = crypto.randomUUID().replaceAll('-', '')
const remoteSpanId = crypto.randomUUID().replaceAll('-', '').slice(0, 16)
const requestId = `otel-api-proof-${crypto.randomUUID()}`

const apiResponse = await fetchOk(endpoint(apiPort, '/health/live'), {
  headers: {
    traceparent: `00-${traceId}-${remoteSpanId}-01`,
    'x-request-id': requestId,
  },
})

if (apiResponse.headers.get('x-request-id') !== requestId) {
  throw new Error('The API did not preserve the verifier request ID.')
}

const logRecord = await waitFor<Record<string, string>>(
  'the correlated API log in VictoriaLogs',
  async () => {
    const body = new URLSearchParams({
      query: `_time:5m request.id:="${requestId}"`,
      limit: '1',
    })
    const response = await fetchOk(endpoint(logsPort, '/select/logsql/query'), {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
      },
      body,
    })
    const line = (await response.text()).trim().split('\n')[0]
    return line ? (JSON.parse(line) as Record<string, string>) : undefined
  },
)

const forbiddenLogFields = [
  'host.id',
  'host.name',
  'process.command',
  'process.command_args',
  'process.command_line',
  'process.executable.path',
  'process.owner',
]
for (const field of forbiddenLogFields) {
  if (field in logRecord) {
    throw new Error(`The API log unexpectedly exported ${field}.`)
  }
}
if (
  logRecord.trace_id !== traceId ||
  logRecord['request.id'] !== requestId ||
  logRecord['http.route'] !== '/health/live'
) {
  throw new Error('The API log is missing request/trace correlation fields.')
}

await waitFor('the API request counter in VictoriaMetrics', async () => {
  const query = new URLSearchParams({
    query:
      'dosvit_api_http_requests_total{http_request_method="GET",http_route="/health/live",http_response_status_code="200"}',
    nocache: '1',
  })
  const response = await fetchOk(
    endpoint(metricsPort, `/api/v1/query?${query.toString()}`),
  )
  const result = (await response.json()) as {
    data?: { result?: unknown[] }
  }
  return result.data?.result?.length ? true : undefined
})

const serverSpanId = await waitFor<string>(
  'the propagated API span in VictoriaTraces',
  async () => {
    const response = await fetchOk(
      endpoint(tracesPort, `/select/jaeger/api/traces/${traceId}`),
    )
    const result = (await response.json()) as {
      data?: Array<{
        spans?: Array<{
          operationName?: string
          spanID?: string
          traceID?: string
        }>
      }>
    }
    const span = result.data
      ?.flatMap((trace) => trace.spans ?? [])
      .find(
        (candidate) =>
          candidate.operationName === 'GET /health/live' &&
          candidate.traceID === traceId,
      )
    return span?.spanID
  },
  45_000,
)

console.info(
  JSON.stringify({
    event: 'api.observability.verification.succeeded',
    requestId,
    traceId,
    remoteSpanId,
    serverSpanId,
  }),
)
