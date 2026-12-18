import { describe, expect, it, vi } from 'vitest'

import { createEDataSpendingHttpsUpstream } from './https-upstream'
import { EDataSpendingUpstreamError } from './upstream'

const jsonResponse = (value: unknown, init?: ResponseInit): Response =>
  new Response(JSON.stringify(value), {
    headers: { 'content-type': 'application/json' },
    ...init,
  })

const fetchStub = (response: Response) =>
  vi.fn(
    async (
      _input: string | URL | Request,
      _init?: RequestInit,
    ): Promise<Response> => response,
  )

const transaction = () => ({
  id: 101,
  doc_number: ' ТЕСТ-1 ',
  doc_date: '2026-07-01',
  trans_date: '2026-07-02',
  payment_type: ' treasury ',
  source_name: ' Вигадане джерело ',
  amount: 125.5,
  amount_cop: 12_550,
  currency: 'uah',
  payer_edrpou: '00000000',
  payer_name: ' Вигаданий платник ',
  payer_account: 'must-not-cross-the-adapter',
  recipt_edrpou: '00000001',
  recipt_name: ' Вигаданий отримувач ',
  recipt_account: 'must-not-cross-the-adapter',
  payment_details: ' Вигадане призначення ',
  doc_add_attr: null,
})

const contract = () => ({
  id: 202,
  edrpou: '00000000',
  documentNumber: ' ДОГ-1 ',
  documentDate: '2026-06-30',
  signDate: '2026-07-01',
  amount: 12_345.67,
  currency: 'UAH',
  contractors: [
    {
      contractorType: 1,
      name: ' Прихований вигаданий контрагент ',
      identifier: 'must-be-hidden',
      firstName: 'must-not-cross-the-adapter',
      address: { street: 'must-not-cross-the-adapter' },
    },
    {
      contractorType: 2,
      name: ' Вигадане товариство ',
      identifier: '00000002',
    },
  ],
  subject: ' Вигаданий предмет договору ',
  reason: null,
})

