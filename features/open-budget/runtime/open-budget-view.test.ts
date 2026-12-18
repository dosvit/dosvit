import { describe, expect, it } from 'vitest'

import {
  formatOpenBudgetMoney,
  sumOpenBudgetClassifier,
} from './open-budget-view'

describe('Open Budget browser view policy', () => {
  it('formats large values without converting through Number', () => {
    expect(formatOpenBudgetMoney('9007199254740993.125')).toBe(
      '9\u00a0007\u00a0199\u00a0254\u00a0740\u00a0993.125\u00a0грн',
    )
  })

  it('sums plan and fact values exactly', () => {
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
          values: [
            {
              period: { year: 2026, quarter: 1 },
              plan: '9007199254740993.125',
              fact: '1',
            },
            {
              period: { year: 2026, quarter: 2 },
              plan: '0.875',
              fact: '2',
            },
          ],
        },
      ],
    }
    expect(sumOpenBudgetClassifier(classifier, 'plan')).toBe('9007199254740994')
    expect(sumOpenBudgetClassifier(classifier, 'fact')).toBe('3')
  })
})
