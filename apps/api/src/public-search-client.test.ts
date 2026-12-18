import { MeilisearchError } from '@dosvit/search-meilisearch'
import { describe, expect, it } from 'vitest'

import { createOptionalPublicSearchClient } from './public-search-client'

describe('optional API search client', () => {
  it('keeps the API usable when search is intentionally not configured', () => {
    expect(createOptionalPublicSearchClient({})).toBeUndefined()
    expect(
      createOptionalPublicSearchClient({
        DOSVIT_MEILISEARCH_URL: ' ',
        DOSVIT_MEILISEARCH_API_KEY: '',
      }),
    ).toBeUndefined()
  })

  it('rejects partial or malformed configuration', () => {
    for (const environment of [
      { DOSVIT_MEILISEARCH_URL: 'http://127.0.0.1:7700' },
      { DOSVIT_MEILISEARCH_API_KEY: 'configured-without-url' },
      {
        DOSVIT_MEILISEARCH_URL: 'file:///tmp/meili',
        DOSVIT_MEILISEARCH_API_KEY: 'key',
      },
    ]) {
      expect(() => createOptionalPublicSearchClient(environment)).toThrow(
        MeilisearchError,
      )
    }
  })

  it('creates a server-only client from a complete configuration', () => {
    const client = createOptionalPublicSearchClient({
      DOSVIT_MEILISEARCH_URL: 'http://127.0.0.1:7700',
      DOSVIT_MEILISEARCH_API_KEY: 'local-test-key',
    })

    expect(client).toBeDefined()
    expect(client?.searchPublic).toBeTypeOf('function')
  })
})
