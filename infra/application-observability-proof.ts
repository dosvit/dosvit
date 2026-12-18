export type ObservabilityProofEndpoints = {
  readonly logs: string
  readonly metrics: string
  readonly traces: string
}

type LogRecord = Readonly<Record<string, unknown>>

type JaegerSpan = {
  readonly operationName?: string
  readonly spanID?: string
  readonly traceID?: string
}

const readPort = (name: string, fallback: number): number => {
  const raw = Bun.env[name]
  const port = raw === undefined ? fallback : Number(raw)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${name} must be an integer between 1 and 65535.`)
  }
  return port
}

export const readObservabilityProofEndpoints =
  (): ObservabilityProofEndpoints => ({
    logs: `http://127.0.0.1:${readPort('DOSVIT_VICTORIALOGS_PORT', 9428)}`,
    metrics: `http://127.0.0.1:${readPort(
      'DOSVIT_VICTORIAMETRICS_PORT',
      8428,
    )}`,
    traces: `http://127.0.0.1:${readPort(
      'DOSVIT_VICTORIATRACES_PORT',
      10_428,
    )}`,
  })

export const fetchProofEndpoint = async (
  url: string,
  init?: RequestInit,
): Promise<Response> => {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(3_000),
  })
  if (response.ok) return response

  throw new Error(
    `${init?.method ?? 'GET'} ${url} returned ${response.status}: ${await response.text()}`,
  )
}

export const waitForProof = async <Value>(
  label: string,
  check: () => Promise<Value | undefined>,
  timeoutMilliseconds = 45_000,
): Promise<Value> => {
  const deadline = Date.now() + timeoutMilliseconds
  let lastError: unknown

  while (Date.now() < deadline) {
    try {
      const value = await check()
      if (value !== undefined) return value
    } catch (error) {
      lastError = error
    }
    await Bun.sleep(250)
  }

  const detail =
    lastError instanceof Error ? ` Last error: ${lastError.message}` : ''
  throw new Error(`Timed out waiting for ${label}.${detail}`)
}

const queryLogs = async (
  endpoint: string,
  query: string,
): Promise<readonly LogRecord[]> => {
  const body = new URLSearchParams({ query, limit: '50' })
  const response = await fetchProofEndpoint(`${endpoint}/select/logsql/query`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  })
  const lines = (await response.text()).trim().split('\n').filter(Boolean)
  return lines.map((line) => JSON.parse(line) as LogRecord)
}

export const waitForLogRecord = (
  endpoint: string,
  query: string,
  predicate: (record: LogRecord) => boolean,
): Promise<LogRecord> =>
  waitForProof(`VictoriaLogs query ${query}`, async () => {
    const records = await queryLogs(endpoint, query)
    return records.find(predicate)
  })

export const requireNoLogRecord = async (
  endpoint: string,
  query: string,
): Promise<void> => {
  const records = await queryLogs(endpoint, query)
  if (records.length > 0) {
    throw new Error(`VictoriaLogs unexpectedly matched ${query}.`)
  }
}

export const waitForMetricSeries = (
  endpoint: string,
  queryExpression: string,
): Promise<void> =>
  waitForProof(`VictoriaMetrics query ${queryExpression}`, async () => {
    const query = new URLSearchParams({
      query: queryExpression,
      nocache: '1',
    })
    const response = await fetchProofEndpoint(
      `${endpoint}/api/v1/query?${query.toString()}`,
    )
    const result = (await response.json()) as {
      readonly data?: { readonly result?: readonly unknown[] }
    }
    return result.data?.result?.length ? true : undefined
  }).then(() => undefined)

export const waitForTraceSpan = (
  endpoint: string,
  traceId: string,
  operationName: string,
): Promise<JaegerSpan> =>
  waitForProof(`VictoriaTraces span ${operationName}`, async () => {
    const response = await fetchProofEndpoint(
      `${endpoint}/select/jaeger/api/traces/${traceId}`,
    )
    const result = (await response.json()) as {
      readonly data?: readonly {
        readonly spans?: readonly JaegerSpan[]
      }[]
    }
    return result.data
      ?.flatMap((trace) => trace.spans ?? [])
      .find(
        (span) =>
          span.operationName === operationName && span.traceID === traceId,
      )
  })

export const waitForOperationTrace = (
  endpoint: string,
  serviceName: string,
  operationName: string,
  tags: Readonly<Record<string, string>>,
): Promise<JaegerSpan> =>
  waitForProof(`VictoriaTraces operation ${operationName}`, async () => {
    const query = new URLSearchParams({
      service: serviceName,
      operation: operationName,
      tags: JSON.stringify(tags),
      limit: '20',
      lookback: '1h',
    })
    const response = await fetchProofEndpoint(
      `${endpoint}/select/jaeger/api/traces?${query.toString()}`,
    )
    const result = (await response.json()) as {
      readonly data?: readonly {
        readonly spans?: readonly JaegerSpan[]
      }[]
    }
    return result.data
      ?.flatMap((trace) => trace.spans ?? [])
      .find((span) => span.operationName === operationName)
  })
