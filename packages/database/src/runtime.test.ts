import { describe, expect, it } from 'vitest'

import {
  createMunicipalityDatabaseRuntime,
  defaultMaxCachedTenantPools,
  normalizeTrustedHostname,
  type ReadyMunicipality,
} from './runtime'

const observedMunicipality = {
  id: '00000000-0000-4000-8000-000000000001',
  key: 'test-hromada',
  name: 'Тестова громада',
  shortName: 'Тестова',
  regionName: 'Тестова область',
  timezone: 'Europe/Kyiv',
  theme: 'default',
  defaultFeatureKey: 'landing',
  logtoOrganizationId: 'test-hromada-organization',
  menuEnabled: true,
  hostname: 'test.dosvit.localhost',
  branding: {
    metaTitle: null,
    metaDescription: null,
    logoObjectId: null,
    shareImageObjectId: null,
  },
  enabledFeatures: [],
  databaseRoute: {
    municipalityId: '00000000-0000-4000-8000-000000000001',
    clusterKey: 'local-primary',
    databaseName: 'dosvit_test_hromada',
    databaseRole: 'dosvit_test_hromada_app',
  },
} satisfies ReadyMunicipality

describe('normalizeTrustedHostname', () => {
  it('normalizes a canonical trusted hostname', () => {
    expect(normalizeTrustedHostname(' Test.Dosvit.Localhost. ')).toBe(
      'test.dosvit.localhost',
    )
  })

  it.each([
    '',
    'https://test.dosvit.localhost',
    'test.dosvit.localhost:3000',
    'user@test.dosvit.localhost',
    '-invalid.test',
    'invalid-.test',
    `${'a'.repeat(64)}.test`,
  ])('fails closed for invalid hostname %j', (hostname) => {
    expect(normalizeTrustedHostname(hostname)).toBeNull()
  })
})

describe('createMunicipalityDatabaseRuntime', () => {
  it('uses a small bounded tenant pool cache', () => {
    expect(defaultMaxCachedTenantPools).toBe(8)
    expect(() =>
      createMunicipalityDatabaseRuntime({
        platform: {},
        maxCachedTenantPools: 0,
        resolveTenantConnection: () => ({
          host: '127.0.0.1',
          password: 'not-used',
        }),
      }),
    ).toThrow(/positive integer/)
  })

  it('observes tenant sessions with bounded municipality correlation', async () => {
    const observations: unknown[] = []
    const runtime = createMunicipalityDatabaseRuntime({
      platform: {},
      resolveTenantConnection: () => ({
        host: '127.0.0.1',
        password: 'not-used',
      }),
      observer: {
        async run(name, correlation, operation) {
          observations.push({ name, correlation })
          return operation()
        },
      },
    })

    await expect(
      runtime.withTenantDatabase(observedMunicipality, async () => 'observed'),
    ).resolves.toBe('observed')
    expect(observations).toEqual([
      {
        name: 'database.tenant.session',
        correlation: {
          municipalityId: observedMunicipality.id,
          municipalityKey: observedMunicipality.key,
        },
      },
    ])

    await runtime.close()
  })

  it('does not swallow failures from an observed tenant session', async () => {
    const outcomes: string[] = []
    const runtime = createMunicipalityDatabaseRuntime({
      platform: {},
      resolveTenantConnection: () => ({
        host: '127.0.0.1',
        password: 'not-used',
      }),
      observer: {
        async run(_name, _correlation, operation) {
          try {
            return await operation()
          } catch (error) {
            outcomes.push(error instanceof Error ? error.name : 'Error')
            throw error
          }
        },
      },
    })

    await expect(
      runtime.withTenantDatabase(observedMunicipality, async () => {
        throw new TypeError('tenant query failed')
      }),
    ).rejects.toThrow('tenant query failed')
    expect(outcomes).toEqual(['TypeError'])

    await runtime.close()
  })

  it('reports bounded pool lifecycle snapshots without routing metadata', async () => {
    const states: unknown[] = []
    const runtime = createMunicipalityDatabaseRuntime({
      platform: {},
      maxCachedTenantPools: 2,
      resolveTenantConnection: () => ({
        host: '127.0.0.1',
        password: 'not-used',
      }),
      observer: {
        run: (_name, _correlation, operation) => operation(),
        recordPoolState: (state) => states.push(state),
      },
    })

    await runtime.withTenantDatabase(
      observedMunicipality,
      async () => undefined,
    )
    await runtime.close()

    expect(states).toEqual([
      {
        event: 'opened',
        cachedPoolCount: 1,
        busyPoolCount: 1,
        leaseCount: 1,
        maxCachedPoolCount: 2,
        connectionCount: null,
        idleConnectionCount: null,
        waitingRequestCount: null,
      },
      {
        event: 'acquired',
        cachedPoolCount: 1,
        busyPoolCount: 1,
        leaseCount: 1,
        maxCachedPoolCount: 2,
        connectionCount: 0,
        idleConnectionCount: 0,
        waitingRequestCount: 0,
      },
      {
        event: 'released',
        cachedPoolCount: 1,
        busyPoolCount: 0,
        leaseCount: 0,
        maxCachedPoolCount: 2,
        connectionCount: 0,
        idleConnectionCount: 0,
        waitingRequestCount: 0,
      },
      {
        event: 'closed',
        cachedPoolCount: 0,
        busyPoolCount: 0,
        leaseCount: 0,
        maxCachedPoolCount: 2,
        connectionCount: null,
        idleConnectionCount: null,
        waitingRequestCount: null,
      },
    ])
    expect(JSON.stringify(states)).not.toContain(observedMunicipality.key)
    expect(JSON.stringify(states)).not.toContain(
      observedMunicipality.databaseRoute.databaseName,
    )
  })
})
