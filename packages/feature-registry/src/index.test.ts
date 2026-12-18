import { describe, expect, it } from 'vitest'

import { createFeatureRegistry } from './index'

type TestFeature = {
  readonly key: string
  readonly path: string
}

const createTestRegistry = (
  entries: readonly TestFeature[],
  reservedPaths: readonly string[] = ['/'],
) =>
  createFeatureRegistry(entries, {
    pathFor: (entry) => entry.path,
    reservedPaths,
    surface: 'test host',
  })

describe('feature registry', () => {
  it('preserves a valid static contribution order', () => {
    const registry = createTestRegistry([
      { key: 'news', path: '/news' },
      { key: 'static-pages', path: '/useful-info' },
    ])

    expect([...registry.keys()]).toEqual(['news', 'static-pages'])
  })

  it('rejects duplicate keys instead of silently replacing one feature', () => {
    expect(() =>
      createTestRegistry([
        { key: 'news', path: '/news' },
        { key: 'news', path: '/announcements' },
      ]),
    ).toThrow('feature key news is compiled more than once')
  })

  it.each([
    [
      [
        { key: 'news', path: '/news' },
        { key: 'calendar', path: '/news/calendar' },
      ],
      'conflicts with news route /news',
    ],
    [
      [{ key: 'auth-feature', path: '/auth/content' }],
      'conflicts with reserved route /auth',
    ],
  ] as const)(
    'rejects overlapping feature and host route trees',
    (entries, message) => {
      expect(() => createTestRegistry(entries, ['/', '/auth'])).toThrow(message)
    },
  )

  it.each(['/News', '/news/', '/news/:slug', '//news', '/news?draft=true'])(
    'rejects a non-canonical route root: %s',
    (path) => {
      expect(() => createTestRegistry([{ key: 'news', path }])).toThrow(
        'canonical static route root',
      )
    },
  )
})
