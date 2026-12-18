import { describe, expect, it } from 'vitest'

import { resolveStaticPagesLegacyRedirect } from './legacy-redirect'

describe('Static Pages legacy redirects', () => {
  it.each([
    ['/static-pages', '/useful-info'],
    ['/static-pages/', '/useful-info'],
    [
      '/static-pages/group/administratyvni-posluhy',
      '/useful-info/group/administratyvni-posluhy',
    ],
    ['/static-pages/testova-storinka', '/useful-info/testova-storinka'],
  ])('maps %s to its canonical route', (legacyPath, canonicalPath) => {
    expect(resolveStaticPagesLegacyRedirect(legacyPath)).toBe(canonicalPath)
  })

  it('does not reinterpret unknown or already-canonical paths', () => {
    expect(resolveStaticPagesLegacyRedirect('/useful-info')).toBeNull()
    expect(resolveStaticPagesLegacyRedirect('/static-pages/a/b')).toBeNull()
    expect(
      resolveStaticPagesLegacyRedirect('/static-pages/../admin'),
    ).toBeNull()
  })
})
