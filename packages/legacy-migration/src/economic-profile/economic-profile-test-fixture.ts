import { createHash } from 'node:crypto'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import {
  economicProfileBeta5BusinessTableNames,
  economicProfileBeta5BusinessTableNamesChecksum,
  economicProfileBeta5SchemaFingerprint,
  economicProfileBeta5SourceIdentity,
} from './economic-profile-schema-inventory'
import {
  economicProfileSourceEvidence,
  expectedEconomicProfileRootRowCounts,
  verifyEconomicProfileSourceExport,
} from './economic-profile-source'
import type { EconomicProfileSourceExport } from './economic-profile-source-schema'
import { economicProfileServingVersion } from './economic-profile-version'

const timestamp = '2026-01-01T00:00:00.000Z'
const municipalityId = '00000000-0000-4000-8000-000000000001'
const territorialUnitId = '10000000-0000-4000-8000-000000000001'
const imageBytes = new TextEncoder().encode('fictional-economic-profile-image')
const documentBytes = new TextEncoder().encode(
  'fictional-economic-profile-strategy',
)
const brotherCityImageBytes = new TextEncoder().encode(
  'fictional-economic-profile-brother-city-image',
)
const financialSourceLogoBytes = new TextEncoder().encode(
  'fictional-economic-profile-financial-source-logo',
)
const economicDevelopmentBytes = new TextEncoder().encode(
  'fictional-economic-profile-economic-development',
)
const serviceImprovementBytes = new TextEncoder().encode(
  'fictional-economic-profile-service-improvement',
)
const freeLandBytes = new TextEncoder().encode(
  'fictional-economic-profile-free-land',
)
const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')
const item = (id: string, position: number) => ({
  id,
  position,
  createdAt: timestamp,
  updatedAt: timestamp,
})
const translated = (id: string, position: number) => ({
  ...item(id, position),
  translationId: `${id}-uk`,
  translationLang: 'uk' as const,
})
const address = {
  id: 'address-1',
  lat: 49.12,
  lon: 31.24,
  postcode: '00001',
  country: 'Україна',
  country_code: 'UA',
  city: 'Вигадане',
  state: 'Тестова область',
  district: 'Тестовий район',
  street: 'вул. Тестова',
  building: '1',
  apartment: null,
  createdAt: timestamp,
  updatedAt: timestamp,
}

const root = <Content>(
  sectionKey: EconomicProfileSourceExport['sections'][number]['sectionKey'],
  sourceRoot: EconomicProfileSourceExport['sections'][number]['sourceRoot'],
  sourceRootId: string,
  content: Content,
) => ({
  sectionKey,
  sourceRoot,
  sourceRootId,
  sourceCreatedAt: timestamp,
  sourceUpdatedAt: timestamp,
  content,
})

