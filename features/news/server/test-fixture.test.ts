import { describe, expect, it } from 'vitest'

import { createNewsTestFixture } from './test-fixture'

const seededAt = new Date('2026-01-01T00:00:00.000Z')

describe('News test fixture', () => {
  it('is deterministic and covers the publication visibility matrix', () => {
    const first = createNewsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )
    const second = createNewsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )

    expect(second).toEqual(first)
    expect(
      first.categories.filter((category) => category.isActive),
    ).toHaveLength(2)
    expect(
      first.categories.filter((category) => !category.isActive),
    ).toHaveLength(1)
    expect(first.articles.map((article) => article.state)).toEqual([
      'published',
      'published',
      'published',
      'published',
      'draft',
      'archived',
      'published',
    ])
    expect(first.articles.filter((article) => article.isPinned)).toHaveLength(1)
    expect(
      first.articles.filter((article) => article.isHighlighted),
    ).toHaveLength(1)
    expect(JSON.stringify(first)).toContain('.test')
  })

  it('uses tenant-unique stable IDs', () => {
    const first = createNewsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )
    const second = createNewsTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Громада Веселка',
      seededAt,
    )

    const firstIds = new Set([
      ...first.categories.map((value) => value.id),
      ...first.tags.map((value) => value.id),
      ...first.articles.map((value) => value.id),
    ])
    const secondIds = [
      ...second.categories.map((value) => value.id),
      ...second.tags.map((value) => value.id),
      ...second.articles.map((value) => value.id),
    ]
    expect(secondIds.every((id) => !firstIds.has(id))).toBe(true)
  })

  it('rejects an unregistered municipality fixture', () => {
    expect(() =>
      createNewsTestFixture(
        '00000000-0000-4000-8000-000000009999',
        'Невідома громада',
        seededAt,
      ),
    ).toThrow(/No News test fixture/u)
  })
})
