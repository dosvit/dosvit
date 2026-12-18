import { describe, expect, it } from 'vitest'

import { checksumMunicipalityFreshTargetPlatformState } from './municipality-fresh-target-platform-state'

const fixture = {
  state: {
    municipalityId: '1ce17799-cccb-4a96-83d7-6a7e9bdf0bb3',
    municipalityKey: 'fictional-hromada',
    logtoOrganizationId: 'org_fictional_hromada',
    route: {
      clusterKey: 'local-primary',
      databaseName: 'dosvit_fictional_hromada',
      databaseOwner: 'dosvit_fictional_hromada_owner',
      databaseRole: 'dosvit_fictional_hromada_app',
      updatedAt: '2026-08-02T09:00:00.000Z',
    },
    featureAssignments: [{ featureKey: 'landing', enabled: true, revision: 3 }],
    redirects: [
      {
        id: '2f10874b-cac5-4a0a-954a-d1328d96893d',
        featureKey: 'landing',
        fromPath: '/old-home',
        toPath: '/',
        createdAt: '2026-08-02 09:00:00+00',
        updatedAt: '2026-08-02 09:00:00+00',
      },
    ],
  },
  coreCheckpoint: {
    scopeId: '1ce17799-cccb-4a96-83d7-6a7e9bdf0bb3/core-shell',
    manifestChecksum: '1'.repeat(64),
    revision: 2,
    status: 'completed' as const,
    cursor: null,
    extractedRecordCount: 4,
    loadedRecordCount: 4,
    sourceChecksum: '2'.repeat(64),
    targetChecksum: '3'.repeat(64),
    createdAt: '2026-08-02 09:01:00+00',
    updatedAt: '2026-08-02 09:02:00+00',
  },
}

describe('municipality fresh-target platform state checksum', () => {
  it('is stable for the exact source-normalized platform and Core state', () => {
    const first = checksumMunicipalityFreshTargetPlatformState(fixture)
    const second = checksumMunicipalityFreshTargetPlatformState(
      structuredClone(fixture),
    )

    expect(first).toMatch(/^[a-f0-9]{64}$/u)
    expect(second).toBe(first)
  })

  it.each([
    ['Logto organization', { logtoOrganizationId: 'org_replaced' }],
    [
      'feature assignment',
      {
        featureAssignments: [
          { featureKey: 'landing', enabled: false, revision: 4 },
        ],
      },
    ],
    [
      'redirect set',
      {
        redirects: [
          {
            ...fixture.state.redirects[0],
            toPath: '/replacement',
          },
        ],
      },
    ],
  ])('changes when the %s changes', (_label, stateChange) => {
    expect(
      checksumMunicipalityFreshTargetPlatformState({
        ...fixture,
        state: { ...fixture.state, ...stateChange },
      }),
    ).not.toBe(checksumMunicipalityFreshTargetPlatformState(fixture))
  })

  it('changes when the completed Core checkpoint changes', () => {
    expect(
      checksumMunicipalityFreshTargetPlatformState({
        ...fixture,
        coreCheckpoint: {
          ...fixture.coreCheckpoint,
          targetChecksum: '4'.repeat(64),
        },
      }),
    ).not.toBe(checksumMunicipalityFreshTargetPlatformState(fixture))
  })

  it('rejects an incomplete Core checkpoint and unreviewed fields', () => {
    expect(() =>
      checksumMunicipalityFreshTargetPlatformState({
        ...fixture,
        coreCheckpoint: {
          ...fixture.coreCheckpoint,
          status: 'running',
        },
      }),
    ).toThrow()
    expect(() =>
      checksumMunicipalityFreshTargetPlatformState({
        ...fixture,
        state: { ...fixture.state, unreviewed: true },
      }),
    ).toThrow()
  })
})
