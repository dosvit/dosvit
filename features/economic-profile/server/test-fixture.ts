import { createHash } from 'node:crypto'
import type {
  EconomicProfileCoreProjection,
  EconomicProfileSectionPayload,
} from '@dosvit/contracts/economic-profile'
import { economicProfileSectionPayloadSchema } from '@dosvit/contracts/economic-profile'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import {
  deterministicTestObjectSha256,
  normalizeDeterministicTestObjectIdentity,
} from '@dosvit/stored-objects/test-fixture-content'

import type {
  EconomicProfileAssetSeed,
  EconomicProfileRepositorySeed,
  EconomicProfileStoredObjectSeed,
} from './repository'

export const economicProfileFixtureTimestamp = new Date(
  '2026-01-01T00:00:00.000Z',
)

type FixtureConfiguration = {
  readonly namespace: string
  readonly host: string
  readonly token: string
  readonly mode: 'full' | 'sparse' | 'disabled'
  readonly featureEnabled: boolean
}

const fixtureConfigurations: Readonly<Record<string, FixtureConfiguration>> = {
  '00000000-0000-4000-8000-000000000001': {
    namespace: '00000000-0000-4000-8000-000000000001',
    host: 'test.dosvit.localhost',
    token: 'hromada',
    mode: 'full',
    featureEnabled: true,
  },
  '00000000-0000-4000-8000-000000000101': {
    namespace: '00000000-0000-4000-8000-000000000101',
    host: 'veselka.dosvit.localhost',
    token: 'veselka',
    mode: 'sparse',
    featureEnabled: true,
  },
  '00000000-0000-4000-8000-000000000201': {
    namespace: '00000000-0000-4000-8000-000000000201',
    host: 'obrii.dosvit.localhost',
    token: 'obrii',
    mode: 'disabled',
    featureEnabled: false,
  },
}

export type EconomicProfileTestFixture = EconomicProfileRepositorySeed & {
  readonly host: string
  readonly featureEnabled: boolean
  readonly coreProjection: EconomicProfileCoreProjection
}

const fixtureId = (
  configuration: FixtureConfiguration,
  suffix: number,
): string => {
  const namespaceBytes = Buffer.from(
    configuration.namespace.replaceAll('-', ''),
    'hex',
  )
  const hash = createHash('sha1')
    .update(namespaceBytes)
    .update(`economic-profile:${fixtureIdentity(suffix)}`, 'utf8')
    .digest('hex')
  const variantByte = ((Number.parseInt(hash.slice(16, 18), 16) & 0x3f) | 0x80)
    .toString(16)
    .padStart(2, '0')
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `5${hash.slice(13, 16)}`,
    `${variantByte}${hash.slice(18, 20)}`,
    hash.slice(20, 32),
  ].join('-')
}

const fixtureIdentity = (suffix: number): string => {
  if (suffix >= 101 && suffix <= 109) {
    return `description:item:${suffix}`
  }
  if (suffix >= 110 && suffix <= 119) {
    return `strategy:item:${suffix}`
  }
  if (suffix >= 120 && suffix <= 129) {
    return `land-resources:item:${suffix}`
  }
  if (suffix >= 130 && suffix <= 139) {
    return `population:item:${suffix}`
  }
  if (suffix >= 140 && suffix <= 159) {
    return `workforce:item:${suffix}`
  }
  if (suffix >= 160 && suffix <= 169) {
    return `markets:item:${suffix}`
  }
  if (suffix >= 170 && suffix <= 179) {
    return `economic-base:item:${suffix}`
  }
  if (suffix >= 180 && suffix <= 189) {
    return `environment:item:${suffix}`
  }
  if (suffix >= 190 && suffix <= 199) {
    return `quality-of-life:item:${suffix}`
  }
  if (suffix >= 200 && suffix <= 209) {
    return `transport:item:${suffix}`
  }
  if (suffix >= 210 && suffix <= 219) {
    return `utilities:item:${suffix}`
  }
  if (suffix >= 501 && suffix <= 503) {
    return `description:asset-binding:${suffix}`
  }
  if (suffix >= 504 && suffix <= 507) {
    return `strategy:asset-binding:${suffix}`
  }
  if (suffix === 508) {
    return `land-resources:asset-binding:${suffix}`
  }
  if (suffix >= 601 && suffix <= 603) {
    return `description:stored-object:${suffix}`
  }
  if (suffix >= 604 && suffix <= 607) {
    return `strategy:stored-object:${suffix}`
  }
  if (suffix === 608) {
    return `land-resources:stored-object:${suffix}`
  }
  throw new Error(`Unknown Economic Profile fixture identity ${suffix}.`)
}

