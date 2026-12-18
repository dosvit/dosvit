import { appealsFeatureDefinition } from '@dosvit/appeals/definition'
import { createInMemoryAppealsRepository } from '@dosvit/appeals/server'
import { createAppealsTestFixture } from '@dosvit/appeals/server/test-fixture'
import { broadcastsFeatureDefinition } from '@dosvit/broadcasts/definition'
import { createInMemoryBroadcastsRepository } from '@dosvit/broadcasts/server'
import { createBroadcastsTestFixture } from '@dosvit/broadcasts/server/test-fixture'
import { budgetSimulatorFeatureDefinition } from '@dosvit/budget-simulator/definition'
import { createInMemoryBudgetSimulatorRepository } from '@dosvit/budget-simulator/server'
import { createBudgetSimulatorTestFixture } from '@dosvit/budget-simulator/server/test-fixture'
import { calendarFeatureDefinition } from '@dosvit/calendar/definition'
import { createInMemoryCalendarRepository } from '@dosvit/calendar/server'
import { createCalendarTestFixture } from '@dosvit/calendar/server/test-fixture'
import { communityStructureFeatureDefinition } from '@dosvit/community-structure/definition'
import { createInMemoryCommunityStructureRepository } from '@dosvit/community-structure/server'
import { createCommunityStructureTestFixture } from '@dosvit/community-structure/server/test-fixture'
import type { MunicipalityProfile } from '@dosvit/contracts/municipality-profile'
import { documentsFeatureDefinition } from '@dosvit/documents/definition'
import { createInMemoryDocumentsRepository } from '@dosvit/documents/server'
import { createDocumentsTestFixture } from '@dosvit/documents/server/test-fixture'
import { eDataSpendingFeatureDefinition } from '@dosvit/e-data-spending/definition'
import { createInMemoryEDataSpendingRepository } from '@dosvit/e-data-spending/server'
import { createEDataSpendingTestFixture } from '@dosvit/e-data-spending/server/test-fixture'
import { economicProfileFeatureDefinition } from '@dosvit/economic-profile/definition'
import { createInMemoryEconomicProfileRepository } from '@dosvit/economic-profile/server'
import { createEconomicProfileTestFixture } from '@dosvit/economic-profile/server/test-fixture'
import { enterprisesRegistryFeatureDefinition } from '@dosvit/enterprises-registry/definition'
import { createInMemoryEnterprisesRegistryRepository } from '@dosvit/enterprises-registry/server'
import { createEnterprisesRegistryTestFixture } from '@dosvit/enterprises-registry/server/test-fixture'
import { genderEqualityFeatureDefinition } from '@dosvit/gender-equality/definition'
import { createInMemoryGenderEqualityRepository } from '@dosvit/gender-equality/server'
import { createGenderEqualityTestFixture } from '@dosvit/gender-equality/server/test-fixture'
import { investmentProjectsFeatureDefinition } from '@dosvit/invest-projects/definition'
import { createInMemoryInvestmentProjectsRepository } from '@dosvit/invest-projects/server'
import { createInvestmentProjectsTestFixture } from '@dosvit/invest-projects/server/test-fixture'
import { jobsFeatureDefinition } from '@dosvit/jobs-feature/definition'
import { createInMemoryJobsRepository } from '@dosvit/jobs-feature/server'
import { createJobsTestFixture } from '@dosvit/jobs-feature/server/test-fixture'
import { landingFeatureDefinition } from '@dosvit/landing/definition'
import { createInMemoryLandingRepository } from '@dosvit/landing/server'
import { createLandingTestFixture } from '@dosvit/landing/server/test-fixture'
import { linksFeatureDefinition } from '@dosvit/links/definition'
import { createInMemoryLinksRepository } from '@dosvit/links/server'
import { createLinksTestFixture } from '@dosvit/links/server/test-fixture'
import { municipalityProfileFeatureDefinition } from '@dosvit/municipality-profile/definition'
import { createInMemoryMunicipalityProfileRepository } from '@dosvit/municipality-profile/server'
import { newsFeatureDefinition } from '@dosvit/news/definition'
import { createInMemoryNewsRepository } from '@dosvit/news/server'
import { createNewsTestFixture } from '@dosvit/news/server/test-fixture'
import { openBudgetFeatureDefinition } from '@dosvit/open-budget/definition'
import { createInMemoryOpenBudgetRepository } from '@dosvit/open-budget/server'
import { createOpenBudgetTestFixture } from '@dosvit/open-budget/server/test-fixture'
import { participationBudgetFeatureDefinition } from '@dosvit/participation-budget/definition'
import { createInMemoryParticipationBudgetRepository } from '@dosvit/participation-budget/server'
import { createParticipationBudgetTestFixture } from '@dosvit/participation-budget/server/test-fixture'
import { petitionsFeatureDefinition } from '@dosvit/petitions/definition'
import { createInMemoryPetitionsRepository } from '@dosvit/petitions/server'
import { createPetitionsTestFixture } from '@dosvit/petitions/server/test-fixture'
import { prozorroTendersFeatureDefinition } from '@dosvit/prozorro-tenders/definition'
import { createInMemoryProzorroTendersRepository } from '@dosvit/prozorro-tenders/server'
import { createProzorroTendersTestFixture } from '@dosvit/prozorro-tenders/server/test-fixture'
import { publicDiscussionsFeatureDefinition } from '@dosvit/public-discussions/definition'
import { createInMemoryPublicDiscussionsRepository } from '@dosvit/public-discussions/server'
import { createPublicDiscussionsTestFixture } from '@dosvit/public-discussions/server/test-fixture'
import { servicesFeatureDefinition } from '@dosvit/services/definition'
import { createInMemoryServicesRepository } from '@dosvit/services/server'
import { createServicesTestFixture } from '@dosvit/services/server/test-fixture'
import { createInMemoryStaticPagesRepository } from '@dosvit/static-pages/server'
import { surveyFeatureDefinition } from '@dosvit/survey/definition'
import { createInMemorySurveyRepository } from '@dosvit/survey/server'
import { createSurveyTestFixture } from '@dosvit/survey/server/test-fixture'
import { call } from '@orpc/server'
import { describe, expect, it } from 'vitest'