const sections = [
  root('general', 'General', 'general-1', {
    foundationYear: 1648,
    legalEntitiesNumber: 0,
    agriculturalSquare: 12.5,
    livingSquare: null,
    recreationalSquare: 0,
    forestsSquare: 3.25,
    aquaSquare: 1,
    distanceToRegionalCenter: 42.5,
    culturalInstitutionsNumber: 1,
    educationalInstitutionsNumber: 2,
    healthcareInstitutionsNumber: 0,
  }),
  root('description', 'General', 'general-1', {
    translationId: 'general-translation-uk',
    translationLang: 'uk' as const,
    historicBrief: '<p>Цілком вигадана історія громади.</p>',
    traditions: [
      { position: 0, value: 'Ярмарок тестових ремесел' },
      { position: 1, value: 'День вигаданої громади' },
    ],
    locationDescription: '<p>У центрі тестової області.</p>',
    regionalMeaning: null,
    historyTimeline: [
      {
        ...translated('timeline-1', 0),
        date: '1648 рік',
        excerpt: '<p>Непублічний уривок.</p>',
        body: '<p>Перша вигадана письмова згадка.</p>',
        images: [
          {
            ...item('timeline-image-1', 0),
            fileId: 'file-image',
          },
        ],
      },
    ],
    brotherCities: [
      {
        ...translated('brother-city-1', 0),
        title: 'Місто Прикладне',
        country: 'Уявна країна',
        collaboration: '<p>Обмін вигаданими практиками.</p>',
        url: 'https://example.invalid/brother-city',
        imageFileId: 'file-brother',
      },
    ],
  }),
  root('strategy', 'General', 'general-1', {
    translationId: 'general-translation-uk',
    translationLang: 'uk' as const,
    selfPositioning: '<p>Стійка громада для кожного.</p>',
    mainValues: [
      { position: 0, value: 'Відкритість' },
      { position: 1, value: 'Взаємодопомога' },
    ],
    economicalActivity: '<p>Агропереробка та цифрові послуги.</p>',
    strategyBriefFileId: 'file-strategy',
    economicalDevelopmentFileId: 'file-economic-development',
    serviceImprovementFileId: 'file-service-improvement',
    targets: [
      {
        ...translated('strategic-target-1', 0),
        order: 0,
        title: 'Сильна місцева економіка',
        tactics: [
          {
            ...translated('tactical-target-1', 0),
            order: 0,
            title: 'Підтримати підприємців',
            actions: '<p>Створити консультаційний центр.</p>',
          },
        ],
      },
    ],
    financialSources: [
      {
        ...translated('financial-source-1', 0),
        title: 'Вигаданий фонд розвитку',
        collaboration: '<p>Підтримка тестових ініціатив.</p>',
        url: 'https://example.invalid/fund',
        logoFileId: 'file-financial-logo',
      },
    ],
  }),
  root('land-resources', 'LandFund', 'land-fund-1', {
    translationId: 'land-fund-translation-uk',
    translationLang: 'uk' as const,
    categories: [
      {
        ...translated('land-category-1', 0),
        title: 'Сільськогосподарські землі',
        square: 0,
        groups: [
          {
            ...translated('land-group-1', 0),
            title: 'Рілля',
            area: 10.25,
          },
        ],
      },
    ],
    freeLandFileId: 'file-free-land',
    commercial: [
      {
        ...translated('commercial-land-1', 0),
        title: 'Тестова ділянка',
        predestination: 'Легке виробництво',
        square: 2.5,
        no: 'TEST-1',
        generalPlan: null,
        possibleElectricPower: 0,
        possibleGas: false,
      },
    ],
  }),
  root('population', 'Population+Migration', 'population-1', {
    translationId: 'population-translation-uk',
    translationLang: 'uk' as const,
    demographicTrends: '<p>Населення залишається стабільним.</p>',
    stats: [
      {
        ...item('population-stat-1', 0),
        year: 2025,
        number: 0,
        median: null,
        density: 12.5,
        growth: 0,
      },
    ],
    ages: [
      {
        ...item('age-stat-1', 0),
        ageGroupId: 'age-group-1',
        from: 0,
        to: 17,
        color: '#112233',
        malesCount: 10,
        malesPercent: 50,
        femalesCount: 10,
        femalesPercent: 50,
      },
    ],
    unitsPopulation: [
      {
        ...item('unit-population-1', 0),
        unit: 'legacy-unit-1',
        year: 2025,
        number: 20,
      },
    ],
    ethnicities: [],
    confessions: [],
    migrationRootId: 'migration-1',
    migrationStats: [
      {
        ...item('migration-stat-1', 0),
        year: 2025,
        immigrated: 0,
        emmigrated: 1,
        localImmigrated: null,
        born: 2,
        died: 1,
      },
    ],
    migrationCountries: [],
  }),
  root('workforce', 'WorkForce', 'workforce-1', {
    ableBodiedPopulation: 100,
    ableBodiedPopulationYearly: [
      { ...item('able-bodied-1', 0), year: 2025, number: 100 },
    ],
    numberOfWorking: 80,
    comfortSalary: 0,
    employmentAreas: [
      {
        ...translated('employment-area-1', 0),
        title: 'Послуги',
        value: 40,
        percent: 50,
      },
    ],
    workersEducation: [
      {
        ...translated('workers-education-1', 0),
        alias: 'higher',
        education: 'Вища',
        value: 20,
        percent: 25,
      },
    ],
    dailyMigration: 0,
    selfEmployed: 5,
    unemploymentRootId: 'unemployment-1',
    unemploymentStats: [
      {
        ...item('unemployment-stat-1', 0),
        sex: 'MALE' as const,
        ageGroupId: 'unemployment-age-1',
        from: 18,
        to: 60,
        value: 2,
        percent: 2.5,
      },
    ],
    unemploymentMeanDurations: [],
    meanSalaries: [
      {
        ...item('mean-salary-1', 0),
        unit: 'legacy-unit-1',
        stats: [
          {
            ...item('mean-salary-stat-1', 0),
            year: 2025,
            value: 15_000,
          },
        ],
      },
    ],
    unemploymentByUnit: [],
    employmentSpheres: [],
  }),
  root('markets', 'Markets', 'markets-1', {
    tradingArea: 0,
    tradingCompanies: 2,
    localEconomicSupport: '<p>Консультації для підприємців.</p>',
    marketsRegistered: 1,
    registeredMarketsArea: 12.5,
    groceryStores: 3,
    otherStores: 0,
    entertainmentCenters: 1,
    supermarkets: 1,
    caterings: 2,
    biggestEmployers: [
      {
        ...translated('employer-1', 0),
        title: 'Вигаданий роботодавець',
        activityKinds: 'Тестування',
        employees: 10,
        location: address,
      },
    ],
  }),
  root('economic-base', 'Basis', 'basis-1', {
    translationId: 'basis-translation-uk',
    translationLang: 'uk' as const,
    overview: '<p>Економіка громади диверсифікована.</p>',
    forecast: null,
    production: [
      {
        ...translated('production-category-1', 0),
        alias: 'services',
        title: 'Послуги',
        stats: [{ ...item('production-stat-1', 0), year: 2025, value: 0 }],
      },
    ],
    investements: [
      {
        ...translated('investment-1', 0),
        title: 'Тестовий центр',
        description: '<p>Вигаданий інвестиційний проєкт.</p>',
        location: address,
        yearFrom: 2025,
        yearTo: 2026,
        worth: 0,
        financeTotal: 0,
        financeDFRR: null,
        financeMB: 0,
        financeOther: 0,
      },
    ],
    businesses: [
      {
        ...translated('business-1', 0),
        category: 'Малі підприємства',
        number: 0,
      },
    ],
    exports: [],
    subjects: [],
    bigCompanies: [],
  }),
  root('environment', 'Society', 'society-1', {
    translationId: 'society-translation-uk',
    translationLang: 'uk' as const,
    environmentalStrategy: '<p>Зменшити утворення відходів.</p>',
    commercialBuildDevelopment: [
      {
        ...translated('build-stat-commercial-1', 0),
        type: 'Комерційна',
        ownershipType: 'COMMUNAL' as const,
        objectsCount: 0,
        averageMeterPrice: 0,
        ocupied: 0,
        free: 1,
        notFinished: 0,
      },
    ],
    livingBuildDevelopment: [],
    housingStock: [],
  }),
  root('quality-of-life', 'Society', 'society-1', {
    educationalInstitutions: [
      {
        ...translated('education-institution-1', 0),
        type: 'preSchool',
        number: 0,
        comment: null,
      },
    ],
    counts: { fireStations: 0, policeStations: 1, massMediaNumber: null },
    communications: [
      {
        ...translated('communications-1', 0),
        title: 'Тестовий оператор',
        head: 'Ірина Вигадана',
        phone: '+380000000000',
        address,
        clients: 0,
      },
    ],
    financials: [],
    schools: [],
    culturalBuildingsCapacity: [],
    sportObjects: [],
  }),
  root('transport', 'Infrastructure', 'infrastructure-1', {
    generalRoadsTotal: 0,
    generalRigidRoadsTotal: null,
    railwayStations: [
      {
        ...translated('railway-station-1', 0),
        name: 'Тестова станція',
        body: '<p>Умовний опис станції.</p>',
      },
    ],
    autoStations: [],
  }),
  root('utilities', 'Infrastructure', 'infrastructure-1', {
    translationId: 'infrastructure-translation-uk',
    translationLang: 'uk' as const,
    waterSupply: {
      id: 'water-supply-1',
      networkLength: null,
      volume: 0,
      wasteNetworkLength: 1.25,
      drinkWaterConsumptionTotal: 0,
      translationId: 'water-supply-translation-uk',
      translationLang: 'uk' as const,
      type: '<p>Централізоване.</p>',
      quality: null,
      state: '<p>Задовільний.</p>',
    },
    sewerage: null,
    heatSupply: {
      id: 'heat-supply-1',
      networkLengthTotal: 0,
      networkLengthForPopulation: 0,
      networkLengthForEnterprises: null,
    },
    electricitySupplyId: 'electricity-supply-1',
    electricityConsumption: [
      {
        ...item('electricity-consumption-1', 0),
        year: 2025,
        kwts: 0,
      },
    ],
    gasSupply: null,
    householdsWithWasteUtilization: 0,
    wasteSortingStations: 0,
    wasteUtilization: '<p>Роздільний збір.</p>',
    wasteGrounds: null,
  }),
] as unknown as EconomicProfileSourceExport['sections']

