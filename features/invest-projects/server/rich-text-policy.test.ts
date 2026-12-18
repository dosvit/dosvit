import { describe, expect, it } from 'vitest'

import { prepareInvestmentProjectWrite } from './rich-text-policy'

const base = {
  slug: 'testovyi-proiekt',
  projectNumber: null,
  title: 'Тестовий проєкт',
  introduction: null,
  description: {
    type: 'doc' as const,
    content: [
      {
        type: 'paragraph' as const,
        content: [
          {
            type: 'text' as const,
            text: '<img src=x onerror=alert(1)>',
          },
        ],
      },
    ],
  },
  keySteps: null,
  categoryId: '81000000-0000-4000-8000-000000000001',
  fundingSourceId: null,
  budgetAmount: '0',
  profitabilityPercent: 0,
  paybackMonths: 0,
  author: null,
  creationOn: '2026-01-01' as const,
  implementationOn: null,
  completionOn: null,
  coverObjectId: null,
  tagIds: [],
  addresses: [],
  galleryItems: [],
  documents: [],
}

describe('Investment Project rich-text policy', () => {
  it('escapes text and stores no submitted HTML projection', () => {
    const prepared = prepareInvestmentProjectWrite(base)
    expect(prepared.descriptionHtml).toBe(
      '<p>&lt;img src=x onerror=alert(1)&gt;</p>',
    )
    expect(prepared.keyStepsHtml).toBeNull()
  })
})
