import { describe, expect, it } from 'vitest'

import { createStaticPagesTestFixture } from './test-fixture'

describe('Static Pages fictional fixture', () => {
  it('is deterministic and contains public and non-public examples', () => {
    const seededAt = new Date('2026-01-01T00:00:00.000Z')
    const first = createStaticPagesTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )
    const second = createStaticPagesTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )

    expect(second).toEqual(first)
    expect(first.groups).toHaveLength(2)
    expect(first.pages.map((page) => page.state)).toEqual([
      'published',
      'published',
      'published',
      'draft',
      'archived',
    ])
    expect(
      first.pages.every((page) => !page.bodyHtml.includes('<script')),
    ).toBe(true)
  })

  it('refuses an unknown municipality instead of inventing IDs', () => {
    expect(() =>
      createStaticPagesTestFixture(
        '00000000-0000-4000-8000-000000009999',
        'Невідома',
        new Date(),
      ),
    ).toThrow(/No Static Pages test fixture/u)
  })
})
