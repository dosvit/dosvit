import {
  platformFeatureManagementPermission,
  platformOperatorPermission,
} from '@dosvit/contracts/platform'
import { call } from '@orpc/server'
import { describe, expect, it, vi } from 'vitest'

import type { Context } from './context'
import { platformRouter } from './platform-router'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const actorId = '00000000-0000-4000-8000-000000000002'
const organizationId = 'org_test_hromada'
const now = new Date('2026-08-01T09:00:00.000Z')

const snapshot = {
  defaultFeatureKey: 'landing',
  features: [
    {
      key: 'landing',
      enabled: true,
      navigationEnabled: true,
      navigationOrder: 0,
      adminNavigationEnabled: true,
      extendedNavigationEnabled: true,
      extendedNavigationOrder: 10,
      isDefault: true,
      revision: 3,
    },
    {
      key: 'news',
      enabled: false,
      navigationEnabled: true,
      navigationOrder: 10,
      adminNavigationEnabled: false,
      extendedNavigationEnabled: false,
      extendedNavigationOrder: null,
      isDefault: false,
      revision: 2,
    },
  ],
}

const platformMunicipalityDetail = {
  municipality: {
    id: '10000000-0000-4000-8000-000000000001',
    key: 'target-hromada',
    name: 'Цільова вигадана громада',
    shortName: 'Цільова громада',
    regionName: 'Неіснуюча область',
    primaryHostname: 'target.dosvit.localhost',
    organizationId: null,
    databaseStatus: 'provisioning' as const,
    isTest: true,
    updatedAt: '2026-08-01T09:00:00.000Z',
    timezone: 'Europe/Kyiv',
    theme: 'sirius',
    defaultFeatureKey: 'landing',
    menuEnabled: true,
  },
  domains: [
    {
      id: '10000000-0000-4000-8000-000000000002',
      hostname: 'target.dosvit.localhost',
      isPrimary: true,
    },
  ],
  database: {
    clusterKey: 'local-primary',
    databaseName: 'dosvit_target',
    databaseOwner: 'dosvit_target_owner',
    databaseRole: 'dosvit_target_app',
    status: 'provisioning' as const,
  },
  branding: {
    metaTitle: null,
    metaDescription: null,
    logoObjectId: null,
    shareImageObjectId: null,
  },
  geography: { regionId: null, administrativeCenterId: null },
  territorialUnits: [],
}

