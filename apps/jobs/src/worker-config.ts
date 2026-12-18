import { z } from 'zod'

const environmentSchema = z.object({
  DOSVIT_INNGEST_GATEWAY_URL: z
    .string()
    .url()
    .default('ws://127.0.0.1:8289/v0/connect'),
  DOSVIT_JOBS_APP_VERSION: z.string().min(1).max(128).default('local-dev'),
  DOSVIT_JOBS_HEALTH_HOST: z.string().min(1).max(255).default('127.0.0.1'),
  DOSVIT_JOBS_HEALTH_PORT: z.coerce
    .number()
    .int()
    .min(1)
    .max(65_535)
    .default(8091),
  DOSVIT_JOBS_INSTANCE_ID: z.string().min(1).max(128).optional(),
  DOSVIT_JOBS_MAX_CONCURRENCY: z.coerce
    .number()
    .int()
    .min(1)
    .max(64)
    .default(8),
  HOSTNAME: z.string().min(1).max(128).optional(),
})

export type JobsWorkerConfig = {
  readonly appVersion: string
  readonly gatewayUrl: string
  readonly healthHost: string
  readonly healthPort: number
  readonly instanceId: string
  readonly maxWorkerConcurrency: number
}

const normalizeGatewayUrl = (value: string): string => {
  const url = new URL(value)
  if (
    !['ws:', 'wss:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'DOSVIT_INNGEST_GATEWAY_URL must be an absolute WS(S) URL without credentials, query, or fragment.',
    )
  }
  return url.toString()
}

export const readJobsWorkerConfig = (
  environment: Record<string, string | undefined> = process.env,
): JobsWorkerConfig => {
  const parsed = environmentSchema.parse(environment)
  return {
    appVersion: parsed.DOSVIT_JOBS_APP_VERSION,
    gatewayUrl: normalizeGatewayUrl(parsed.DOSVIT_INNGEST_GATEWAY_URL),
    healthHost: parsed.DOSVIT_JOBS_HEALTH_HOST,
    healthPort: parsed.DOSVIT_JOBS_HEALTH_PORT,
    instanceId:
      parsed.DOSVIT_JOBS_INSTANCE_ID ?? parsed.HOSTNAME ?? 'dosvit-jobs-local',
    maxWorkerConcurrency: parsed.DOSVIT_JOBS_MAX_CONCURRENCY,
  }
}
