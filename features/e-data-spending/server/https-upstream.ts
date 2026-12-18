import { z } from 'zod'

import type {
  EDataSpendingUpstreamContract,
  EDataSpendingUpstreamTransaction,
} from './model'
import type {
  EDataSpendingUpstream,
  EDataSpendingUpstreamFailureCode,
  EDataSpendingUpstreamPage,
} from './upstream'
import { EDataSpendingUpstreamError } from './upstream'

const spendingApiBaseUrl = 'https://api.spending.gov.ua/api/v2/'
const spendingPortalBaseUrl = 'https://spending.gov.ua/new/uk/'
const edrpouPattern = /^\d{8,12}$/u
const datePattern = /^\d{4}-\d{2}-\d{2}$/u
const maximumTransactionWindowDays = 31
const defaultTimeoutMilliseconds = 15_000
const defaultMaximumResponseBytes = 16 * 1024 * 1024
const defaultMaximumRecords = 10_000

const boundedString = z.string().max(30_000)
const nullableString = boundedString.nullable().optional()
const sourceNumber = z.union([z.string().min(1).max(300), z.number().finite()])
const moneyNumber = z.union([z.string().min(1).max(100), z.number().finite()])

const transactionRecordSchema = z
  .object({
    id: sourceNumber,
    doc_number: nullableString,
    doc_date: nullableString,
    trans_date: boundedString,
    payment_type: nullableString,
    source_name: nullableString,
    amount: moneyNumber,
    amount_cop: z
      .union([z.string().min(1).max(100), z.number().finite(), z.null()])
      .optional(),
    currency: z.string().min(1).max(16),
    payer_edrpou: z.string().min(1).max(32),
    payer_name: z.string().min(1).max(1_000),
    recipt_edrpou: z.string().min(1).max(32),
    recipt_name: z.string().min(1).max(1_000),
    payment_details: z.string().min(1).max(30_000),
    doc_add_attr: nullableString,
  })
  .passthrough()

const contractorSchema = z
  .object({
    contractorType: z.union([z.string().max(100), z.number().finite()]),
    name: z.string().min(1).max(1_000),
    identifier: nullableString,
  })
  .passthrough()

const contractRecordSchema = z
  .object({
    id: sourceNumber,
    edrpou: z.string().min(1).max(32),
    documentNumber: z.string().min(1).max(500),
    documentDate: nullableString,
    signDate: nullableString,
    amount: moneyNumber,
    currency: z.string().min(1).max(16),
    contractors: z.array(contractorSchema).max(200),
    subject: z.string().min(1).max(30_000),
    reason: nullableString,
  })
  .passthrough()

const contractEnvelopeSchema = z
  .object({
    size: z.number().int().min(0),
    count: z.number().int().min(0),
    moreThenCount: z.boolean(),
    documents: z.array(contractRecordSchema).max(defaultMaximumRecords),
  })
  .passthrough()

export type EDataSpendingHttpFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>

export type EDataSpendingHttpsUpstreamOptions = {
  readonly fetch?: EDataSpendingHttpFetch
  readonly timeoutMilliseconds?: number
  readonly maximumResponseBytes?: number
  readonly maximumRecords?: number
}

const upstreamFailure = (
  code: EDataSpendingUpstreamFailureCode,
  input: {
    readonly retryable: boolean
    readonly retryAfterMilliseconds?: number | null
    readonly cause?: unknown
  },
): EDataSpendingUpstreamError =>
  new EDataSpendingUpstreamError({ code, ...input })

const normalizeOptionalString = (
  value: string | null | undefined,
): string | null => {
  const normalized = value?.trim() ?? ''
  return normalized.length > 0 ? normalized : null
}

const normalizeSourceNumber = (value: string | number): string => {
  const normalized = String(value).trim()
  if (normalized.length === 0 || normalized.length > 300) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  return normalized
}

const normalizeMoneyNumber = (value: string | number): string => {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
      throw upstreamFailure('invalid-response', { retryable: false })
    }
    return String(value)
  }
  return value.trim()
}

const normalizeMinorUnits = (
  value: string | number | null | undefined,
): string | null => {
  if (value === null || value === undefined) return null
  if (typeof value === 'number' && !Number.isSafeInteger(value)) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  const normalized = String(value).trim()
  if (!/^-?\d+$/u.test(normalized)) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  return normalized
}

const normalizeDate = (value: string | null | undefined): string | null => {
  const normalized = normalizeOptionalString(value)
  if (normalized === null) return null
  if (!datePattern.test(normalized) || Number.isNaN(Date.parse(normalized))) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  return normalized
}

const normalizeTransactionDate = (value: string): string => {
  const normalized = value.trim()
  if (datePattern.test(normalized) && !Number.isNaN(Date.parse(normalized))) {
    return `${normalized}T00:00:00.000Z`
  }
  const parsed = new Date(normalized)
  if (Number.isNaN(parsed.valueOf())) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  return parsed.toISOString()
}

