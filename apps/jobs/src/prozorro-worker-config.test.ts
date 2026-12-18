import { describe, expect, it } from 'vitest'

import { readProzorroWorkerConfig } from './prozorro-worker-config'

describe('Prozorro worker configuration', () => {
  it('provides production-safe bounded defaults', () => {
    expect(readProzorroWorkerConfig({})).toEqual({
      apiBaseUrl: 'https://public-api.prozorro.gov.ua/api/2.5/',
      detailConcurrency: 5,
      initialLookbackHours: 48,
      maximumAttempts: 3,
      maximumPages: 100,
      maximumResponseBytes: 16 * 1024 * 1024,
      overlapMinutes: 10,
      pageSize: 500,
      timeoutMilliseconds: 15_000,
    })
  })

  it('parses explicit bounds and rejects credentialed or plaintext URLs', () => {
    expect(
      readProzorroWorkerConfig({
        DOSVIT_PROZORRO_API_BASE_URL: 'https://prozorro.example.test/api/2.5',
        DOSVIT_PROZORRO_DETAIL_CONCURRENCY: '3',
        DOSVIT_PROZORRO_MAX_PAGES: '42',
        DOSVIT_PROZORRO_PAGE_SIZE: '250',
      }),
    ).toMatchObject({
      apiBaseUrl: 'https://prozorro.example.test/api/2.5/',
      detailConcurrency: 3,
      maximumPages: 42,
      pageSize: 250,
    })
    expect(() =>
      readProzorroWorkerConfig({
        DOSVIT_PROZORRO_API_BASE_URL:
          'https://secret@prozorro.example.test/api/2.5/',
      }),
    ).toThrow(/credential-free HTTPS/u)
    expect(() =>
      readProzorroWorkerConfig({
        DOSVIT_PROZORRO_API_BASE_URL: 'http://prozorro.example.test/api/2.5/',
      }),
    ).toThrow(/credential-free HTTPS/u)
  })
})
