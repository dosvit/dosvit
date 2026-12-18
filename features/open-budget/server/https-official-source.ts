import { createHash } from 'node:crypto'

import { openBudgetDecimalSchema } from '@dosvit/contracts/open-budget'
import { parse as parseLosslessJson } from 'lossless-json'
import { z } from 'zod'

import type { OfficialBudgetSource } from './official-source'

const apiBaseUrl = 'https://openbudget.gov.ua/api/'
const portalBaseUrl = 'https://openbudget.gov.ua/'
const budgetIdPattern = /^\d{10}$/u
const datePattern = /^\d{4}-\d{2}-\d{2}$/u
const defaultTimeoutMilliseconds = 15_000
const defaultMaximumResponseBytes = 8 * 1024 * 1024
const defaultMaximumItems = 10_000

const sourceIntegerSchema = z.string().regex(/^\d+$/u)
const sourceMoneySchema = z.union([
  openBudgetDecimalSchema,
  z.number().finite().nonnegative(),
])

const loadedPeriodSchema = z
  .object({
    tableName: z.string().min(1).max(100),
    localDate: z.string().regex(datePattern).nullable(),
    localQuarter: z.union([sourceIntegerSchema, z.number().int()]).optional(),
    stateDate: z.string().regex(datePattern).nullable().optional(),
    stateQuarter: z.union([sourceIntegerSchema, z.number().int()]).optional(),
  })
  .passthrough()

const summaryItemSchema = z
  .object({
    codeName: z.string().min(1).max(1_000),
    data: z
      .object({
        correctionYear: sourceMoneySchema,
        donePeriod: sourceMoneySchema,
      })
      .passthrough(),
  })
  .passthrough()

const summaryResponseSchema = z
  .object({
    items: z.array(summaryItemSchema).min(1).max(defaultMaximumItems),
  })
  .passthrough()

export type OpenBudgetHttpFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>

export type OpenBudgetHttpsSourceFailureCode =
  | 'invalid-budget-id'
  | 'invalid-response'
  | 'access-denied'
  | 'rate-limited'
  | 'temporarily-unavailable'
  | 'timeout'
  | 'transport-failure'

export class OpenBudgetHttpsSourceError extends Error {
  readonly code: OpenBudgetHttpsSourceFailureCode
  readonly retryable: boolean
  readonly retryAfterMilliseconds: number | null

  constructor(input: {
    readonly code: OpenBudgetHttpsSourceFailureCode
    readonly retryable: boolean
    readonly retryAfterMilliseconds?: number | null
    readonly cause?: unknown
  }) {
    super(`Open Budget source failed with ${input.code}.`, {
      cause: input.cause,
    })
    this.name = 'OpenBudgetHttpsSourceError'
    this.code = input.code
    this.retryable = input.retryable
    this.retryAfterMilliseconds = input.retryAfterMilliseconds ?? null
  }
}

export type OpenBudgetHttpsOfficialSourceOptions = {
  readonly fetch?: OpenBudgetHttpFetch
  readonly now?: () => Date
  readonly timeoutMilliseconds?: number
  readonly maximumResponseBytes?: number
  readonly maximumItems?: number
}

type RawResponse = {
  readonly body: string
  readonly value: unknown
}

const failure = (
  code: OpenBudgetHttpsSourceFailureCode,
  input: {
    readonly retryable: boolean
    readonly retryAfterMilliseconds?: number | null
    readonly cause?: unknown
  },
): OpenBudgetHttpsSourceError =>
  new OpenBudgetHttpsSourceError({ code, ...input })

const parseRetryAfter = (value: string | null): number | null => {
  if (!value) return null
  if (/^\d+$/u.test(value)) {
    return Math.min(Number(value) * 1_000, 15 * 60_000)
  }
  const timestamp = Date.parse(value)
  if (Number.isNaN(timestamp)) return null
  return Math.max(0, Math.min(timestamp - Date.now(), 15 * 60_000))
}