const createContext = (
  input: {
    readonly scopes?: readonly string[] | null
    readonly actorOrganizationId?: string
    readonly authorizationKind?: 'municipality' | 'platform'
    readonly configureNavigation?: Context['municipalityFeatureRepository']['configureNavigation']
    readonly setEnabled?: Context['municipalityFeatureRepository']['setEnabled']
    readonly publish?: NonNullable<
      Context['municipalityFeaturePublisher']
    >['requestFeatureChanged']
    readonly platformAdministrationRepository?: Context['platformAdministrationRepository']
  } = {},
): Context =>
  ({
    actor:
      input.scopes === null
        ? null
        : {
            tokenKind: 'admin-id-token',
            authorizationKind:
              input.authorizationKind ??
              (input.scopes?.includes(platformOperatorPermission)
                ? 'platform'
                : 'municipality'),
            actorId,
            displayName: 'Вигадана адміністраторка',
            email: 'admin@example.test',
            phone: null,
            subject: 'user_test_admin',
            organizationId: input.actorOrganizationId ?? organizationId,
            scopes: input.scopes ?? [platformFeatureManagementPermission],
          },
    requestId: 'platform-feature-test-request',
    now,
    municipality: {
      id: municipalityId,
      key: 'test-hromada',
      name: 'Вигадана тестова громада',
      shortName: 'Тестова громада',
      regionName: 'Неіснуюча область',
      timezone: 'Europe/Kyiv',
      locale: 'uk-UA',
      theme: 'sirius',
      hostname: 'test.dosvit.localhost',
      organizationId,
      branding: {
        metaTitle: 'Вигадана тестова громада',
        metaDescription: 'Синтетичний цифровий простір громади.',
        logoUrl: 'https://media.example.test/test-hromada/logo.webp',
        shareImageUrl: 'https://media.example.test/test-hromada/share.webp',
      },
      menuEnabled: true,
      defaultFeatureKey: 'landing',
      enabledFeatures: [
        { key: 'landing', navigationEnabled: true, navigationOrder: 0 },
      ],
      enabledFeatureKeys: ['landing'],
      availableFeatureKeys: ['landing', 'news'],
    },
    municipalityFeatureRepository: {
      list: vi.fn(async () => structuredClone(snapshot)),
      configureNavigation:
        input.configureNavigation ??
        vi.fn(async () => ({
          kind: 'updated' as const,
          value: structuredClone(snapshot),
        })),
      setEnabled:
        input.setEnabled ??
        vi.fn(async () => ({
          kind: 'updated' as const,
          value: {
            ...structuredClone(snapshot),
            features: snapshot.features.map((feature) =>
              feature.key === 'news'
                ? { ...feature, enabled: true, revision: 3 }
                : feature,
            ),
          },
        })),
    },
    platformAdministrationRepository:
      input.platformAdministrationRepository ?? {
        list: vi.fn(async () => ({
          items: [
            {
              id: platformMunicipalityDetail.municipality.id,
              key: platformMunicipalityDetail.municipality.key,
              name: platformMunicipalityDetail.municipality.name,
              shortName: platformMunicipalityDetail.municipality.shortName,
              regionName: platformMunicipalityDetail.municipality.regionName,
              primaryHostname:
                platformMunicipalityDetail.municipality.primaryHostname,
              organizationId:
                platformMunicipalityDetail.municipality.organizationId,
              databaseStatus:
                platformMunicipalityDetail.municipality.databaseStatus,
              isTest: platformMunicipalityDetail.municipality.isTest,
              updatedAt: platformMunicipalityDetail.municipality.updatedAt,
            },
          ],
          page: 1,
          pageSize: 20,
          total: 1,
        })),
        get: vi.fn(async () => platformMunicipalityDetail),
        referenceData: vi.fn(async () => ({
          regions: [],
          districts: [],
          settlementTypes: [],
        })),
        create: vi.fn(async () => ({
          kind: 'updated' as const,
          value: platformMunicipalityDetail,
        })),
        registerDatabase: vi.fn(async () => ({
          kind: 'registered' as const,
          value: platformMunicipalityDetail,
        })),
        update: vi.fn(async () => ({
          kind: 'updated' as const,
          value: platformMunicipalityDetail,
        })),
        updateDomains: vi.fn(async () => ({
          kind: 'updated' as const,
          value: platformMunicipalityDetail,
        })),
        updateBranding: vi.fn(async () => ({
          kind: 'updated' as const,
          value: platformMunicipalityDetail,
        })),
        updateGeography: vi.fn(async () => ({
          kind: 'updated' as const,
          value: platformMunicipalityDetail,
        })),
        upsertTerritorialUnit: vi.fn(async () => ({
          kind: 'updated' as const,
          value: platformMunicipalityDetail,
        })),
        removeTerritorialUnit: vi.fn(async () => ({
          kind: 'updated' as const,
          value: platformMunicipalityDetail,
        })),
      },
    municipalityLegacyRouteRepository: {
      find: vi.fn(async (fromPath) =>
        fromPath === '/old-news/42'
          ? { fromPath, featureKey: 'news', toPath: '/news/42' }
          : null,
      ),
    },
    municipalityFeaturePublisher: {
      requestFeatureChanged: input.publish ?? vi.fn(async () => undefined),
    },
    coreProjection: {
      municipality: {
        id: municipalityId,
        name: 'Вигадана тестова громада',
        headName: null,
        hotline: null,
        email: null,
        postalAddress: null,
        administrativeCentre: 'Вигадане',
        regionName: 'Неіснуюча область',
        edrpou: null,
        totalAreaSquareKilometres: null,
        latestPopulation: null,
      },
      territorialUnits: [
        {
          id: '00000000-0000-4000-8000-000000000010',
          name: 'Вигадане',
          kind: 'село',
          areaSquareKilometres: null,
          population: null,
          headName: null,
          address: null,
          phone: null,
          email: null,
        },
      ],
    },
  }) as unknown as Context