import type { Context } from './context'
import { router } from './router'

const profile: MunicipalityProfile = {
  municipalityId: '00000000-0000-4000-8000-000000000001',
  name: 'Тестова громада',
  shortName: 'Тестова',
  description: 'Вигадана громада для тестів.',
  email: 'hromada@example.test',
  phone: '+380 44 000 00 00',
  addressLine: 'вул. Тестова, 1, м. Тестове',
  latitude: 50.4501,
  longitude: 30.5234,
  regionName: 'Неіснуюча область (тестові дані)',
  administrativeCenterName: 'Вигаданий адміністративний центр',
  edrpou: '00000000',
  koatuu: '0000000000',
  contactsTitle: 'Тестової громади',
  contactsEnabled: true,
  hotlineDescription: null,
  hotlineContacts: [],
  officeHours: [],
  socialLinks: {
    facebook: null,
    twitter: null,
    youtube: null,
    instagram: null,
  },
  chief: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}
const communityStructureFixture = createCommunityStructureTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const broadcastsFixture = createBroadcastsTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const enterprisesRegistryFixture = createEnterprisesRegistryTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const newsFixture = createNewsTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const documentsFixture = createDocumentsTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const linksFixture = createLinksTestFixture(
  profile.municipalityId,
  profile.name,
)
const calendarFixture = createCalendarTestFixture(
  profile.municipalityId,
  profile.name,
  {
    id: '30000000-0000-4000-8000-000000000001',
    label: 'Вигадане тестове місто',
  },
  new Date(profile.createdAt),
)
const economicProfileFixture = createEconomicProfileTestFixture(
  profile.municipalityId,
  profile.name,
  {
    id: '30000000-0000-4000-8000-000000000001',
    name: 'Вигадане тестове місто',
  },
  new Date(profile.createdAt),
)
const landingFixture = createLandingTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const servicesFixture = createServicesTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const investmentProjectsFixture = createInvestmentProjectsTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const publicDiscussionsFixture = createPublicDiscussionsTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const surveyFixture = createSurveyTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const appealsFixture = createAppealsTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const petitionsFixture = createPetitionsTestFixture(profile.municipalityId)
const jobsFixture = createJobsTestFixture(
  profile.municipalityId,
  profile.name,
  {
    id: '10000000-0000-4000-8000-000000000001',
    label: 'Вигаданий населений пункт',
  },
  new Date(profile.createdAt),
)
const prozorroTendersFixture = createProzorroTendersTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const openBudgetFixture = createOpenBudgetTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const genderEqualityFixture = createGenderEqualityTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const eDataSpendingFixture = createEDataSpendingTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const budgetSimulatorFixture = createBudgetSimulatorTestFixture(
  profile.municipalityId,
  new Date(profile.createdAt),
)
const participationBudgetFixture = createParticipationBudgetTestFixture(
  profile.municipalityId,
  new Date(profile.createdAt),
)

