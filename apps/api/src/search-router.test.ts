import type { SearchProjectionDocument } from '@dosvit/search-meilisearch'
import { call } from '@orpc/server'
import { describe, expect, it, vi } from 'vitest'

import { type PublicSearchServerContext, searchRouter } from './search-router'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const recordId = '31000000-0000-4000-8000-000000000001'
const now = new Date('2026-07-31T12:00:00.000Z')

const projection: SearchProjectionDocument = {
  id: `${municipalityId}_${recordId}`,
  municipalityId,
  featureKey: 'static-pages',
  recordId,
  locale: 'uk-UA',
  visibility: 'public',
  publicationState: 'published',
  publishedAtUnix: 1_775_000_000,
  publicFromUnix: 1_775_000_000,
  publicUntilUnix: null,
  updatedAtUnix: 1_775_000_100,
  sourceVersion: 1_775_000_100_000,
  path: '/pages/administrative-services',
  title: 'Адміністративні послуги',
  summary: 'Послуги громади',
  text: 'Як отримати адміністративну послугу.',
  keywords: ['ЦНАП'],
}

const createContext = (
  searchPublicFederated: NonNullable<
    PublicSearchServerContext['publicSearchClient']
  >['searchPublicFederated'],
  enabledFeatureKeys: readonly string[] = [
    'static-pages',
    'news',
    'calendar',
    'documents',
    'services',
    'broadcasts',
    'appeals',
    'petitions',
    'jobs',
    'invest-projects',
    'survey',
    'enterprises-registry',
    'public-discussions',
  ],
): PublicSearchServerContext => ({
  municipality: {
    id: municipalityId,
    locale: 'uk-UA',
    enabledFeatureKeys,
  },
  now,
  publicSearchClient: { searchPublicFederated },
})

describe('public search router', () => {
  it('derives tenant, enabled features, locale, time, and page on the server', async () => {
    const searchPublicFederated = vi.fn(async () => ({
      status: 'ok' as const,
      value: {
        hits: [projection],
        totalHits: 1,
        totalPages: 1,
        processingTimeMs: 2,
        query: 'адміністративні послуги',
        page: 3,
        pageSize: 10,
      },
    }))

    await expect(
      call(
        searchRouter.public,
        {
          query: 'адміністративні послуги',
          page: 3,
          pageSize: 10,
        },
        { context: createContext(searchPublicFederated) },
      ),
    ).resolves.toEqual({
      status: 'ok',
      query: 'адміністративні послуги',
      items: [
        {
          id: recordId,
          featureKey: 'static-pages',
          title: 'Адміністративні послуги',
          summary: 'Послуги громади',
          path: '/pages/administrative-services',
        },
      ],
      page: 3,
      pageSize: 10,
      total: 1,
    })
    expect(searchPublicFederated).toHaveBeenCalledWith({
      municipalityId,
      featureKeys: [
        'static-pages',
        'news',
        'calendar',
        'documents',
        'services',
        'broadcasts',
        'appeals',
        'petitions',
        'jobs',
        'invest-projects',
        'survey',
        'enterprises-registry',
        'public-discussions',
      ],
      indexVersion: 1,
      locale: 'uk-UA',
      query: 'адміністративні послуги',
      page: 3,
      pageSize: 10,
      nowUnix: Math.floor(now.getTime() / 1_000),
    })
  })

  it('does not query an index for a disabled feature', async () => {
    const searchPublicFederated = vi.fn()
    await expect(
      call(
        searchRouter.public,
        { query: 'послуги', page: 1, pageSize: 10 },
        { context: createContext(searchPublicFederated, []) },
      ),
    ).resolves.toEqual({
      status: 'ok',
      query: 'послуги',
      items: [],
      page: 1,
      pageSize: 10,
      total: 0,
    })
    expect(searchPublicFederated).not.toHaveBeenCalled()
  })

  it('returns a data-free unavailable state for a known search outage', async () => {
    await expect(
      call(
        searchRouter.public,
        { query: 'послуги', page: 1, pageSize: 10 },
        {
          context: createContext(
            vi.fn(async () => ({
              status: 'unavailable' as const,
              reason: 'network' as const,
            })),
          ),
        },
      ),
    ).resolves.toEqual({ status: 'unavailable' })
  })

  it('does not hide unknown programming failures', async () => {
    await expect(
      call(
        searchRouter.public,
        { query: 'послуги', page: 1, pageSize: 10 },
        {
          context: createContext(
            vi.fn(async () => {
              throw new TypeError('broken projection adapter')
            }),
          ),
        },
      ),
    ).rejects.toThrow('broken projection adapter')
  })
})
