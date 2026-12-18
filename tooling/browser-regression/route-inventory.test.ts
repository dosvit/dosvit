import { describe, expect, it } from 'vitest'

import { collectNuxtRouteInventory } from './route-inventory'
import { collectSeededBrowserRouteCases } from './seeded-route-cases'

describe('browser route inventory', () => {
  it.each([
    ['public', 72],
    ['admin', 103],
  ] as const)(
    'keeps every %s feature route in the browser contract',
    (surface, expectedCount) => {
      const routes = collectNuxtRouteInventory(surface)
      const uniquePaths = new Set(routes.map((route) => route.path))

      expect(routes).toHaveLength(expectedCount)
      expect(uniquePaths.size).toBe(expectedCount)
      expect(routes).toMatchSnapshot()
    },
  )

  it('keeps every canonical path and alias paired with one seeded browser case', () => {
    const inventory = [
      ...collectNuxtRouteInventory('public'),
      ...collectNuxtRouteInventory('admin'),
    ]
    const routeCases = collectSeededBrowserRouteCases()
    const inventoryKeys = inventory.map(
      (route) => `${route.surface}:${route.path}`,
    )
    const caseKeys = routeCases.map((route) => `${route.surface}:${route.path}`)

    expect(routeCases).toHaveLength(175)
    expect(caseKeys).toEqual(inventoryKeys)
    expect(new Set(caseKeys).size).toBe(routeCases.length)
    expect(caseKeys).toContain('public:/public-discussions/acts')

    for (const route of routeCases) {
      expect(route.concretePath).toMatch(/^\//u)
      expect(route.concretePath).not.toContain(':')
    }
    expect(
      new Set(
        routeCases.map((route) => `${route.surface}:${route.concretePath}`),
      ).size,
    ).toBe(routeCases.length)
  })

  it('uses explicit fixture identities, access roles, and redirect outcomes', () => {
    const routeCases = collectSeededBrowserRouteCases()
    const dynamicCases = routeCases.filter((route) => route.path.includes(':'))
    const accessCounts = Object.fromEntries(
      ['anonymous', 'manager', 'member'].map((access) => [
        access,
        routeCases.filter((route) => route.access === access).length,
      ]),
    )
    const expectationCounts = Object.fromEntries(
      ['redirect', 'render'].map((kind) => [
        kind,
        routeCases.filter((route) => route.expectation.kind === kind).length,
      ]),
    )

    expect(dynamicCases).toHaveLength(50)
    expect(accessCounts).toEqual({ anonymous: 66, manager: 103, member: 6 })
    expect(expectationCounts).toEqual({ redirect: 3, render: 172 })
    expect(
      routeCases
        .filter((route) => route.expectation.kind === 'redirect')
        .map((route) => {
          if (route.expectation.kind !== 'redirect') {
            throw new Error('Expected a redirect route case.')
          }
          return [route.concretePath, route.expectation.targetPath]
        }),
    ).toEqual([
      ['/static-pages', '/useful-info'],
      [
        '/static-pages/yak-otrymaty-testovu-dovidku',
        '/useful-info/yak-otrymaty-testovu-dovidku',
      ],
      [
        '/static-pages/group/posluhy-hromady',
        '/useful-info/group/posluhy-hromady',
      ],
    ])

    expect(
      routeCases.find((route) => route.path === '/broadcasts/new/:videoKind')
        ?.concretePath,
    ).toBe('/broadcasts/new/board_meeting')
    expect(
      routeCases.find(
        (route) => route.path === '/gender-equality/:primary/:secondary',
      )?.concretePath,
    ).toBe(
      '/gender-equality/community-gender-equality-policy/gender-oriented-budgeting',
    )
  })
})