const memberProfileRepository: Context['memberProfileRepository'] = {
  ensureForActor: async () => {
    throw new Error('Member profile is unavailable in this router test.')
  },
  findByActorId: async () => null,
  findForWorkflow: async () => null,
  updateForActor: async () => ({ kind: 'not-found' }),
  search: async ({ page = 1, pageSize = 20 }) => ({
    items: [],
    page,
    pageSize,
    total: 0,
  }),
}
const staffProfileRepository: Context['staffProfileRepository'] = {
  ensureForActor: async () => {
    throw new Error('Staff profile is unavailable in this router test.')
  },
  findByActorId: async () => null,
  updateForActor: async () => ({ kind: 'not-found' }),
}
const unavailablePlatformAdministration = async (): Promise<never> => {
  throw new Error('Platform administration is unavailable in this router test.')
}
const platformAdministrationRepository: Context['platformAdministrationRepository'] =
  {
    list: unavailablePlatformAdministration,
    get: unavailablePlatformAdministration,
    referenceData: unavailablePlatformAdministration,
    create: unavailablePlatformAdministration,
    registerDatabase: unavailablePlatformAdministration,
    update: unavailablePlatformAdministration,
    updateDomains: unavailablePlatformAdministration,
    updateBranding: unavailablePlatformAdministration,
    updateGeography: unavailablePlatformAdministration,
    upsertTerritorialUnit: unavailablePlatformAdministration,
    removeTerritorialUnit: unavailablePlatformAdministration,
  }

