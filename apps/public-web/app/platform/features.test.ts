import type { PlatformBootstrap } from '@dosvit/contracts/platform'
import { describe, expect, it } from 'vitest'

import {
  isPublicHostOwnedPath,
  publicFeatureNuxtModules,
  publicFeatureRegistry,
  resolvePublicFeatures,
  resolvePublicLegacyRedirect,
} from './features'

const navigation = {
  menuEnabled: true,
  defaultFeatureKey: 'municipality-profile',
  enabledFeatures: [
    {
      key: 'future-uncompiled-feature',
      navigationEnabled: true,
      navigationOrder: 5,
      adminNavigationEnabled: false,
      extendedNavigationEnabled: false,
      extendedNavigationOrder: null,
    },
    {
      key: 'municipality-profile',
      navigationEnabled: true,
      navigationOrder: 10,
      adminNavigationEnabled: true,
      extendedNavigationEnabled: true,
      extendedNavigationOrder: 20,
    },
  ],
} satisfies PlatformBootstrap['navigation']

describe('public feature registry', () => {
  it('exposes only features compiled into this host', () => {
    const resolved = resolvePublicFeatures(navigation)

    expect(resolved.enabled.map((feature) => feature.key)).toEqual([
      'municipality-profile',
    ])
    expect(resolved.navigation.map((feature) => feature.key)).toEqual([
      'municipality-profile',
    ])
    expect(resolved.extendedNavigation.map((feature) => feature.key)).toEqual([
      'municipality-profile',
    ])
    expect(resolved.unknownKeys).toEqual(['future-uncompiled-feature'])
    expect(resolved.defaultPath).toBe('/about')
  })

  it('does not synthesize a route for an unknown feature key', () => {
    expect(publicFeatureRegistry.has('future-uncompiled-feature')).toBe(false)
  })

  it('keeps host-owned and shared routes out of legacy alias lookup', () => {
    expect(['/', '/search', '/profile'].map(isPublicHostOwnedPath)).toEqual([
      true,
      true,
      true,
    ])
    expect(isPublicHostOwnedPath('/not-found')).toBe(false)
    expect(isPublicHostOwnedPath('/profile/other')).toBe(false)
  })

  it('compiles the Broadcasts feature into the host', () => {
    expect(publicFeatureRegistry.get('broadcasts')).toMatchObject({
      publicPath: '/broadcasts',
    })
    expect(publicFeatureNuxtModules).toContain('@dosvit/broadcasts/nuxt/public')
  })

  it('compiles the Calendar feature into the host', () => {
    expect(publicFeatureRegistry.get('calendar')).toMatchObject({
      publicPath: '/calendar',
    })
    expect(publicFeatureNuxtModules).toContain('@dosvit/calendar/nuxt/public')
  })

  it('compiles the Budget Simulator feature into the host', () => {
    expect(publicFeatureRegistry.get('budget-simulator')).toMatchObject({
      publicPath: '/budget-simulator',
    })
    expect(publicFeatureNuxtModules).toContain(
      '@dosvit/budget-simulator/nuxt/public',
    )
  })

  it('compiles the Participation Budget feature into the host', () => {
    expect(publicFeatureRegistry.get('participation-budget')).toMatchObject({
      publicPath: '/participation-budget',
    })
    expect(publicFeatureNuxtModules).toContain(
      '@dosvit/participation-budget/nuxt/public',
    )
  })

  it('compiles the Community Structure feature into the host', () => {
    expect(publicFeatureRegistry.get('community-structure')).toMatchObject({
      publicPath: '/cc-structure',
    })
    expect(publicFeatureNuxtModules).toContain(
      '@dosvit/community-structure/nuxt/public',
    )
  })

  it('compiles the Enterprises Registry feature into the host', () => {
    expect(publicFeatureRegistry.get('enterprises-registry')).toMatchObject({
      publicPath: '/enterprises-registry',
    })
    expect(publicFeatureNuxtModules).toContain(
      '@dosvit/enterprises-registry/nuxt/public',
    )
  })

  it('compiles the Documents feature into the host', () => {
    expect(publicFeatureRegistry.get('documents')).toMatchObject({
      publicPath: '/documents',
    })
    expect(publicFeatureNuxtModules).toContain('@dosvit/documents/nuxt/public')
  })

  it('compiles the Economic Profile feature into the host', () => {
    expect(publicFeatureRegistry.get('economic-profile')).toMatchObject({
      publicPath: '/economic-profile',
    })
    expect(publicFeatureNuxtModules).toContain(
      '@dosvit/economic-profile/nuxt/public',
    )
  })

  it('compiles the Links feature into the host', () => {
    expect(publicFeatureRegistry.get('links')).toMatchObject({
      publicPath: '/links',
    })
    expect(publicFeatureNuxtModules).toContain('@dosvit/links/nuxt/public')
  })

  it('compiles the News feature into the host', () => {
    expect(publicFeatureRegistry.get('news')).toMatchObject({
      publicPath: '/news',
    })
    expect(publicFeatureNuxtModules).toContain('@dosvit/news/nuxt/public')
  })

  it('compiles the Services feature into the host', () => {
    expect(publicFeatureRegistry.get('services')).toMatchObject({
      publicPath: '/services',
    })
    expect(publicFeatureNuxtModules).toContain('@dosvit/services/nuxt/public')
  })

  it('compiles the Investment Projects feature into the host', () => {
    expect(publicFeatureRegistry.get('invest-projects')).toMatchObject({
      publicPath: '/invest-projects',
    })
    expect(publicFeatureNuxtModules).toContain(
      '@dosvit/invest-projects/nuxt/public',
    )
  })

  it('compiles the Public Discussions feature into the host', () => {
    expect(publicFeatureRegistry.get('public-discussions')).toMatchObject({
      publicPath: '/public-discussions',
    })
    expect(publicFeatureNuxtModules).toContain(
      '@dosvit/public-discussions/nuxt/public',
    )
  })

  it('compiles the Survey feature into the host', () => {
    expect(publicFeatureRegistry.get('survey')).toMatchObject({
      publicPath: '/survey',
    })
    expect(publicFeatureNuxtModules).toContain('@dosvit/survey/nuxt/public')
  })

  it('compiles the Appeals feature into the host', () => {
    expect(publicFeatureRegistry.get('appeals')).toMatchObject({
      publicPath: '/appeals',
    })
    expect(publicFeatureNuxtModules).toContain('@dosvit/appeals/nuxt/public')
  })

  it('compiles the Petitions feature into the host', () => {
    expect(publicFeatureRegistry.get('petitions')).toMatchObject({
      publicPath: '/petitions',
    })
    expect(publicFeatureNuxtModules).toContain('@dosvit/petitions/nuxt/public')
  })

  it('compiles the Jobs feature into the host', () => {
    expect(publicFeatureRegistry.get('jobs')).toMatchObject({
      publicPath: '/jobs',
    })
    expect(publicFeatureNuxtModules).toContain(
      '@dosvit/jobs-feature/nuxt/public',
    )
  })

  it('compiles the Prozorro Tenders feature into the host', () => {
    expect(publicFeatureRegistry.get('prozorro-tenders')).toMatchObject({
      publicPath: '/prozorro-tenders',
    })
    expect(publicFeatureNuxtModules).toContain(
      '@dosvit/prozorro-tenders/nuxt/public',
    )
  })

  it('compiles E-data Spending into the host', () => {
    expect(publicFeatureRegistry.get('e-data-spending')).toMatchObject({
      publicPath: '/e-data-spending',
    })
    expect(publicFeatureNuxtModules).toContain(
      '@dosvit/e-data-spending/nuxt/public',
    )
  })

  it('compiles the Open Budget feature into the host', () => {
    expect(publicFeatureRegistry.get('open-budget')).toMatchObject({
      publicPath: '/open-budget',
    })
    expect(publicFeatureNuxtModules).toContain(
      '@dosvit/open-budget/nuxt/public',
    )
  })

  it('compiles the Gender Equality feature into the host', () => {
    expect(publicFeatureRegistry.get('gender-equality')).toMatchObject({
      publicPath: '/gender-equality',
    })
    expect(publicFeatureNuxtModules).toContain(
      '@dosvit/gender-equality/nuxt/public',
    )
  })

  it('honors a municipality with its menu disabled', () => {
    const resolved = resolvePublicFeatures({
      ...navigation,
      menuEnabled: false,
    })

    expect(resolved.enabled).toHaveLength(1)
    expect(resolved.navigation).toEqual([])
    expect(resolved.extendedNavigation.map((feature) => feature.key)).toEqual([
      'municipality-profile',
    ])
  })

  it('keeps extended navigation independent and honors its own order', () => {
    const resolved = resolvePublicFeatures({
      ...navigation,
      enabledFeatures: [
        {
          key: 'news',
          navigationEnabled: false,
          navigationOrder: 5,
          adminNavigationEnabled: true,
          extendedNavigationEnabled: true,
          extendedNavigationOrder: 30,
        },
        {
          key: 'static-pages',
          navigationEnabled: true,
          navigationOrder: 20,
          adminNavigationEnabled: false,
          extendedNavigationEnabled: true,
          extendedNavigationOrder: 10,
        },
        {
          key: 'municipality-profile',
          navigationEnabled: true,
          navigationOrder: 10,
          adminNavigationEnabled: true,
          extendedNavigationEnabled: false,
          extendedNavigationOrder: null,
        },
      ],
    })

    expect(resolved.navigation.map((feature) => feature.key)).toEqual([
      'municipality-profile',
      'static-pages',
    ])
    expect(resolved.extendedNavigation.map((feature) => feature.key)).toEqual([
      'static-pages',
      'news',
    ])
  })

  it('resolves only exact aliases for enabled compiled features', () => {
    const routes = [
      {
        fromPath: '/old-about',
        featureKey: 'municipality-profile',
        toPath: '/about',
      },
      {
        fromPath: '/old-official',
        featureKey: 'municipality-profile',
        toPath: '/about/holova-vyhadanoi-hromady',
      },
      {
        fromPath: '/old-future',
        featureKey: 'future-uncompiled-feature',
        toPath: '/future',
      },
      { fromPath: '/old-news', featureKey: 'news', toPath: '/news' },
      {
        fromPath: '/about/legacy-identifier',
        featureKey: 'municipality-profile',
        toPath: '/about/holova-vyhadanoi-hromady',
      },
    ]

    expect(
      resolvePublicLegacyRedirect('/old-about', routes[0] ?? null, navigation),
    ).toBe('/about')
    expect(
      resolvePublicLegacyRedirect('/old-about/child', null, navigation),
    ).toBeNull()
    expect(
      resolvePublicLegacyRedirect(
        '/old-official',
        routes[1] ?? null,
        navigation,
      ),
    ).toBe('/about/holova-vyhadanoi-hromady')
    expect(
      resolvePublicLegacyRedirect('/old-future', routes[2] ?? null, navigation),
    ).toBeNull()
    expect(
      resolvePublicLegacyRedirect('/old-news', routes[3] ?? null, navigation),
    ).toBeNull()
    expect(
      resolvePublicLegacyRedirect(
        '/about/legacy-identifier',
        routes[4] ?? null,
        navigation,
      ),
    ).toBe('/about/holova-vyhadanoi-hromady')
  })

  it('does not create a redirect loop when an alias equals its canonical path', () => {
    expect(
      resolvePublicLegacyRedirect(
        '/about',
        {
          fromPath: '/about',
          featureKey: 'municipality-profile',
          toPath: '/about',
        },
        navigation,
      ),
    ).toBeNull()
  })
})
