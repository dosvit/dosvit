import { describe, expect, it, vi } from 'vitest'

import {
  createOpenBudgetHttpsOfficialSource,
  OpenBudgetHttpsSourceError,
} from './https-official-source'

const jsonResponse = (body: string, init?: ResponseInit): Response =>
  new Response(body, {
    headers: { 'content-type': 'application/json' },
    ...init,
  })

const periodsBody = JSON.stringify([
  {
    tableName: 'MAIN',
    stateDate: '2026-06-30',
    localDate: '2026-06-30',
    stateQuarter: 2,
    localQuarter: 2,
  },
  {
    tableName: 'MAIN',
    stateDate: '2026-07-31',
    localDate: '2026-07-31',
    stateQuarter: 3,
    localQuarter: 3,
  },
  {
    tableName: 'INCO',
    stateDate: '2026-08-31',
    localDate: '2026-08-31',
    stateQuarter: 3,
    localQuarter: 3,
  },
])

const incomeBody =
  '{"items":[{"codeName":"Разом","data":{"correctionYear":9007199254740991.23,"donePeriod":8000000000000000.01,"correctionYearDonePercent":88.84}}]}'
const expenditureBody =
  '{"items":[{"codeName":"Разом","data":{"correctionYear":7000000000000000.03,"donePeriod":6000000000000000.02,"correctionYearDonePercent":85.71}}]}'

describe('Open Budget production HTTPS source', () => {
  it('uses the current fixed portal routes and preserves exact money tokens', async () => {
    const fetchImplementation = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(periodsBody))
      .mockResolvedValueOnce(jsonResponse(incomeBody))
      .mockResolvedValueOnce(jsonResponse(expenditureBody))
    const source = createOpenBudgetHttpsOfficialSource({
      fetch: fetchImplementation,
      now: () => new Date('2026-08-01T12:34:56.000Z'),
    })

    await expect(source.fetchProjection('2551600000')).resolves.toEqual({
      budgetId: '2551600000',
      title: 'Місцевий бюджет (код 2551600000)',
      periodLabel: 'Січень–липень 2026',
      currency: 'UAH',
      incomePlan: '9007199254740991.23',
      incomeFact: '8000000000000000.01',
      expenditurePlan: '7000000000000000.03',
      expenditureFact: '6000000000000000.02',
      externalUrl:
        'https://openbudget.gov.ua/local-budget/2551600000/info/indicators',
      sourceUpdatedAt: null,
      fetchedAt: '2026-08-01T12:34:56.000Z',
      sourcePayloadSha256: expect.stringMatching(/^[a-f0-9]{64}$/u),
    })

    expect(
      fetchImplementation.mock.calls.map((call) => String(call[0])),
    ).toEqual([
      'https://openbudget.gov.ua/api/periods/loaded',
      'https://openbudget.gov.ua/api/localBudgets/incomesLocal?year=2026&periodType=MONTH&periodTo=7&codeBudget=2551600000&periodFrom=1&fundType=TOTAL',
      'https://openbudget.gov.ua/api/localBudgets/functional?year=2026&periodType=MONTH&periodTo=7&codeBudget=2551600000&periodFrom=1&fundType=TOTAL',
    ])
    for (const call of fetchImplementation.mock.calls) {
      expect(call[1]).toMatchObject({
        headers: { accept: 'application/json' },
        redirect: 'error',
      })
      expect(call[1]?.signal).toBeInstanceOf(AbortSignal)
    }
  })

  it('rejects arbitrary municipality input before it can become a URL', async () => {
    const fetchImplementation = vi.fn()
    const source = createOpenBudgetHttpsOfficialSource({
      fetch: fetchImplementation,
    })

    await expect(
      source.fetchProjection('https://internal.example.test/'),
    ).rejects.toMatchObject({
      code: 'invalid-budget-id',
      retryable: false,
    })
    expect(fetchImplementation).not.toHaveBeenCalled()
  })

  it('fails closed on absent MAIN periods and malformed monetary totals', async () => {
    const missingPeriod = createOpenBudgetHttpsOfficialSource({
      fetch: vi.fn(async () =>
        jsonResponse(
          JSON.stringify([
            {
              tableName: 'INCO',
              localDate: '2026-07-31',
            },
          ]),
        ),
      ),
    })
    const malformedMoney = createOpenBudgetHttpsOfficialSource({
      fetch: vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(periodsBody))
        .mockResolvedValueOnce(
          jsonResponse(
            '{"items":[{"codeName":"Разом","data":{"correctionYear":-1,"donePeriod":2}}]}',
          ),
        )
        .mockResolvedValueOnce(jsonResponse(expenditureBody)),
    })

    await expect(
      missingPeriod.fetchProjection('2551600000'),
    ).rejects.toMatchObject({ code: 'invalid-response', retryable: false })
    await expect(
      malformedMoney.fetchProjection('2551600000'),
    ).rejects.toMatchObject({ code: 'invalid-response', retryable: false })
  })

  it('rejects non-JSON and oversized bodies without parsing provider HTML', async () => {
    const nonJson = createOpenBudgetHttpsOfficialSource({
      fetch: vi.fn(
        async () =>
          new Response('<html>blocked</html>', {
            headers: { 'content-type': 'text/html' },
          }),
      ),
    })
    const oversized = createOpenBudgetHttpsOfficialSource({
      fetch: vi.fn(async () => jsonResponse(JSON.stringify('x'.repeat(2_000)))),
      maximumResponseBytes: 1_024,
    })

    await expect(nonJson.fetchProjection('2551600000')).rejects.toMatchObject({
      code: 'invalid-response',
      retryable: false,
    })
    await expect(oversized.fetchProjection('2551600000')).rejects.toMatchObject(
      { code: 'invalid-response', retryable: false },
    )
  })

  it('classifies CDN denial and bounded retry hints without leaking bodies', async () => {
    const denied = createOpenBudgetHttpsOfficialSource({
      fetch: vi.fn(async () => new Response('edge reference', { status: 403 })),
    })
    const rateLimited = createOpenBudgetHttpsOfficialSource({
      fetch: vi.fn(
        async () =>
          new Response('try later', {
            status: 429,
            headers: { 'retry-after': '9' },
          }),
      ),
    })

    const denial = await denied
      .fetchProjection('2551600000')
      .catch((error: unknown) => error)
    expect(denial).toBeInstanceOf(OpenBudgetHttpsSourceError)
    expect(denial).toMatchObject({
      code: 'access-denied',
      retryable: false,
      retryAfterMilliseconds: null,
    })
    await expect(
      rateLimited.fetchProjection('2551600000'),
    ).rejects.toMatchObject({
      code: 'rate-limited',
      retryable: true,
      retryAfterMilliseconds: 9_000,
    })
  })

  it('aborts a request at the configured timeout', async () => {
    const source = createOpenBudgetHttpsOfficialSource({
      fetch: vi.fn(
        (_input, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'))
            })
          }),
      ),
      timeoutMilliseconds: 100,
    })

    await expect(source.fetchProjection('2551600000')).rejects.toMatchObject({
      code: 'timeout',
      retryable: true,
    })
  })
})
