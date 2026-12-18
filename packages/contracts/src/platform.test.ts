import { describe, expect, it } from 'vitest'

import {
  platformBootstrapInputSchema,
  platformBootstrapSchema,
  platformFeatureConfigureNavigationInputSchema,
  platformFeatureListSchema,
  platformFeatureSetEnabledInputSchema,
  platformGeographySchema,
  platformLegacyRedirectInputSchema,
  platformLegacyRedirectSchema,
  platformMunicipalityAdministrationSummarySchema,
  platformMunicipalityDatabaseRegistrationInputSchema,
} from './platform'

const validBootstrap = {
  municipality: {
    id: '00000000-0000-4000-8000-000000000001',
    key: 'test-hromada',
    name: 'Вигадана тестова громада',
    shortName: 'Вигадана громада',
    regionName: 'Неіснуюча область (тестові дані)',
    timezone: 'Europe/Kyiv',
    locale: 'uk-UA',
    theme: 'sirius',
    hostname: 'test.dosvit.localhost',
    organizationId: 'org_test_hromada',
    branding: {
      metaTitle: 'Вигадана тестова громада',
      metaDescription: 'Синтетичний цифровий простір громади.',
      logoUrl: 'https://media.example.test/test-hromada/logo.webp',
      shareImageUrl: 'https://media.example.test/test-hromada/share.webp',
    },
  },
  navigation: {
    menuEnabled: true,
    defaultFeatureKey: 'municipality-profile',
    enabledFeatures: [
      {
        key: 'municipality-profile',
        navigationEnabled: true,
        navigationOrder: 10,
        adminNavigationEnabled: true,
        extendedNavigationEnabled: true,
        extendedNavigationOrder: 10,
      },
    ],
  },
} as const

describe('platform bootstrap schemas', () => {
  it('accepts the complete browser bootstrap payload', () => {
    expect(platformBootstrapSchema.parse(validBootstrap)).toEqual(
      validBootstrap,
    )
  })

  it('accepts only an empty input object', () => {
    expect(platformBootstrapInputSchema.parse({})).toEqual({})
    expect(
      platformBootstrapInputSchema.safeParse({ hostname: 'untrusted.test' })
        .success,
    ).toBe(false)
  })

  it('keeps the initial locale fixed to Ukrainian', () => {
    const result = platformBootstrapSchema.safeParse({
      ...validBootstrap,
      municipality: {
        ...validBootstrap.municipality,
        locale: 'en-US',
      },
    })

    expect(result.success).toBe(false)
  })

  it('rejects server-only routing details', () => {
    const result = platformBootstrapSchema.safeParse({
      ...validBootstrap,
      municipality: {
        ...validBootstrap.municipality,
        databaseName: 'dosvit_test_hromada',
      },
    })

    expect(result.success).toBe(false)
  })

  it('exposes a bounded public municipality geography reference', () => {
    expect(
      platformGeographySchema.parse({
        territorialUnits: [
          {
            id: '00000000-0000-4000-8000-000000000010',
            label: 'Вигадане',
            kind: 'село',
          },
        ],
      }),
    ).toEqual({
      territorialUnits: [
        {
          id: '00000000-0000-4000-8000-000000000010',
          label: 'Вигадане',
          kind: 'село',
        },
      ],
    })
  })

  it('accepts bounded path-only legacy aliases and rejects redirect injection', () => {
    expect(
      platformLegacyRedirectSchema.parse({
        redirect: {
          fromPath: '/old-news/42',
          featureKey: 'news',
          toPath: '/news/42',
        },
      }),
    ).toEqual({
      redirect: {
        fromPath: '/old-news/42',
        featureKey: 'news',
        toPath: '/news/42',
      },
    })

    for (const [fromPath, toPath] of [
      ['//outside.example.test', '/news'],
      ['/old-news?next=https://outside.example.test', '/news'],
      ['/old-news#fragment', '/news'],
      ['/old-news', '//outside.example.test'],
      ['/old-news', '/news?next=https://outside.example.test'],
      ['/old-news', '/news#fragment'],
    ]) {
      expect(
        platformLegacyRedirectSchema.safeParse({
          redirect: { fromPath, featureKey: 'news', toPath },
        }).success,
      ).toBe(false)
    }

    expect(
      platformLegacyRedirectInputSchema.safeParse({ fromPath: '/old-news' })
        .success,
    ).toBe(true)
    expect(
      platformLegacyRedirectInputSchema.safeParse({
        fromPath: '//outside.example.test',
      }).success,
    ).toBe(false)
  })
})

