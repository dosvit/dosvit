import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'

import { z } from 'zod'

import type { ProzorroTenderReference, ProzorroUpstreamTender } from './model'
import type {
  ProzorroTenderReferencePage,
  ProzorroTendersUpstream,
  ProzorroUpstreamFailureCode,
} from './upstream'
import { ProzorroUpstreamError } from './upstream'

const productionApiBaseUrl = 'https://public-api.prozorro.gov.ua/api/2.5/'
const productionPortalBaseUrl = 'https://prozorro.gov.ua/tender/'
const defaultTimeoutMilliseconds = 15_000
const defaultMaximumResponseBytes = 16 * 1024 * 1024
const defaultPageSize = 500
const defaultMaximumPages = 100
const defaultMaximumAttempts = 3
const maximumRetryDelayMilliseconds = 60_000
const sourceIdPattern = /^[a-f0-9]{32}$/u
const edrpouPattern = /^\d{8}$/u
const offsetPattern = /^\d+(?:\.\d+){1,2}(?:\.[a-f0-9]{32})?$/u
const decimalPattern = /^(?:0|[1-9]\d*)(?:\.\d+)?$/u

export const PROZORRO_PUBLIC_API_CONTRACT = {
  adapterContractVersion: 'prozorro-public-api-2.5-2026-08-01',
  apiBaseUrl: productionApiBaseUrl,
  canonicalTenderBaseUrl: productionPortalBaseUrl,
  feedDocumentation:
    'https://prozorro-api-docs.readthedocs.io/uk/latest/basic-actions/feed.html',
  optionalFieldsDocumentation:
    'https://prozorro-api-docs.readthedocs.io/uk/latest/basic-actions/opt_fields.html',
  verifiedAt: '2026-08-01',
} as const

const identifierSchema = z.object({
  id: z.string().min(1).max(100),
  scheme: z.string().min(1).max(100),
})

const procuringEntitySchema = z.object({
  identifier: identifierSchema.optional(),
})

const feedItemSchema = z.object({
  id: z.string().regex(sourceIdPattern),
  dateModified: z.string().min(1).max(100),
  public_modified: z.number().finite().optional(),
  procuringEntity: procuringEntitySchema.optional(),
})

const pageLinkSchema = z.object({
  offset: z.union([z.string(), z.number().finite()]),
  path: z.string().min(1).max(4_096),
  uri: z.string().min(1).max(4_096),
})

const feedEnvelopeSchema = z.object({
  data: z.array(feedItemSchema).max(1_000),
  next_page: pageLinkSchema.optional(),
  prev_page: pageLinkSchema.optional(),
})

const periodSchema = z.object({
  startDate: z.string().min(1).max(100).optional(),
  endDate: z.string().min(1).max(100).optional(),
})

const moneySchema = z.object({
  amount: z.union([z.string().min(1).max(100), z.number().finite()]),
  currency: z.string().min(1).max(16),
  valueAddedTaxIncluded: z.boolean().optional(),
})

const tenderSchema = z.object({
  id: z.string().regex(sourceIdPattern),
  tenderID: z.string().min(1).max(200),
  title: z.string().min(1).max(4_000),
  description: z.string().max(100_000).nullable().optional(),
  status: z.string().min(1).max(200),
  procurementMethod: z.string().min(1).max(200),
  procurementMethodType: z.string().min(1).max(200),
  date: z.string().min(1).max(100).optional(),
  dateCreated: z.string().min(1).max(100).optional(),
  dateModified: z.string().min(1).max(100),
  procuringEntity: z.object({ identifier: identifierSchema }),
  bids: z.array(z.unknown()).max(100_000).optional(),
  enquiryPeriod: periodSchema.nullable().optional(),
  tenderPeriod: periodSchema.nullable().optional(),
  value: moneySchema.nullable().optional(),
})

const tenderEnvelopeSchema = z.object({ data: tenderSchema })

const cursorEnvelopeSchema = z
  .object({
    offset: z.string().regex(offsetPattern).max(200),
    page: z.number().int().min(2).max(100_001),
  })
  .strict()

