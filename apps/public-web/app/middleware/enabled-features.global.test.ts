import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  navigateTo: vi.fn(),
  abortNavigation: vi.fn(),
  createError: vi.fn(),
  legacyRedirect: vi.fn(),
  bootstrap: {
    data: {
      value: {
        status: 'ready',
        bootstrap: {
          navigation: {
            enabledFeatures: [{ key: 'appeals' }, { key: 'petitions' }],
          },
        },
      },
    },
  },
}))

vi.mock('nuxt/app', () => ({
  abortNavigation: mocks.abortNavigation,
  createError: mocks.createError,
  defineNuxtRouteMiddleware: (middleware: unknown) => middleware,
  navigateTo: mocks.navigateTo,
}))

vi.mock('../platform/platform-client', () => ({
  usePlatformClient: () => ({ legacyRedirect: mocks.legacyRedirect }),
}))

vi.mock('../platform/use-platform-bootstrap', () => ({
  usePlatformBootstrap: async () => mocks.bootstrap,
}))

import enabledFeaturesMiddleware from './enabled-features.global'

type MiddlewareDestination = Parameters<typeof enabledFeaturesMiddleware>[0]

describe('public enabled-feature middleware legacy redirects', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    {
      featureKey: 'appeals',
      fromPath: '/appeals/list/legacy-appeal',
      toPath: '/appeals/list/5fc53858-2d8a-5e77-aa70-76da767b6a41',
      query: { source: 'legacy', view: 'map' },
      hash: '#response',
    },
    {
      featureKey: 'petitions',
      fromPath: '/petitions/show/legacy-petition',
      toPath: '/petitions/show/f40298e1-bfd4-5a3a-87ca-162d3ccb21ed',
      query: { source: 'legacy', filter: ['signed', 'mine'] },
      hash: '#signatures',
    },
  ])(
    'issues a permanent $featureKey redirect without dropping query or fragment',
    async ({ featureKey, fromPath, toPath, query, hash }) => {
      mocks.legacyRedirect.mockResolvedValue({
        redirect: { featureKey, fromPath, toPath },
      })

      await enabledFeaturesMiddleware(
        { path: fromPath, query, hash } as unknown as MiddlewareDestination,
        {} as MiddlewareDestination,
      )

      expect(mocks.navigateTo).toHaveBeenCalledOnce()
      expect(mocks.navigateTo).toHaveBeenCalledWith(
        { path: toPath, query, hash },
        { redirectCode: 301, replace: true },
      )
    },
  )
})
