import { describe, expect, it } from 'vitest'

import {
  genderEqualityAdminOverviewSchema,
  genderEqualitySectionKeys,
  genderEqualitySectionTitles,
  genderEqualitySectionUpdateSchema,
} from './gender-equality'

const emptyDocument = { type: 'doc', content: [{ type: 'paragraph' }] }

describe('Gender Equality contract', () => {
  it('keeps the ten legacy section keys as a closed taxonomy', () => {
    expect(genderEqualitySectionKeys).toHaveLength(10)
    expect(Object.keys(genderEqualitySectionTitles)).toEqual([
      ...genderEqualitySectionKeys,
    ])
  })

  it('rejects unknown section keys and stale revision shapes', () => {
    expect(() =>
      genderEqualitySectionUpdateSchema.parse({
        key: 'generic-cms-page',
        body: emptyDocument,
        isPublished: true,
        expectedRevision: 1,
      }),
    ).toThrow()
    expect(() =>
      genderEqualitySectionUpdateSchema.parse({
        key: genderEqualitySectionKeys[0],
        body: emptyDocument,
        isPublished: true,
        expectedRevision: 0,
      }),
    ).toThrow()
  })

  it('requires an exact ten-section admin overview', () => {
    expect(() =>
      genderEqualityAdminOverviewSchema.parse({
        sections: [],
        settings: {
          newsTagId: null,
          documentsTagId: null,
          revision: 1,
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        newsTags: [],
        documentTags: [],
        dependencies: { newsEnabled: false, documentsEnabled: false },
      }),
    ).toThrow()
  })
})
