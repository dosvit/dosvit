import { createInMemoryAppealsRepository } from '@dosvit/appeals/server'
import { createAppealsTestFixture } from '@dosvit/appeals/server/test-fixture'
import {
  type LogtoOrganizationTokenVerifier,
  LogtoTokenError,
} from '@dosvit/auth-logto'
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
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { createInMemoryDocumentsRepository } from '@dosvit/documents/server'
import { createDocumentsTestFixture } from '@dosvit/documents/server/test-fixture'
import { eDataSpendingFeatureDefinition } from '@dosvit/e-data-spending/definition'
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
import { prozorroTendersFeatureDefinition } from '@dosvit/prozorro-tenders/definition'
import { createInMemoryProzorroTendersRepository } from '@dosvit/prozorro-tenders/server'
import { createProzorroTendersTestFixture } from '@dosvit/prozorro-tenders/server/test-fixture'
import { createInMemoryPublicDiscussionsRepository } from '@dosvit/public-discussions/server'
import { createPublicDiscussionsTestFixture } from '@dosvit/public-discussions/server/test-fixture'
import { createInMemoryServicesRepository } from '@dosvit/services/server'
import { createServicesTestFixture } from '@dosvit/services/server/test-fixture'
import { staticPagesFeatureDefinition } from '@dosvit/static-pages/definition'
import { createInMemoryStaticPagesRepository } from '@dosvit/static-pages/server'
import { createInMemorySurveyRepository } from '@dosvit/survey/server'
import { createSurveyTestFixture } from '@dosvit/survey/server/test-fixture'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'
import type { ContractRouterClient } from '@orpc/contract'
import { describe, expect, it } from 'vitest'

import type { Context } from './context'
import { createRpcFetch } from './http'
import { resolveRequestActor } from './request-auth'

const organizationId = 'org_test_hromada'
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
const update: MunicipalityProfileUpdate = {
  name: 'Оновлена тестова громада',
  shortName: 'Оновлена',
  description: 'Оновлений опис.',
  email: 'updated@example.test',
  phone: '+380 44 111 11 11',
  addressLine: 'вул. Нова, 2, м. Тестове',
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
const uploadedFiles: File[] = []
const uploadTimestamp = '2026-01-01T00:00:00.000Z'
const documentsFixture = createDocumentsTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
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
    id: '30000000-0000-4000-8000-000000000001',
    label: 'Вигадане тестове місто',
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
const eDataSpendingFixture = createEDataSpendingTestFixture(
  profile.municipalityId,
  profile.name,
  new Date(profile.createdAt),
)
const genderEqualityFixture = createGenderEqualityTestFixture(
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
    throw new Error('Member profile is unavailable in this HTTP auth test.')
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
    throw new Error('Staff profile is unavailable in this HTTP auth test.')
  },
  findByActorId: async () => null,
  updateForActor: async () => ({ kind: 'not-found' }),
}
const unavailablePlatformAdministration = async (): Promise<never> => {
  throw new Error(
    'Platform administration is unavailable in this HTTP auth test.',
  )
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

const verifier: LogtoOrganizationTokenVerifier = {
  async verify(token, expectedOrganizationId) {
    if (token === 'invalid-token') {
      throw new LogtoTokenError('INVALID_TOKEN', 'The access token is invalid.')
    }
    if (token === 'ambiguous-token') {
      throw new LogtoTokenError(
        'AMBIGUOUS_TOKEN',
        'The bearer token matches multiple token contracts.',
      )
    }
    if (token === 'wrong-org-token') {
      throw new LogtoTokenError(
        'WRONG_ORGANIZATION',
        'The access token belongs to another municipality.',
      )
    }

    return {
      subject: 'user_test_manager',
      organizationId: expectedOrganizationId,
      scopes:
        token === 'valid-write-token'
          ? [municipalityProfileFeatureDefinition.writePermission]
          : token === 'valid-file-token'
            ? [staticPagesFeatureDefinition.permissions.write]
            : token === 'valid-prozorro-token'
              ? [prozorroTendersFeatureDefinition.permissions.readAdmin]
              : token === 'valid-e-data-token'
                ? [eDataSpendingFeatureDefinition.permissions.readAdmin]
                : [],
    }
  },
}

const createContext = async (
  request: Request,
  requestId: string,
): Promise<Context> => {
  const verifiedActor = await resolveRequestActor(request, organizationId, {
    testOrganizationToken: verifier,
  })

  return {
    actor: verifiedActor
      ? {
          ...verifiedActor,
          actorId: '00000000-0000-4000-8000-000000000099',
          displayName: null,
          email: null,
          phone: null,
        }
      : null,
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
      id: profile.municipalityId,
      key: 'test-hromada',
      name: profile.name,
      shortName: profile.shortName,
      regionName: 'Неіснуюча область (тестові дані)',
      timezone: 'Europe/Kyiv',
      locale: 'uk-UA',
      theme: 'sirius',
      hostname: 'test.dosvit.localhost',
      organizationId,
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
          key: staticPagesFeatureDefinition.key,
          navigationEnabled: true,
          navigationOrder: 20,
        },
        {
          key: prozorroTendersFeatureDefinition.key,
          navigationEnabled: true,
          navigationOrder: 190,
        },
        {
          key: eDataSpendingFeatureDefinition.key,
          navigationEnabled: true,
          navigationOrder: 210,
        },
      ],
      enabledFeatureKeys: [
        municipalityProfileFeatureDefinition.key,
        staticPagesFeatureDefinition.key,
        prozorroTendersFeatureDefinition.key,
        eDataSpendingFeatureDefinition.key,
      ],
      availableFeatureKeys: [
        'appeals',
        'broadcasts',
        'budget-simulator',
        'calendar',
        'community-structure',
        'documents',
        'e-data-spending',
        'economic-profile',
        'enterprises-registry',
        'landing',
        'links',
        'municipality-profile',
        'news',
        'prozorro-tenders',
        'open-budget',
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
    enterprisesRegistryRepository:
      createInMemoryEnterprisesRegistryRepository(),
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
    storedObjectUploader: {
      upload: async (ownerFeature, file) => {
        uploadedFiles.push(file)
        return {
          id: '20000000-0000-4000-8000-000000000001',
          ownerFeature,
          originalName: file.name,
          mediaType: file.type as ReadyStoredObject['mediaType'],
          sizeBytes: file.size,
          sha256: '0'.repeat(64),
          state: 'ready',
          createdAt: uploadTimestamp,
          readyAt: uploadTimestamp,
        }
      },
    },
  }
}

