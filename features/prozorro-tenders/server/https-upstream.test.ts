import { describe, expect, it, vi } from 'vitest'

import {
  createProzorroHttpsUpstream,
  type ProzorroHttpFetch,
} from './https-upstream'
import { ProzorroUpstreamError } from './upstream'

const apiBaseUrl = 'https://prozorro.example.test/api/2.5/'
const ownerEdrpou = '00000001'
const ownerSourceId = '11111111111111111111111111111111'
const trackedSourceId = '22222222222222222222222222222222'
const unrelatedSourceId = '33333333333333333333333333333333'
const firstOffset = `1785566006.557.1.${'a'.repeat(32)}`
const secondOffset = `1785566010.125.1.${'b'.repeat(32)}`

const jsonResponse = (value: unknown, init: ResponseInit = {}): Response =>
  new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  })

const pageLink = (offset: string, origin = apiBaseUrl) => ({
  offset,
  path: `/api/2.5/tenders?offset=${offset}`,
  uri: `${origin}tenders?offset=${offset}`,
})

const feedItem = (input: {
  readonly id: string
  readonly edrpou?: string
  readonly scheme?: string
}) => ({
  id: input.id,
  dateModified: '2026-08-01T09:33:26.540949+03:00',
  public_modified: 1_785_566_006.557,
  procuringEntity:
    input.edrpou === undefined
      ? undefined
      : {
          identifier: {
            scheme: input.scheme ?? 'UA-EDR',
            id: input.edrpou,
          },
        },
})

const tenderDetail = (overrides: Record<string, unknown> = {}) => ({
  data: {
    id: ownerSourceId,
    tenderID: 'UA-2026-08-01-000087-a',
    title: '  Повністю вигадана закупівля  ',
    description: '  Перевірка адаптера  ',
    status: 'active.tendering',
    procurementMethod: 'open',
    procurementMethodType: 'aboveThresholdUA',
    date: '2026-08-01T09:34:56.075015+03:00',
    dateModified: '2026-08-01T09:34:57.733637+03:00',
    procuringEntity: {
      identifier: { scheme: 'UA-EDR', id: ownerEdrpou },
    },
    bids: [{}, {}],
    enquiryPeriod: {
      startDate: '2026-08-01T09:00:00+03:00',
      endDate: '2026-08-02T09:00:00+03:00',
    },
    tenderPeriod: null,
    value: {
      amount: 125_000.5,
      currency: 'uah',
      valueAddedTaxIncluded: true,
    },
    ...overrides,
  },
})

