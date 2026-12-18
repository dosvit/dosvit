import { describe, expect, it } from 'vitest'

import { planMunicipalityFeatureToggle } from './municipality-feature-policy'

const assignments = [
  { featureKey: 'landing', enabled: true, navigationOrder: 0, revision: 3 },
  { featureKey: 'news', enabled: true, navigationOrder: 20, revision: 2 },
  {
    featureKey: 'documents',
    enabled: false,
    navigationOrder: 10,
    revision: 4,
  },
] as const

const plan = (
  override: Partial<Parameters<typeof planMunicipalityFeatureToggle>[0]> = {},
) =>
  planMunicipalityFeatureToggle({
    assignments,
    availableFeatureKeys: ['landing', 'news', 'documents', 'survey'],
    defaultFeatureKey: 'landing',
    featureKey: 'documents',
    enabled: true,
    expectedRevision: 4,
    ...override,
  })

describe('municipality feature toggle policy', () => {
  it('rejects uncompiled and concurrently changed assignments', () => {
    expect(plan({ featureKey: 'future-feature' })).toEqual({
      kind: 'feature-unavailable',
    })
    expect(plan({ expectedRevision: 3 })).toEqual({
      kind: 'revision-conflict',
    })
  })

  it('treats a same-state retry as a no-op', () => {
    expect(plan({ enabled: false })).toEqual({ kind: 'unchanged' })
  })

  it('preserves dormant navigation order when enabling a feature', () => {
    expect(plan()).toEqual({
      kind: 'change',
      defaultFeatureKey: 'landing',
      navigationOrder: 10,
      previousEnabled: false,
      previousRevision: 4,
      revision: 5,
    })
  })

  it('moves the default to the first enabled navigation entry when disabled', () => {
    expect(
      plan({
        featureKey: 'landing',
        enabled: false,
        expectedRevision: 3,
      }),
    ).toMatchObject({
      kind: 'change',
      defaultFeatureKey: 'news',
      navigationOrder: 0,
    })
  })

  it('rejects disabling the last enabled compiled feature', () => {
    expect(
      plan({
        assignments: [assignments[0]],
        featureKey: 'landing',
        enabled: false,
        expectedRevision: 3,
      }),
    ).toEqual({ kind: 'last-enabled-feature' })
  })

  it('creates a missing compiled assignment after existing navigation entries', () => {
    expect(
      plan({
        defaultFeatureKey: 'retired-feature',
        featureKey: 'survey',
        expectedRevision: null,
      }),
    ).toEqual({
      kind: 'change',
      defaultFeatureKey: 'survey',
      navigationOrder: 21,
      previousEnabled: false,
      previousRevision: null,
      revision: 1,
    })
  })
})
