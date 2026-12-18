import type { PlatformBootstrap } from '@dosvit/contracts/platform'
import { describe, expect, it } from 'vitest'

import {
  adminFeatureNuxtModules,
  adminFeatureRegistry,
  findAdminFeatureByPath,
  resolveAdminFeatures,
} from './features'

const navigation = {
  menuEnabled: true,
  defaultFeatureKey: 'municipality-profile',
  enabledFeatures: [
    {
      key: 'municipality-profile',
      navigationEnabled: true,
      navigationOrder: 10,
      adminNavigationEnabled: true,
      extendedNavigationEnabled: false,
      extendedNavigationOrder: null,
    },
    {
      key: 'future-uncompiled-feature',
      navigationEnabled: true,
      navigationOrder: 20,
      adminNavigationEnabled: false,
      extendedNavigationEnabled: false,
      extendedNavigationOrder: null,
    },
  ],
} satisfies PlatformBootstrap['navigation']

describe('admin feature registry', () => {
  it('resolves enabled modules without inventing unknown routes', () => {
    const resolved = resolveAdminFeatures(navigation)

    expect(resolved.enabled.map((feature) => feature.key)).toEqual([
      'municipality-profile',
    ])
    expect(resolved.navigation.map((feature) => feature.key)).toEqual([
      'municipality-profile',
    ])
    expect(resolved.unknownKeys).toEqual(['future-uncompiled-feature'])
    expect(resolved.defaultPath).toBe('/municipality-profile')
  })

  it('contains no registry entry for an uncompiled feature', () => {
    expect(adminFeatureRegistry.has('future-uncompiled-feature')).toBe(false)
  })

  it('keeps municipality feature settings outside feature route gating', () => {
    expect(findAdminFeatureByPath('/settings/features')).toBeUndefined()
    expect(findAdminFeatureByPath('/support')).toBeUndefined()
  })

  it('builds admin favorites independently from the public menu', () => {
    const resolved = resolveAdminFeatures({
      menuEnabled: false,
      defaultFeatureKey: 'municipality-profile',
      enabledFeatures: [
        {
          key: 'municipality-profile',
          navigationEnabled: false,
          navigationOrder: 10,
          adminNavigationEnabled: true,
          extendedNavigationEnabled: false,
          extendedNavigationOrder: null,
        },
        {
          key: 'news',
          navigationEnabled: true,
          navigationOrder: 20,
          adminNavigationEnabled: false,
          extendedNavigationEnabled: true,
          extendedNavigationOrder: 10,
        },
      ],
    })

    expect(resolved.enabled.map((feature) => feature.key)).toEqual([
      'municipality-profile',
      'news',
    ])
    expect(resolved.navigation.map((feature) => feature.key)).toEqual([
      'municipality-profile',
    ])
  })

  it('shows only modules for which the actor has an admin entry scope', () => {
    const resolved = resolveAdminFeatures(
      {
        menuEnabled: true,
        defaultFeatureKey: 'municipality-profile',
        enabledFeatures: [
          ...navigation.enabledFeatures.slice(0, 1),
          {
            key: 'news',
            navigationEnabled: true,
            navigationOrder: 20,
            adminNavigationEnabled: true,
            extendedNavigationEnabled: false,
            extendedNavigationOrder: null,
          },
          {
            key: 'documents',
            navigationEnabled: true,
            navigationOrder: 30,
            adminNavigationEnabled: true,
            extendedNavigationEnabled: false,
            extendedNavigationOrder: null,
          },
        ],
      },
      ['news:read'],
    )

    expect(resolved.enabled.map((feature) => feature.key)).toEqual(['news'])
    expect(resolved.navigation.map((feature) => feature.key)).toEqual(['news'])
    expect(resolved.defaultPath).toBe('/news')
  })

  it('compiles the Broadcasts feature into the host', () => {
    expect(adminFeatureRegistry.get('broadcasts')).toMatchObject({
      adminPath: '/broadcasts',
      publicPath: '/broadcasts',
    })
    expect(adminFeatureNuxtModules).toContain('@dosvit/broadcasts/nuxt/admin')
  })

  it('compiles the Calendar feature into the host', () => {
    expect(adminFeatureRegistry.get('calendar')).toMatchObject({
      adminPath: '/calendar',
      publicPath: '/calendar',
    })
    expect(adminFeatureNuxtModules).toContain('@dosvit/calendar/nuxt/admin')
  })

  it('compiles the Budget Simulator feature into the host', () => {
    expect(adminFeatureRegistry.get('budget-simulator')).toMatchObject({
      adminPath: '/budget-simulator',
      publicPath: '/budget-simulator',
    })
    expect(adminFeatureNuxtModules).toContain(
      '@dosvit/budget-simulator/nuxt/admin',
    )
  })

  it('compiles the Participation Budget feature into the host', () => {
    expect(adminFeatureRegistry.get('participation-budget')).toMatchObject({
      adminPath: '/participation-budget',
      publicPath: '/participation-budget',
    })
    expect(adminFeatureNuxtModules).toContain(
      '@dosvit/participation-budget/nuxt/admin',
    )
  })

  it('compiles the Community Structure feature into the host', () => {
    expect(adminFeatureRegistry.get('community-structure')).toMatchObject({
      adminPath: '/community-structure',
      publicPath: '/cc-structure',
    })
    expect(adminFeatureNuxtModules).toContain(
      '@dosvit/community-structure/nuxt/admin',
    )
  })

  it('compiles the Enterprises Registry feature into the host', () => {
    expect(adminFeatureRegistry.get('enterprises-registry')).toMatchObject({
      adminPath: '/enterprises',
      publicPath: '/enterprises-registry',
    })
    expect(adminFeatureNuxtModules).toContain(
      '@dosvit/enterprises-registry/nuxt/admin',
    )
  })

  it('compiles the Documents feature into the host', () => {
    expect(adminFeatureRegistry.get('documents')).toMatchObject({
      adminPath: '/documents',
      publicPath: '/documents',
    })
    expect(adminFeatureNuxtModules).toContain('@dosvit/documents/nuxt/admin')
  })

  it('compiles the Economic Profile feature into the host', () => {
    expect(adminFeatureRegistry.get('economic-profile')).toMatchObject({
      adminPath: '/economic-profile',
      publicPath: '/economic-profile',
    })
    expect(adminFeatureNuxtModules).toContain(
      '@dosvit/economic-profile/nuxt/admin',
    )
  })

  it('compiles the Links feature into the host', () => {
    expect(adminFeatureRegistry.get('links')).toMatchObject({
      adminPath: '/links',
      publicPath: '/links',
    })
    expect(adminFeatureNuxtModules).toContain('@dosvit/links/nuxt/admin')
  })

  it('compiles the News feature into the host', () => {
    expect(adminFeatureRegistry.get('news')).toMatchObject({
      adminPath: '/news',
      publicPath: '/news',
    })
    expect(adminFeatureNuxtModules).toContain('@dosvit/news/nuxt/admin')
  })

  it('compiles the Services feature into the host', () => {
    expect(adminFeatureRegistry.get('services')).toMatchObject({
      adminPath: '/services',
      publicPath: '/services',
    })
    expect(adminFeatureNuxtModules).toContain('@dosvit/services/nuxt/admin')
  })

  it('compiles the Investment Projects feature into the host', () => {
    expect(adminFeatureRegistry.get('invest-projects')).toMatchObject({
      adminPath: '/invest-projects',
      publicPath: '/invest-projects',
    })
    expect(adminFeatureNuxtModules).toContain(
      '@dosvit/invest-projects/nuxt/admin',
    )
  })

  it('compiles the Public Discussions feature into the host', () => {
    expect(adminFeatureRegistry.get('public-discussions')).toMatchObject({
      adminPath: '/public-discussions',
      publicPath: '/public-discussions',
    })
    expect(adminFeatureNuxtModules).toContain(
      '@dosvit/public-discussions/nuxt/admin',
    )
  })

  it('compiles the Survey feature into the host', () => {
    expect(adminFeatureRegistry.get('survey')).toMatchObject({
      adminPath: '/survey',
      publicPath: '/survey',
    })
    expect(adminFeatureNuxtModules).toContain('@dosvit/survey/nuxt/admin')
  })

  it('compiles the Appeals feature into the host', () => {
    expect(adminFeatureRegistry.get('appeals')).toMatchObject({
      adminPath: '/appeals',
      publicPath: '/appeals',
    })
    expect(adminFeatureNuxtModules).toContain('@dosvit/appeals/nuxt/admin')
  })

  it('compiles the Petitions feature into the host', () => {
    expect(adminFeatureRegistry.get('petitions')).toMatchObject({
      adminPath: '/petitions',
      publicPath: '/petitions',
    })
    expect(adminFeatureNuxtModules).toContain('@dosvit/petitions/nuxt/admin')
  })

  it('compiles the Jobs feature into the host', () => {
    expect(adminFeatureRegistry.get('jobs')).toMatchObject({
      adminPath: '/jobs',
      publicPath: '/jobs',
    })
    expect(adminFeatureNuxtModules).toContain('@dosvit/jobs-feature/nuxt/admin')
  })

  it('compiles the Prozorro Tenders feature into the host', () => {
    expect(adminFeatureRegistry.get('prozorro-tenders')).toMatchObject({
      adminPath: '/prozorro-tenders',
      publicPath: '/prozorro-tenders',
    })
    expect(adminFeatureNuxtModules).toContain(
      '@dosvit/prozorro-tenders/nuxt/admin',
    )
  })

  it('compiles E-data Spending into the host', () => {
    expect(adminFeatureRegistry.get('e-data-spending')).toMatchObject({
      adminPath: '/e-data-spending',
      publicPath: '/e-data-spending',
    })
    expect(adminFeatureNuxtModules).toContain(
      '@dosvit/e-data-spending/nuxt/admin',
    )
  })

  it('compiles the Open Budget feature into the host', () => {
    expect(adminFeatureRegistry.get('open-budget')).toMatchObject({
      adminPath: '/open-budget',
      publicPath: '/open-budget',
    })
    expect(adminFeatureNuxtModules).toContain('@dosvit/open-budget/nuxt/admin')
  })

  it('compiles the Gender Equality feature into the host', () => {
    expect(adminFeatureRegistry.get('gender-equality')).toMatchObject({
      adminPath: '/gender-equality',
      publicPath: '/gender-equality',
    })
    expect(adminFeatureNuxtModules).toContain(
      '@dosvit/gender-equality/nuxt/admin',
    )
  })
})