const context: Context = {
  actor: null,
  requestId: 'router-test-request',
  now: new Date('2026-01-01T00:00:00.000Z'),
  municipalityFeatureRepository: {
    list: async () => ({
      defaultFeatureKey: municipalityProfileFeatureDefinition.key,
      features: [],
    }),
    configureNavigation: async () => ({ kind: 'feature-unavailable' }),
    setEnabled: async () => ({ kind: 'feature-unavailable' }),
  },
  municipalityLegacyRouteRepository: {
    find: async () => null,
  },
  municipality: {
    id: profile.municipalityId,
    key: 'test-hromada',
    name: profile.name,
    shortName: profile.shortName,
    regionName: 'Неіснуюча область (тестові дані)',
    timezone: 'Europe/Kyiv',
    locale: 'uk-UA',
    theme: 'sirius',
    hostname: 'test.dosvit.localhost',
    organizationId: 'org_test_hromada',
    branding: {
      metaTitle: null,
      metaDescription: null,
      logoUrl: null,
      shareImageUrl: null,
    },
    menuEnabled: true,
    defaultFeatureKey: municipalityProfileFeatureDefinition.key,
    enabledFeatures: [
      {
        key: municipalityProfileFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 10,
      },
      {
        key: communityStructureFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 20,
      },
      {
        key: enterprisesRegistryFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 30,
      },
      {
        key: newsFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 50,
      },
      {
        key: documentsFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 60,
      },
      {
        key: linksFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 70,
      },
      {
        key: broadcastsFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 80,
      },
      {
        key: calendarFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 90,
      },
      {
        key: landingFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 100,
      },
      {
        key: economicProfileFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 110,
      },
      {
        key: servicesFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 120,
      },
      {
        key: investmentProjectsFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 130,
      },
      {
        key: publicDiscussionsFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 140,
      },
      {
        key: surveyFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 150,
      },
      {
        key: appealsFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 160,
      },
      {
        key: petitionsFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 170,
      },
      {
        key: jobsFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 180,
      },
      {
        key: prozorroTendersFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 190,
      },
      {
        key: openBudgetFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 200,
      },
      {
        key: eDataSpendingFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 210,
      },
      {
        key: genderEqualityFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 220,
      },
      {
        key: budgetSimulatorFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 230,
      },
      {
        key: participationBudgetFeatureDefinition.key,
        navigationEnabled: true,
        navigationOrder: 240,
      },
    ],
    enabledFeatureKeys: [
      municipalityProfileFeatureDefinition.key,
      communityStructureFeatureDefinition.key,
      enterprisesRegistryFeatureDefinition.key,
      newsFeatureDefinition.key,
      documentsFeatureDefinition.key,
      linksFeatureDefinition.key,
      broadcastsFeatureDefinition.key,
      calendarFeatureDefinition.key,
      landingFeatureDefinition.key,
      economicProfileFeatureDefinition.key,
      servicesFeatureDefinition.key,
      investmentProjectsFeatureDefinition.key,
      publicDiscussionsFeatureDefinition.key,
      surveyFeatureDefinition.key,
      appealsFeatureDefinition.key,
      petitionsFeatureDefinition.key,
      jobsFeatureDefinition.key,
      prozorroTendersFeatureDefinition.key,
      openBudgetFeatureDefinition.key,
      genderEqualityFeatureDefinition.key,
      eDataSpendingFeatureDefinition.key,
      budgetSimulatorFeatureDefinition.key,
      participationBudgetFeatureDefinition.key,
    ],
    availableFeatureKeys: [
      appealsFeatureDefinition.key,
      broadcastsFeatureDefinition.key,
      budgetSimulatorFeatureDefinition.key,
      participationBudgetFeatureDefinition.key,
      calendarFeatureDefinition.key,
      communityStructureFeatureDefinition.key,
      documentsFeatureDefinition.key,
      eDataSpendingFeatureDefinition.key,
      economicProfileFeatureDefinition.key,
      enterprisesRegistryFeatureDefinition.key,
      genderEqualityFeatureDefinition.key,
      landingFeatureDefinition.key,
      linksFeatureDefinition.key,
      municipalityProfileFeatureDefinition.key,
      newsFeatureDefinition.key,
      petitionsFeatureDefinition.key,
      servicesFeatureDefinition.key,
      investmentProjectsFeatureDefinition.key,
      jobsFeatureDefinition.key,
      publicDiscussionsFeatureDefinition.key,
      prozorroTendersFeatureDefinition.key,
      openBudgetFeatureDefinition.key,
      surveyFeatureDefinition.key,
      'static-pages',
    ],
  },
  memberProfileRepository,
  staffProfileRepository,
  platformAdministrationRepository,
  municipalityProfileRepository:
    createInMemoryMunicipalityProfileRepository(profile),
  municipalityHeadReader: { getCurrent: async () => profile.chief },
  appealsRepository: createInMemoryAppealsRepository(appealsFixture),
  broadcastsRepository: createInMemoryBroadcastsRepository(broadcastsFixture),
  budgetSimulatorRepository: createInMemoryBudgetSimulatorRepository(
    budgetSimulatorFixture,
  ),
  participationBudgetRepository: createInMemoryParticipationBudgetRepository(
    participationBudgetFixture,
  ),
  calendarRepository: createInMemoryCalendarRepository(calendarFixture),
  communityStructureRepository: createInMemoryCommunityStructureRepository(
    communityStructureFixture,
  ),
  enterprisesRegistryRepository: createInMemoryEnterprisesRegistryRepository(
    enterprisesRegistryFixture,
  ),
  genderEqualityRepository: createInMemoryGenderEqualityRepository(
    genderEqualityFixture,
  ),
  documentsRepository: createInMemoryDocumentsRepository(documentsFixture),
  eDataSpendingFreshnessWindowMilliseconds: null,
  eDataSpendingRepository:
    createInMemoryEDataSpendingRepository(eDataSpendingFixture),
  economicProfileRepository: createInMemoryEconomicProfileRepository(
    economicProfileFixture,
  ),
  coreProjection: economicProfileFixture.coreProjection,
  landingRepository: createInMemoryLandingRepository(landingFixture),
  investmentProjectsRepository: createInMemoryInvestmentProjectsRepository(
    investmentProjectsFixture,
  ),
  jobsRepository: createInMemoryJobsRepository(jobsFixture),
  landingCurrentHead: {
    getCurrentHead: async () => landingFixture.communityHead,
  },
  linksRepository: createInMemoryLinksRepository(linksFixture.links),
  newsRepository: createInMemoryNewsRepository(newsFixture),
  petitionsRepository: createInMemoryPetitionsRepository(petitionsFixture),
  publicDiscussionsRepository: createInMemoryPublicDiscussionsRepository(
    publicDiscussionsFixture,
  ),
  prozorroTendersRepository: createInMemoryProzorroTendersRepository(
    prozorroTendersFixture,
  ),
  openBudgetRepository: createInMemoryOpenBudgetRepository(openBudgetFixture),
  servicesRepository: createInMemoryServicesRepository(servicesFixture),
  staticPagesRepository: createInMemoryStaticPagesRepository(),
  surveyRepository: createInMemorySurveyRepository(surveyFixture),
}

