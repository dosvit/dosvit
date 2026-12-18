import { createAppealsTestFixture } from '@dosvit/appeals/server/test-fixture'
import { createBroadcastsTestFixture } from '@dosvit/broadcasts/server/test-fixture'
import { createCalendarTestFixture } from '@dosvit/calendar/server/test-fixture'
import type { contract } from '@dosvit/contracts'
import { testMunicipalities } from '@dosvit/database/test-municipality-fleet'
import { createDocumentsTestFixture } from '@dosvit/documents/server/test-fixture'
import { createEnterprisesRegistryTestFixture } from '@dosvit/enterprises-registry/server/test-fixture'
import {
  createInvestmentProjectsTestFixture,
  isInvestmentProjectPublic,
} from '@dosvit/invest-projects/server'
import { createJobsTestFixture } from '@dosvit/jobs-feature/server/test-fixture'
import { createNewsTestFixture } from '@dosvit/news/server/test-fixture'
import { createPetitionsTestFixture } from '@dosvit/petitions/server/test-fixture'
import { createPublicDiscussionsSearchRecordId } from '@dosvit/public-discussions/server'
import { createPublicDiscussionsTestFixture } from '@dosvit/public-discussions/server/test-fixture'
import { createServicesTestFixture } from '@dosvit/services/server/test-fixture'
import { createStaticPagesTestFixture } from '@dosvit/static-pages/server/test-fixture'
import { deriveSurveyLifecycle } from '@dosvit/survey/server'
import {
  createSurveyTestFixture,
  type SurveyTestFixture,
} from '@dosvit/survey/server/test-fixture'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'
import type { ContractRouterClient } from '@orpc/contract'

import { municipalityHostnameHeader } from './database-context'

const apiBaseUrl =
  process.env.DOSVIT_API_BASE_URL?.trim() || 'http://127.0.0.1:4000'

const fixtureSeededAt = new Date('2026-01-01T00:00:00.000Z')

const isSurveyPublicAt = (
  survey: SurveyTestFixture['surveys'][number],
  now: Date,
): boolean => {
  if (
    survey.visibility !== 'public' ||
    survey.startsAt === null ||
    survey.endsAt === null ||
    now.getTime() < Date.parse(survey.startsAt)
  ) {
    return false
  }
  const lifecycle = deriveSurveyLifecycle(survey, now)
  return lifecycle === 'active' || lifecycle === 'finished'
}

const searchFor = async (
  hostname: string,
  query: string,
  requireResult = true,
): Promise<
  readonly {
    readonly featureKey: string
    readonly id: string
    readonly title: string
  }[]
> => {
  const client: ContractRouterClient<typeof contract> = createORPCClient(
    new RPCLink({
      url: `${apiBaseUrl.replace(/\/+$/u, '')}/rpc`,
      headers: {
        [municipalityHostnameHeader]: hostname,
      },
    }),
  )
  const result = await client.search.public({
    query,
    page: 1,
    pageSize: 20,
  })
  if (result.status !== 'ok') {
    throw new Error(`Public search is unavailable for ${hostname}.`)
  }
  if (requireResult && result.items.length < 1) {
    throw new Error(`Public search returned no fixture result for ${hostname}.`)
  }
  return result.items
}

const observedByMunicipality = new Map<
  string,
  {
    readonly appeals: readonly string[]
    readonly broadcasts: readonly string[]
    readonly calendar: readonly string[]
    readonly documents: readonly string[]
    readonly news: readonly string[]
    readonly jobs: readonly string[]
    readonly investmentProjects: readonly string[]
    readonly survey: readonly string[]
    readonly enterprisesRegistry: readonly string[]
    readonly petitions: readonly string[]
    readonly publicDiscussions: readonly string[]
    readonly services: readonly string[]
    readonly staticPages: readonly string[]
  }
