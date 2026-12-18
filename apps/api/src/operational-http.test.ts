import { createInMemoryAppealsRepository } from '@dosvit/appeals/server'
import { createAppealsTestFixture } from '@dosvit/appeals/server/test-fixture'
import { createInMemoryBroadcastsRepository } from '@dosvit/broadcasts/server'
import { createInMemoryBudgetSimulatorRepository } from '@dosvit/budget-simulator/server'
import { createBudgetSimulatorTestFixture } from '@dosvit/budget-simulator/server/test-fixture'
import { createInMemoryCalendarRepository } from '@dosvit/calendar/server'
import { createCalendarTestFixture } from '@dosvit/calendar/server/test-fixture'
import { createInMemoryCommunityStructureRepository } from '@dosvit/community-structure/server'
import type { contract } from '@dosvit/contracts'
import type {
  MunicipalityProfile,
  MunicipalityProfileUpdate,
} from '@dosvit/contracts/municipality-profile'
import { createInMemoryDocumentsRepository } from '@dosvit/documents/server'
import { createDocumentsTestFixture } from '@dosvit/documents/server/test-fixture'
import { createInMemoryEDataSpendingRepository } from '@dosvit/e-data-spending/server'
import { createEDataSpendingTestFixture } from '@dosvit/e-data-spending/server/test-fixture'
import { createInMemoryEconomicProfileRepository } from '@dosvit/economic-profile/server'
import { createEconomicProfileTestFixture } from '@dosvit/economic-profile/server/test-fixture'
import { createInMemoryEnterprisesRegistryRepository } from '@dosvit/enterprises-registry/server'
import { createInMemoryGenderEqualityRepository } from '@dosvit/gender-equality/server'
import { createGenderEqualityTestFixture } from '@dosvit/gender-equality/server/test-fixture'
import { createInMemoryInvestmentProjectsRepository } from '@dosvit/invest-projects/server'
import { createInvestmentProjectsTestFixture } from '@dosvit/invest-projects/server/test-fixture'
import { createInMemoryJobsRepository } from '@dosvit/jobs-feature/server'
import { createJobsTestFixture } from '@dosvit/jobs-feature/server/test-fixture'
import { createInMemoryLandingRepository } from '@dosvit/landing/server'
import { createLandingTestFixture } from '@dosvit/landing/server/test-fixture'
import { createInMemoryLinksRepository } from '@dosvit/links/server'
import { municipalityProfileFeatureDefinition } from '@dosvit/municipality-profile/definition'
import { createInMemoryMunicipalityProfileRepository } from '@dosvit/municipality-profile/server'
import { createInMemoryNewsRepository } from '@dosvit/news/server'
import { createInMemoryOpenBudgetRepository } from '@dosvit/open-budget/server'
import { createOpenBudgetTestFixture } from '@dosvit/open-budget/server/test-fixture'
import { createInMemoryParticipationBudgetRepository } from '@dosvit/participation-budget/server'
import { createParticipationBudgetTestFixture } from '@dosvit/participation-budget/server/test-fixture'
import { createInMemoryPetitionsRepository } from '@dosvit/petitions/server'
import { createPetitionsTestFixture } from '@dosvit/petitions/server/test-fixture'
import { createInMemoryProzorroTendersRepository } from '@dosvit/prozorro-tenders/server'
import { createProzorroTendersTestFixture } from '@dosvit/prozorro-tenders/server/test-fixture'
import { createInMemoryPublicDiscussionsRepository } from '@dosvit/public-discussions/server'
import { createPublicDiscussionsTestFixture } from '@dosvit/public-discussions/server/test-fixture'
import { createInMemoryServicesRepository } from '@dosvit/services/server'
import { createServicesTestFixture } from '@dosvit/services/server/test-fixture'
import { createInMemoryStaticPagesRepository } from '@dosvit/static-pages/server'
import { createInMemorySurveyRepository } from '@dosvit/survey/server'
import { createSurveyTestFixture } from '@dosvit/survey/server/test-fixture'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'
import type { ContractRouterClient } from '@orpc/contract'
import { describe, expect, it, vi } from 'vitest'