const statusFailure = (response: Response): OpenBudgetHttpsSourceError => {
  const retryAfterMilliseconds = parseRetryAfter(
    response.headers.get('retry-after'),
  )
  if (response.status === 401 || response.status === 403) {
    return failure('access-denied', { retryable: false })
  }
  if (response.status === 429) {
    return failure('rate-limited', {
      retryable: true,
      retryAfterMilliseconds,
    })
  }
  return failure('temporarily-unavailable', {
    retryable: response.status >= 500,
    retryAfterMilliseconds,
  })
}

const parseResponse = async (input: {
  readonly response: Response
  readonly maximumResponseBytes: number
}): Promise<RawResponse> => {
  if (!input.response.ok) throw statusFailure(input.response)
  const contentType = input.response.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().includes('application/json')) {
    throw failure('invalid-response', { retryable: false })
  }
  const declaredLength = Number(
    input.response.headers.get('content-length') ?? Number.NaN,
  )
  if (
    Number.isFinite(declaredLength) &&
    declaredLength > input.maximumResponseBytes
  ) {
    throw failure('invalid-response', { retryable: false })
  }
  const body = await input.response.text()
  if (new TextEncoder().encode(body).byteLength > input.maximumResponseBytes) {
    throw failure('invalid-response', { retryable: false })
  }
  try {
    return {
      body,
      value: parseLosslessJson(body, undefined, {
        parseNumber: (value) => value,
      }),
    }
  } catch (cause) {
    throw failure('invalid-response', { retryable: false, cause })
  }
}

const requestJson = async (input: {
  readonly fetchImplementation: OpenBudgetHttpFetch
  readonly url: URL
  readonly timeoutMilliseconds: number
  readonly maximumResponseBytes: number
}): Promise<RawResponse> => {
  const controller = new AbortController()
  const timeout = setTimeout(
    () => controller.abort(),
    input.timeoutMilliseconds,
  )
  try {
    const response = await input.fetchImplementation(input.url, {
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: controller.signal,
    })
    return await parseResponse({
      response,
      maximumResponseBytes: input.maximumResponseBytes,
    })
  } catch (error) {
    if (error instanceof OpenBudgetHttpsSourceError) throw error
    if (controller.signal.aborted) {
      throw failure('timeout', { retryable: true, cause: error })
    }
    throw failure('transport-failure', { retryable: true, cause: error })
  } finally {
    clearTimeout(timeout)
  }
}

const sourceDecimal = (value: string | number): string => {
  const normalized = String(value)
  const parsed = openBudgetDecimalSchema.safeParse(normalized)
  if (!parsed.success) {
    throw failure('invalid-response', {
      retryable: false,
      cause: parsed.error,
    })
  }
  return parsed.data
}

const latestMainPeriod = (
  value: unknown,
): { readonly year: number; readonly month: number } => {
  const parsed = z.array(loadedPeriodSchema).safeParse(value)
  if (!parsed.success) {
    throw failure('invalid-response', {
      retryable: false,
      cause: parsed.error,
    })
  }
  const localDate = parsed.data
    .filter((period) => period.tableName === 'MAIN')
    .map((period) => period.localDate)
    .filter((date): date is string => date !== null)
    .sort()
    .at(-1)
  if (!localDate || Number.isNaN(Date.parse(`${localDate}T00:00:00.000Z`))) {
    throw failure('invalid-response', { retryable: false })
  }
  const year = Number(localDate.slice(0, 4))
  const month = Number(localDate.slice(5, 7))
  if (!Number.isInteger(year) || month < 1 || month > 12) {
    throw failure('invalid-response', { retryable: false })
  }
  return { year, month }
}

const monthNames = [
  'січень',
  'лютий',
  'березень',
  'квітень',
  'травень',
  'червень',
  'липень',
  'серпень',
  'вересень',
  'жовтень',
  'листопад',
  'грудень',
] as const

const periodLabel = (year: number, month: number): string =>
  month === 1 ? `Січень ${year}` : `Січень–${monthNames[month - 1]} ${year}`