describe('platform feature administration router', () => {
  it('returns bounded municipality branding in the browser bootstrap', async () => {
    await expect(
      call(platformRouter.bootstrap, {}, { context: createContext() }),
    ).resolves.toMatchObject({
      municipality: {
        branding: {
          metaTitle: 'Вигадана тестова громада',
          metaDescription: 'Синтетичний цифровий простір громади.',
          logoUrl: 'https://media.example.test/test-hromada/logo.webp',
          shareImageUrl: 'https://media.example.test/test-hromada/share.webp',
        },
      },
    })
  })

  it('returns municipality territorial units without feature coupling', async () => {
    await expect(
      call(platformRouter.geography, {}, { context: createContext() }),
    ).resolves.toEqual({
      territorialUnits: [
        {
          id: '00000000-0000-4000-8000-000000000010',
          label: 'Вигадане',
          kind: 'село',
        },
      ],
    })
  })

  it('looks up only the requested municipality legacy redirect', async () => {
    const context = createContext()

    await expect(
      call(
        platformRouter.legacyRedirect,
        { fromPath: '/old-news/42' },
        { context },
      ),
    ).resolves.toEqual({
      redirect: {
        fromPath: '/old-news/42',
        featureKey: 'news',
        toPath: '/news/42',
      },
    })
    expect(context.municipalityLegacyRouteRepository.find).toHaveBeenCalledWith(
      '/old-news/42',
    )
  })

  it('lists compiled feature state for an authorized municipality admin', async () => {
    const context = createContext()

    await expect(
      call(platformRouter.features.list, {}, { context }),
    ).resolves.toEqual(snapshot)
    expect(context.municipalityFeatureRepository.list).toHaveBeenCalledOnce()
  })

  it('requires authentication, the exact organization, and the management scope', async () => {
    await expect(
      call(
        platformRouter.features.list,
        {},
        { context: createContext({ scopes: null }) },
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(
      call(
        platformRouter.features.list,
        {},
        { context: createContext({ scopes: [] }) },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      call(
        platformRouter.features.list,
        {},
        {
          context: createContext({ actorOrganizationId: 'org_other' }),
        },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('allows a scoped operator to create another municipality only in the platform registry', async () => {
    const create = vi.fn(async () => ({
      kind: 'updated' as const,
      value: platformMunicipalityDetail,
    }))
    const repository = {
      ...createContext().platformAdministrationRepository,
      create,
    }
    const context = createContext({
      scopes: [platformOperatorPermission],
      platformAdministrationRepository: repository,
    })
    const input = {
      key: 'target-hromada',
      name: 'Цільова вигадана громада',
      shortName: 'Цільова громада',
      regionName: 'Неіснуюча область',
      timezone: 'Europe/Kyiv',
      theme: 'sirius',
      defaultFeatureKey: 'landing',
      organizationId: null,
      menuEnabled: true,
      isTest: true,
      primaryHostname: 'target.dosvit.localhost',
      database: {
        clusterKey: 'local-primary',
        databaseName: 'dosvit_target',
        databaseOwner: 'dosvit_target_owner',
        databaseRole: 'dosvit_target_app',
      },
      branding: {
        metaTitle: null,
        metaDescription: null,
        logoObjectId: null,
        shareImageObjectId: null,
      },
      regionId: null,
    }

    await expect(
      call(platformRouter.administration.create, input, { context }),
    ).resolves.toEqual(platformMunicipalityDetail)
    expect(create).toHaveBeenCalledWith(input, {
      actor: {
        id: actorId,
        subject: 'user_test_admin',
        organizationId,
        displayName: 'Вигадана адміністраторка',
      },
      requestId: context.requestId,
      occurredAt: now,
    })
  })

  it('registers an explicit tenant target with operator audit attribution', async () => {
    const registerDatabase = vi.fn(async () => ({
      kind: 'registered' as const,
      value: platformMunicipalityDetail,
    }))
    const context = createContext({
      scopes: [platformOperatorPermission],
      platformAdministrationRepository: {
        ...createContext().platformAdministrationRepository,
        registerDatabase,
      },
    })
    const input = {
      municipalityId: platformMunicipalityDetail.municipality.id,
      database: {
        clusterKey: 'local-primary',
        databaseName: 'dosvit_target',
        databaseOwner: 'dosvit_target_owner',
        databaseRole: 'dosvit_target_app',
      },
    }

    await expect(
      call(platformRouter.administration.registerDatabase, input, { context }),
    ).resolves.toEqual({
      outcome: 'registered',
      municipality: platformMunicipalityDetail,
    })
    expect(registerDatabase).toHaveBeenCalledWith(input, {
      actor: {
        id: actorId,
        subject: 'user_test_admin',
        organizationId,
        displayName: 'Вигадана адміністраторка',
      },
      requestId: context.requestId,
      occurredAt: now,
    })
  })

  it('maps an existing different database target to a conflict', async () => {
    const context = createContext({
      scopes: [platformOperatorPermission],
      platformAdministrationRepository: {
        ...createContext().platformAdministrationRepository,
        registerDatabase: vi.fn(async () => ({ kind: 'conflict' as const })),
      },
    })

    await expect(
      call(
        platformRouter.administration.registerDatabase,
        {
          municipalityId: platformMunicipalityDetail.municipality.id,
          database: {
            clusterKey: 'local-primary',
            databaseName: 'dosvit_target',
            databaseOwner: 'dosvit_target_owner',
            databaseRole: 'dosvit_target_app',
          },
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('requires system-derived platform authorization for operator entry', async () => {
    await expect(
      call(
        platformRouter.administration.list,
        {},
        { context: createContext({ scopes: [platformOperatorPermission] }) },
      ),
    ).resolves.toMatchObject({ total: 1 })
    await expect(
      call(
        platformRouter.administration.list,
        {},
        {
          context: createContext({
            scopes: [platformOperatorPermission],
            authorizationKind: 'municipality',
          }),
        },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      call(
        platformRouter.administration.list,
        {},
        {
          context: createContext({
            scopes: [platformOperatorPermission],
            actorOrganizationId: 'org_other',
          }),
        },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      call(
        platformRouter.administration.list,
        {},
        {
          context: createContext({ scopes: ['municipality-features:manage'] }),
        },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('publishes the repair event only after a committed state change', async () => {
    const order: string[] = []
    const setEnabled = vi.fn(async () => {
      order.push('committed')
      return {
        kind: 'updated' as const,
        value: structuredClone(snapshot),
      }
    })
    const publish = vi.fn(async () => {
      order.push('published')
    })
    const context = createContext({ setEnabled, publish })

    await call(
      platformRouter.features.setEnabled,
      { featureKey: 'news', enabled: true, expectedRevision: 2 },
      { context },
    )

    expect(order).toEqual(['committed', 'published'])
    expect(setEnabled).toHaveBeenCalledWith(
      { featureKey: 'news', enabled: true, expectedRevision: 2 },
      {
        actor: {
          id: actorId,
          subject: 'user_test_admin',
          organizationId,
          displayName: 'Вигадана адміністраторка',
        },
        requestId: context.requestId,
        occurredAt: now,
      },
    )
    expect(publish).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      featureKey: 'news',
      enabled: true,
      occurredAt: now,
    })
  })

  it('does not publish an event for an unchanged retry', async () => {
    const publish = vi.fn(async () => undefined)
    const context = createContext({
      publish,
      setEnabled: vi.fn(async () => ({
        kind: 'unchanged' as const,
        value: structuredClone(snapshot),
      })),
    })

    await call(
      platformRouter.features.setEnabled,
      { featureKey: 'landing', enabled: true, expectedRevision: 3 },
      { context },
    )

    expect(publish).not.toHaveBeenCalled()
  })

  it('configures every navigation surface with audit attribution', async () => {
    const configureNavigation = vi.fn(async () => ({
      kind: 'updated' as const,
      value: structuredClone(snapshot),
    }))
    const context = createContext({ configureNavigation })
    const input = {
      featureKey: 'news',
      navigationEnabled: false,
      navigationOrder: 20,
      adminNavigationEnabled: true,
      extendedNavigationEnabled: true,
      extendedNavigationOrder: 30,
      setAsDefault: false,
      expectedRevision: 2,
    } as const

    await expect(
      call(platformRouter.features.configureNavigation, input, { context }),
    ).resolves.toEqual(snapshot)
    expect(configureNavigation).toHaveBeenCalledWith(input, {
      actor: {
        id: actorId,
        subject: 'user_test_admin',
        organizationId,
        displayName: 'Вигадана адміністраторка',
      },
      requestId: context.requestId,
      occurredAt: now,
    })
  })

  it('protects navigation configuration by actor, organization, and permission', async () => {
    const input = {
      featureKey: 'news',
      navigationEnabled: false,
      navigationOrder: 20,
      adminNavigationEnabled: true,
      extendedNavigationEnabled: false,
      extendedNavigationOrder: null,
      setAsDefault: false,
      expectedRevision: 2,
    } as const

    for (const context of [
      createContext({ scopes: null }),
      createContext({ scopes: [] }),
      createContext({ actorOrganizationId: 'org_other' }),
    ]) {
      await expect(
        call(platformRouter.features.configureNavigation, input, { context }),
      ).rejects.toMatchObject({
        code: context.actor === null ? 'UNAUTHORIZED' : 'FORBIDDEN',
      })
      expect(
        context.municipalityFeatureRepository.configureNavigation,
      ).not.toHaveBeenCalled()
    }
  })

  it.each([
    ['feature-unavailable', 'NOT_FOUND'],
    ['revision-conflict', 'CONFLICT'],
    ['disabled-feature-default', 'CONFLICT'],
  ] as const)('maps navigation outcome %s to %s', async (kind, code) => {
    const context = createContext({
      configureNavigation: vi.fn(async () => ({ kind })),
    })

    await expect(
      call(
        platformRouter.features.configureNavigation,
        {
          featureKey: 'news',
          navigationEnabled: false,
          navigationOrder: 20,
          adminNavigationEnabled: false,
          extendedNavigationEnabled: false,
          extendedNavigationOrder: null,
          setAsDefault: false,
          expectedRevision: 2,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code })
  })

  it.each([
    ['feature-unavailable', 'NOT_FOUND'],
    ['revision-conflict', 'CONFLICT'],
    ['last-enabled-feature', 'CONFLICT'],
  ] as const)('maps %s repository outcomes to %s', async (kind, code) => {
    const context = createContext({
      setEnabled: vi.fn(async () => ({ kind })),
    })

    await expect(
      call(
        platformRouter.features.setEnabled,
        { featureKey: 'landing', enabled: false, expectedRevision: 3 },
        { context },
      ),
    ).rejects.toMatchObject({ code })
  })
})