const createClient = (authorization?: string) => {
  const observed = {
    status: null as number | null,
    authenticate: null as string | null,
  }
  const rpcFetch = createRpcFetch(createContext, async () => {})
  const link = new RPCLink({
    url: 'http://api.test/rpc',
    ...(authorization ? { headers: { authorization } } : {}),
    fetch: async (request) => {
      const response = await rpcFetch(request)
      observed.status = response.status
      observed.authenticate = response.headers.get('www-authenticate')
      return response
    },
  })
  const client: ContractRouterClient<typeof contract> = createORPCClient(link)

  return { client, observed }
}

describe('API organization authentication transport', () => {
  it('allows an anonymous public read', async () => {
    const { client, observed } = createClient()

    await expect(client.municipalityProfile.get({})).resolves.toEqual(profile)
    expect(observed.status).toBe(200)
  })

  it('allows a valid organization-scoped write', async () => {
    const { client, observed } = createClient('Bearer valid-write-token')

    await expect(
      client.municipalityProfile.update(update),
    ).resolves.toMatchObject(update)
    expect(observed.status).toBe(200)
  })

  it('returns forbidden when the token lacks write scope', async () => {
    const { client, observed } = createClient('Bearer missing-scope-token')

    await expect(
      client.municipalityProfile.update(update),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(observed.status).toBe(403)
  })

  it('enforces the Prozorro organization scope at the HTTP boundary', async () => {
    const forbidden = createClient('Bearer missing-scope-token')
    await expect(
      forbidden.client.prozorroTenders.admin.overview({}),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(forbidden.observed.status).toBe(403)

    const allowed = createClient('Bearer valid-prozorro-token')
    await expect(
      allowed.client.prozorroTenders.admin.overview({}),
    ).resolves.toMatchObject({ currentTenderCount: 2, retainedTenderCount: 1 })
    expect(allowed.observed.status).toBe(200)
  })

  it('enforces the E-data Spending organization scope at the HTTP boundary', async () => {
    const forbidden = createClient('Bearer missing-scope-token')
    await expect(
      forbidden.client.eDataSpending.admin.overview({}),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(forbidden.observed.status).toBe(403)

    const allowed = createClient('Bearer valid-e-data-token')
    await expect(
      allowed.client.eDataSpending.admin.overview({}),
    ).resolves.toMatchObject({
      current: { transactions: 1, contracts: 1 },
    })
    expect(allowed.observed.status).toBe(200)
  })

  it('carries a bounded File through the authenticated oRPC transport', async () => {
    uploadedFiles.length = 0
    const { client, observed } = createClient('Bearer valid-file-token')
    const file = new File(['вміст'], 'dovidka.txt', {
      type: 'text/plain',
    })

    await expect(
      client.storedObjects.upload({
        ownerFeature: staticPagesFeatureDefinition.key,
        file,
      }),
    ).resolves.toMatchObject({
      ownerFeature: staticPagesFeatureDefinition.key,
      originalName: 'dovidka.txt',
      mediaType: 'text/plain',
      sizeBytes: file.size,
      state: 'ready',
    })
    expect(observed.status).toBe(200)
    expect(uploadedFiles).toHaveLength(1)
    await expect(uploadedFiles[0]?.text()).resolves.toBe('вміст')
  })

  it('returns forbidden for a token from another organization', async () => {
    const { client, observed } = createClient('Bearer wrong-org-token')

    await expect(
      client.municipalityProfile.update(update),
    ).rejects.toBeDefined()
    expect(observed.status).toBe(403)
  })

  it('returns unauthorized for a malformed authorization header', async () => {
    const { client, observed } = createClient('Basic credentials')

    await expect(client.municipalityProfile.get({})).rejects.toBeDefined()
    expect(observed.status).toBe(401)
    expect(observed.authenticate).toBe('Bearer realm="dosvit-api"')
  })

  it('maps token-confusion classification to unauthorized', async () => {
    const { client, observed } = createClient('Bearer ambiguous-token')

    await expect(client.municipalityProfile.get({})).rejects.toBeDefined()
    expect(observed.status).toBe(401)
    expect(observed.authenticate).toBe('Bearer realm="dosvit-api"')
  })

  it('returns unauthorized for an invalid token', async () => {
    const { client, observed } = createClient('Bearer invalid-token')

    await expect(client.municipalityProfile.get({})).rejects.toBeDefined()
    expect(observed.status).toBe(401)
    expect(observed.authenticate).toBe('Bearer realm="dosvit-api"')
  })
})
