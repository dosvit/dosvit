import { describe, expect, it } from 'vitest'

import {
  compareEDataSpendingDecimals,
  eDataSpendingContractListInputSchema,
  eDataSpendingDecimalSchema,
  eDataSpendingTransactionSchema,
} from './e-data-spending'

describe('E-data Spending contract', () => {
  it('accepts exact decimal strings without JavaScript-number coercion', () => {
    expect(eDataSpendingDecimalSchema.parse('9007199254740993.01')).toBe(
      '9007199254740993.01',
    )
    expect(compareEDataSpendingDecimals('10.01', '10.001')).toBeGreaterThan(0)
    expect(eDataSpendingDecimalSchema.safeParse(12.5).success).toBe(false)
    expect(eDataSpendingDecimalSchema.safeParse('01.00').success).toBe(false)
  })

  it('rejects reversed date and amount ranges', () => {
    expect(
      eDataSpendingContractListInputSchema.safeParse({
        dateFrom: '2026-02-02',
        dateTo: '2026-02-01',
      }).success,
    ).toBe(false)
    expect(
      eDataSpendingContractListInputSchema.safeParse({
        amountFrom: '100.01',
        amountTo: '100',
      }).success,
    ).toBe(false)
  })

  it('keeps bank and raw payload fields outside public transaction output', () => {
    const transaction = eDataSpendingTransactionSchema.parse({
      id: '70000000-0000-4000-8000-000000000001',
      documentNumber: 'TEST-1',
      documentDate: '2026-01-01',
      transactionDate: '2026-01-02T10:00:00.000Z',
      paymentType: null,
      sourceName: null,
      amount: { amount: '12.34', currency: 'UAH' },
      payer: { edrpou: '00000000', name: 'Вигаданий платник' },
      recipient: { edrpou: '00000001', name: 'Вигаданий отримувач' },
      paymentDetails: 'Повністю вигаданий платіж',
      additionalDetails: null,
      owners: [
        {
          kind: 'community-structure',
          id: '70000000-0000-4000-8000-000000000002',
          edrpou: '00000000',
          title: 'Вигаданий підрозділ',
          publicPath: null,
        },
      ],
      externalUrl: null,
    })

    expect(transaction).not.toHaveProperty('payerAccount')
    expect(transaction).not.toHaveProperty('recipientMfo')
    expect(transaction).not.toHaveProperty('rawPayload')
  })
})
