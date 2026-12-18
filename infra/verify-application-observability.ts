import { fileURLToPath } from 'node:url'

import {
  fetchProofEndpoint,
  readObservabilityProofEndpoints,
  requireNoLogRecord,
  waitForLogRecord,
  waitForMetricSeries,
  waitForOperationTrace,
  waitForProof,
  waitForTraceSpan,
} from './application-observability-proof'

const readPort = (name: string, fallback: number): number => {
  const raw = Bun.env[name]
  const port = raw === undefined ? fallback : Number(raw)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${name} must be an integer between 1 and 65535.`)
  }
  return port
}

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url))
const collectorPort = readPort('DOSVIT_OTEL_HTTP_PORT', 4318)
const endpoints = readObservabilityProofEndpoints()
const proofEnvironment = {
  ...process.env,
  DOSVIT_ADMIN_AUTH_ENABLED: 'false',
  DOSVIT_BROWSER_REGRESSION: 'true',
  DOSVIT_DEPLOYMENT_ENVIRONMENT: 'local-observability-proof',
  DOSVIT_OTEL_ENABLED: 'true',
  DOSVIT_OTEL_METRIC_EXPORT_INTERVAL_MS: '500',
  DOSVIT_PUBLIC_AUTH_ENABLED: 'false',
  OTEL_EXPORTER_OTLP_ENDPOINT: `http://127.0.0.1:${collectorPort}`,
}

const hosts = [
  {
    applicationRoot: `${repositoryRoot}/apps/public-web`,
    port: readPort('DOSVIT_PUBLIC_WEB_OBSERVABILITY_PORT', 3100),
    serviceName: 'dosvit-public-web',
    versionName: 'DOSVIT_PUBLIC_WEB_APP_VERSION',
  },
  {
    applicationRoot: `${repositoryRoot}/apps/admin-web`,
    port: readPort('DOSVIT_ADMIN_WEB_OBSERVABILITY_PORT', 3101),
    serviceName: 'dosvit-admin-web',
    versionName: 'DOSVIT_ADMIN_WEB_APP_VERSION',
  },
] as const

if (hosts[0].port === hosts[1].port) {
  throw new Error('Public and administration proof ports must be different.')
}

const hostProcesses = hosts.map((host) =>
  Bun.spawn(
    [
      `${host.applicationRoot}/node_modules/.bin/nuxt`,
      'dev',
      '--host',
      '127.0.0.1',
      '--port',
      String(host.port),
    ],
    {
      cwd: host.applicationRoot,
      env: {
        ...proofEnvironment,
        [host.versionName]: 'local-proof',
      },
      stderr: 'inherit',
      stdout: 'inherit',
    },
  ),
)

const stopProcess = async (
  process: ReturnType<typeof Bun.spawn>,
): Promise<void> => {
  if (process.exitCode !== null) return
  process.kill('SIGTERM')
  const stopped = await Promise.race([
    process.exited.then(() => true),
    Bun.sleep(5_000).then(() => false),
  ])
  if (stopped || process.exitCode !== null) return
  process.kill('SIGKILL')
  await process.exited
}

const hostEndpoint = (port: number): string =>
  `http://127.0.0.1:${port}/health/live`

const waitForHost = (
  host: (typeof hosts)[number],
  process: (typeof hostProcesses)[number],
): Promise<void> =>
  waitForProof(
    `${host.serviceName} live endpoint`,
    async () => {
      if (process.exitCode !== null) {
        throw new Error(
          `${host.serviceName} exited with code ${process.exitCode}.`,
        )
      }
      const response = await fetchProofEndpoint(hostEndpoint(host.port))
      const body = (await response.json()) as {
        readonly service?: unknown
        readonly state?: unknown
      }
      return body.service === host.serviceName && body.state === 'live'
        ? true
        : undefined
    },
    120_000,
  ).then(() => undefined)

type EmitterResult = Readonly<Record<string, unknown>>