>()
const proofClock = new Date()
for (const municipality of testMunicipalities) {
  const appealsFixture = createAppealsTestFixture(
    municipality.id,
    municipality.name,
    municipality.seededAt,
  )
  const appealIds = new Set(appealsFixture.appeals.map(({ id }) => id))
  const publicAppealIds = new Set(
    appealsFixture.appeals
      .filter(
        (appeal) =>
          appeal.isPublic &&
          appealsFixture.statuses.some(
            (status) => status.id === appeal.statusId && status.isPublic,
          ),
      )
      .map(({ id }) => id),
  )
  const broadcastIds = new Set(
    createBroadcastsTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    ).videos.map(({ id }) => id),
  )
  const staticPageIds = new Set(
    createStaticPagesTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    ).pages.map(({ id }) => id),
  )
  const newsIds = new Set(
    createNewsTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    ).articles.map(({ id }) => id),
  )
  const calendarIds = new Set(
    createCalendarTestFixture(
      municipality.id,
      municipality.name,
      {
        id: municipality.territorialUnit.id,
        label: municipality.territorialUnit.name,
      },
      municipality.seededAt,
    ).events?.map(({ id }) => id) ?? [],
  )
  const documentIds = new Set(
    createDocumentsTestFixture(
      municipality.id,
      municipality.name,
      municipality.seededAt,
    ).documents.map(({ id }) => id),
  )
  const servicesFixture = createServicesTestFixture(
    municipality.id,
    municipality.name,
    municipality.seededAt,
  )
  const serviceIds = new Set(servicesFixture.items.map(({ id }) => id))
  const servicesEnabled = municipality.enabledFeatures.some(
    (feature) => feature.key === 'services',
  )
  const petitionsFixture = createPetitionsTestFixture(municipality.id)
  const petitionIds = new Set(petitionsFixture.petitions.map(({ id }) => id))
  const publicPetitionIds = new Set(
    petitionsFixture.petitions
      .filter(({ lifecycle }) =>
        [
          'collecting',
          'insufficient-support',
          'awaiting-response',
          'answered',
        ].includes(lifecycle),
      )
      .map(({ id }) => id),
  )
  const jobsFixture = createJobsTestFixture(
    municipality.id,
    municipality.name,
    {
      id: municipality.territorialUnit.id,
      label: municipality.territorialUnit.name,
    },
    municipality.seededAt,
  )
  const jobsIds = new Set(jobsFixture.vacancies.map(({ id }) => id))
  const publicJobsIds = new Set(
    jobsFixture.vacancies
      .filter(({ state }) => state === 'published' || state === 'archived')
      .map(({ id }) => id),
  )
  const investmentProjectsFixture = createInvestmentProjectsTestFixture(
    municipality.id,
    municipality.name,
    fixtureSeededAt,
  )
  const investmentProjectIds = new Set(
    (investmentProjectsFixture.projects ?? []).map(({ id }) => id),
  )
  const publicInvestmentProjectIds = new Set(
    (investmentProjectsFixture.projects ?? [])
      .filter(isInvestmentProjectPublic)
      .map(({ id }) => id),
  )
  const surveyFixture = createSurveyTestFixture(
    municipality.id,
    municipality.name,
    fixtureSeededAt,
  )
  const surveyIds = new Set(surveyFixture.surveys.map(({ id }) => id))
  const publicSurveyIds = new Set(
    surveyFixture.surveys
      .filter((survey) => isSurveyPublicAt(survey, proofClock))
      .map(({ id }) => id),
  )
  const enterprisesRegistryFixture = createEnterprisesRegistryTestFixture(
    municipality.id,
    municipality.name,
    fixtureSeededAt,
  )
  const enterpriseIds = new Set(
    enterprisesRegistryFixture.enterprises.map(({ id }) => id),
  )
  const publicEnterpriseIds = new Set(
    enterprisesRegistryFixture.enterprises
      .filter(
        (enterprise) =>
          enterprise.status === 'active' &&
          enterprise.publishedAt !== null &&
          enterprise.archivedAt === null,
      )
      .map(({ id }) => id),
  )
  const publicDiscussionsFixture = createPublicDiscussionsTestFixture(
    municipality.id,
    municipality.name,
    fixtureSeededAt,
  )
  const publicDiscussionIds = new Set([
    ...publicDiscussionsFixture.acts.map(({ id }) =>
      createPublicDiscussionsSearchRecordId('act', id),
    ),
    ...publicDiscussionsFixture.consultations.map(({ id }) =>
      createPublicDiscussionsSearchRecordId('consultation', id),
    ),
  ])
  const publicPublicDiscussionIds = new Set([
    ...publicDiscussionsFixture.acts
      .filter(
        (act) =>
          act.visibility === 'public' &&
          ['scheduled', 'open', 'closed'].includes(act.lifecycle) &&
          act.archivedAt === null &&
          Date.parse(act.opensAt) <= proofClock.getTime(),
      )
      .map(({ id }) => createPublicDiscussionsSearchRecordId('act', id)),
    ...publicDiscussionsFixture.consultations
      .filter(
        (consultation) =>
          consultation.visibility === 'public' &&
          consultation.archivedAt === null,
      )
      .map(({ id }) =>
        createPublicDiscussionsSearchRecordId('consultation', id),
      ),
  ])
  const staticResults = await searchFor(
    municipality.hostname,
    'тестову довідку',
  )
  const newsResults = await searchFor(
    municipality.hostname,
    'головна тестова новина',
  )
  const calendarResults = await searchFor(
    municipality.hostname,
    'відкрита тестова зустріч',
  )
  const documentResults = await searchFor(
    municipality.hostname,
    'рішення для повторюваних тестів',
  )
  const servicesResults = servicesEnabled
    ? await searchFor(municipality.hostname, 'отримання тестового витягу')
    : []
  const broadcastsResults = await searchFor(
    municipality.hostname,
    'вигаданий запис засідання',
  )
  const appealsResults = await searchFor(
    municipality.hostname,
    'повністю вигадана',
    false,
  )
  const petitionsResults = await searchFor(
    municipality.hostname,
    'вигадана петиція',
    false,
  )
  const jobsResults = await searchFor(
    municipality.hostname,
    'вигадана вакансія',
    false,
  )
  const investmentProjectsResults = await searchFor(
    municipality.hostname,
    'сонячна тестова станція',
    false,
  )
  const surveyResults = await searchFor(
    municipality.hostname,
    'тестове озеленення набережної',
    false,
  )
  const enterprisesRegistryResults = await searchFor(
    municipality.hostname,
    'тестове підприємство',
    false,
  )
  const publicDiscussionsResults = await searchFor(
    municipality.hostname,
    'тестова консультація',
    false,
  )
  const appealFeatureResults = appealsResults.filter(
    ({ featureKey }) => featureKey === 'appeals',
  )
  const appealsEnabled = municipality.enabledFeatures.some(
    (feature) => feature.key === 'appeals',
  )
  const petitionFeatureResults = petitionsResults.filter(
    ({ featureKey }) => featureKey === 'petitions',
  )
  const petitionsEnabled = municipality.enabledFeatures.some(
    (feature) => feature.key === 'petitions',
  )
  const jobsFeatureResults = jobsResults.filter(
    ({ featureKey }) => featureKey === 'jobs',
  )
  const jobsEnabled = municipality.enabledFeatures.some(
    (feature) => feature.key === 'jobs',
  )
  const investmentProjectsFeatureResults = investmentProjectsResults.filter(
    ({ featureKey }) => featureKey === 'invest-projects',
  )
  const investmentProjectsEnabled = municipality.enabledFeatures.some(
    (feature) => feature.key === 'invest-projects',
  )
  const surveyFeatureResults = surveyResults.filter(
    ({ featureKey }) => featureKey === 'survey',
  )
  const surveyEnabled = municipality.enabledFeatures.some(
    (feature) => feature.key === 'survey',
  )
  const enterprisesRegistryFeatureResults = enterprisesRegistryResults.filter(
    ({ featureKey }) => featureKey === 'enterprises-registry',
  )
  const enterprisesRegistryEnabled = municipality.enabledFeatures.some(
    (feature) => feature.key === 'enterprises-registry',
  )
  const publicDiscussionsFeatureResults = publicDiscussionsResults.filter(
    ({ featureKey }) => featureKey === 'public-discussions',
  )
  const publicDiscussionsEnabled = municipality.enabledFeatures.some(
    (feature) => feature.key === 'public-discussions',
  )
  if (
    appealFeatureResults.some(({ id }) => !publicAppealIds.has(id)) ||
    (!appealsEnabled && appealFeatureResults.length > 0) ||
    (appealsEnabled &&
      publicAppealIds.size > 0 &&
      appealFeatureResults.length === 0)
  ) {
    throw new Error(
      `Public Appeals search visibility failed for ${municipality.key}.`,
    )
  }
  if (
    petitionFeatureResults.some(({ id }) => !publicPetitionIds.has(id)) ||
    (!petitionsEnabled && petitionFeatureResults.length > 0) ||
    (petitionsEnabled &&
      publicPetitionIds.size > 0 &&
      petitionFeatureResults.length === 0)
  ) {
    throw new Error(
      `Public Petitions search visibility failed for ${municipality.key}.`,
    )
  }
  if (
    jobsFeatureResults.some(({ id }) => !publicJobsIds.has(id)) ||
    (!jobsEnabled && jobsFeatureResults.length > 0) ||
    (jobsEnabled && publicJobsIds.size > 0 && jobsFeatureResults.length === 0)
  ) {
    throw new Error(
      `Public Jobs search visibility failed for ${municipality.key}.`,
    )
  }
  if (
    investmentProjectsFeatureResults.some(
      ({ id }) => !publicInvestmentProjectIds.has(id),
    ) ||
    (!investmentProjectsEnabled &&
      investmentProjectsFeatureResults.length > 0) ||
    (investmentProjectsEnabled &&
      publicInvestmentProjectIds.size > 0 &&
      investmentProjectsFeatureResults.length === 0)
  ) {
    throw new Error(
      `Public Investment Projects search visibility failed for ${municipality.key}.`,
    )
  }
  if (
    surveyFeatureResults.some(({ id }) => !publicSurveyIds.has(id)) ||
    (!surveyEnabled && surveyFeatureResults.length > 0) ||
    (surveyEnabled &&
      publicSurveyIds.size > 0 &&
      surveyFeatureResults.length === 0)
  ) {
    throw new Error(
      `Public Survey search visibility failed for ${municipality.key}.`,
    )
  }
  if (
    enterprisesRegistryFeatureResults.some(
      ({ id }) => !publicEnterpriseIds.has(id),
    ) ||
    (!enterprisesRegistryEnabled &&
      enterprisesRegistryFeatureResults.length > 0) ||
    (enterprisesRegistryEnabled &&
      publicEnterpriseIds.size > 0 &&
      enterprisesRegistryFeatureResults.length === 0)
  ) {
    throw new Error(
      `Public Enterprises Registry search visibility failed for ${municipality.key}.`,
    )
  }
  if (
    publicDiscussionsFeatureResults.some(
      ({ id }) => !publicPublicDiscussionIds.has(id),
    ) ||
    (!publicDiscussionsEnabled && publicDiscussionsFeatureResults.length > 0) ||
    (publicDiscussionsEnabled &&
      publicPublicDiscussionIds.size > 0 &&
      publicDiscussionsFeatureResults.length === 0)
  ) {
    throw new Error(
      `Public Discussions search visibility failed for ${municipality.key}.`,
    )
  }
  const idsByFeature = new Map([
    ['appeals', appealIds],
    ['petitions', petitionIds],
    ['jobs', jobsIds],
    ['invest-projects', investmentProjectIds],
    ['survey', surveyIds],
    ['enterprises-registry', enterpriseIds],
    ['public-discussions', publicDiscussionIds],
    ['broadcasts', broadcastIds],
    ['static-pages', staticPageIds],
    ['news', newsIds],
    ['calendar', calendarIds],
    ['documents', documentIds],
    ['services', serviceIds],
  ])
  const allResults = [
    ...appealsResults,
    ...petitionsResults,
    ...jobsResults,
    ...investmentProjectsResults,
    ...surveyResults,
    ...enterprisesRegistryResults,
    ...publicDiscussionsResults,
    ...broadcastsResults,
    ...staticResults,
    ...newsResults,
    ...calendarResults,
    ...documentResults,
    ...servicesResults,
  ]
  if (
    allResults.some(
      ({ featureKey, id }) => !idsByFeature.get(featureKey)?.has(id),
    )
  ) {
    throw new Error(
      `Public search leaked a foreign record into ${municipality.key}.`,
    )
  }
  if (
    !staticResults.some(
      ({ featureKey, id }) =>
        featureKey === 'static-pages' && staticPageIds.has(id),
    ) ||
    !newsResults.some(
      ({ featureKey, id }) => featureKey === 'news' && newsIds.has(id),
    ) ||
    !calendarResults.some(
      ({ featureKey, id }) => featureKey === 'calendar' && calendarIds.has(id),
    ) ||
    !documentResults.some(
      ({ featureKey, id }) => featureKey === 'documents' && documentIds.has(id),
    ) ||
    (servicesEnabled &&
      !servicesResults.some(
        ({ featureKey, id }) => featureKey === 'services' && serviceIds.has(id),
      )) ||
    !broadcastsResults.some(
      ({ featureKey, id }) =>
        featureKey === 'broadcasts' && broadcastIds.has(id),
    )
  ) {
    throw new Error(
      `Public search omitted a retained feature for ${municipality.key}.`,
    )
  }
  observedByMunicipality.set(municipality.key, {
    appeals: appealFeatureResults.map(({ id }) => id),
    petitions: petitionFeatureResults.map(({ id }) => id),
    jobs: jobsFeatureResults.map(({ id }) => id),
    investmentProjects: investmentProjectsFeatureResults.map(({ id }) => id),
    survey: surveyFeatureResults.map(({ id }) => id),
    enterprisesRegistry: enterprisesRegistryFeatureResults.map(({ id }) => id),
    publicDiscussions: publicDiscussionsFeatureResults.map(({ id }) => id),
    broadcasts: broadcastsResults
      .filter(({ featureKey }) => featureKey === 'broadcasts')
      .map(({ id }) => id),
    calendar: calendarResults
      .filter(({ featureKey }) => featureKey === 'calendar')
      .map(({ id }) => id),
    documents: documentResults
      .filter(({ featureKey }) => featureKey === 'documents')
      .map(({ id }) => id),
    staticPages: staticResults
      .filter(({ featureKey }) => featureKey === 'static-pages')
      .map(({ id }) => id),
    news: newsResults
      .filter(({ featureKey }) => featureKey === 'news')
      .map(({ id }) => id),
    services: servicesResults
      .filter(({ featureKey }) => featureKey === 'services')
      .map(({ id }) => id),
  })
}