describe('platform feature administration schemas', () => {
  it('parses the compiled feature inventory and optimistic mutation input', () => {
    expect(
      platformFeatureListSchema.parse({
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
            revision: 4,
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
            revision: null,
          },
        ],
      }),
    ).toMatchObject({ defaultFeatureKey: 'landing' })
    expect(
      platformFeatureSetEnabledInputSchema.parse({
        featureKey: 'news',
        enabled: true,
        expectedRevision: null,
      }),
    ).toEqual({
      featureKey: 'news',
      enabled: true,
      expectedRevision: null,
    })
  })

  it('rejects unversioned overwrites and transport-only fields', () => {
    expect(
      platformFeatureSetEnabledInputSchema.safeParse({
        featureKey: 'news',
        enabled: true,
      }).success,
    ).toBe(false)
    expect(
      platformFeatureSetEnabledInputSchema.safeParse({
        featureKey: 'news',
        enabled: true,
        expectedRevision: 2,
        municipalityId: '00000000-0000-4000-8000-000000000099',
      }).success,
    ).toBe(false)
  })

  it('parses a complete optimistic navigation configuration', () => {
    expect(
      platformFeatureConfigureNavigationInputSchema.parse({
        featureKey: 'news',
        navigationEnabled: true,
        navigationOrder: 20,
        adminNavigationEnabled: false,
        extendedNavigationEnabled: true,
        extendedNavigationOrder: 30,
        setAsDefault: true,
        expectedRevision: 2,
      }),
    ).toEqual({
      featureKey: 'news',
      navigationEnabled: true,
      navigationOrder: 20,
      adminNavigationEnabled: false,
      extendedNavigationEnabled: true,
      extendedNavigationOrder: 30,
      setAsDefault: true,
      expectedRevision: 2,
    })
  })

  it('requires a footer order exactly when footer navigation is enabled', () => {
    expect(
      platformFeatureConfigureNavigationInputSchema.safeParse({
        featureKey: 'news',
        navigationEnabled: true,
        navigationOrder: 20,
        adminNavigationEnabled: false,
        extendedNavigationEnabled: true,
        extendedNavigationOrder: null,
        setAsDefault: false,
        expectedRevision: 2,
      }).success,
    ).toBe(false)
    expect(
      platformFeatureConfigureNavigationInputSchema.safeParse({
        featureKey: 'news',
        navigationEnabled: true,
        navigationOrder: 20,
        adminNavigationEnabled: false,
        extendedNavigationEnabled: false,
        extendedNavigationOrder: 30,
        setAsDefault: false,
        expectedRevision: 2,
      }).success,
    ).toBe(false)
    expect(
      platformFeatureConfigureNavigationInputSchema.parse({
        featureKey: 'news',
        navigationEnabled: true,
        navigationOrder: 20,
        adminNavigationEnabled: false,
        extendedNavigationEnabled: false,
        extendedNavigationOrder: null,
        setAsDefault: false,
        expectedRevision: 2,
      }),
    ).toMatchObject({
      extendedNavigationEnabled: false,
      extendedNavigationOrder: null,
    })
  })
})

describe('platform municipality database registration schemas', () => {
  const input = {
    municipalityId: '00000000-0000-4000-8000-000000000001',
    database: {
      clusterKey: 'production-primary',
      databaseName: 'dosvit_target',
      databaseOwner: 'dosvit_target_owner',
      databaseRole: 'dosvit_target_app',
    },
  } as const

  it('accepts an explicit database-per-municipality target', () => {
    expect(
      platformMunicipalityDatabaseRegistrationInputSchema.parse(input),
    ).toEqual(input)
    expect(
      platformMunicipalityDatabaseRegistrationInputSchema.parse({
        ...input,
        database: {
          ...input.database,
          databaseRole: input.database.databaseName,
        },
      }).database.databaseRole,
    ).toBe(input.database.databaseName)
  })

  it('rejects ambiguous, maintenance, system, and transport-only targets', () => {
    for (const database of [
      { ...input.database, databaseRole: input.database.databaseOwner },
      { ...input.database, databaseName: 'postgres' },
      { ...input.database, databaseRole: 'pg_read_all_data' },
    ]) {
      expect(
        platformMunicipalityDatabaseRegistrationInputSchema.safeParse({
          ...input,
          database,
        }).success,
      ).toBe(false)
    }
    expect(
      platformMunicipalityDatabaseRegistrationInputSchema.safeParse({
        ...input,
        deriveFromMunicipalityKey: true,
      }).success,
    ).toBe(false)
  })

  it('represents a Core-imported municipality without a tenant route', () => {
    expect(
      platformMunicipalityAdministrationSummarySchema.parse({
        id: input.municipalityId,
        key: 'core-imported',
        name: 'Імпортована громада',
        shortName: 'Громада',
        regionName: 'Область',
        primaryHostname: null,
        organizationId: null,
        databaseStatus: 'missing',
        isTest: false,
        updatedAt: '2026-08-01T12:00:00.000Z',
      }),
    ).toMatchObject({ databaseStatus: 'missing', primaryHostname: null })
  })
})
