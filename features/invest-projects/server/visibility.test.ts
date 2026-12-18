import { describe, expect, it } from 'vitest'

import { isInvestmentProjectPublic } from './visibility'

describe('Investment Project public visibility', () => {
  it('requires publication and active dictionaries while allowing null funding', () => {
    expect(
      isInvestmentProjectPublic({
        lifecycle: 'published',
        category: { isActive: true },
        fundingSource: null,
      }),
    ).toBe(true)
    expect(
      isInvestmentProjectPublic({
        lifecycle: 'draft',
        category: { isActive: true },
        fundingSource: null,
      }),
    ).toBe(false)
    expect(
      isInvestmentProjectPublic({
        lifecycle: 'published',
        category: { isActive: false },
        fundingSource: null,
      }),
    ).toBe(false)
    expect(
      isInvestmentProjectPublic({
        lifecycle: 'published',
        category: { isActive: true },
        fundingSource: { isActive: false },
      }),
    ).toBe(false)
  })
})