const observedRecordKeys = [...observedByMunicipality].flatMap(
  ([municipalityKey, value]) =>
    Object.entries(value).flatMap(([featureKey, ids]) =>
      ids.map((id) => `${municipalityKey}:${featureKey}:${id}`),
    ),
)
if (new Set(observedRecordKeys).size !== observedRecordKeys.length) {
  const counts = new Map<string, number>()
  for (const key of observedRecordKeys) {
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const duplicateKeys = [...counts]
    .filter(([, count]) => count > 1)
    .map(([key]) => key)
  throw new Error(
    `Public search returned a duplicate tenant-feature record: ${duplicateKeys.join(', ')}.`,
  )
}

console.info('Public search tenant isolation verified.', {
  municipalities: Object.fromEntries(
    [...observedByMunicipality].map(([key, ids]) => [
      key,
      {
        appeals: ids.appeals.length,
        petitions: ids.petitions.length,
        jobs: ids.jobs.length,
        investmentProjects: ids.investmentProjects.length,
        survey: ids.survey.length,
        enterprisesRegistry: ids.enterprisesRegistry.length,
        publicDiscussions: ids.publicDiscussions.length,
        broadcasts: ids.broadcasts.length,
        calendar: ids.calendar.length,
        documents: ids.documents.length,
        staticPages: ids.staticPages.length,
        news: ids.news.length,
        services: ids.services.length,
      },
    ]),
  ),
})