import type { Context } from './context'
import { type ApiRequestLog, createRpcFetch, requestIdHeader } from './http'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const municipalityKey = 'test-hromada'
const subject = 'user_test_manager'
const profile: MunicipalityProfile = {
  municipalityId,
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
const sensitiveUpdate: MunicipalityProfileUpdate = {
  name: 'Оновлена тестова громада',
  shortName: 'Оновлена',
  description: 'private citizen payload',
  email: 'private-citizen@example.test',
  phone: '+380 44 999 99 99',
  addressLine: 'вул. Приватна, 9, м. Тестове',
  latitude: 50.45,
  longitude: 30.52,
  regionName: 'Неіснуюча область (тестові дані)',
  administrativeCenterName: 'Оновлений вигаданий центр',
  edrpou: '00000000',
  koatuu: '0000000000',
  contactsTitle: 'Оновленої тестової громади',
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
}
const documentsFixture = createDocumentsTestFixture(
  municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const calendarFixture = createCalendarTestFixture(
  municipalityId,
  profile.name,
  {
    id: '30000000-0000-4000-8000-000000000001',
    label: 'Вигадане тестове місто',
  },
  new Date(profile.createdAt),
)
const economicProfileFixture = createEconomicProfileTestFixture(
  municipalityId,
  profile.name,
  {
    id: '30000000-0000-4000-8000-000000000001',
    name: 'Вигадане тестове місто',
  },
  new Date(profile.createdAt),
)
const landingFixture = createLandingTestFixture(
  municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const servicesFixture = createServicesTestFixture(
  municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const investmentProjectsFixture = createInvestmentProjectsTestFixture(
  municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const publicDiscussionsFixture = createPublicDiscussionsTestFixture(
  municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const surveyFixture = createSurveyTestFixture(
  municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const appealsFixture = createAppealsTestFixture(
  municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const petitionsFixture = createPetitionsTestFixture(municipalityId)
const jobsFixture = createJobsTestFixture(
  municipalityId,
  profile.name,
  {
    id: '30000000-0000-4000-8000-000000000001',
    label: 'Вигадане тестове місто',
  },
  new Date(profile.createdAt),
)
const prozorroTendersFixture = createProzorroTendersTestFixture(
  municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const openBudgetFixture = createOpenBudgetTestFixture(
  municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const eDataSpendingFixture = createEDataSpendingTestFixture(
  municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const genderEqualityFixture = createGenderEqualityTestFixture(
  municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const budgetSimulatorFixture = createBudgetSimulatorTestFixture(
  municipalityId,
  new Date(profile.createdAt),
)
const participationBudgetFixture = createParticipationBudgetTestFixture(
  municipalityId,
  new Date(profile.createdAt),
)

const memberProfileRepository: Context['memberProfileRepository'] = {
  ensureForActor: async () => {
    throw new Error('Member profile is unavailable in this HTTP test.')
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
    throw new Error('Staff profile is unavailable in this HTTP test.')
  },
  findByActorId: async () => null,
  updateForActor: async () => ({ kind: 'not-found' }),
}
const unavailablePlatformAdministration = async (): Promise<never> => {
  throw new Error('Platform administration is unavailable in this HTTP test.')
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

const createAuthenticatedContext = (requestId: string): Context => ({
  actor: {
    tokenKind: 'organization-access-token',
    authorizationKind: 'municipality',
    actorId: '00000000-0000-4000-8000-000000000099',
    displayName: 'Вигаданий адміністратор',
    email: 'admin@example.test',
    phone: '+380 00 000 00 00',
    subject,
    organizationId: 'org_test_hromada',
    scopes: [municipalityProfileFeatureDefinition.writePermission],
  },
  requestId,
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
    id: municipalityId,
    key: municipalityKey,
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
    ],
    enabledFeatureKeys: [municipalityProfileFeatureDefinition.key],
    availableFeatureKeys: [
      'appeals',
      'broadcasts',
      'budget-simulator',
      'calendar',
      'community-structure',
      'documents',
      'economic-profile',
      'enterprises-registry',
      'landing',
      'links',
      'municipality-profile',
      'news',
      'open-budget',
      'prozorro-tenders',
      'services',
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
  broadcastsRepository: createInMemoryBroadcastsRepository(),
  budgetSimulatorRepository: createInMemoryBudgetSimulatorRepository(
    budgetSimulatorFixture,
  ),
  participationBudgetRepository: createInMemoryParticipationBudgetRepository(
    participationBudgetFixture,
  ),
  calendarRepository: createInMemoryCalendarRepository(calendarFixture),
  communityStructureRepository: createInMemoryCommunityStructureRepository(),
  enterprisesRegistryRepository: createInMemoryEnterprisesRegistryRepository(),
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
  linksRepository: createInMemoryLinksRepository(),
  newsRepository: createInMemoryNewsRepository(),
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
})

describe('API operational HTTP boundary', () => {
  it('serves liveness without resolving a municipality', async () => {
    const createContext = vi.fn()
    const checkReadiness = vi.fn()
    const logs: ApiRequestLog[] = []
    const rpcFetch = createRpcFetch(createContext, checkReadiness, {
      writeRequestLog: (entry) => logs.push(entry),
    })

    const response = await rpcFetch(
      new Request('http://api.test/health/live?token=query-secret', {
        headers: {
          [requestIdHeader]: 'edge-request-123',
        },
      }),
    )

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ status: 'ok' })
    expect(response.headers.get(requestIdHeader)).toBe('edge-request-123')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('x-frame-options')).toBe('DENY')
    expect(response.headers.get('content-security-policy')).toContain(
      "default-src 'none'",
    )
    expect(createContext).not.toHaveBeenCalled()
    expect(checkReadiness).not.toHaveBeenCalled()
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatchObject({
      event: 'http.request',
      requestId: 'edge-request-123',
      method: 'GET',
      route: '/health/live',
      status: 200,
    })
    expect(JSON.stringify(logs)).not.toContain('query-secret')
  })

  it('checks platform readiness and reports failures without details', async () => {
    const logs: ApiRequestLog[] = []
    const checkReadiness = vi
      .fn<() => Promise<void>>()
      .mockRejectedValue(new Error('postgres password=readiness-secret'))
    const rpcFetch = createRpcFetch(
      async () => {
        throw new Error('context should not be created')
      },
      checkReadiness,
      {
        generateRequestId: () => 'generated-request-id',
        writeRequestLog: (entry) => logs.push(entry),
      },
    )

    const response = await rpcFetch(
      new Request('http://api.test/health/ready', {
        headers: {
          [requestIdHeader]: 'invalid request id',
        },
      }),
    )

    expect(checkReadiness).toHaveBeenCalledOnce()
    expect(response.status).toBe(503)
    expect(response.headers.get(requestIdHeader)).toBe('generated-request-id')
    await expect(response.json()).resolves.toEqual({
      status: 'not_ready',
    })
    expect(JSON.stringify(logs)).not.toContain('readiness-secret')
    expect(logs[0]).toMatchObject({
      requestId: 'generated-request-id',
      route: '/health/ready',
      status: 503,
    })
  })

  it('returns a clean internal error with operational metadata', async () => {
    const logs: ApiRequestLog[] = []
    const rpcFetch = createRpcFetch(
      async () => {
        throw new Error('authorization=Bearer internal-secret')
      },
      async () => {},
      {
        writeRequestLog: (entry) => logs.push(entry),
      },
    )

    const response = await rpcFetch(
      new Request('http://api.test/rpc/platform/bootstrap', {
        method: 'POST',
        headers: {
          [requestIdHeader]: 'failed-request-1',
        },
      }),
    )

    expect(response.status).toBe(500)
    expect(response.headers.get(requestIdHeader)).toBe('failed-request-1')
    await expect(response.text()).resolves.toBe('Internal server error')
    expect(JSON.stringify(logs)).not.toContain('internal-secret')
    expect(logs[0]).toMatchObject({
      requestId: 'failed-request-1',
      route: '/rpc',
      status: 500,
    })
  })

  it('logs only allowlisted request metadata for authenticated RPC calls', async () => {
    const logs: ApiRequestLog[] = []
    const contextRequestIds: string[] = []
    let responseRequestId: string | null = null
    const rpcFetch = createRpcFetch(
      async (_request, requestId) => {
        contextRequestIds.push(requestId)
        return createAuthenticatedContext(requestId)
      },
      async () => {},
      {
        writeRequestLog: (entry) => logs.push(entry),
      },
    )
    const link = new RPCLink({
      url: 'http://api.test/rpc',
      headers: {
        authorization: 'Bearer transport-secret-token',
        [requestIdHeader]: 'authenticated-request-1',
      },
      fetch: async (request) => {
        const response = await rpcFetch(request)
        responseRequestId = response.headers.get(requestIdHeader)
        return response
      },
    })
    const client: ContractRouterClient<typeof contract> = createORPCClient(link)

    await expect(
      client.municipalityProfile.update(sensitiveUpdate),
    ).resolves.toMatchObject(sensitiveUpdate)

    expect(contextRequestIds).toEqual(['authenticated-request-1'])
    expect(responseRequestId).toBe('authenticated-request-1')
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatchObject({
      event: 'http.request',
      requestId: 'authenticated-request-1',
      method: 'POST',
      route: '/rpc',
      status: 200,
      municipalityKey,
      subject,
    })

    const serializedLogs = JSON.stringify(logs)
    expect(serializedLogs).not.toContain('transport-secret-token')
    expect(serializedLogs).not.toContain(sensitiveUpdate.email)
    expect(serializedLogs).not.toContain(sensitiveUpdate.phone)
    expect(serializedLogs).not.toContain(sensitiveUpdate.description)
  })
})