export type ProzorroHttpFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>

export type ProzorroHttpsUpstreamOptions = {
  readonly apiBaseUrl?: string
  readonly fetch?: ProzorroHttpFetch
  /** Timestamp cursor used for an overlap-safe forward incremental scan. */
  readonly initialOffset?: string | null
  readonly maximumAttempts?: number
  readonly maximumPages?: number
  readonly maximumResponseBytes?: number
  readonly now?: () => number
  readonly pageSize?: number
  readonly sleep?: (milliseconds: number) => Promise<void>
  readonly timeoutMilliseconds?: number
}

const upstreamFailure = (
  code: ProzorroUpstreamFailureCode,
  input: {
    readonly retryable: boolean
    readonly retryAfterMilliseconds?: number | null
    readonly cause?: unknown
  },
): ProzorroUpstreamError => new ProzorroUpstreamError({ code, ...input })

const normalizeBaseUrl = (value: string): URL => {
  const url = new URL(value)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new TypeError(
      'Prozorro API base URL must be credential-free HTTPS without query or fragment.',
    )
  }
  if (!url.pathname.endsWith('/')) url.pathname = `${url.pathname}/`
  return url
}

const normalizeOffset = (value: string | number): string => {
  const normalized = String(value).trim()
  if (!offsetPattern.test(normalized) || normalized.length > 200) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  return normalized
}

const normalizeInitialOffset = (value: string | null): string | null => {
  if (value === null) return null
  const normalized = value.trim()
  if (!offsetPattern.test(normalized) || normalized.length > 200) {
    throw new TypeError('Invalid initial Prozorro feed offset.')
  }
  return normalized
}

const encodeCursor = (offset: string, page: number): string =>
  `pzf1.${Buffer.from(JSON.stringify({ offset, page })).toString('base64url')}`

const decodeCursor = (cursor: string): z.infer<typeof cursorEnvelopeSchema> => {
  if (!cursor.startsWith('pzf1.') || cursor.length > 512) {
    throw upstreamFailure('invalid-request', { retryable: false })
  }
  try {
    return cursorEnvelopeSchema.parse(
      JSON.parse(
        Buffer.from(cursor.slice('pzf1.'.length), 'base64url').toString('utf8'),
      ) as unknown,
    )
  } catch (cause) {
    throw upstreamFailure('invalid-request', {
      retryable: false,
      cause,
    })
  }
}

const parseRetryAfter = (
  value: string | null,
  now: () => number,
): number | null => {
  if (!value) return null
  if (/^\d+$/u.test(value)) {
    return Math.min(Number(value) * 1_000, maximumRetryDelayMilliseconds)
  }
  const timestamp = Date.parse(value)
  if (Number.isNaN(timestamp)) return null
  return Math.max(0, Math.min(timestamp - now(), maximumRetryDelayMilliseconds))
}

const statusFailure = (
  response: Response,
  now: () => number,
): ProzorroUpstreamError => {
  const retryAfterMilliseconds = parseRetryAfter(
    response.headers.get('retry-after'),
    now,
  )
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
  if (
    response.status === 408 ||
    response.status === 425 ||
    response.status >= 500
  ) {
    return upstreamFailure('temporarily-unavailable', {
      retryable: true,
      retryAfterMilliseconds,
    })
  }
  if (response.status >= 400 && response.status < 500) {
    return upstreamFailure('invalid-request', { retryable: false })
  }
  return upstreamFailure('invalid-response', { retryable: false })
}

const parseJsonResponse = async (input: {
  readonly response: Response
  readonly maximumResponseBytes: number
  readonly now: () => number
}): Promise<unknown> => {
  if (!input.response.ok) throw statusFailure(input.response, input.now)
  const contentType = input.response.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().includes('application/json')) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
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

const requestOnce = async (input: {
  readonly fetchImplementation: ProzorroHttpFetch
  readonly maximumResponseBytes: number
  readonly now: () => number
  readonly timeoutMilliseconds: number
  readonly url: URL
}): Promise<
  | { readonly kind: 'found'; readonly value: unknown }
  | {
      readonly kind: 'not-found'
    }