describe('API router composition', () => {
  it('returns bootstrap data from the resolved municipality context', async () => {
    const result = await call(
      router.platform.bootstrap,
      {},
      {
        context,
      },
    )

    expect(result).toMatchObject({
      municipality: {
        id: profile.municipalityId,
        key: 'test-hromada',
        name: profile.name,
        shortName: profile.shortName,
        regionName: 'Неіснуюча область (тестові дані)',
        timezone: 'Europe/Kyiv',
        locale: 'uk-UA',
        theme: 'sirius',
        hostname: 'test.dosvit.localhost',
        organizationId: 'org_test_hromada',
        branding: {
          metaTitle: null,
          metaDescription: null,
          logoUrl: null,
          shareImageUrl: null,
        },
      },
      navigation: {
        menuEnabled: true,
        defaultFeatureKey: municipalityProfileFeatureDefinition.key,
        enabledFeatures: [
          {
            key: municipalityProfileFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 10,
          },
          {
            key: communityStructureFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 20,
          },
          {
            key: enterprisesRegistryFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 30,
          },
          {
            key: newsFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 50,
          },
          {
            key: documentsFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 60,
          },
          {
            key: linksFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 70,
          },
          {
            key: broadcastsFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 80,
          },
          {
            key: calendarFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 90,
          },
          {
            key: landingFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 100,
          },
          {
            key: economicProfileFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 110,
          },
          {
            key: servicesFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 120,
          },
          {
            key: investmentProjectsFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 130,
          },
          {
            key: publicDiscussionsFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 140,
          },
          {
            key: surveyFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 150,
          },
          {
            key: appealsFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 160,
          },
          {
            key: petitionsFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 170,
          },
          {
            key: jobsFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 180,
          },
          {
            key: prozorroTendersFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 190,
          },
          {
            key: openBudgetFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 200,
          },
          {
            key: eDataSpendingFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 210,
          },
          {
            key: genderEqualityFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 220,
          },
          {
            key: budgetSimulatorFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 230,
          },
          {
            key: participationBudgetFeatureDefinition.key,
            navigationEnabled: true,
            navigationOrder: 240,
          },
        ],
      },
    })
    expect(
      result.navigation.enabledFeatures.every(
        (feature) =>
          feature.adminNavigationEnabled === false &&
          feature.extendedNavigationEnabled === false &&
          feature.extendedNavigationOrder === null,
      ),
    ).toBe(true)
  })

  it('mounts Budget Simulator from the shared contract', async () => {
    const result = await call(
      router.budgetSimulator.public.page,
      {},
      { context },
    )

    expect(result).toEqual(await context.budgetSimulatorRepository.page())
  })

  it('mounts Participation Budget from the shared contract', async () => {
    const result = await call(
      router.participationBudget.public.page,
      {},
      { context },
    )

    expect(result).toEqual(await context.participationBudgetRepository.page())
  })

  it('mounts the municipality profile feature router', async () => {
    const result = await call(
      router.municipalityProfile.get,
      {},
      {
        context,
      },
    )

    expect(result).toEqual(profile)
  })

  it('mounts Public Discussions from the shared contract', async () => {
    const result = await call(
      router.publicDiscussions.overview,
      {},
      { context },
    )

    expect(result).toEqual(
      await context.publicDiscussionsRepository.overview(context.now),
    )
  })

  it('mounts Survey from the shared contract', async () => {
    const result = await call(router.survey.public.about, {}, { context })

    expect(result).toEqual(await context.surveyRepository.getPublicAbout())
  })

  it('mounts Appeals from the shared contract', async () => {
    const result = await call(router.appeals.public.overview, {}, { context })

    expect(result.latest.length).toBeGreaterThan(0)
    expect(result.statistics.publicAppeals).toBeGreaterThan(0)
  })

  it('mounts Petitions from the shared contract', async () => {
    const result = await call(router.petitions.public.overview, {}, { context })

    expect(result).toEqual(
      await context.petitionsRepository.overview(context.now),
    )
  })

  it('mounts Gender Equality from the shared contract', async () => {
    const result = await call(
      router.genderEquality.public.content,
      {},
      {
        context,
      },
    )

    expect(result.sections).toHaveLength(8)
    expect(result.relatedNews).toHaveLength(1)
    expect(result.relatedDocuments).toHaveLength(1)
  })

  it('mounts Jobs from the shared contract', async () => {
    const result = await call(router.jobs.vacancies.list, {}, { context })

    expect(result).toEqual(
      await context.jobsRepository.listPublicVacancies(
        {
          query: '',
          categoryIds: [],
          employmentTypes: [],
          territorialUnitIds: [],
          ownerIds: [],
          salaryMin: null,
          salaryMax: null,
          applicationsCloseFrom: null,
          applicationsCloseTo: null,
          page: 1,
          pageSize: 24,
          view: 'grid',
          states: [],
        },
        context.now,
      ),
    )
  })

  it('mounts Prozorro Tenders from the shared contract', async () => {
    const result = await call(
      router.prozorroTenders.public.list,
      {},
      { context },
    )

    expect(result.total).toBe(2)
    expect(result.items.every((tender) => !('isCurrent' in tender))).toBe(true)
  })

  it('mounts E-data Spending with exact public money and no source metadata', async () => {
    const result = await call(
      router.eDataSpending.public.listTransactions,
      {},
      { context },
    )

    expect(result).toMatchObject({
      total: 1,
      items: [
        {
          amount: { amount: '9007199254740993.01', currency: 'UAH' },
        },
      ],
    })
    expect(JSON.stringify(result)).not.toContain('sourceId')
    expect(JSON.stringify(result)).not.toContain('sourceHash')
  })

  it('mounts Economic Profile with the host-provided Core projection', async () => {
    const result = await call(
      router.economicProfile.getCategory,
      { category: 'general' },
      { context },
    )

    expect(result.category).toBe('general')
    expect(result.sections).toHaveLength(3)
    expect(JSON.stringify(result)).toContain(profile.name)
  })

  it('mounts Landing with the host-provided current head', async () => {
    const result = await call(router.landing.page, {}, { context })

    expect(result.communityHead).toEqual(landingFixture.communityHead)
    expect(result.sections.map((section) => section.contributionKey)).toEqual([
      'news.latest-news',
      'documents.latest-documents',
      'calendar.latest-events',
      'links.external-links',
      'services.latest-services',
      'survey.latest-surveys',
    ])
  })

  it('mounts the Community Structure feature router', async () => {
    const result = await call(router.communityStructure.tree, {}, { context })

    expect(result.total).toBe(7)
    expect(JSON.stringify(result.roots)).toContain('vykonavchyi-komitet')
  })

  it('mounts the Enterprises Registry feature router', async () => {
    const result = await call(
      router.enterprisesRegistry.list,
      {
        page: 1,
        pageSize: 20,
        sectorIds: [],
        ownershipTypeIds: [],
        territorialUnitIds: [],
      },
      { context },
    )

    expect(result.total).toBe(1)
    expect(result.items[0]?.status).toBe('active')
  })

  it('mounts the Documents feature router', async () => {
    const result = await call(router.documents.overview, {}, { context })

    expect(result.flatMap((group) => group.items)).toHaveLength(2)
    expect(result[0]?.items[0]?.title).toContain(profile.name)
  })

  it('mounts the Links feature router', async () => {
    const result = await call(router.links.list, {}, { context })

    expect(result).toHaveLength(2)
    expect(result.every((link) => link.url.startsWith('http'))).toBe(true)
  })

  it('mounts the Broadcasts feature router', async () => {
    const result = await call(
      router.broadcasts.list,
      {
        kind: 'board_meeting',
        page: 1,
        pageSize: 20,
        sessionIds: [],
        convocationIds: [],
      },
      { context },
    )

    expect(result.total).toBe(2)
    expect(result.items.some((video) => video.eventAt.startsWith('2099'))).toBe(
      true,
    )
  })

  it('mounts the News feature router', async () => {
    const result = await call(
      router.news.list,
      {
        page: 1,
        pageSize: 20,
        categoryIds: [],
        tagIds: [],
      },
      { context },
    )

    expect(result.total).toBe(2)
    expect(result.pinned?.isPinned).toBe(true)
  })

  it('mounts the Calendar feature router', async () => {
    const result = await call(router.calendar.list, {}, { context })

    expect(result.total).toBe(5)
    expect(result.items.some((event) => event.startAt.startsWith('2099'))).toBe(
      true,
    )
  })

  it('mounts the Services feature router', async () => {
    const result = await call(router.services.catalog, {}, { context })

    expect(result.sections).toHaveLength(2)
    expect(result.sections.flatMap((section) => section.children)).toHaveLength(
      1,
    )
    expect(JSON.stringify(result)).toContain('Отримання тестового витягу')
  })

  it('mounts the Investment Projects feature router', async () => {
    const result = await call(router.investmentProjects.list, {}, { context })

    expect(result.total).toBe(3)
    expect(result.items[0]?.slug).toBe('velykyi-testovyi-tsentr')
    expect(
      result.items.some((item) => item.budgetAmount === '3000000000'),
    ).toBe(true)
  })

  it('mounts municipality-scoped public search without exposing adapter fields', async () => {
    const searchContext: Context = {
      ...context,
      municipality: {
        ...context.municipality,
        enabledFeatureKeys: [
          ...context.municipality.enabledFeatureKeys,
          'static-pages',
        ],
      },
      publicSearchClient: {
        searchPublicFederated: async () => ({
          status: 'ok',
          value: {
            hits: [
              {
                id: `${profile.municipalityId}_31000000-0000-4000-8000-000000000001`,
                municipalityId: profile.municipalityId,
                featureKey: 'static-pages',
                recordId: '31000000-0000-4000-8000-000000000001',
                locale: 'uk-UA',
                visibility: 'public',
                publicationState: 'published',
                publishedAtUnix: 1_775_000_000,
                publicFromUnix: 1_775_000_000,
                publicUntilUnix: null,
                updatedAtUnix: 1_775_000_100,
                sourceVersion: 1_775_000_100_000,
                path: '/useful-info/test-services',
                title: 'Тестові послуги',
                summary: 'Корисна інформація',
                text: 'Внутрішній текст індексу',
                keywords: ['внутрішнє поле'],
              },
            ],
            totalHits: 1,
            totalPages: 1,
            processingTimeMs: 1,
            query: 'послуги',
            page: 1,
            pageSize: 10,
          },
        }),
      },
    }

    const result = await call(
      router.search.public,
      { query: 'послуги', page: 1, pageSize: 10 },
      { context: searchContext },
    )

    expect(result).toEqual({
      status: 'ok',
      query: 'послуги',
      items: [
        {
          id: '31000000-0000-4000-8000-000000000001',
          featureKey: 'static-pages',
          title: 'Тестові послуги',
          summary: 'Корисна інформація',
          path: '/useful-info/test-services',
        },
      ],
      page: 1,
      pageSize: 10,
      total: 1,
    })
    expect(JSON.stringify(result)).not.toContain('Внутрішній текст')
    expect(JSON.stringify(result)).not.toContain(profile.municipalityId)
  })
})
