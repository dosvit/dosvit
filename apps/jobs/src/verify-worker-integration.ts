import { fileURLToPath } from 'node:url'

const loopbackHosts = new Set(['127.0.0.1', '::1', '[::1]', 'localhost'])
const workerHost = process.env.DOSVIT_JOBS_HEALTH_HOST ?? '127.0.0.1'
const workerPort = Number(process.env.DOSVIT_JOBS_HEALTH_PORT ?? '8091')
const gatewayUrl = new URL(
  process.env.DOSVIT_INNGEST_GATEWAY_URL ?? 'ws://127.0.0.1:8289/v0/connect',
)
const databaseHost = process.env.DOSVIT_POSTGRES_HOST ?? '127.0.0.1'

if (
  !loopbackHosts.has(workerHost) ||
  !loopbackHosts.has(gatewayUrl.hostname) ||
  !loopbackHosts.has(databaseHost)
) {
  throw new Error(
    'Refusing to run the jobs worker integration verifier against non-loopback worker, Inngest, or PostgreSQL endpoints.',
  )
}
if (!Number.isInteger(workerPort) || workerPort < 1 || workerPort > 65_535) {
  throw new Error(
    'DOSVIT_JOBS_HEALTH_PORT must be an integer between 1 and 65535.',
  )
}

const applicationRoot = fileURLToPath(new URL('../', import.meta.url))
const worker = Bun.spawn([process.execPath, 'src/main.ts'], {
  cwd: applicationRoot,
  env: process.env,
  stderr: 'inherit',
  stdout: 'inherit',
})

const endpoint = (path: string): string =>
  `http://${workerHost}:${workerPort}${path}`

const hasExpectedState = async (
  path: string,
  expectedState: 'live' | 'ready',
): Promise<boolean> => {
  const response = await fetch(endpoint(path), {
    signal: AbortSignal.timeout(2_000),
  })
  if (!response.ok) return false

  const body = (await response.json()) as {
    readonly service?: unknown
    readonly state?: unknown
  }
  return body.service === 'dosvit-jobs' && body.state === expectedState
}

const waitForState = async (
  path: string,
  expectedState: 'live' | 'ready',
  timeoutMilliseconds = 60_000,
): Promise<void> => {
  const deadline = Date.now() + timeoutMilliseconds
  let lastError: unknown

  while (Date.now() < deadline) {
    if (worker.exitCode !== null) {
      throw new Error(
        `DOSVIT jobs worker exited with code ${worker.exitCode} before becoming ${expectedState}.`,
      )
    }

    try {
      if (await hasExpectedState(path, expectedState)) return
    } catch (error) {
      lastError = error
    }

    await Bun.sleep(250)
  }

  const detail =
    lastError instanceof Error ? ` Last error: ${lastError.message}` : ''
  throw new Error(
    `Timed out waiting for the DOSVIT jobs worker to become ${expectedState}.${detail}`,
  )
}

const stopWorker = async (): Promise<void> => {
  if (worker.exitCode !== null) return

  worker.kill('SIGTERM')
  const stopped = await Promise.race([
    worker.exited.then(() => true),
    Bun.sleep(5_000).then(() => false),
  ])
  if (stopped || worker.exitCode !== null) return

  worker.kill('SIGKILL')
  await worker.exited
}

try {
  await waitForState('/health', 'live')
  await waitForState('/ready', 'ready')
  console.info(
    JSON.stringify({
      event: 'jobs.worker.integration.succeeded',
      healthEndpoint: endpoint('/health'),
      readinessEndpoint: endpoint('/ready'),
    }),
  )
} finally {
  await stopWorker()
}
