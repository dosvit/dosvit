import { describe, expect, it } from 'vitest'

import {
  createPublicSearchLocation,
  readPublicSearchPage,
  readPublicSearchQuery,
} from './search-route'

describe('public search route state', () => {
  it('normalizes bounded single-value query parameters', () => {
    expect(readPublicSearchQuery(['  послуги  ', 'ignored'])).toBe('послуги')
    expect(readPublicSearchQuery(undefined)).toBe('')
    expect(readPublicSearchQuery('x'.repeat(250))).toHaveLength(200)
  })

  it('accepts only positive bounded integer pages', () => {
    expect(readPublicSearchPage('3')).toBe(3)
    expect(readPublicSearchPage(['501'])).toBe(500)
    expect(readPublicSearchPage('0')).toBe(1)
    expect(readPublicSearchPage('-2')).toBe(1)
    expect(readPublicSearchPage('1.5')).toBe(1)
    expect(readPublicSearchPage('1e2')).toBe(1)
  })

  it('omits the default page from canonical navigation', () => {
    expect(createPublicSearchLocation('  адміністративні послуги  ')).toEqual({
      path: '/search',
      query: { q: 'адміністративні послуги' },
    })
    expect(createPublicSearchLocation('послуги', 4)).toEqual({
      path: '/search',
      query: { q: 'послуги', page: '4' },
    })
  })
})