const paragraph = (text: string): TiptapDocument => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text }],
    },
  ],
})

const address = {
  displayLabel: 'вул. Тестова, 1, Вигадане',
  postcode: '00001',
  country: 'Україна',
  countryCode: 'UA',
  region: 'Тестова область',
  district: 'Тестовий район',
  locality: 'Вигадане',
  street: 'вул. Тестова',
  building: '1',
  apartment: null,
  latitude: 49.12,
  longitude: 31.24,
} as const

const buildFullPayloads = (
  configuration: FixtureConfiguration,
  territorialUnitId: string,
): EconomicProfileSectionPayload[] => {
  const id = (suffix: number): string => fixtureId(configuration, suffix)
  const assetId = (suffix: number): string => fixtureId(configuration, suffix)

  return economicProfileSectionPayloadSchema.array().parse([
    {
      kind: 'general',
      foundationYear: 1648,
      legalEntitiesCount: 127,
      areas: {
        agriculturalSquareKilometres: '123.45',
        residentialSquareKilometres: '7.25',
        recreationalSquareKilometres: '0',
        forestSquareKilometres: '18.4',
        waterSquareKilometres: '2.01',
      },
      distanceToRegionalCentreKilometres: '42.5',
      institutionCounts: {
        cultural: 4,
        educational: 7,
        healthcare: 0,
      },
      entrepreneursCount: 86,
    },
    {
      kind: 'description',
      history: paragraph('Громада має цілком вигадану, але багату історію.'),
      traditions: [
        { id: id(101), position: 0, value: 'Щорічний ярмарок ремесел' },
      ],
      location: paragraph('Громада розташована у центрі тестової області.'),
      regionalSignificance: paragraph(
        'Є демонстраційним центром для перевірки міграції даних.',
      ),
      timeline: [
        {
          id: id(102),
          position: 0,
          dateText: '1648 рік',
          excerpt: paragraph(
            'Цей уривок збережений для адміністратора й не публікується.',
          ),
          body: paragraph('Перша письмова згадка про вигадане поселення.'),
          imageAssetIds: [assetId(501), assetId(502)],
        },
      ],
      brotherCities: [
        {
          id: id(103),
          position: 0,
          title: 'Тестбург',
          country: 'Уявна країна',
          collaboration: paragraph(
            'Обмін досвідом у сфері електронних послуг.',
          ),
          url: 'https://partner.example.test',
          imageAssetId: assetId(503),
        },
      ],
    },
    {
      kind: 'strategy',
      vision: paragraph('Комфортна й стійка громада для кожного мешканця.'),
      values: [
        { id: id(111), position: 0, value: 'Відкритість' },
        { id: id(112), position: 1, value: 'Взаємоповага' },
      ],
      economicActivity: paragraph(
        'Малі виробництва, агропереробка та цифрові послуги.',
      ),
      documents: {
        strategy: assetId(504),
        localEconomicDevelopment: assetId(505),
        serviceImprovement: assetId(506),
      },
      targets: [
        {
          id: id(113),
          position: 0,
          title: 'Сильна місцева економіка',
          tactics: [
            {
              id: id(114),
              position: 0,
              title: 'Підтримати підприємців',
              actions: paragraph('Створити консультаційний центр.'),
            },
          ],
        },
      ],
      financialSources: [
        {
          id: id(115),
          position: 0,
          title: 'Вигаданий фонд розвитку',
          collaboration: paragraph(
            'Збережена непублічна інформація про співпрацю.',
          ),
          url: 'https://fund.example.test',
          logoAssetId: assetId(507),
        },
      ],
    },
    {
      kind: 'land-resources',
      categories: [
        {
          id: id(121),
          position: 0,
          title: 'Сільськогосподарські землі',
          fallbackAreaHectares: '15.25',
          groups: [
            {
              id: id(122),
              position: 0,
              title: 'Рілля',
              areaHectares: '10.10',
            },
            {
              id: id(123),
              position: 1,
              title: 'Пасовища',
              areaHectares: '5.15',
            },
          ],
        },
        {
          id: id(124),
          position: 1,
          title: 'Землі запасу',
          fallbackAreaHectares: '0',
          groups: [],
        },
      ],
      freeLandDocumentAssetId: assetId(508),
      commercialParcels: [
        {
          id: id(125),
          position: 0,
          title: 'Ділянка біля тестової дороги',
          intendedUse: 'Легке виробництво',
          areaHectares: '2.75',
          number: 'TEST-001',
          generalPlan: 'Виробнича зона',
          possibleElectricPower: 250,
          possibleGas: false,
        },
      ],
    },
    {
      kind: 'population',
      yearly: [
        {
          id: id(131),
          position: 0,
          year: 2014,
          residents: 10_210,
          medianText: '38 років',
          density: '61.2',
          growthPercent: '-1.5',
        },
        {
          id: id(132),
          position: 1,
          year: 2020,
          residents: 10_050,
          medianText: '39 років',
          density: '60.3',
          growthPercent: '0',
        },
        {
          id: id(133),
          position: 2,
          year: 2026,
          residents: 10_100,
          medianText: null,
          density: '60.6',
          growthPercent: '0.5',
        },
      ],
      demographicTrends: paragraph(
        'Чисельність стабілізується після тривалого скорочення.',
      ),
      ageGroups: [
        {
          id: id(134),
          position: 0,
          fromAge: 0,
          toAge: 17,
          colour: '#de2329',
          maleCount: '840',
          malePercent: '8.32',
          femaleCount: '810',
          femalePercent: '8.02',
        },
      ],
      byTerritorialUnit: [
        {
          id: id(135),
          position: 0,
          territorialUnitId,
          year: 2026,
          residents: 10_100,
        },
      ],
      ethnicities: [
        {
          id: id(136),
          position: 0,
          title: 'Українці',
          percent: '94.5',
        },
      ],
      confessions: [
        {
          id: id(137),
          position: 0,
          title: 'Не вказано',
          percent: '0',
        },
      ],
      migration: {
        yearly: [
          {
            id: id(138),
            position: 0,
            year: 2020,
            immigrated: 84,
            emigrated: 92,
            locallyImmigrated: 11,
            born: 75,
            died: 121,
          },
        ],
        destinations: [
          {
            id: id(139),
            position: 0,
            year: 2020,
            country: 'Польща',
            emigrated: 18,
          },
        ],
      },
    },
    {
      kind: 'workforce',
      ableBodiedCurrent: 6_250,
      ableBodiedYearly: [
        { id: id(141), position: 0, year: 2014, value: 6_400 },
        { id: id(142), position: 1, year: 2026, value: 6_250 },
      ],
      employedCurrent: 5_410,
      comfortableSalary: '18000.50',
      employmentAreas: [
        {
          id: id(143),
          position: 0,
          title: 'Промисловість',
          value: 1_200,
          percent: '22.18',
        },
      ],
      educationLevels: [
        {
          id: id(144),
          position: 0,
          key: 'higher',
          title: 'Вища освіта',
          value: 2_100,
          percent: '38.82',
        },
      ],
      dailyMigration: '315',
      selfEmployed: 0,
      unemployment: {
        groups: [
          {
            id: id(145),
            position: 0,
            sex: 'female',
            fromAge: 18,
            toAge: 34,
            value: '88',
            percent: '1.63',
          },
        ],
        meanDurationYearly: [
          {
            id: id(146),
            position: 0,
            year: 2020,
            duration: '4.5',
          },
        ],
      },
      meanSalariesByUnit: [
        {
          id: id(147),
          position: 0,
          territorialUnitId,
          yearly: [
            {
              id: id(148),
              position: 0,
              year: 2026,
              value: '16250.75',
            },
          ],
        },
      ],
      unemploymentByUnit: [
        {
          id: id(149),
          position: 0,
          territorialUnitId,
          yearly: [
            {
              id: id(150),
              position: 0,
              year: 2020,
              unemployed: 95,
              activePercent: '1.75',
              growthPercent: '-0.2',
            },
          ],
        },
      ],
      employmentSpheres: [
        {
          id: id(151),
          position: 0,
          key: 'manufacturing',
          title: 'Виробництво',
          yearly: [
            {
              id: id(152),
              position: 0,
              year: 2026,
              value: 1_200,
              percent: '22.18',
            },
          ],
        },
      ],
    },
    {
      kind: 'markets',
      tradingArea: '4300.25',
      tradingCompanies: 34,
      localEconomicSupport: paragraph(
        'Працює консультаційна програма для малого бізнесу.',
      ),
      registeredMarkets: 2,
      registeredMarketsArea: '1200',
      groceryStores: 18,
      otherStores: 27,
      entertainmentCentres: 1,
      supermarkets: 3,
      cateringEstablishments: 12,
      biggestEmployers: [
        {
          id: id(161),
          position: 0,
          title: 'ТОВ «Вигадане виробництво»',
          activityKinds: 'Переробка тестової сировини',
          employees: 240,
          address,
        },
      ],
    },
    {
      kind: 'economic-base',
      overview: paragraph('Економіка громади є диверсифікованою.'),
      production: [
        {
          id: id(171),
          position: 0,
          categoryKey: 'industry',
          title: 'Переробна промисловість',
          yearly: [
            {
              id: id(172),
              position: 0,
              year: 2014,
              value: '125.5',
            },
            {
              id: id(173),
              position: 1,
              year: 2026,
              value: '180.75',
            },
          ],
        },
      ],
      forecast: paragraph(
        'Очікується помірне зростання місцевого виробництва.',
      ),
      investments: [
        {
          id: id(174),
          position: 0,
          title: 'Модернізація тестового цеху',
          description: paragraph('Повністю вигаданий інвестиційний проєкт.'),
          address,
          yearFrom: 2020,
          yearTo: 2026,
          worth: '1250000.50',
          financing: {
            total: '1250000.50',
            dfrr: '500000',
            municipalBudget: '250000.50',
            other: '500000',
          },
        },
      ],
      businesses: [
        {
          id: id(175),
          position: 0,
          category: 'Малі підприємства',
          number: 42,
        },
      ],
      exports: [
        {
          id: id(176),
          position: 0,
          category: 'Харчова продукція',
          year: 2020,
          value: '320.4',
        },
      ],
      activitySubjects: [
        {
          id: id(177),
          position: 0,
          parentId: null,
          title: 'Суб’єкти малого бізнесу',
          yearly: [
            {
              id: id(178),
              position: 0,
              year: 2026,
              valueText: '42 зареєстровано',
            },
          ],
        },
      ],
      bigCompanies: [
        {
          id: id(179),
          position: 0,
          title: 'ТОВ «Тестова компанія»',
          employees: 240,
          address,
        },
      ],
    },
    {
      kind: 'environment',
      environmentalStrategy: paragraph(
        'Громада поступово зменшує вплив на довкілля.',
      ),
      commercialConstruction: [
        {
          id: id(181),
          position: 0,
          type: 'Офісні приміщення',
          ownership: 'private',
          objectsCount: 3,
          averageSquareMetrePrice: '850.25',
          occupied: 2,
          free: 1,
          unfinished: 0,
        },
      ],
      residentialConstruction: [
        {
          id: id(182),
          position: 0,
          type: 'Багатоквартирні будинки',
          ownership: 'mixed',
          objectsCount: 2,
          averageSquareMetrePrice: '720.5',
          occupied: 1,
          free: 0,
          unfinished: 1,
        },
      ],
      housingStockYearly: [
        {
          id: id(183),
          position: 0,
          year: 2020,
          privateHousesOccupied: 2_100,
          apartmentHousesOccupied: 43,
          area: '280000.5',
          waterCoverage: '82.5',
          gasCoverage: '75',
          sewerageCoverage: '68.2',
          heatingCoverage: '79.1',
        },
      ],
    },
    {
      kind: 'quality-of-life',
      educationalInstitutions: [
        {
          id: id(191),
          position: 0,
          typeKey: 'middleSchool',
          number: 4,
          comment: 'Одна школа має опорний статус.',
        },
      ],
      counts: {
        fireStations: 1,
        policeStations: 1,
        emergencyUnits: 0,
        residentialBuildings: 2_143,
        osbb: 8,
        healthcareInstitutions: 3,
        medicalSocialInstitutions: 1,
        sanatoriums: 0,
        libraries: 5,
        naturalMonuments: 2,
        architecturalMonuments: 4,
        stadiums: 1,
        sportsPlaces: 7,
        gyms: 3,
        playgrounds: 14,
        hotels: 1,
        cateringEstablishments: 12,
        museums: 1,
        historicalMonuments: 6,
        entertainmentEstablishments: 2,
        massMedia: 1,
      },
      communications: [
        {
          id: id(192),
          position: 0,
          title: 'Тестове поштове відділення',
          head: 'Олена Вигадана',
          phone: '+380000000001',
          address,
          clients: 3_200,
        },
      ],
      financialInstitutions: [
        {
          id: id(193),
          position: 0,
          title: 'Вигаданий банк',
          head: 'Іван Тестовий',
          phone: '+380000000002',
          address,
        },
      ],
      schools: [
        {
          id: id(194),
          position: 0,
          year: 2014,
          metricTitle: 'Учнів у школах — 940',
        },
      ],
      culturalInstitutions: [
        {
          id: id(195),
          position: 0,
          title: 'Будинок культури',
          capacity: 350,
          events: paragraph('Щомісячні вистави та концерти.'),
        },
      ],
      sportsInstitutions: [
        {
          id: id(196),
          position: 0,
          title: 'Спортивна школа',
          monthlyVisitors: 420,
        },
      ],
    },
    {
      kind: 'transport',
      totalRoadLengthKilometres: '145.8',
      hardSurfaceRoadLengthKilometres: '112.4',
      railwayStations: [
        {
          id: id(201),
          position: 0,
          name: 'Станція Вигадана',
          description: paragraph('Дві приміські зупинки щодня.'),
        },
      ],
      busStations: [
        {
          id: id(202),
          position: 0,
          name: 'Автостанція Тестова',
          description: paragraph('Сполучення з обласним центром.'),
        },
      ],
    },
    {
      kind: 'utilities',
      water: {
        networkLengthKilometres: '82.4',
        suppliedVolume: '125.75',
        wastewaterNetworkLengthKilometres: '42.1',
        type: paragraph('Централізоване та свердловинне водопостачання.'),
        quality: paragraph('Відповідає демонстраційним нормативам.'),
        state: paragraph('Потребує планової модернізації.'),
        drinkingConsumption: {
          total: '100.5',
          population: '80.5',
          enterprises: '20',
        },
      },
      sewerage: {
        volume: '74.2',
        networkLengthKilometres: '39.6',
        treatmentPlants: 2,
        networkState: paragraph('Мережа працює стабільно.'),
        treatmentPlantState: paragraph('Одна споруда модернізована.'),
      },
      heat: {
        totalNetworkLengthKilometres: '26.4',
        populationNetworkLengthKilometres: '18.1',
        enterpriseNetworkLengthKilometres: '8.3',
      },
      electricityYearly: [
        {
          id: id(211),
          position: 0,
          year: 2014,
          consumption: '950.25',
          sourceUnit: 'legacy-kW-label',
        },
        {
          id: id(212),
          position: 1,
          year: 2026,
          consumption: '0',
          sourceUnit: 'legacy-kW-label',
        },
      ],
      gas: {
        networkLengthKilometres: '92.7',
        gasifiedHouseholds: 2_800,
      },
      waste: {
        servicedHouseholdsPercent: '88.5',
        sortingStations: 0,
        utilization: paragraph('Запроваджено роздільний збір скла.'),
        disposalGrounds: paragraph(
          'Полігон має чинний демонстраційний паспорт.',
        ),
      },
    },
  ])
}

