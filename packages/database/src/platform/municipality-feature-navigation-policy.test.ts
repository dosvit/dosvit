import { describe, expect, it } from 'vitest'

import { planMunicipalityFeatureNavigation } from './municipality-feature-navigation-policy'

const assignments = [
  {
    featureKey: 'landing',
    enabled: true,
    navigationEnabled: true,
    navigationOrder: 0,
    adminNavigationEnabled: true,
    extendedNavigationEnabled: true,
    extendedNavigationOrder: 10,
    revision: 3,
  },
  {
    featureKey: 'news',
    enabled: false,
    navigationEnabled: true,
    navigationOrder: 20,
    adminNavigationEnabled: false,
    extendedNavigationEnabled: false,
    extendedNavigationOrder: null,
    revision: 2,
  },
] as const

const plan = (
  override: Partial<
    Parameters<typeof planMunicipalityFeatureNavigation>[0]
  > = {},
) =>
  planMunicipalityFeatureNavigation({
    assignments,
    availableFeatureKeys: ['landing', 'news', 'documents'],
    defaultFeatureKey: 'landing',
    featureKey: 'news',
    navigationEnabled: false,
    navigationOrder: 30,
    adminNavigationEnabled: true,
    extendedNavigationEnabled: true,
    extendedNavigationOrder: 40,
    setAsDefault: false,
    expectedRevision: 2,
    ...override,
  })

describe('municipality feature navigation policy', () => {
  it('rejects uncompiled and concurrently changed assignments', () => {
    expect(plan({ featureKey: 'future-feature' })).toEqual({
      kind: 'feature-unavailable',
    })
    expect(plan({ expectedRevision: 1 })).toEqual({
      kind: 'revision-conflict',
    })
  })

  it('stores all navigation surfaces while retaining disabled state', () => {
    expect(plan()).toEqual({
      kind: 'change',
      enabled: false,
      defaultFeatureKey: 'landing',
      previousNavigationEnabled: true,
      previousNavigationOrder: 20,
      previousAdminNavigationEnabled: false,
      previousExtendedNavigationEnabled: false,
      previousExtendedNavigationOrder: null,
      previousRevision: 2,
      revision: 3,
    })
  })

  it('rejects making a disabled or missing compiled feature the default', () => {
    expect(plan({ setAsDefault: true })).toEqual({
      kind: 'disabled-feature-default',
    })
    expect(
      plan({
        featureKey: 'documents',
        expectedRevision: null,
        setAsDefault: true,
      }),
    ).toEqual({ kind: 'disabled-feature-default' })
  })

  it('moves the default only when explicitly requested for an enabled feature', () => {
    expect(
      plan({
        assignments: assignments.map((assignment) =>
          assignment.featureKey === 'news'
            ? { ...assignment, enabled: true }
            : assignment,
        ),
        featureKey: 'news',
        expectedRevision: 2,
        navigationEnabled: false,
        navigationOrder: 25,
        adminNavigationEnabled: true,
        extendedNavigationEnabled: false,
        extendedNavigationOrder: null,
        setAsDefault: true,
      }),
    ).toMatchObject({
      kind: 'change',
      enabled: true,
      defaultFeatureKey: 'news',
      previousRevision: 2,
      revision: 3,
    })
  })

  it('treats an exact retry, including an already-default request, as a no-op', () => {
    expect(
      plan({
        featureKey: 'landing',
        expectedRevision: 3,
        navigationEnabled: true,
        navigationOrder: 0,
        adminNavigationEnabled: true,
        extendedNavigationEnabled: true,
        extendedNavigationOrder: 10,
        setAsDefault: true,
      }),
    ).toEqual({ kind: 'unchanged' })
  })

  it('creates dormant settings for a missing compiled assignment', () => {
    expect(
      plan({
        featureKey: 'documents',
        expectedRevision: null,
        setAsDefault: false,
      }),
    ).toMatchObject({
      kind: 'change',
      enabled: false,
      previousNavigationOrder: null,
      previousRevision: null,
      revision: 1,
    })
  })
})
