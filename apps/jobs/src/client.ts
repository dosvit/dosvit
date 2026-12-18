import { Inngest, type Middleware } from 'inngest'

export const jobsAppId = 'dosvit-jobs'

const inngestClientEnvironmentKeys = [
  'INNGEST_API_BASE_URL',
  'INNGEST_BASE_URL',
  'INNGEST_DEV',
  'INNGEST_DEVSERVER_URL',
  'INNGEST_ENV',
  'INNGEST_EVENT_API_BASE_URL',
  'INNGEST_EVENT_KEY',
  'INNGEST_SIGNING_KEY',
  'INNGEST_SIGNING_KEY_FALLBACK',
] as const

export const createJobsInngestClient = (
  appVersion: string,
  environment: Record<string, string | undefined> = process.env,
  middleware: readonly Middleware.Class[] = [],
): Inngest => {
  const client = new Inngest({
    id: jobsAppId,
    appVersion,
    middleware: [...middleware],
  })
  return client.setEnvVars(
    Object.fromEntries(
      inngestClientEnvironmentKeys.map((key) => [key, environment[key]]),
    ),
  )
}
