import { MeilisearchError } from './error'

export const DEFAULT_MEILISEARCH_REQUEST_TIMEOUT_MS = 2_000
export const DEFAULT_MEILISEARCH_TASK_POLL_INTERVAL_MS = 50
export const DEFAULT_MEILISEARCH_TASK_TIMEOUT_MS = 30_000

export type MeilisearchConfig = {
  readonly apiKey: string
  readonly baseUrl: string
  readonly requestTimeoutMs: number
  readonly taskPollIntervalMs: number
  readonly taskTimeoutMs: number
}

type Environment = Readonly<Record<string, string | undefined>>

const requireValue = (environment: Environment, name: string): string => {
  const value = environment[name]?.trim()
  if (!value) {
    throw new MeilisearchError('CONFIGURATION_INVALID', `${name} is required.`)
  }
  return value
}

const normalizeBaseUrl = (rawValue: string): string => {
  let url: URL
  try {
    url = new URL(rawValue)
  } catch {
    throw new MeilisearchError(
      'CONFIGURATION_INVALID',
      'DOSVIT_MEILISEARCH_URL must be an absolute HTTP(S) URL.',
    )
  }

  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new MeilisearchError(
      'CONFIGURATION_INVALID',
      'DOSVIT_MEILISEARCH_URL must not contain credentials, a query, or a fragment.',
    )
  }

  url.pathname = url.pathname.replace(/\/+$/u, '')
  return url.toString().replace(/\/$/u, '')
}

const readInteger = (
  environment: Environment,
  name: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number => {
  const rawValue = environment[name]?.trim()
  if (!rawValue) {
    return fallback
  }

  const value = Number(rawValue)
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new MeilisearchError(
      'CONFIGURATION_INVALID',
      `${name} must be an integer from ${minimum} to ${maximum}.`,
    )
  }
  return value
}

export const readMeilisearchConfig = (
  environment: Environment,
): MeilisearchConfig => {
  const apiKey = requireValue(environment, 'DOSVIT_MEILISEARCH_API_KEY')
  if (apiKey.length > 4_096) {
    throw new MeilisearchError(
      'CONFIGURATION_INVALID',
      'DOSVIT_MEILISEARCH_API_KEY is too long.',
    )
  }

  const taskPollIntervalMs = readInteger(
    environment,
    'DOSVIT_MEILISEARCH_TASK_POLL_INTERVAL_MS',
    DEFAULT_MEILISEARCH_TASK_POLL_INTERVAL_MS,
    10,
    5_000,
  )
  const taskTimeoutMs = readInteger(
    environment,
    'DOSVIT_MEILISEARCH_TASK_TIMEOUT_MS',
    DEFAULT_MEILISEARCH_TASK_TIMEOUT_MS,
    100,
    300_000,
  )
  if (taskPollIntervalMs > taskTimeoutMs) {
    throw new MeilisearchError(
      'CONFIGURATION_INVALID',
      'The Meilisearch task poll interval cannot exceed its task timeout.',
    )
  }

  return {
    apiKey,
    baseUrl: normalizeBaseUrl(
      requireValue(environment, 'DOSVIT_MEILISEARCH_URL'),
    ),
    requestTimeoutMs: readInteger(
      environment,
      'DOSVIT_MEILISEARCH_REQUEST_TIMEOUT_MS',
      DEFAULT_MEILISEARCH_REQUEST_TIMEOUT_MS,
      100,
      30_000,
    ),
    taskPollIntervalMs,
    taskTimeoutMs,
  }
}