const buildSparsePayloads = (): EconomicProfileSectionPayload[] =>
  economicProfileSectionPayloadSchema.array().parse([
    {
      kind: 'general',
      foundationYear: null,
      legalEntitiesCount: 0,
      areas: {
        agriculturalSquareKilometres: '0',
        residentialSquareKilometres: null,
        recreationalSquareKilometres: null,
        forestSquareKilometres: null,
        waterSquareKilometres: null,
      },
      distanceToRegionalCentreKilometres: null,
      institutionCounts: {
        cultural: 0,
        educational: null,
        healthcare: null,
      },
      entrepreneursCount: 0,
    },
    {
      kind: 'utilities',
      water: {
        networkLengthKilometres: '0',
        suppliedVolume: null,
        wastewaterNetworkLengthKilometres: null,
        type: null,
        quality: null,
        state: null,
        drinkingConsumption: {
          total: '0',
          population: null,
          enterprises: null,
        },
      },
      sewerage: null,
      heat: {
        totalNetworkLengthKilometres: '0',
        populationNetworkLengthKilometres: null,
        enterpriseNetworkLengthKilometres: null,
      },
      electricityYearly: [],
      gas: null,
      waste: {
        servicedHouseholdsPercent: '0',
        sortingStations: 0,
        utilization: null,
        disposalGrounds: null,
      },
    },
  ])