const assertEdrpou = (value: string): string => {
  const normalized = value.trim()
  if (!edrpouPattern.test(normalized)) {
    throw upstreamFailure('invalid-request', { retryable: false })
  }
  return normalized
}

const dayNumber = (value: string): number => {
  if (!datePattern.test(value)) {
    throw upstreamFailure('invalid-request', { retryable: false })
  }
  const result = Date.parse(`${value}T00:00:00.000Z`)
  if (Number.isNaN(result)) {
    throw upstreamFailure('invalid-request', { retryable: false })
  }
  return result / 86_400_000
}

const assertTransactionWindow = (dateFrom: string, dateTo: string): void => {
  const from = dayNumber(dateFrom)
  const to = dayNumber(dateTo)
  if (to < from || to - from + 1 > maximumTransactionWindowDays) {
    throw upstreamFailure('invalid-request', { retryable: false })
  }
}

const parseRetryAfter = (value: string | null): number | null => {
  if (!value) return null
  if (/^\d+$/u.test(value)) {
    return Math.min(Number(value) * 1_000, 15 * 60_000)
  }
  const timestamp = Date.parse(value)
  if (Number.isNaN(timestamp)) return null
  return Math.max(0, Math.min(timestamp - Date.now(), 15 * 60_000))
}

const statusFailure = (response: Response): EDataSpendingUpstreamError => {
  const retryAfterMilliseconds = parseRetryAfter(
    response.headers.get('retry-after'),
  )
  if (
    response.status === 400 ||
    response.status === 404 ||
    response.status === 422
  ) {
    return upstreamFailure('invalid-request', { retryable: false })
  }
  if (response.status === 401) {
    return upstreamFailure('unauthorized', { retryable: false })
  }
  if (response.status === 403) {
    return upstreamFailure('forbidden', { retryable: false })
  }
  if (response.status === 429) {
    return upstreamFailure('rate-limited', {
      retryable: true,
      retryAfterMilliseconds,
    })
  }
  return upstreamFailure('temporarily-unavailable', {
    retryable: response.status >= 500,
    retryAfterMilliseconds,
  })
}

const parseResponse = async (input: {
  readonly response: Response
  readonly maximumResponseBytes: number
}): Promise<unknown> => {
  if (!input.response.ok) throw statusFailure(input.response)
  const declaredLength = Number(
    input.response.headers.get('content-length') ?? Number.NaN,
  )
  if (
    Number.isFinite(declaredLength) &&
    declaredLength > input.maximumResponseBytes
  ) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  const body = await input.response.text()
  if (new TextEncoder().encode(body).byteLength > input.maximumResponseBytes) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  try {
    return JSON.parse(body) as unknown
  } catch (cause) {
    throw upstreamFailure('invalid-response', { retryable: false, cause })
  }
}

const requestJson = async (input: {
  readonly fetchImplementation: EDataSpendingHttpFetch
  readonly url: URL
  readonly timeoutMilliseconds: number
  readonly maximumResponseBytes: number
}): Promise<unknown> => {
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
    if (error instanceof EDataSpendingUpstreamError) throw error
    if (controller.signal.aborted) {
      throw upstreamFailure('timeout', { retryable: true, cause: error })
    }
    throw upstreamFailure('transport-failure', {
      retryable: true,
      cause: error,
    })
  } finally {
    clearTimeout(timeout)
  }
}

const mapTransaction = (
  raw: z.infer<typeof transactionRecordSchema>,
): EDataSpendingUpstreamTransaction => ({
  sourceId: normalizeSourceNumber(raw.id),
  documentNumber: normalizeOptionalString(raw.doc_number),
  documentDate: normalizeDate(raw.doc_date),
  transactionDate: normalizeTransactionDate(raw.trans_date),
  paymentType: normalizeOptionalString(raw.payment_type),
  sourceName: normalizeOptionalString(raw.source_name),
  amount: normalizeMoneyNumber(raw.amount),
  amountMinorUnits: normalizeMinorUnits(raw.amount_cop),
  currency: raw.currency.trim().toUpperCase(),
  payerEdrpou: raw.payer_edrpou.trim(),
  payerName: raw.payer_name.trim(),
  recipientEdrpou: raw.recipt_edrpou.trim(),
  recipientName: raw.recipt_name.trim(),
  paymentDetails: raw.payment_details.trim(),
  additionalDetails: normalizeOptionalString(raw.doc_add_attr),
  externalUrl: null,
})