describe('official Prozorro HTTPS adapter', () => {
  it('filters the national feed to active owners plus tracked rows and replays only a verified cursor', async () => {
    const requests: string[] = []
    const fetch = vi.fn<ProzorroHttpFetch>(async (input) => {
      const url = new URL(String(input))
      requests.push(url.toString())
      const offset = url.searchParams.get('offset')
      if (offset === null) {
        return jsonResponse({
          data: [
            feedItem({ id: ownerSourceId, edrpou: ownerEdrpou }),
            feedItem({ id: trackedSourceId, edrpou: '99999999' }),
            feedItem({ id: unrelatedSourceId, edrpou: '99999999' }),
          ],
          next_page: pageLink(firstOffset),
        })
      }
      expect(offset).toBe(firstOffset)
      return jsonResponse({ data: [], next_page: pageLink(secondOffset) })
    })
    const upstream = createProzorroHttpsUpstream({ apiBaseUrl, fetch })

    const first = await upstream.discoverTenderReferences({
      edrpous: [ownerEdrpou],
      trackedSourceIds: [trackedSourceId, 'fictional-seed-source'],
      cursor: null,
    })
    const second = await upstream.discoverTenderReferences({
      edrpous: [ownerEdrpou],
      trackedSourceIds: [trackedSourceId],
      cursor: first.nextCursor,
    })

    expect(first.items).toEqual([
      { sourceId: ownerSourceId, edrpou: ownerEdrpou },
      { sourceId: trackedSourceId, edrpou: '99999999' },
    ])
    expect(first.nextCursor).toMatch(/^pzf1\./u)
    expect(second).toEqual({ items: [], nextCursor: null })
    expect(requests[0]).toContain('limit=500')
    expect(requests[0]).toContain(
      'opt_fields=procuringEntity%2Cpublic_modified',
    )
    expect(requests[1]).toContain(`offset=${encodeURIComponent(firstOffset)}`)
  })

  it('starts a bounded forward scan from a reviewed timestamp offset', async () => {
    const fetch = vi.fn<ProzorroHttpFetch>(async (input) => {
      expect(new URL(String(input)).searchParams.get('offset')).toBe(
        '1785566000.0',
      )
      return jsonResponse({ data: [], next_page: pageLink(firstOffset) })
    })
    const upstream = createProzorroHttpsUpstream({
      apiBaseUrl,
      fetch,
      initialOffset: '1785566000.0',
    })

    await upstream.discoverTenderReferences({
      edrpous: [ownerEdrpou],
      trackedSourceIds: [],
      cursor: null,
    })

    expect(fetch).toHaveBeenCalledOnce()
  })

  it('rejects cross-origin pagination metadata without following it', async () => {
    const fetch = vi.fn<ProzorroHttpFetch>(async () =>
      jsonResponse({
        data: [feedItem({ id: ownerSourceId, edrpou: ownerEdrpou })],
        next_page: {
          ...pageLink(firstOffset),
          uri: `https://attacker.example/tenders?offset=${firstOffset}`,
        },
      }),
    )
    const upstream = createProzorroHttpsUpstream({ apiBaseUrl, fetch })

    await expect(
      upstream.discoverTenderReferences({
        edrpous: [ownerEdrpou],
        trackedSourceIds: [],
        cursor: null,
      }),
    ).rejects.toMatchObject({
      code: 'invalid-response',
      retryable: false,
    })
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('fails closed when a scan exceeds its configured page bound', async () => {
    const fetch = vi.fn<ProzorroHttpFetch>(async () =>
      jsonResponse({
        data: [feedItem({ id: ownerSourceId, edrpou: ownerEdrpou })],
        next_page: pageLink(firstOffset),
      }),
    )
    const upstream = createProzorroHttpsUpstream({
      apiBaseUrl,
      fetch,
      maximumPages: 1,
    })
    const first = await upstream.discoverTenderReferences({
      edrpous: [ownerEdrpou],
      trackedSourceIds: [],
      cursor: null,
    })

    await expect(
      upstream.discoverTenderReferences({
        edrpous: [ownerEdrpou],
        trackedSourceIds: [],
        cursor: first.nextCursor,
      }),
    ).rejects.toMatchObject({ code: 'page-limit-exceeded' })
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('normalizes a detail response into the bounded target projection', async () => {
    const fetch = vi.fn<ProzorroHttpFetch>(async (input) => {
      expect(String(input)).toBe(
        `${apiBaseUrl}tenders/${ownerSourceId}?opt_fields=public_modified`,
      )
      return jsonResponse(tenderDetail())
    })
    const upstream = createProzorroHttpsUpstream({ apiBaseUrl, fetch })

    const tender = await upstream.fetchTender(ownerSourceId)

    expect(tender).toMatchObject({
      sourceId: ownerSourceId,
      tenderId: 'UA-2026-08-01-000087-a',
      title: 'Повністю вигадана закупівля',
      description: 'Перевірка адаптера',
      procuringEntityEdrpou: ownerEdrpou,
      numberOfBids: 2,
      publishedAt: '2026-08-01T06:34:56.075Z',
      sourceModifiedAt: '2026-08-01T06:34:57.733Z',
      value: {
        amount: '125000.5',
        currency: 'UAH',
        valueAddedTaxIncluded: true,
      },
      externalUrl: 'https://prozorro.gov.ua/tender/UA-2026-08-01-000087-a',
    })
    expect(tender?.sourcePayloadSha256).toMatch(/^[a-f0-9]{64}$/u)
  })

  it('excludes upstream contact and bidder fields from projection provenance', async () => {
    const baseline = createProzorroHttpsUpstream({
      apiBaseUrl,
      fetch: async () => jsonResponse(tenderDetail()),
    })
    const withUnselectedFields = createProzorroHttpsUpstream({
      apiBaseUrl,
      fetch: async () =>
        jsonResponse(
          tenderDetail({
            procuringEntity: {
              identifier: { scheme: 'UA-EDR', id: ownerEdrpou },
              contactPoint: {
                email: 'fictional@example.test',
                name: 'Вигаданий контакт',
              },
            },
            bids: [
              { tenderers: [{ name: 'Вигаданий учасник А' }] },
              { tenderers: [{ name: 'Вигаданий учасник Б' }] },
            ],
          }),
        ),
    })

    const [expected, actual] = await Promise.all([
      baseline.fetchTender(ownerSourceId),
      withUnselectedFields.fetchTender(ownerSourceId),
    ])

    expect(actual).toEqual(expected)
    expect(JSON.stringify(actual)).not.toContain('fictional@example.test')
    expect(JSON.stringify(actual)).not.toContain('Вигаданий учасник')
  })

  it('returns null for a missing detail and rejects malformed target fields', async () => {
    const missing = createProzorroHttpsUpstream({
      apiBaseUrl,
      fetch: async () =>
        new Response('', {
          status: 404,
          headers: { 'content-type': 'application/json' },
        }),
    })
    expect(await missing.fetchTender(ownerSourceId)).toBeNull()

    const malformed = createProzorroHttpsUpstream({
      apiBaseUrl,
      fetch: async () =>
        jsonResponse(tenderDetail({ title: '   ', value: { amount: -1 } })),
    })
    await expect(malformed.fetchTender(ownerSourceId)).rejects.toMatchObject({
      code: 'invalid-response',
      retryable: false,
    })
  })

  it('retries retryable status codes and honors a bounded Retry-After value', async () => {
    const sleep = vi.fn(async () => undefined)
    const fetch = vi
      .fn<ProzorroHttpFetch>()
      .mockResolvedValueOnce(
        new Response('', {
          status: 429,
          headers: {
            'content-type': 'application/json',
            'retry-after': '2',
          },
        }),
      )
      .mockResolvedValueOnce(jsonResponse(tenderDetail()))
    const upstream = createProzorroHttpsUpstream({
      apiBaseUrl,
      fetch,
      maximumAttempts: 2,
      sleep,
    })

    await expect(upstream.fetchTender(ownerSourceId)).resolves.toBeTruthy()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledWith(2_000)
  })

  it('surfaces a bounded timeout taxonomy without response details', async () => {
    const fetch = vi.fn<ProzorroHttpFetch>(
      async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          )
        }),
    )
    const upstream = createProzorroHttpsUpstream({
      apiBaseUrl,
      fetch,
      maximumAttempts: 1,
      timeoutMilliseconds: 100,
    })

    let error: unknown
    try {
      await upstream.fetchTender(ownerSourceId)
    } catch (caught) {
      error = caught
    }
    expect(error).toBeInstanceOf(ProzorroUpstreamError)
    expect(error).toMatchObject({ code: 'timeout', retryable: true })
    expect((error as Error).message).toBe('Prozorro upstream failed: timeout')
  })

  it('rejects oversized or non-JSON responses before schema parsing', async () => {
    const oversized = createProzorroHttpsUpstream({
      apiBaseUrl,
      fetch: async () =>
        new Response('{}', {
          headers: {
            'content-length': '999999',
            'content-type': 'application/json',
          },
        }),
      maximumResponseBytes: 1_024,
    })
    await expect(oversized.fetchTender(ownerSourceId)).rejects.toMatchObject({
      code: 'invalid-response',
    })

    const html = createProzorroHttpsUpstream({
      apiBaseUrl,
      fetch: async () =>
        new Response('<html></html>', {
          headers: { 'content-type': 'text/html' },
        }),
    })
    await expect(html.fetchTender(ownerSourceId)).rejects.toMatchObject({
      code: 'invalid-response',
    })
  })
})