> => {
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
    if (response.status === 404) return { kind: 'not-found' }
    return {
      kind: 'found',
      value: await parseJsonResponse({
        response,
        maximumResponseBytes: input.maximumResponseBytes,
        now: input.now,
      }),
    }
  } catch (error) {
    if (error instanceof ProzorroUpstreamError) throw error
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

const requestWithRetry = async (input: {
  readonly fetchImplementation: ProzorroHttpFetch
  readonly maximumAttempts: number
  readonly maximumResponseBytes: number
  readonly now: () => number
  readonly sleep: (milliseconds: number) => Promise<void>
  readonly timeoutMilliseconds: number
  readonly url: URL
}): ReturnType<typeof requestOnce> => {
  for (let attempt = 1; attempt <= input.maximumAttempts; attempt += 1) {
    try {
      return await requestOnce(input)
    } catch (error) {
      if (
        !(error instanceof ProzorroUpstreamError) ||
        !error.retryable ||
        attempt === input.maximumAttempts
      ) {
        throw error
      }
      await input.sleep(
        error.retryAfterMilliseconds ??
          Math.min(250 * 2 ** (attempt - 1), 5_000),
      )
    }
  }
  throw upstreamFailure('temporarily-unavailable', { retryable: true })
}

const normalizeTimestamp = (value: string): string => {
  const timestamp = new Date(value)
  if (Number.isNaN(timestamp.valueOf())) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  return timestamp.toISOString()
}

const normalizeOptionalText = (
  value: string | null | undefined,
): string | null => {
  const normalized = value?.trim() ?? ''
  return normalized.length > 0 ? normalized : null
}

const expandExponent = (value: string): string => {
  const match = /^(\d+)(?:\.(\d+))?e([+-]?\d+)$/iu.exec(value)
  if (!match) return value
  const whole = match[1] ?? ''
  const fraction = match[2] ?? ''
  const exponent = Number(match[3])
  const digits = `${whole}${fraction}`
  const decimalIndex = whole.length + exponent
  if (decimalIndex <= 0) return `0.${'0'.repeat(-decimalIndex)}${digits}`
  if (decimalIndex >= digits.length) {
    return `${digits}${'0'.repeat(decimalIndex - digits.length)}`
  }
  return `${digits.slice(0, decimalIndex)}.${digits.slice(decimalIndex)}`
}

const normalizeDecimal = (value: string | number): string => {
  if (
    typeof value === 'number' &&
    (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER)
  ) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  const normalized = expandExponent(String(value).trim())
    .replace(/\.0+$/u, '')
    .replace(/(\.\d*?)0+$/u, '$1')
  if (!decimalPattern.test(normalized) || normalized.length > 64) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  return normalized
}

const normalizePeriod = (
  value: z.infer<typeof periodSchema> | null | undefined,
): ProzorroUpstreamTender['tenderPeriod'] => {
  const startAt = value?.startDate ? normalizeTimestamp(value.startDate) : null
  const endAt = value?.endDate ? normalizeTimestamp(value.endDate) : null
  if (startAt && endAt && Date.parse(endAt) < Date.parse(startAt)) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  return { startAt, endAt }
}

const validatePageLink = (input: {
  readonly apiBaseUrl: URL
  readonly link: z.infer<typeof pageLinkSchema>
}): string => {
  const offset = normalizeOffset(input.link.offset)
  let uri: URL
  let path: URL
  try {
    uri = new URL(input.link.uri)
    path = new URL(input.link.path, input.apiBaseUrl.origin)
  } catch (cause) {
    throw upstreamFailure('invalid-response', { retryable: false, cause })
  }
  const expectedPath = new URL('tenders', input.apiBaseUrl).pathname
  for (const candidate of [uri, path]) {
    if (
      candidate.protocol !== 'https:' ||
      candidate.origin !== input.apiBaseUrl.origin ||
      candidate.pathname !== expectedPath ||
      candidate.username ||
      candidate.password ||
      candidate.hash ||
      candidate.searchParams.get('offset') !== offset
    ) {
      throw upstreamFailure('invalid-response', { retryable: false })
    }
  }
  return offset
}

const mapTender = (
  raw: z.infer<typeof tenderSchema>,
): ProzorroUpstreamTender => {
  const sourceId = raw.id.trim()
  const tenderId = raw.tenderID.trim()
  const title = raw.title.trim()
  const identifierScheme = raw.procuringEntity.identifier.scheme.trim()
  const procuringEntityEdrpou = raw.procuringEntity.identifier.id.trim()
  const status = raw.status.trim()
  const procurementMethod = raw.procurementMethod.trim()
  const procurementMethodType = raw.procurementMethodType.trim()
  if (
    !sourceIdPattern.test(sourceId) ||
    !tenderId ||
    !title ||
    !identifierScheme ||
    !procuringEntityEdrpou ||
    !status ||
    !procurementMethod ||
    !procurementMethodType
  ) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  const enquiryPeriod = normalizePeriod(raw.enquiryPeriod)
  const tenderPeriod = normalizePeriod(raw.tenderPeriod)
  const value = raw.value
    ? {
        amount: normalizeDecimal(raw.value.amount),
        currency: raw.value.currency.trim().toUpperCase(),
        valueAddedTaxIncluded: raw.value.valueAddedTaxIncluded ?? null,
      }
    : null
  if (value && !value.currency) {
    throw upstreamFailure('invalid-response', { retryable: false })
  }
  const normalized = {
    identifierScheme,
    sourceId,
    tenderId,
    title,
    description: normalizeOptionalText(raw.description),
    procuringEntityEdrpou,
    status,
    procurementMethod,
    procurementMethodType,
    numberOfBids: raw.bids?.length ?? null,
    publishedAt: raw.date
      ? normalizeTimestamp(raw.date)
      : raw.dateCreated
        ? normalizeTimestamp(raw.dateCreated)
        : null,
    sourceModifiedAt: normalizeTimestamp(raw.dateModified),
    enquiryPeriod,
    tenderPeriod,
    value,
    externalUrl: new URL(
      encodeURIComponent(tenderId),
      productionPortalBaseUrl,
    ).toString(),
  } satisfies Omit<ProzorroUpstreamTender, 'sourcePayloadSha256'>
  return {
    ...normalized,
    sourcePayloadSha256: createHash('sha256')
      .update(JSON.stringify(normalized))
      .digest('hex'),
  }
}

/**
 * Anonymous production adapter for the official Prozorro API 2.5 forward feed.
 * Pagination links are never followed: their cursor is verified and replayed
 * against the configured HTTPS origin, preventing an upstream link from
 * becoming an SSRF or credential-forwarding boundary.
 */
export const createProzorroHttpsUpstream = (
  options: ProzorroHttpsUpstreamOptions = {},
): ProzorroTendersUpstream => {
  const apiBaseUrl = normalizeBaseUrl(
    options.apiBaseUrl ?? productionApiBaseUrl,
  )
  const fetchImplementation = options.fetch ?? globalThis.fetch
  const initialOffset = normalizeInitialOffset(options.initialOffset ?? null)
  const maximumAttempts = options.maximumAttempts ?? defaultMaximumAttempts
  const maximumPages = options.maximumPages ?? defaultMaximumPages
  const maximumResponseBytes =
    options.maximumResponseBytes ?? defaultMaximumResponseBytes
  const now = options.now ?? Date.now
  const pageSize = options.pageSize ?? defaultPageSize
  const sleep =
    options.sleep ??
    ((milliseconds: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, milliseconds)))
  const timeoutMilliseconds =
    options.timeoutMilliseconds ?? defaultTimeoutMilliseconds
  if (
    !Number.isInteger(maximumAttempts) ||
    maximumAttempts < 1 ||
    maximumAttempts > 5 ||
    !Number.isInteger(maximumPages) ||
    maximumPages < 1 ||
    maximumPages > 100_000 ||
    !Number.isInteger(maximumResponseBytes) ||
    maximumResponseBytes < 1_024 ||
    maximumResponseBytes > 64 * 1024 * 1024 ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 1_000 ||
    !Number.isInteger(timeoutMilliseconds) ||
    timeoutMilliseconds < 100 ||
    timeoutMilliseconds > 60_000
  ) {
    throw new TypeError('Invalid Prozorro HTTPS adapter bounds.')
  }

  const get = (url: URL) =>
    requestWithRetry({
      fetchImplementation,
      maximumAttempts,
      maximumResponseBytes,
      now,
      sleep,
      timeoutMilliseconds,
      url,
    })

  return {
    async discoverTenderReferences(input) {
      const edrpous = new Set(
        input.edrpous.map((value) => {
          const normalized = value.trim()
          if (!edrpouPattern.test(normalized)) {
            throw upstreamFailure('invalid-request', { retryable: false })
          }
          return normalized
        }),
      )
      const trackedSourceIds = new Set(
        input.trackedSourceIds
          .map((value) => value.trim())
          .filter((value) => sourceIdPattern.test(value)),
      )
      const cursor = input.cursor ? decodeCursor(input.cursor) : null
      const page = cursor?.page ?? 1
      if (page > maximumPages) {
        throw upstreamFailure('page-limit-exceeded', { retryable: false })
      }
      const requestOffset = cursor?.offset ?? initialOffset
      const url = new URL('tenders', apiBaseUrl)
      url.searchParams.set('limit', String(pageSize))
      url.searchParams.set('opt_fields', 'procuringEntity,public_modified')
      if (requestOffset) url.searchParams.set('offset', requestOffset)
      const response = await get(url)
      if (response.kind === 'not-found') {
        throw upstreamFailure('invalid-response', { retryable: false })
      }
      const parsed = feedEnvelopeSchema.safeParse(response.value)
      if (!parsed.success || parsed.data.data.length > pageSize) {
        throw upstreamFailure('invalid-response', {
          retryable: false,
          cause: parsed.success ? undefined : parsed.error,
        })
      }
      if (parsed.data.data.length === 0) {
        return { items: [], nextCursor: null }
      }
      if (!parsed.data.next_page) {
        throw upstreamFailure('invalid-response', { retryable: false })
      }
      const nextOffset = validatePageLink({
        apiBaseUrl,
        link: parsed.data.next_page,
      })
      if (nextOffset === requestOffset) {
        throw upstreamFailure('invalid-response', { retryable: false })
      }
      const references = new Map<string, ProzorroTenderReference>()
      for (const item of parsed.data.data) {
        const identifier = item.procuringEntity?.identifier
        const scheme = identifier?.scheme.trim() ?? ''
        const edrpou = identifier?.id.trim() ?? ''
        const normalizedEdrpou =
          scheme === 'UA-EDR' && edrpouPattern.test(edrpou) ? edrpou : null
        if (
          (normalizedEdrpou && edrpous.has(normalizedEdrpou)) ||
          trackedSourceIds.has(item.id)
        ) {
          references.set(item.id, {
            sourceId: item.id,
            edrpou: normalizedEdrpou,
          })
        }
      }
      const result: ProzorroTenderReferencePage = {
        items: [...references.values()].sort((left, right) =>
          left.sourceId.localeCompare(right.sourceId),
        ),
        nextCursor: encodeCursor(nextOffset, page + 1),
      }
      return result
    },

    async fetchTender(sourceId) {
      const normalizedSourceId = sourceId.trim()
      if (!sourceIdPattern.test(normalizedSourceId)) {
        throw upstreamFailure('invalid-request', { retryable: false })
      }
      const url = new URL(
        `tenders/${encodeURIComponent(normalizedSourceId)}`,
        apiBaseUrl,
      )
      url.searchParams.set('opt_fields', 'public_modified')
      const response = await get(url)
      if (response.kind === 'not-found') return null
      const parsed = tenderEnvelopeSchema.safeParse(response.value)
      if (!parsed.success) {
        throw upstreamFailure('invalid-response', {
          retryable: false,
          cause: parsed.error,
        })
      }
      return mapTender(parsed.data.data)
    },
  }
}