const objectExtension = (mediaType: string): string =>
  mediaType.startsWith('image/') ? 'webp' : 'pdf'

const buildObjects = (
  configuration: FixtureConfiguration,
  municipalityId: string,
  timestamp: string,
): EconomicProfileStoredObjectSeed[] => {
  const definitions = [
    [601, 'Хроніка-1.webp', 'image/webp', 10_240],
    [602, 'Хроніка-2.webp', 'image/webp', 11_264],
    [603, 'Місто-партнер.webp', 'image/webp', 9_216],
    [604, 'Стратегія.pdf', 'application/pdf', 102_400],
    [605, 'Місцевий-розвиток.pdf', 'application/pdf', 112_640],
    [606, 'Покращення-послуг.pdf', 'application/pdf', 92_160],
    [607, 'Логотип-фонду.webp', 'image/webp', 8_192],
    [608, 'Вільні-землі.pdf', 'application/pdf', 81_920],
  ] as const

  return definitions.map(([suffix, originalName, mediaType, sizeBytes]) => {
    const id = fixtureId(configuration, suffix)
    const extension = objectExtension(mediaType)
    const objectIdentity = normalizeDeterministicTestObjectIdentity({
      objectId: id,
      ownerFeature: 'economic-profile',
      originalName,
      mediaType,
      sizeBytes,
    })
    return {
      id,
      municipalityId,
      ownerFeature: 'economic-profile',
      objectKey: `originals/${municipalityId}/economic-profile/${id}.${extension}`,
      originalName,
      mediaType,
      sizeBytes: objectIdentity.sizeBytes,
      sha256: deterministicTestObjectSha256(objectIdentity),
      state: 'ready',
      downloadUrl: `https://objects.${configuration.token}.example.test/economic-profile/${id}/download`,
      imageUrl: mediaType.startsWith('image/')
        ? `https://objects.${configuration.token}.example.test/economic-profile/${id}/image`
        : null,
      createdAt: timestamp,
      readyAt: timestamp,
      retiredAt: null,
      deletedAt: null,
    }
  })
}

