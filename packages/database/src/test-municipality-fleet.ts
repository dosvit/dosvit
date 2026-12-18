import {
  type TestMunicipalitySeed,
  testMunicipality,
} from './test-municipality'

export const testMunicipalityVeselka = {
  id: '00000000-0000-4000-8000-000000000101',
  domainId: '00000000-0000-4000-8000-000000000102',
  actor: {
    id: '00000000-0000-4000-8000-000000000103',
    subject: 'user_test_veselka',
    displayName: 'Вигадана адміністраторка Веселки',
    email: 'admin.veselka@example.test',
    phone: '+380 00 000 10 01',
    seededAuditEventId: '00000000-0000-4000-8000-000000000104',
  },
  key: 'test-veselka',
  name: 'Вигадана тестова громада Веселка',
  shortName: 'Вигадана Веселка',
  regionName: 'Неіснуюча область Веселка (тестові дані)',
  timezone: 'Europe/Kyiv',
  theme: 'vega',
  hostname: 'veselka.dosvit.localhost',
  defaultFeatureKey: 'municipality-profile',
  logtoOrganizationId: 'org_test_veselka',
  databaseClusterKey: 'local-primary',
  branding: {
    metaTitle: 'Вигадана Веселка · тестовий простір',
    metaDescription:
      'Повністю вигаданий опис громади Веселка для повторюваних тестів DOSVIT.',
    logoObjectId: '48000000-0000-4000-8000-000000000202',
    shareImageObjectId: '48000000-0000-4000-8000-000000000202',
  },
  legacyRoutes: [
    {
      id: '00000000-0000-4000-8000-000000000105',
      fromPath: '/veselka-news-archive',
      featureKey: 'news',
      toPath: '/news',
    },
  ],
  territorialUnit: {
    id: '30000000-0000-4000-8000-000000000101',
    regionId: '40000000-0000-4000-8000-000000000001',
    districtId: '40000000-0000-4000-8000-000000000003',
    settlementTypeId: '40000000-0000-4000-8000-000000000002',
    name: 'Вигадане місто Веселка',
    legacySlug: 'vyhadane-misto-veselka',
  },
  enabledFeatures: [
    {
      key: 'municipality-profile',
      navigationEnabled: true,
      navigationOrder: 10,
    },
    {
      key: 'static-pages',
      navigationEnabled: true,
      navigationOrder: 20,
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
  disabledFeatures: [
    {
      key: 'invest-projects',
      navigationEnabled: false,
      navigationOrder: 130,
    },
  ],
  profile: {
    description:
      'Це друга вигадана громада. Вона не існує та використовується лише для тестів міграції флоту DOSVIT.',
    email: 'veselka@example.test',
    phone: '+380 00 000 00 01',
    addressLine: 'вул. Веселкова, 2, неіснуючий населений пункт',
    latitude: '0.0000000',
    longitude: '0.0000000',
  },
  seededAt: new Date('2026-01-01T00:00:00.000Z'),
} as const satisfies TestMunicipalitySeed

export const testMunicipalityObrii = {
  id: '00000000-0000-4000-8000-000000000201',
  domainId: '00000000-0000-4000-8000-000000000202',
  actor: {
    id: '00000000-0000-4000-8000-000000000203',
    subject: 'user_test_obrii',
    displayName: 'Вигаданий адміністратор Обрію',
    email: 'admin.obrii@example.test',
    phone: '+380 00 000 10 02',
    seededAuditEventId: '00000000-0000-4000-8000-000000000204',
  },
  key: 'test-obrii',
  name: 'Вигадана тестова громада Обрій',
  shortName: 'Вигаданий Обрій',
  regionName: 'Неіснуюча область Обрій (тестові дані)',
  timezone: 'Europe/Kyiv',
  theme: 'altair',
  hostname: 'obrii.dosvit.localhost',
  defaultFeatureKey: 'municipality-profile',
  logtoOrganizationId: 'org_test_obrii',
  databaseClusterKey: 'local-primary',
  branding: {
    metaTitle: 'Вигаданий Обрій · тестовий простір',
    metaDescription:
      'Повністю вигаданий опис громади Обрій для повторюваних тестів DOSVIT.',
    logoObjectId: '49000000-0000-4000-8000-000000000202',
    shareImageObjectId: '49000000-0000-4000-8000-000000000202',
  },
  legacyRoutes: [
    {
      id: '00000000-0000-4000-8000-000000000205',
      fromPath: '/obrii-news-archive',
      featureKey: 'news',
      toPath: '/news',
    },
  ],
  territorialUnit: {
    id: '30000000-0000-4000-8000-000000000201',
    regionId: '40000000-0000-4000-8000-000000000001',
    districtId: '40000000-0000-4000-8000-000000000003',
    settlementTypeId: '40000000-0000-4000-8000-000000000002',
    name: 'Вигадане місто Обрій',
    legacySlug: 'vyhadane-misto-obrii',
  },
  enabledFeatures: [
    {
      key: 'municipality-profile',
      navigationEnabled: true,
      navigationOrder: 10,
    },
    {
      key: 'static-pages',
      navigationEnabled: true,
      navigationOrder: 20,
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
  ],
  disabledFeatures: [
    {
      key: 'public-discussions',
      navigationEnabled: false,
      navigationOrder: 110,
    },
    {
      key: 'survey',
      navigationEnabled: false,
      navigationOrder: 120,
    },
    {
      key: 'appeals',
      navigationEnabled: false,
      navigationOrder: 130,
    },
    {
      key: 'petitions',
      navigationEnabled: false,
      navigationOrder: 140,
    },
    {
      key: 'jobs',
      navigationEnabled: false,
      navigationOrder: 150,
    },
    {
      key: 'prozorro-tenders',
      navigationEnabled: false,
      navigationOrder: 160,
    },
    {
      key: 'open-budget',
      navigationEnabled: false,
      navigationOrder: 170,
    },
    {
      key: 'e-data-spending',
      navigationEnabled: false,
      navigationOrder: 210,
    },
    {
      key: 'gender-equality',
      navigationEnabled: false,
      navigationOrder: 220,
    },
    {
      key: 'budget-simulator',
      navigationEnabled: false,
      navigationOrder: 230,
    },
    {
      key: 'participation-budget',
      navigationEnabled: false,
      navigationOrder: 240,
    },
  ],
  profile: {
    description:
      'Це третя вигадана громада. Вона не існує та використовується лише для тестів відновлення міграцій DOSVIT.',
    email: 'obrii@example.test',
    phone: '+380 00 000 00 02',
    addressLine: 'вул. Обрійна, 3, неіснуючий населений пункт',
    latitude: '0.0000000',
    longitude: '0.0000000',
  },
  seededAt: new Date('2026-01-01T00:00:00.000Z'),
} as const satisfies TestMunicipalitySeed

export const testMunicipalities = [
  testMunicipality,
  testMunicipalityVeselka,
  testMunicipalityObrii,
] as const satisfies readonly [
  TestMunicipalitySeed,
  TestMunicipalitySeed,
  TestMunicipalitySeed,
]
