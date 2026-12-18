import { describe, expect, it } from 'vitest'

import {
  openBudgetDecimalSchema,
  openBudgetOfficialProjectionSchema,
  openBudgetPageInputSchema,
  openBudgetReplacePeriodInputSchema,
  openBudgetSettingsSchema,
} from './open-budget'

describe('Open Budget contract schemas', () => {
  it('keeps money exact as canonical decimal strings', () => {
    expect(openBudgetDecimalSchema.parse('9007199254740993.125')).toBe(
      '9007199254740993.125',
    )
    expect(openBudgetDecimalSchema.safeParse('1e6').success).toBe(false)
    expect(openBudgetDecimalSchema.safeParse('-1').success).toBe(false)
    expect(openBudgetDecimalSchema.safeParse('01.20').success).toBe(false)
  })

  it('rejects reversed quarter ranges', () => {
    expect(
      openBudgetPageInputSchema.safeParse({
        from: { year: 2026, quarter: 1 },
        to: { year: 2025, quarter: 4 },
      }).success,
    ).toBe(false)
  })

  it('requires an opaque budget ID in official mode', () => {
    expect(
      openBudgetSettingsSchema.safeParse({
        mode: 'official',
        officialBudgetId: null,
        titleText: null,
        relatedDocumentsTagId: null,
        responsibleUnitId: null,
        showParticipationBudget: false,
        revision: 0,
      }).success,
    ).toBe(false)
  })

  it('rejects duplicate dictionary IDs in a whole-period command', () => {
    const classifier = {
      id: '77000000-0000-4000-8000-000000000010',
      type: 'income' as const,
      code: null,
      name: 'Доходи',
      alias: null,
      isDefault: true,
      isTotal: true,
      isProfitable: true,
      sortOrder: 0,
      entries: [
        {
          id: '77000000-0000-4000-8000-000000000011',
          code: null,
          name: 'Стаття',
          groupCode: null,
          groupName: null,
          isTransfer: false,
          sortOrder: 0,
          plan: '1',
          fact: '1',
        },
      ],
    }
    expect(
      openBudgetReplacePeriodInputSchema.safeParse({
        period: { year: 2026, quarter: 1 },
        expectedRevision: null,
        classifiers: [classifier, classifier],
      }).success,
    ).toBe(false)
  })

  it('accepts only credential-free HTTPS official links', () => {
    const base = {
      budgetId: 'fictional',
      title: 'Вигаданий бюджет',
      periodLabel: '2026',
      currency: 'UAH',
      incomePlan: '1',
      incomeFact: '1',
      expenditurePlan: '1',
      expenditureFact: '1',
      sourceUpdatedAt: null,
      fetchedAt: '2026-01-01T00:00:00.000Z',
    }
    expect(
      openBudgetOfficialProjectionSchema.safeParse({
        ...base,
        externalUrl: 'https://openbudget.example.test/fictional',
      }).success,
    ).toBe(true)
    expect(
      openBudgetOfficialProjectionSchema.safeParse({
        ...base,
        externalUrl: 'http://openbudget.example.test/fictional',
      }).success,
    ).toBe(false)
  })
})