const buildAssets = (
  configuration: FixtureConfiguration,
  timestamp: string,
): EconomicProfileAssetSeed[] => {
  const id = (suffix: number): string => fixtureId(configuration, suffix)
  return [
    {
      id: id(501),
      sectionKey: 'description',
      itemKey: id(102),
      role: 'timeline-image',
      position: 0,
      storedObjectId: id(601),
      alt: 'Вигадана історична світлина',
      caption: 'Перша тестова світлина хроніки',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: id(502),
      sectionKey: 'description',
      itemKey: id(102),
      role: 'timeline-image',
      position: 1,
      storedObjectId: id(602),
      alt: 'Друга вигадана історична світлина',
      caption: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: id(503),
      sectionKey: 'description',
      itemKey: id(103),
      role: 'brother-city-image',
      position: 0,
      storedObjectId: id(603),
      alt: 'Панорама міста-партнера',
      caption: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: id(504),
      sectionKey: 'strategy',
      itemKey: 'root',
      role: 'strategy-document',
      position: 0,
      storedObjectId: id(604),
      alt: null,
      caption: 'Стратегія розвитку',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: id(505),
      sectionKey: 'strategy',
      itemKey: 'root',
      role: 'local-economic-development-document',
      position: 0,
      storedObjectId: id(605),
      alt: null,
      caption: 'План місцевого економічного розвитку',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: id(506),
      sectionKey: 'strategy',
      itemKey: 'root',
      role: 'service-improvement-document',
      position: 0,
      storedObjectId: id(606),
      alt: null,
      caption: 'План покращення послуг',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: id(507),
      sectionKey: 'strategy',
      itemKey: id(115),
      role: 'financial-source-logo',
      position: 0,
      storedObjectId: id(607),
      alt: 'Логотип вигаданого фонду',
      caption: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: id(508),
      sectionKey: 'land-resources',
      itemKey: 'root',
      role: 'free-land-document',
      position: 0,
      storedObjectId: id(608),
      alt: null,
      caption: 'Перелік вільних земель',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ]
}

const coreProjection = (
  municipalityId: string,
  municipalityName: string,
  territorialUnit: { readonly id: string; readonly name: string },
): EconomicProfileCoreProjection => ({
  municipality: {
    id: municipalityId,
    name: municipalityName,
    headName: 'Ганна Тестова',
    hotline: '+380000000000',
    email: 'hromada@example.test',
    postalAddress: '00001, Тестова область, місто Вигадане',
    administrativeCentre: territorialUnit.name,
    regionName: 'Тестова область',
    edrpou: '00000001',
    totalAreaSquareKilometres: '151.11',
    latestPopulation: 10_100,
  },
  territorialUnits: [
    {
      id: territorialUnit.id,
      name: territorialUnit.name,
      kind: 'місто',
      areaSquareKilometres: '151.11',
      population: 10_100,
      headName: 'Олексій Вигаданий',
      address: 'вул. Тестова, 1',
      phone: '+380000000003',
      email: 'unit@example.test',
    },
  ],
})

export const createEconomicProfileTestFixture = (
  municipalityId: string,
  municipalityName: string,
  territorialUnit: { readonly id: string; readonly name: string },
  seededAt: Date = economicProfileFixtureTimestamp,
): EconomicProfileTestFixture => {
  const configuration = fixtureConfigurations[municipalityId]
  if (!configuration) {
    throw new Error(
      `No Economic Profile test fixture is defined for ${municipalityId}.`,
    )
  }
  if (seededAt.getTime() !== economicProfileFixtureTimestamp.getTime()) {
    throw new Error(
      'Economic Profile fixtures must use 2026-01-01T00:00:00.000Z.',
    )
  }
  const timestamp = seededAt.toISOString()
  const payloads =
    configuration.mode === 'sparse'
      ? buildSparsePayloads()
      : buildFullPayloads(configuration, territorialUnit.id)
  const sections = payloads.map((payload, position) => ({
    key: payload.kind,
    payloadVersion: 1 as const,
    payload,
    isVisible:
      configuration.mode !== 'sparse' ||
      payload.kind === 'general' ||
      payload.kind === 'utilities',
    revision: position + 1,
    createdAt: timestamp,
    updatedAt: timestamp,
  }))
  const hasAssets = configuration.mode !== 'sparse'

  return {
    municipalityId,
    host: configuration.host,
    territorialUnitIds: [territorialUnit.id],
    featureEnabled: configuration.featureEnabled,
    coreProjection: coreProjection(
      municipalityId,
      municipalityName,
      territorialUnit,
    ),
    sections,
    assets: hasAssets ? buildAssets(configuration, timestamp) : [],
    storedObjects: hasAssets
      ? buildObjects(configuration, municipalityId, timestamp)
      : [],
  }
}