describe('Spending production HTTPS adapter', () => {
  it('requests one bounded transaction window and maps only selected public fields', async () => {
    const fetchImplementation = fetchStub(jsonResponse([transaction()]))
    const upstream = createEDataSpendingHttpsUpstream({
      fetch: fetchImplementation,
    })

    const page = await upstream.fetchTransactions({
      payerEdrpou: '00000000',
      dateFrom: '2026-07-01',
      dateTo: '2026-07-02',
      continuationToken: null,
    })

    const calledUrl = String(fetchImplementation.mock.calls[0]?.[0])
    expect(calledUrl).toBe(
      'https://api.spending.gov.ua/api/v2/api/transactions/?payers_edrpous=00000000&startdate=2026-07-01&enddate=2026-07-02',
    )
    expect(page).toEqual({
      items: [
        {
          sourceId: '101',
          documentNumber: 'ТЕСТ-1',
          documentDate: '2026-07-01',
          transactionDate: '2026-07-02T00:00:00.000Z',
          paymentType: 'treasury',
          sourceName: 'Вигадане джерело',
          amount: '125.5',
          amountMinorUnits: '12550',
          currency: 'UAH',
          payerEdrpou: '00000000',
          payerName: 'Вигаданий платник',
          recipientEdrpou: '00000001',
          recipientName: 'Вигаданий отримувач',
          paymentDetails: 'Вигадане призначення',
          additionalDetails: null,
          externalUrl: null,
        },
      ],
      nextToken: null,
      complete: true,
    })
    expect(JSON.stringify(page)).not.toContain('account')
    expect(upstream.capabilities).toMatchObject({
      adapterContractVersion: 'spending-public-api-v2-2026-08-01',
      evidence: { kind: 'verified', verifiedAt: '2026-08-01' },
      transactions: { pagination: 'none', maximumWindowDays: 31 },
      contracts: { pagination: 'none' },
    })
  })

  it('maps a complete contracts envelope without personal-name or address components', async () => {
    const fetchImplementation = fetchStub(
      jsonResponse({
        size: 1,
        count: 1,
        moreThenCount: false,
        documents: [contract()],
      }),
    )
    const upstream = createEDataSpendingHttpsUpstream({
      fetch: fetchImplementation,
    })

    const page = await upstream.fetchContracts({
      disposerEdrpou: '00000000',
      continuationToken: null,
    })

    expect(String(fetchImplementation.mock.calls[0]?.[0])).toBe(
      'https://api.spending.gov.ua/api/v2/disposers/contracts?disposerId=00000000',
    )
    expect(page).toEqual({
      items: [
        {
          sourceId: '202',
          disposerEdrpou: '00000000',
          documentNumber: 'ДОГ-1',
          documentDate: '2026-06-30',
          signedDate: '2026-07-01',
          subject: 'Вигаданий предмет договору',
          reason: null,
          amount: '12345.67',
          currency: 'UAH',
          contractors: [
            {
              displayName: 'Прихований вигаданий контрагент',
              publishedIdentifier: null,
              sourceType: '1',
            },
            {
              displayName: 'Вигадане товариство',
              publishedIdentifier: '00000002',
              sourceType: '2',
            },
          ],
          externalUrl:
            'https://spending.gov.ua/new/uk/disposers/00000000/agreements',
        },
      ],
      nextToken: null,
      complete: true,
    })
    expect(JSON.stringify(page)).not.toContain('firstName')
    expect(JSON.stringify(page)).not.toContain('address')
    expect(JSON.stringify(page)).not.toContain('must-be-hidden')
  })

  it('marks provider-truncated envelopes and record-limit boundaries incomplete', async () => {
    const contracts = createEDataSpendingHttpsUpstream({
      fetch: fetchStub(
        jsonResponse({
          size: 1,
          count: 1,
          moreThenCount: true,
          documents: [contract()],
        }),
      ),
    })
    const transactions = createEDataSpendingHttpsUpstream({
      fetch: fetchStub(jsonResponse([transaction()])),
      maximumRecords: 1,
    })

    await expect(
      contracts.fetchContracts({
        disposerEdrpou: '00000000',
        continuationToken: null,
      }),
    ).resolves.toMatchObject({ complete: false })
    await expect(
      transactions.fetchTransactions({
        payerEdrpou: '00000000',
        dateFrom: '2026-07-01',
        dateTo: '2026-07-01',
        continuationToken: null,
      }),
    ).resolves.toMatchObject({ complete: false })
  })

  it('rejects unsupported cursors and oversized windows before network access', async () => {
    const fetchImplementation = fetchStub(jsonResponse([]))
    const upstream = createEDataSpendingHttpsUpstream({
      fetch: fetchImplementation,
    })

    await expect(
      upstream.fetchTransactions({
        payerEdrpou: '00000000',
        dateFrom: '2026-01-01',
        dateTo: '2026-02-15',
        continuationToken: null,
      }),
    ).rejects.toMatchObject({ code: 'invalid-request', retryable: false })
    await expect(
      upstream.fetchContracts({
        disposerEdrpou: '00000000',
        continuationToken: 'page-2',
      }),
    ).rejects.toMatchObject({ code: 'invalid-request', retryable: false })
    expect(fetchImplementation).not.toHaveBeenCalled()
  })

  it('classifies retryable HTTP failures without reading provider bodies', async () => {
    const upstream = createEDataSpendingHttpsUpstream({
      fetch: fetchStub(
        new Response('provider details must stay unread', {
          status: 429,
          headers: { 'retry-after': '7' },
        }),
      ),
    })

    const failure = await upstream
      .fetchContracts({
        disposerEdrpou: '00000000',
        continuationToken: null,
      })
      .catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(EDataSpendingUpstreamError)
    expect(failure).toMatchObject({
      code: 'rate-limited',
      retryable: true,
      retryAfterMilliseconds: 7_000,
    })
  })

  it('fails closed on malformed or oversized response bodies', async () => {
    const malformed = createEDataSpendingHttpsUpstream({
      fetch: fetchStub(jsonResponse([{ id: 'missing-required-fields' }])),
    })
    const oversized = createEDataSpendingHttpsUpstream({
      fetch: fetchStub(
        new Response(JSON.stringify({ filler: 'x'.repeat(2_000) })),
      ),
      maximumResponseBytes: 1_024,
    })

    await expect(
      malformed.fetchTransactions({
        payerEdrpou: '00000000',
        dateFrom: '2026-07-01',
        dateTo: '2026-07-01',
        continuationToken: null,
      }),
    ).rejects.toMatchObject({ code: 'invalid-response', retryable: false })
    await expect(
      oversized.fetchContracts({
        disposerEdrpou: '00000000',
        continuationToken: null,
      }),
    ).rejects.toMatchObject({ code: 'invalid-response', retryable: false })
  })
})
