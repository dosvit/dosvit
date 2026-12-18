import { describe, expect, it } from 'vitest'

import {
  assertSearchProjectionDocument,
  SEARCH_PROJECTION_TEXT_MAX_LENGTH,
  type SearchProjectionDocument,
  truncateSearchProjectionText,
} from './document'
import {
  createFeatureIndexUid,
  createProjectionDocumentId,
  createRebuildIndexUid,
} from './identifiers'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const recordId = '20000000-0000-4000-8000-000000000001'

const document: SearchProjectionDocument = {
  id: createProjectionDocumentId(municipalityId, recordId),
  municipalityId,
  featureKey: 'static-pages',
  recordId,
  locale: 'uk-UA',
  visibility: 'public',
  publicationState: 'published',
  publishedAtUnix: 1_785_000_000,
  publicFromUnix: null,
  publicUntilUnix: null,
  updatedAtUnix: 1_785_000_100,
  sourceVersion: 7,
  path: '/useful-info/testova-dovidka',
  title: 'Тестова довідка',
  summary: 'Короткий опис для пошуку.',
  text: 'Повний текст сторінки.',
  keywords: ['довідка', 'тест'],
}

describe('search projection identity', () => {
  it('derives stable index, rebuild, and municipality-scoped document IDs', () => {
    expect(createFeatureIndexUid('static-pages')).toBe('dosvit_static_pages_v1')
    expect(createRebuildIndexUid('static-pages', 2, '20260731_a1')).toBe(
      'dosvit_static_pages_v2__rebuild_20260731_a1',
    )
    expect(createProjectionDocumentId(municipalityId, recordId)).toBe(
      `${municipalityId}_${recordId}`,
    )
  })

  it.each([
    () => createFeatureIndexUid('static pages'),
    () => createFeatureIndexUid('static-pages', 0),
    () => createRebuildIndexUid('static-pages', 1, '../unsafe'),
    () => createProjectionDocumentId('not-a-uuid', recordId),
  ])(
    'rejects identifiers that could escape a trusted index or filter',
    (run) => {
      expect(run).toThrow()
    },
  )
})

describe('search projection documents', () => {
  it('accepts an explicit publication projection', () => {
    expect(() =>
      assertSearchProjectionDocument(document, 'static-pages'),
    ).not.toThrow()
  })

  it.each([
    {
      name: 'derived identity',
      patch: { id: recordId },
    },
    {
      name: 'feature/index mismatch',
      patch: { featureKey: 'news' },
    },
    {
      name: 'external result URL',
      patch: { path: 'https://example.test/page' },
    },
    {
      name: 'encoded traversal',
      patch: { path: '/useful-info/%2e%2e/admin' },
    },
    {
      name: 'inverted public window',
      patch: { publicFromUnix: 200, publicUntilUnix: 100 },
    },
  ])('rejects $name', ({ patch }) => {
    expect(() =>
      assertSearchProjectionDocument(
        { ...document, ...patch } as SearchProjectionDocument,
        'static-pages',
      ),
    ).toThrow()
  })

  it('keeps projection text at the limit and truncates longer text', () => {
    const atLimit = 'a'.repeat(SEARCH_PROJECTION_TEXT_MAX_LENGTH)
    const overLimit = `${atLimit}b`

    expect(truncateSearchProjectionText(atLimit)).toBe(atLimit)
    expect(truncateSearchProjectionText(overLimit)).toBe(atLimit)
    expect(() =>
      assertSearchProjectionDocument({ ...document, text: overLimit }),
    ).toThrow()
    expect(() =>
      assertSearchProjectionDocument({
        ...document,
        text: truncateSearchProjectionText(overLimit),
      }),
    ).not.toThrow()
  })

  it('never leaves half of a surrogate pair at the truncation boundary', () => {
    const prefix = 'a'.repeat(SEARCH_PROJECTION_TEXT_MAX_LENGTH - 1)
    const truncated = truncateSearchProjectionText(`${prefix}😀tail`)

    expect(truncated).toBe(prefix)
    expect(truncated.length).toBe(SEARCH_PROJECTION_TEXT_MAX_LENGTH - 1)
    expect(Array.from(truncated).join('')).toBe(truncated)
    expect(truncated).not.toMatch(/[\uD800-\uDFFF]/u)
  })
})
