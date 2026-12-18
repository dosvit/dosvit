import { describe, expect, it } from 'vitest'

import {
  prozorroDecimalSchema,
  prozorroTenderListInputSchema,
  prozorroTenderPublicSchema,
} from './prozorro-tenders'

describe('Prozorro Tenders contract', () => {
  it('keeps money exact and rejects exponent notation', () => {
    expect(prozorroDecimalSchema.parse('10434000.50')).toBe('10434000.50')
    expect(prozorroDecimalSchema.safeParse('1.0434E+7').success).toBe(false)
    expect(prozorroDecimalSchema.safeParse('-1').success).toBe(false)
  })

  it('rejects inverted money and timestamp filters', () => {
    expect(
      prozorroTenderListInputSchema.safeParse({
        valueFrom: '100.01',
        valueTo: '100',
      }).success,
    ).toBe(false)
    expect(
      prozorroTenderListInputSchema.safeParse({
        tenderStartsFrom: '2026-03-02T00:00:00.000Z',
        tenderStartsTo: '2026-03-01T00:00:00.000Z',
      }).success,
    ).toBe(false)
  })

  it('compares timestamp ranges by instant rather than offset text', () => {
    expect(
      prozorroTenderListInputSchema.safeParse({
        publishedFrom: '2026-03-02T10:00:00.000+02:00',
        publishedTo: '2026-03-02T08:30:00.000Z',
      }).success,
    ).toBe(true)
  })

  it('preserves nullable enquiry dates from the serving beta.3 schema', () => {
    const tender = prozorroTenderPublicSchema.parse({
      id: '97000000-0000-4000-8000-000000000001',
      sourceId: 'fictional-source-id',
      tenderId: 'UA-TEST-0001',
      title: 'Повністю вигадана закупівля',
      description: null,
      procuringEntityEdrpou: '00000001',
      owners: [],
      status: 'active.tendering',
      statusGroup: 'active',
      procurementMethod: 'open',
      procurementMethodType: 'aboveThresholdUA',
      numberOfBids: null,
      publishedAt: null,
      sourceModifiedAt: '2026-01-01T00:00:00.000Z',
      enquiryPeriod: { startAt: null, endAt: null },
      tenderPeriod: { startAt: null, endAt: null },
      value: null,
      externalUrl: 'https://prozorro.example.test/tenders/UA-TEST-0001',
    })

    expect(tender.enquiryPeriod).toEqual({ startAt: null, endAt: null })
  })

  it('does not expose unsafe upstream links', () => {
    const base = {
      id: '97000000-0000-4000-8000-000000000001',
      sourceId: 'fictional-source-id',
      tenderId: 'UA-TEST-0001',
      title: 'Повністю вигадана закупівля',
      description: null,
      procuringEntityEdrpou: '00000001',
      owners: [],
      status: 'active.tendering',
      statusGroup: 'active',
      procurementMethod: 'open',
      procurementMethodType: 'aboveThresholdUA',
      numberOfBids: null,
      publishedAt: null,
      sourceModifiedAt: '2026-01-01T00:00:00.000Z',
      enquiryPeriod: { startAt: null, endAt: null },
      tenderPeriod: { startAt: null, endAt: null },
      value: null,
    }
    expect(
      prozorroTenderPublicSchema.safeParse({
        ...base,
        externalUrl: 'javascript:alert(1)',
      }).success,
    ).toBe(false)
    expect(
      prozorroTenderPublicSchema.safeParse({
        ...base,
        externalUrl: 'https://user:secret@prozorro.example.test/tender',
      }).success,
    ).toBe(false)
  })
})
