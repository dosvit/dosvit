import { z } from 'zod'

const environmentSchema = z.object({
  DOSVIT_PROZORRO_API_BASE_URL: z
    .string()
    .url()
    .default('https://public-api.prozorro.gov.ua/api/2.5/'),
  DOSVIT_PROZORRO_DETAIL_CONCURRENCY: z.coerce
    .number()
    .int()
    .min(1)
    .max(16)
    .default(5),
  DOSVIT_PROZORRO_INITIAL_LOOKBACK_HOURS: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 365)
    .default(48),
  DOSVIT_PROZORRO_MAX_ATTEMPTS: z.coerce
    .number()
    .int()
    .min(1)
    .max(5)
    .default(3),
  DOSVIT_PROZORRO_MAX_PAGES: z.coerce
    .number()
    .int()
    .min(1)
    .max(100_000)
    .default(100),
  DOSVIT_PROZORRO_MAX_RESPONSE_BYTES: z.coerce
    .number()
    .int()
    .min(1_024)
    .max(64 * 1024 * 1024)
    .default(16 * 1024 * 1024),
  DOSVIT_PROZORRO_OVERLAP_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(60)
    .default(10),
  DOSVIT_PROZORRO_PAGE_SIZE: z.coerce
    .number()
    .int()
    .min(1)
    .max(1_000)
    .default(500),
  DOSVIT_PROZORRO_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(60_000)
    .default(15_000),
})

export type ProzorroWorkerConfig = {
  readonly apiBaseUrl: string
  readonly detailConcurrency: number
  readonly initialLookbackHours: number
  readonly maximumAttempts: number
  readonly maximumPages: number
  readonly maximumResponseBytes: number
  readonly overlapMinutes: number
  readonly pageSize: number
  readonly timeoutMilliseconds: number
}

const normalizeApiBaseUrl = (value: string): string => {
  const url = new URL(value)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'DOSVIT_PROZORRO_API_BASE_URL must be credential-free HTTPS without query or fragment.',
    )
  }
  if (!url.pathname.endsWith('/')) url.pathname = `${url.pathname}/`
  return url.toString()
}

export const readProzorroWorkerConfig = (
  environment: Record<string, string | undefined> = process.env,
): ProzorroWorkerConfig => {
  const parsed = environmentSchema.parse(environment)
  return {
    apiBaseUrl: normalizeApiBaseUrl(parsed.DOSVIT_PROZORRO_API_BASE_URL),
    detailConcurrency: parsed.DOSVIT_PROZORRO_DETAIL_CONCURRENCY,
    initialLookbackHours: parsed.DOSVIT_PROZORRO_INITIAL_LOOKBACK_HOURS,
    maximumAttempts: parsed.DOSVIT_PROZORRO_MAX_ATTEMPTS,
    maximumPages: parsed.DOSVIT_PROZORRO_MAX_PAGES,
    maximumResponseBytes: parsed.DOSVIT_PROZORRO_MAX_RESPONSE_BYTES,
    overlapMinutes: parsed.DOSVIT_PROZORRO_OVERLAP_MINUTES,
    pageSize: parsed.DOSVIT_PROZORRO_PAGE_SIZE,
    timeoutMilliseconds: parsed.DOSVIT_PROZORRO_TIMEOUT_MS,
  }
}