const runEmitter = async (
  relativePath: string,
  args: readonly string[],
  expectedEvent: string,
): Promise<EmitterResult> => {
  const subprocess = Bun.spawn(
    [process.execPath, `${repositoryRoot}/${relativePath}`, ...args],
    {
      cwd: repositoryRoot,
      env: proofEnvironment,
      stderr: 'pipe',
      stdout: 'pipe',
    },
  )
  const [exitCode, stderr, stdout] = await Promise.all([
    subprocess.exited,
    new Response(subprocess.stderr).text(),
    new Response(subprocess.stdout).text(),
  ])
  if (exitCode !== 0) {
    throw new Error(
      `${relativePath} exited with code ${exitCode}: ${stderr.trim()}`,
    )
  }

  const result = stdout
    .trim()
    .split('\n')
    .reverse()
    .map((line) => JSON.parse(line) as EmitterResult)
    .find((entry) => entry.event === expectedEvent)
  if (!result) throw new Error(`${relativePath} omitted ${expectedEvent}.`)
  return result
}

const requiredString = (value: unknown, name: string): string => {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${name} must be a non-empty string.`)
  }
  return value
}

const forbiddenLogFields = [
  'host.id',
  'host.name',
  'process.command',
  'process.command_args',
  'process.command_line',
  'process.executable.path',
  'process.owner',
] as const

const assertPrivacyBoundedLog = (
  record: Readonly<Record<string, unknown>>,
): void => {
  for (const field of forbiddenLogFields) {
    if (field in record) throw new Error(`A proof log exported ${field}.`)
  }
}

try {
  await Promise.all(
    hosts.map((host, index) => {
      const hostProcess = hostProcesses[index]
      if (!hostProcess) throw new Error(`Missing ${host.serviceName} process.`)
      return waitForHost(host, hostProcess)
    }),
  )

  const webProofs = await Promise.all(
    hosts.map(async (host) => {
      const traceId = crypto.randomUUID().replaceAll('-', '')
      const remoteSpanId = crypto.randomUUID().replaceAll('-', '').slice(0, 16)
      const requestId = `web-proof-${crypto.randomUUID()}`
      const response = await fetchProofEndpoint(hostEndpoint(host.port), {
        headers: {
          traceparent: `00-${traceId}-${remoteSpanId}-01`,
          'x-request-id': requestId,
        },
      })
      if (response.headers.get('x-request-id') !== requestId) {
        throw new Error(`${host.serviceName} did not preserve the request ID.`)
      }
      return { ...host, requestId, traceId }
    }),
  )

  const retryOnlyJobId = `job-retry-proof-${crypto.randomUUID()}`
  const finalFailureJobId = `job-final-proof-${crypto.randomUUID()}`
  const migrationRunId = `migration-proof-${crypto.randomUUID()}`
  const [jobEmission, migrationEmission] = await Promise.all([
    runEmitter(
      'apps/jobs/src/emit-observability-proof.ts',
      [retryOnlyJobId, finalFailureJobId],
      'jobs.observability.proof.emitted',
    ),
    runEmitter(
      'packages/database/src/emit-migration-observability-proof.ts',
      [migrationRunId],
      'migration.observability.proof.emitted',
    ),
  ])
  const functionId = requiredString(jobEmission.functionId, 'function ID')
  const jobProofOperationName = requiredString(
    jobEmission.proofOperationName,
    'job proof operation name',
  )
  const jobTraceId = requiredString(jobEmission.traceId, 'job trace ID')
  const migrationId = requiredString(
    migrationEmission.migrationId,
    'migration ID',
  )
  const jobOperationName = `job.${functionId}`

  const webLogs = await Promise.all(
    webProofs.map((proof) =>
      waitForLogRecord(
        endpoints.logs,
        `_time:10m service.name:="${proof.serviceName}" request.id:="${proof.requestId}"`,
        (record) =>
          record.trace_id === proof.traceId &&
          record['http.route'] === '/health/live' &&
          String(record['http.response.status_code']) === '200',
      ),
    ),
  )
  webLogs.forEach(assertPrivacyBoundedLog)

  await Promise.all([
    ...webProofs.map((proof) =>
      waitForMetricSeries(
        endpoints.metrics,
        `dosvit_server_http_requests_total{service_name="${proof.serviceName}",http_request_method="GET",http_route="/health/live",http_response_status_code="200"}`,
      ),
    ),
    ...webProofs.map((proof) =>
      waitForTraceSpan(endpoints.traces, proof.traceId, 'GET /health/live'),
    ),
  ])

  const finalJobLog = await waitForLogRecord(
    endpoints.logs,
    `_time:10m service.name:="dosvit-jobs" job.id:="${finalFailureJobId}"`,
    (record) =>
      record['operation.kind'] === 'job' &&
      record['operation.name'] === jobOperationName &&
      record['operation.outcome'] === 'error' &&
      record.trace_id === jobTraceId,
  )
  assertPrivacyBoundedLog(finalJobLog)
  const serializedJobLog = JSON.stringify(finalJobLog)
  if (
    ['must not be exported', 'must-not-appear@example.test'].some((sentinel) =>
      serializedJobLog.includes(sentinel),
    )
  ) {
    throw new Error('The final job log exposed private event/error content.')
  }
  await requireNoLogRecord(
    endpoints.logs,
    `_time:10m job.id:="${retryOnlyJobId}"`,
  )
  await Promise.all([
    waitForMetricSeries(
      endpoints.metrics,
      `dosvit_operation_executions_total{service_name="dosvit-jobs",operation_kind="job",operation_name="${jobOperationName}",operation_outcome="error"}`,
    ),
    waitForTraceSpan(endpoints.traces, jobTraceId, jobProofOperationName),
  ])

  const migrationLog = await waitForLogRecord(
    endpoints.logs,
    `_time:10m service.name:="dosvit-database-tool" dosvit.migration.run.id:="${migrationRunId}" dosvit.migration.id:="${migrationId}"`,
    (record) =>
      record['operation.kind'] === 'migration' &&
      record['operation.name'] === 'tenant.migration.apply' &&
      record['operation.outcome'] === 'ok',
  )
  assertPrivacyBoundedLog(migrationLog)
  const serializedMigrationLog = JSON.stringify(migrationLog)
  if (
    [
      'private-cluster-must-not-appear',
      'private_database_must_not_appear',
      'private_owner_must_not_appear',
      'private_role_must_not_appear',
    ].some((sentinel) => serializedMigrationLog.includes(sentinel))
  ) {
    throw new Error('The migration log exposed a physical database route.')
  }
  const [, migrationSpan] = await Promise.all([
    waitForMetricSeries(
      endpoints.metrics,
      'dosvit_operation_executions_total{service_name="dosvit-database-tool",operation_kind="migration",operation_name="tenant.migration.apply",operation_outcome="ok"}',
    ),
    waitForOperationTrace(
      endpoints.traces,
      'dosvit-database-tool',
      'tenant.fleet.migrate',
      { 'dosvit.migration.run.id': migrationRunId },
    ),
  ])
  if (migrationLog.trace_id !== migrationSpan.traceID) {
    throw new Error(
      'The per-migration log is not correlated with the fleet migration span.',
    )
  }

  console.info(
    JSON.stringify({
      event: 'application.observability.verification.succeeded',
      webHosts: webProofs.map(({ requestId, serviceName, traceId }) => ({
        requestId,
        serviceName,
        traceId,
      })),
      job: {
        finalFailureJobId,
        functionId,
        retryOnlyJobId,
        traceId: jobTraceId,
      },
      migration: { migrationId, migrationRunId },
    }),
  )
} finally {
  await Promise.all(hostProcesses.map(stopProcess))
}