const sourceFile = (
  id: string,
  filename: string,
  detectedMediaType: 'application/pdf' | 'image/png',
  bytes: Uint8Array,
): EconomicProfileSourceExport['assets']['files'][number] => ({
  id,
  path: `/legacy/economic-profile/${filename}`,
  filename,
  mimetype: detectedMediaType,
  encoding: '7bit',
  size: bytes.byteLength,
  createdAt: timestamp,
  updatedAt: timestamp,
  sourceObject: {
    storageArea: 'legacy-economic-profile',
    objectKey: `test-hromada/${filename}`,
    byteSize: bytes.byteLength,
    sha256: sha256(bytes),
    detectedMediaType,
    snapshotStable: true,
  },
})

const files: EconomicProfileSourceExport['assets']['files'] = [
  sourceFile(
    'file-brother',
    'brother-city.png',
    'image/png',
    brotherCityImageBytes,
  ),
  sourceFile(
    'file-economic-development',
    'economic-development.pdf',
    'application/pdf',
    economicDevelopmentBytes,
  ),
  sourceFile(
    'file-financial-logo',
    'financial-source.png',
    'image/png',
    financialSourceLogoBytes,
  ),
  sourceFile(
    'file-free-land',
    'free-land.pdf',
    'application/pdf',
    freeLandBytes,
  ),
  sourceFile('file-image', 'timeline.png', 'image/png', imageBytes),
  sourceFile(
    'file-service-improvement',
    'service-improvement.pdf',
    'application/pdf',
    serviceImprovementBytes,
  ),
  sourceFile('file-strategy', 'strategy.pdf', 'application/pdf', documentBytes),
]

