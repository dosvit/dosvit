import type { NewsArticleCard } from '@dosvit/contracts/news'
import { describe, expect, it } from 'vitest'

import { selectLandingNewsArticles } from './landing-latest'

const card = (suffix: number, isPinned = false): NewsArticleCard => ({
  id: `10000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`,
  slug: `testova-novyna-${suffix}`,
  title: `Вигадана тестова новина ${suffix}`,
  teaser: 'Повністю вигаданий матеріал для тестів.',
  publishedAt: '2026-01-01T00:00:00.000Z',
  category: {
    id: '20000000-0000-4000-8000-000000000001',
    slug: 'testovi-novyny',
    label: 'Тестові новини',
    description: null,
    color: '#123456',
    isActive: true,
  },
  tags: [],
  cover: null,
  isPinned,
  isHighlighted: false,
  updatedAt: '2026-01-01T00:00:00.000Z',
})

const cards: NewsArticleCard[] = [
  card(1, true),
  card(2),
  card(3),
  card(4),
  card(5),
]
const pinned = cards.find((article) => article.isPinned)
if (!pinned) throw new Error('News fixture must include a pinned article.')

describe('Landing latest News projection', () => {
  it('puts the pinned article first and bounds the contribution', () => {
    const selected = selectLandingNewsArticles(
      {
        pinned,
        items: cards.filter((article) => article.id !== pinned.id),
      },
      4,
    )

    expect(selected).toHaveLength(4)
    expect(selected[0]?.id).toBe(pinned.id)
  })

  it('deduplicates a defensive repeated pinned row', () => {
    expect(
      selectLandingNewsArticles(
        { pinned, items: [pinned, ...cards] },
        20,
      ).filter((article) => article.id === pinned.id),
    ).toHaveLength(1)
  })
})
