export type TestMunicipalitySeed = {
  readonly id: string
  readonly domainId: string
  readonly actor: {
    readonly id: string
    readonly subject: string
    readonly displayName: string
    readonly email: string
    readonly phone: string
    readonly seededAuditEventId: string
  }
  readonly key: string
  readonly name: string
  readonly shortName: string
  readonly regionName: string
  readonly timezone: string
  readonly theme: string
  readonly hostname: string
  readonly defaultFeatureKey: string
  readonly logtoOrganizationId: string
  readonly databaseClusterKey: string
  readonly branding: {
    readonly metaTitle: string
    readonly metaDescription: string
    readonly logoObjectId: string
    readonly shareImageObjectId: string
  }
  readonly legacyRoutes: readonly {
    readonly id: string
    readonly fromPath: string
    readonly featureKey: string
    readonly toPath: string
  }[]
  readonly territorialUnit: {
    readonly id: string
    readonly regionId: string
    readonly districtId: string
    readonly settlementTypeId: string
    readonly name: string
    readonly legacySlug: string
  }
  readonly enabledFeatures: readonly {
    readonly key: string
    readonly navigationEnabled: boolean
    readonly navigationOrder: number
    readonly adminNavigationEnabled?: boolean
    readonly extendedNavigationEnabled?: boolean
    readonly extendedNavigationOrder?: number | null
  }[]
  readonly disabledFeatures: readonly {
    readonly key: string
    readonly navigationEnabled: boolean
    readonly navigationOrder: number
    readonly adminNavigationEnabled?: boolean
    readonly extendedNavigationEnabled?: boolean
    readonly extendedNavigationOrder?: number | null
  }[]
  readonly profile: {
    readonly description: string
    readonly email: string
    readonly phone: string
    readonly addressLine: string
    readonly latitude: string
    readonly longitude: string
  }
  readonly seededAt: Date
}

/**
 * Stable test identity shared by database, API, and browser tests.
 * Changing an ID here is a destructive seed migration, not a cosmetic edit.
 */
export const testMunicipality = {
  id: '00000000-0000-4000-8000-000000000001',
  domainId: '00000000-0000-4000-8000-000000000002',
  actor: {
    id: '00000000-0000-4000-8000-000000000003',
    subject: 'user_test_hromada',
    displayName: 'Вигадана адміністраторка громади',
    email: 'admin.hromada@example.test',
    phone: '+380 00 000 10 00',
    seededAuditEventId: '00000000-0000-4000-8000-000000000004',
  },
  key: 'test-hromada',
  name: 'Вигадана тестова громада',
  shortName: 'Вигадана громада',
  regionName: 'Неіснуюча область (тестові дані)',
  timezone: 'Europe/Kyiv',
  theme: 'sirius',
  hostname: 'test.dosvit.localhost',
  defaultFeatureKey: 'municipality-profile',
  logtoOrganizationId: 'org_test_hromada',
  databaseClusterKey: 'local-primary',
  branding: {
    metaTitle: 'Вигадана тестова громада · офіційний тестовий простір',
    metaDescription:
      'Повністю вигаданий опис громади для повторюваної перевірки брендингу DOSVIT.',
    logoObjectId: '47000000-0000-4000-8000-000000000202',
    shareImageObjectId: '47000000-0000-4000-8000-000000000202',
  },
  legacyRoutes: [
    {
      id: '00000000-0000-4000-8000-000000000005',
      fromPath: '/old-news',
      featureKey: 'news',
      toPath: '/news',
    },
  ],
  territorialUnit: {
    id: '30000000-0000-4000-8000-000000000001',
    regionId: '40000000-0000-4000-8000-000000000001',
    districtId: '40000000-0000-4000-8000-000000000003',
    settlementTypeId: '40000000-0000-4000-8000-000000000002',
    name: 'Вигадане тестове місто',
    legacySlug: 'vyhadane-testove-misto',
  },
  enabledFeatures: [
    {
      key: 'municipality-profile',
      navigationEnabled: true,
      navigationOrder: 10,
      adminNavigationEnabled: true,
      extendedNavigationEnabled: true,
      extendedNavigationOrder: 10,
    },
    {
      key: 'static-pages',
      navigationEnabled: true,
      navigationOrder: 20,
      adminNavigationEnabled: true,
      extendedNavigationEnabled: true,
      extendedNavigationOrder: 20,
    },
    {
      key: 'community-structure',
      navigationEnabled: true,
      navigationOrder: 30,
    },
    {
      key: 'enterprises-registry',
      navigationEnabled: true,
      navigationOrder: 40,
    },
    {
      key: 'news',
      navigationEnabled: true,
      navigationOrder: 50,
      adminNavigationEnabled: true,
      extendedNavigationEnabled: true,
      extendedNavigationOrder: 30,
    },
    {
      key: 'documents',
      navigationEnabled: true,
      navigationOrder: 60,
    },
    {
      key: 'links',
      navigationEnabled: true,
      navigationOrder: 70,
    },
    {
      key: 'broadcasts',
      navigationEnabled: true,
      navigationOrder: 80,
    },
    {
      key: 'calendar',
      navigationEnabled: true,
      navigationOrder: 90,
    },
    {
      key: 'landing',
      navigationEnabled: true,
      navigationOrder: 100,
    },
    {
      key: 'economic-profile',
      navigationEnabled: true,
      navigationOrder: 110,
    },
    {
      key: 'services',
      navigationEnabled: true,
      navigationOrder: 120,
    },
    {
      key: 'invest-projects',
      navigationEnabled: true,
      navigationOrder: 130,
    },
    {
      key: 'public-discussions',
      navigationEnabled: true,
      navigationOrder: 140,
    },
    {
      key: 'survey',
      navigationEnabled: true,
      navigationOrder: 150,
    },
    {
      key: 'appeals',
      navigationEnabled: true,
      navigationOrder: 160,
    },
    {
      key: 'petitions',
      navigationEnabled: true,
      navigationOrder: 170,
    },
    {
      key: 'jobs',
      navigationEnabled: true,
      navigationOrder: 180,
    },
    {
      key: 'prozorro-tenders',
      navigationEnabled: true,
      navigationOrder: 190,
    },
    {
      key: 'open-budget',
      navigationEnabled: true,
      navigationOrder: 200,
    },
    {
      key: 'e-data-spending',
      navigationEnabled: true,
      navigationOrder: 210,
    },
    {
      key: 'gender-equality',
      navigationEnabled: true,
      navigationOrder: 220,
    },
    {
      key: 'budget-simulator',
      navigationEnabled: true,
      navigationOrder: 230,
    },
    {
      key: 'participation-budget',
      navigationEnabled: true,
      navigationOrder: 240,
    },
  ],
  disabledFeatures: [],
  profile: {
    description:
      'Це вигадана громада, яка не існує. Вона призначена лише для повторюваних локальних та інтеграційних тестів DOSVIT.',
    email: 'hromada@example.test',
    phone: '+380 00 000 00 00',
    addressLine: 'вул. Прикладна, 1, неіснуючий населений пункт',
    latitude: '0.0000000',
    longitude: '0.0000000',
  },
  seededAt: new Date('2026-01-01T00:00:00.000Z'),
} as const satisfies TestMunicipalitySeed