const bindings: EconomicProfileSourceExport['assets']['bindings'] = [
  {
    sectionKey: 'description',
    itemLegacyId: 'brother-city-1',
    role: 'brother-city-image',
    position: 0,
    fileId: 'file-brother',
    sourceRelation: 'BrotherCity.image',
    alt: 'Вигадане місто-партнер',
    caption: null,
  },
  {
    sectionKey: 'description',
    itemLegacyId: 'timeline-1',
    role: 'timeline-image',
    position: 0,
    fileId: 'file-image',
    sourceEdgeLegacyId: 'timeline-image-1',
    sourceRelation: 'HistoryTimelineEntry.images.file',
    alt: 'Вигадана історична світлина',
    caption: null,
  },
  {
    sectionKey: 'land-resources',
    itemLegacyId: 'root',
    role: 'free-land-document',
    position: 0,
    fileId: 'file-free-land',
    sourceRelation: 'LandFundTranslation.freeLand',
    alt: null,
    caption: 'Вільні землі вигаданої громади',
  },
  {
    sectionKey: 'strategy',
    itemLegacyId: 'financial-source-1',
    role: 'financial-source-logo',
    position: 0,
    fileId: 'file-financial-logo',
    sourceRelation: 'FinancialSource.logo',
    alt: 'Логотип вигаданого фонду',
    caption: null,
  },
  {
    sectionKey: 'strategy',
    itemLegacyId: 'root',
    role: 'local-economic-development-document',
    position: 0,
    fileId: 'file-economic-development',
    sourceRelation: 'GeneralTranslation.economicalDevelopment',
    alt: null,
    caption: 'План місцевого економічного розвитку',
  },
  {
    sectionKey: 'strategy',
    itemLegacyId: 'root',
    role: 'service-improvement-document',
    position: 0,
    fileId: 'file-service-improvement',
    sourceRelation: 'GeneralTranslation.serviceImprovement',
    alt: null,
    caption: 'План покращення послуг',
  },
  {
    sectionKey: 'strategy',
    itemLegacyId: 'root',
    role: 'strategy-document',
    position: 0,
    fileId: 'file-strategy',
    sourceRelation: 'GeneralTranslation.strategyBrief',
    alt: null,
    caption: 'Стратегія вигаданої громади',
  },
]