const mapContract = (
  raw: z.infer<typeof contractRecordSchema>,
): EDataSpendingUpstreamContract => ({
  sourceId: normalizeSourceNumber(raw.id),
  disposerEdrpou: raw.edrpou.trim(),
  documentNumber: raw.documentNumber.trim(),
  documentDate: normalizeDate(raw.documentDate),
  signedDate: normalizeDate(raw.signDate),
  subject: raw.subject.trim(),
  reason: normalizeOptionalString(raw.reason),
  amount: normalizeMoneyNumber(raw.amount),
  currency: raw.currency.trim().toUpperCase(),
  contractors: raw.contractors.map((contractor) => {
    const sourceType = String(contractor.contractorType)
    const identifierIsHidden = [-1, 0, 1].includes(
      Number(contractor.contractorType),
    )
    return {
      displayName: contractor.name.trim(),
      publishedIdentifier: identifierIsHidden
        ? null
        : normalizeOptionalString(contractor.identifier),
      sourceType,
    }
  }),
  externalUrl: new URL(
    `disposers/${encodeURIComponent(raw.edrpou.trim())}/agreements`,
    spendingPortalBaseUrl,
  ).toString(),
})

/**
 * Production HTTPS adapter for the observed anonymous Spending API v2.
 * It is deliberately snapshot-only: the current endpoints expose no verified
 * continuation cursor, and the importer never interprets absence as deletion.
 */
export const createEDataSpendingHttpsUpstream = (
  options: EDataSpendingHttpsUpstreamOptions = {},
): EDataSpendingUpstream => {
  const fetchImplementation = options.fetch ?? globalThis.fetch
  const timeoutMilliseconds =
    options.timeoutMilliseconds ?? defaultTimeoutMilliseconds
  const maximumResponseBytes =
    options.maximumResponseBytes ?? defaultMaximumResponseBytes
  const maximumRecords = options.maximumRecords ?? defaultMaximumRecords
  if (
    !Number.isInteger(timeoutMilliseconds) ||
    timeoutMilliseconds < 100 ||
    timeoutMilliseconds > 60_000 ||
    !Number.isInteger(maximumResponseBytes) ||
    maximumResponseBytes < 1_024 ||
    maximumResponseBytes > 64 * 1024 * 1024 ||
    !Number.isInteger(maximumRecords) ||
    maximumRecords < 1 ||
    maximumRecords > defaultMaximumRecords
  ) {
    throw new TypeError('Invalid Spending HTTPS adapter bounds.')
  }

  const get = (url: URL): Promise<unknown> =>
    requestJson({
      fetchImplementation,
      url,
      timeoutMilliseconds,
      maximumResponseBytes,
    })

  return {
    capabilities: {
      adapterContractVersion: 'spending-public-api-v2-2026-08-01',
      evidence: {
        kind: 'verified',
        verifiedAt: '2026-08-01',
        contractReference:
          'https://data.gov.ua/dataset/bff70377-03d0-499e-b703-e37ce25e7e46',
      },
      currencyScales: { UAH: 2 },
      transactions: {
        pagination: 'none',
        maximumWindowDays: maximumTransactionWindowDays,
        dateBoundary: 'closed',
      },
      contracts: { pagination: 'none' },
    },
    async fetchTransactions(input) {
      if (input.continuationToken !== null) {
        throw upstreamFailure('invalid-request', { retryable: false })
      }
      const payerEdrpou = assertEdrpou(input.payerEdrpou)
      assertTransactionWindow(input.dateFrom, input.dateTo)
      const url = new URL('api/transactions/', spendingApiBaseUrl)
      url.searchParams.set('payers_edrpous', payerEdrpou)
      url.searchParams.set('startdate', input.dateFrom)
      url.searchParams.set('enddate', input.dateTo)
      const raw = await get(url)
      const parsed = z.array(transactionRecordSchema).safeParse(raw)
      if (!parsed.success || parsed.data.length > maximumRecords) {
        throw upstreamFailure('invalid-response', {
          retryable: false,
          cause: parsed.success ? undefined : parsed.error,
        })
      }
      const page: EDataSpendingUpstreamPage<EDataSpendingUpstreamTransaction> =
        {
          items: parsed.data.map(mapTransaction),
          nextToken: null,
          complete: parsed.data.length < maximumRecords,
        }
      return page
    },
    async fetchContracts(input) {
      if (input.continuationToken !== null) {
        throw upstreamFailure('invalid-request', { retryable: false })
      }
      const disposerEdrpou = assertEdrpou(input.disposerEdrpou)
      const url = new URL('disposers/contracts', spendingApiBaseUrl)
      url.searchParams.set('disposerId', disposerEdrpou)
      const raw = await get(url)
      const parsed = contractEnvelopeSchema.safeParse(raw)
      if (
        !parsed.success ||
        parsed.data.documents.length > maximumRecords ||
        parsed.data.size < parsed.data.documents.length ||
        parsed.data.count < parsed.data.documents.length
      ) {
        throw upstreamFailure('invalid-response', {
          retryable: false,
          cause: parsed.success ? undefined : parsed.error,
        })
      }
      return {
        items: parsed.data.documents.map(mapContract),
        nextToken: null,
        complete:
          !parsed.data.moreThenCount &&
          parsed.data.size === parsed.data.documents.length &&
          parsed.data.count === parsed.data.documents.length,
      }
    },
  }
}
