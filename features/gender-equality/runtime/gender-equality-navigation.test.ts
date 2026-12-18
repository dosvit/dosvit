import type { GenderEqualityPublicContent } from '@dosvit/contracts/gender-equality'
import { describe, expect, it } from 'vitest'

import { buildGenderEqualityNavigation } from './gender-equality-navigation'

const content = (
  keys: GenderEqualityPublicContent['sections'][number]['key'][],
  related: Pick<
    GenderEqualityPublicContent,
    'relatedNews' | 'relatedDocuments'
  > = { relatedNews: [], relatedDocuments: [] },
): GenderEqualityPublicContent => ({
  sections: keys.map((key) => ({
    key,
    title: key,
    bodyHtml: '<p>test</p>',
    updatedAt: '2026-01-01T00:00:00.000Z',
  })),
  ...related,
})

describe('Gender Equality navigation', () => {
  it('exposes a Charter-only sparse configuration', () => {
    const navigation = buildGenderEqualityNavigation(
      content([
        'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
      ]),
    )
    expect(navigation).toHaveLength(1)
    expect(navigation[0]?.key).toBe('community-gender-equality-policy')
    expect(navigation[0]?.children[0]?.key).toContain('european-charter')
  })

  it('does not assume all three general articles exist', () => {
    const navigation = buildGenderEqualityNavigation(
      content(['ukrainian-legislation']),
    )
    expect(navigation.map(({ key }) => key)).toEqual(['general'])
  })

  it('creates synthetic related-content navigation only when data exists', () => {
    const value = content([], {
      relatedDocuments: [
        {
          id: 'aaaaaaaa-0000-4000-8000-000000000001',
          number: null,
          title: 'Тестовий документ',
          publicationDate: '2026-01-01',
          publicPath: '/documents/aaaaaaaa-0000-4000-8000-000000000001',
        },
      ],
      relatedNews: [
        {
          id: 'aaaaaaaa-0000-4000-8000-000000000002',
          title: 'Тестова новина',
          teaser: 'Вигаданий опис',
          publishedAt: '2026-01-01T00:00:00.000Z',
          publicPath: '/news/test',
        },
      ],
    })
    expect(buildGenderEqualityNavigation(value).map(({ key }) => key)).toEqual([
      'community-gender-equality-policy',
      'news',
    ])
  })
})