const content = {
  sections,
  assets: { files, bindings },
  territorialUnitMappings: [
    { legacyId: 'legacy-unit-1', targetId: territorialUnitId },
  ],
  exceptions: [],
} satisfies Pick<
  EconomicProfileSourceExport,
  'sections' | 'assets' | 'territorialUnitMappings' | 'exceptions'
>
const evidence = economicProfileSourceEvidence(content)

export const fictionalEconomicProfileBeta5Export: EconomicProfileSourceExport =
  {
    manifest: {
      format: 'dosvit-economic-profile-export/v1',
      snapshotKind: 'full',
      collectorVersion: 'economic-profile-collector/1',
      snapshotIsolation: 'REPEATABLE READ',
      municipalityId,
      featureAssignment: 'active',
      sourceDatabase: 'legacy_economic_profile_test_hromada',
      sourceVersion: economicProfileServingVersion,
      sourceCommit: economicProfileBeta5SourceIdentity.sourceCommit,
      sourceRootTree: economicProfileBeta5SourceIdentity.sourceRootTree,
      datamodelTreeFingerprint:
        economicProfileBeta5SourceIdentity.datamodelTree,
      capturedAt: timestamp,
      sourceTimezone: 'Europe/Kyiv',
      mysqlSessionTimeZone: '+00:00',
      schemaInventoryFingerprint: economicProfileBeta5SchemaFingerprint,
      tableEnvelope: {
        format: 'dosvit-prisma1-table-envelope/v1',
        businessTableNames: economicProfileBeta5BusinessTableNames,
        businessTableNamesChecksum:
          economicProfileBeta5BusinessTableNamesChecksum,
        rootRowCounts: expectedEconomicProfileRootRowCounts(content),
        snapshotRowsChecksum: evidence.tableSnapshotRowsChecksum,
      },
      unexpectedBusinessTables: [],
      abandonedPrefixedTables: [],
      contentManifest: {
        sectionKeys: [
          'general',
          'description',
          'strategy',
          'land-resources',
          'population',
          'workforce',
          'markets',
          'economic-base',
          'environment',
          'quality-of-life',
          'transport',
          'utilities',
        ],
        sectionCount: 12,
        sectionsChecksum: evidence.sectionsChecksum,
      },
      assetManifest: {
        fileCount: files.length,
        bindingCount: bindings.length,
        totalBytes: evidence.totalAssetBytes,
        filesChecksum: evidence.filesChecksum,
        bindingsChecksum: evidence.bindingsChecksum,
      },
      referenceManifest: {
        territorialUnitMappingCount: content.territorialUnitMappings.length,
        territorialUnitMappingsChecksum: evidence.mappingsChecksum,
      },
      exceptionManifest: {
        count: 0,
        checksum: evidence.exceptionsChecksum,
      },
    },
    ...content,
  }

export const verifiedFictionalEconomicProfileBeta5Source =
  verifyEconomicProfileSourceExport(fictionalEconomicProfileBeta5Export)

export const fictionalEconomicProfileBeta5AssetBytes = new Map<
  string,
  Uint8Array
>([
  ['test-hromada/brother-city.png', brotherCityImageBytes],
  ['test-hromada/economic-development.pdf', economicDevelopmentBytes],
  ['test-hromada/financial-source.png', financialSourceLogoBytes],
  ['test-hromada/free-land.pdf', freeLandBytes],
  ['test-hromada/timeline.png', imageBytes],
  ['test-hromada/service-improvement.pdf', serviceImprovementBytes],
  ['test-hromada/strategy.pdf', documentBytes],
])

export const fictionalEconomicProfileBeta5Checksum = checksumJson(
  fictionalEconomicProfileBeta5Export as unknown as JsonValue,
)
