import { describe, expect, it } from 'vitest'

import { readMeilisearchConfig } from './config'
import { MeilisearchError } from './error'

describe('Meilisearch configuration', () => {
  it('reads explicit server-only settings with bounded defaults', () => {
    expect(
      readMeilisearchConfig({
        DOSVIT_MEILISEARCH_URL: 'http://127.0.0.1:7700/',
        DOSVIT_MEILISEARCH_API_KEY: 'server-search-key',
      }),
    ).toEqual({
      baseUrl: 'http://127.0.0.1:7700',
      apiKey: 'server-search-key',
      requestTimeoutMs: 2_000,
      taskPollIntervalMs: 50,
      taskTimeoutMs: 30_000,
    })
  })

  it.each([
    {
      environment: {
        DOSVIT_MEILISEARCH_URL: 'http://key@127.0.0.1:7700',
        DOSVIT_MEILISEARCH_API_KEY: 'key',
      },
      message: /must not contain credentials/,
    },
    {
      environment: {
        DOSVIT_MEILISEARCH_URL: 'file:///tmp/search',
        DOSVIT_MEILISEARCH_API_KEY: 'key',
      },
      message: /must not contain credentials/,
    },
    {
      environment: {
        DOSVIT_MEILISEARCH_URL: 'http://127.0.0.1:7700',
        DOSVIT_MEILISEARCH_API_KEY: 'key',
        DOSVIT_MEILISEARCH_TASK_POLL_INTERVAL_MS: '5000',
        DOSVIT_MEILISEARCH_TASK_TIMEOUT_MS: '100',
      },
      message: /poll interval/,
    },
  ])('rejects unsafe or incoherent settings', ({ environment, message }) => {
    expect(() => readMeilisearchConfig(environment)).toThrow(message)
  })

  it('does not silently run without a server credential', () => {
    expect(() =>
      readMeilisearchConfig({
        DOSVIT_MEILISEARCH_URL: 'http://127.0.0.1:7700',
      }),
    ).toThrow(MeilisearchError)
  })
})