const summaryUrl = (
  path: 'localBudgets/incomesLocal' | 'localBudgets/functional',
  input: {
    readonly budgetId: string
    readonly year: number
    readonly month: number
  },
): URL => {
  const url = new URL(path, apiBaseUrl)
  url.searchParams.set('year', String(input.year))
  url.searchParams.set('periodType', 'MONTH')
  url.searchParams.set('periodTo', String(input.month))
  url.searchParams.set('codeBudget', input.budgetId)
  url.searchParams.set('periodFrom', '1')
  url.searchParams.set('fundType', 'TOTAL')
  return url
}

const parseSummary = (
  value: unknown,
  maximumItems: number,
): { readonly plan: string; readonly fact: string } => {
  const parsed = summaryResponseSchema.safeParse(value)
  if (!parsed.success || parsed.data.items.length > maximumItems) {
    throw failure('invalid-response', {
      retryable: false,
      cause: parsed.success ? undefined : parsed.error,
    })
  }
  const total = parsed.data.items[0]
  if (!total) throw failure('invalid-response', { retryable: false })
  return {
    plan: sourceDecimal(total.data.correctionYear),
    fact: sourceDecimal(total.data.donePeriod),
  }
}

/**
 * Strict server-side adapter for the official Open Budget portal API used by
 * its current local-budget pages. The origin and routes are fixed to prevent
 * municipality settings from becoming an SSRF primitive. Numeric JSON tokens
 * are retained as strings before validation so public-money totals never pass
 * through JavaScript floating-point conversion.
 */
export const createOpenBudgetHttpsOfficialSource = (
  options: OpenBudgetHttpsOfficialSourceOptions = {},
): OfficialBudgetSource => {
  const fetchImplementation = options.fetch ?? globalThis.fetch
  const now = options.now ?? (() => new Date())
  const timeoutMilliseconds =
    options.timeoutMilliseconds ?? defaultTimeoutMilliseconds
  const maximumResponseBytes =
    options.maximumResponseBytes ?? defaultMaximumResponseBytes
  const maximumItems = options.maximumItems ?? defaultMaximumItems

  if (
    !Number.isInteger(timeoutMilliseconds) ||
    timeoutMilliseconds < 100 ||
    timeoutMilliseconds > 60_000 ||
    !Number.isInteger(maximumResponseBytes) ||
    maximumResponseBytes < 1_024 ||
    maximumResponseBytes > 32 * 1024 * 1024 ||
    !Number.isInteger(maximumItems) ||
    maximumItems < 1 ||
    maximumItems > defaultMaximumItems
  ) {
    throw new TypeError('Invalid Open Budget HTTPS adapter bounds.')
  }

  const get = (url: URL): Promise<RawResponse> =>
    requestJson({
      fetchImplementation,
      url,
      timeoutMilliseconds,
      maximumResponseBytes,
    })

  return {
    async fetchProjection(rawBudgetId) {
      const budgetId = rawBudgetId.trim()
      if (!budgetIdPattern.test(budgetId)) {
        throw failure('invalid-budget-id', { retryable: false })
      }

      const periods = await get(new URL('periods/loaded', apiBaseUrl))
      const period = latestMainPeriod(periods.value)
      const [income, expenditure] = await Promise.all([
        get(summaryUrl('localBudgets/incomesLocal', { budgetId, ...period })),
        get(summaryUrl('localBudgets/functional', { budgetId, ...period })),
      ])
      const incomeTotals = parseSummary(income.value, maximumItems)
      const expenditureTotals = parseSummary(expenditure.value, maximumItems)
      const sourcePayloadSha256 = createHash('sha256')
        .update(periods.body)
        .update('\0')
        .update(income.body)
        .update('\0')
        .update(expenditure.body)
        .digest('hex')

      return {
        budgetId,
        title: `Місцевий бюджет (код ${budgetId})`,
        periodLabel: periodLabel(period.year, period.month),
        currency: 'UAH',
        incomePlan: incomeTotals.plan,
        incomeFact: incomeTotals.fact,
        expenditurePlan: expenditureTotals.plan,
        expenditureFact: expenditureTotals.fact,
        externalUrl: new URL(
          `local-budget/${encodeURIComponent(budgetId)}/info/indicators`,
          portalBaseUrl,
        ).toString(),
        sourceUpdatedAt: null,
        fetchedAt: now().toISOString(),
        sourcePayloadSha256,
      }
    },
  }
}
