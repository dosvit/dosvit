import type { BrowserSurface } from './environment'
import { checkedInFeatureRoutePaths } from './route-path-manifest'

export type BrowserRouteAccess = 'anonymous' | 'manager' | 'member'

export type BrowserRouteExpectation =
  | {
      readonly kind: 'render'
      readonly status: 200
    }
  | {
      readonly kind: 'redirect'
      readonly redirectStatus: 301
      readonly targetPath: string
      readonly targetStatus: 200
    }

export type SeededBrowserRouteCase = {
  readonly access: BrowserRouteAccess
  readonly concretePath: string
  readonly expectation: BrowserRouteExpectation
  readonly path: string
  readonly surface: BrowserSurface
}

type RouteParameterValues = Readonly<Record<string, string>>
type BrowserRoute = Pick<SeededBrowserRouteCase, 'path' | 'surface'>

const routeKey = (route: BrowserRoute): string =>
  `${route.surface}:${route.path}`

/**
 * Stable route identities copied from the repeatable fictional municipality.
 * The fixture-contract test rebuilds this object from the server-side fixture
 * factories. Keeping the browser manifest data-only avoids loading Node-only
 * image fixture modules through Playwright's test-file transformer.
 */
export const seededRouteIdentities = {
  activeSurveyId: '84000000-0000-4000-8000-000000000010',
  answeredPetitionId: '85000000-0000-4000-8000-000000000105',
  appealId: '91000000-0000-4000-8000-000000000501',
  broadcastId: '81000000-0000-4000-8000-000000000011',
  calendarEventId: '71000000-0000-4000-8000-000000000031',
  calendarEventSlug: 'vidkryta-testova-zustrich-hromada',
  collectingPetitionId: '85000000-0000-4000-8000-000000000101',
  communityUnitId: '21000000-0000-4000-8000-000000000001',
  communityUnitSlug: 'holova-vyhadanoi-hromady',
  discussionActId: '81000000-0000-4000-8000-000000000101',
  discussionConsultationId: '81000000-0000-4000-8000-000000000301',
  documentArchiveSlug: 'testovyi-arkhiv-hromada',
  documentId: '61000000-0000-4000-8000-000000000101',
  economicSection: 'general',
  enterpriseId: '30000000-0000-4000-8000-000000000011',
  enterpriseSlug: 'testove-pidpryiemstvo-hromada',
  finishedSurveyId: '84000000-0000-4000-8000-000000000020',
  investmentProjectId: '81000000-0000-4000-8000-000000000011',
  investmentProjectSlug: 'soniachna-stantsiia-test',
  jobApplicationId: '94000000-0000-4000-8000-000000000501',
  jobVacancyId: '94000000-0000-4000-8000-000000000401',
  municipalityFeedbackId: '47000000-0000-4000-8000-000000000101',
  newsArticleId: '51000000-0000-4000-8000-000000000011',
  newsArticleSlug: 'holovna-testova-novyna-hromada',
  serviceDetailSectionSlug: 'dovidky-ta-vytiahy-hromada',
  serviceId: 'a1000000-0000-4000-8000-000000000020',
  serviceSectionId: 'a1000000-0000-4000-8000-000000000010',
  serviceSectionSlug: 'sotsialna-pidtrymka-hromada',
  serviceSlug: 'otrymannia-testovoho-vytiahu-hromada',
  staticGroupSlug: 'posluhy-hromady',
  staticPageId: '10000000-0000-4000-8000-000000000011',
  staticPageSlug: 'yak-otrymaty-testovu-dovidku',
} as const

// Every dynamic template is deliberately listed. Adding or removing a Nuxt
// route makes collection fail until a real seeded value is selected here.
const dynamicRouteParameters = {
  'public:/appeals/list/:id': { id: seededRouteIdentities.appealId },
  'public:/broadcasts/:broadcastId': {
    broadcastId: seededRouteIdentities.broadcastId,
  },
  'public:/calendar/:eventSlug': {
    eventSlug: seededRouteIdentities.calendarEventSlug,
  },
  'public:/cc-structure/unit/:unitSlug': {
    unitSlug: seededRouteIdentities.communityUnitSlug,
  },
  'public:/documents/:documentId': {
    documentId: seededRouteIdentities.documentId,
  },
  'public:/documents/archives/:archiveSlug': {
    archiveSlug: seededRouteIdentities.documentArchiveSlug,
  },
  'public:/economic-profile/:category': { category: 'general' },
  'public:/enterprises-registry/:enterpriseSlug': {
    enterpriseSlug: seededRouteIdentities.enterpriseSlug,
  },
  'public:/gender-equality/:primary': { primary: 'general' },
  'public:/gender-equality/:primary/:secondary': {
    primary: 'community-gender-equality-policy',
    secondary: 'gender-oriented-budgeting',
  },
  'public:/invest-projects/:slug': {
    slug: seededRouteIdentities.investmentProjectSlug,
  },
  'public:/jobs/show/:id': { id: seededRouteIdentities.jobVacancyId },
  'public:/jobs/submit/:id': { id: seededRouteIdentities.jobVacancyId },
  'public:/news/:articleSlug': {
    articleSlug: seededRouteIdentities.newsArticleSlug,
  },
  'public:/petitions/show/:id': {
    id: seededRouteIdentities.answeredPetitionId,
  },
  'public:/public-discussions/consultation/:id': {
    id: seededRouteIdentities.discussionConsultationId,
  },
  'public:/public-discussions/show/:id': {
    id: seededRouteIdentities.discussionActId,
  },
  'public:/services/:sectionSlug': {
    sectionSlug: seededRouteIdentities.serviceSectionSlug,
  },
  'public:/services/:sectionSlug/:serviceSlug': {
    sectionSlug: seededRouteIdentities.serviceDetailSectionSlug,
    serviceSlug: seededRouteIdentities.serviceSlug,
  },
  'public:/static-pages/:pageSlug': {
    pageSlug: seededRouteIdentities.staticPageSlug,
  },
  'public:/static-pages/group/:groupSlug': {
    groupSlug: seededRouteIdentities.staticGroupSlug,
  },
  'public:/survey/show/:id': { id: seededRouteIdentities.finishedSurveyId },
  'public:/survey/show/:id/results': {
    id: seededRouteIdentities.finishedSurveyId,
  },
  'public:/useful-info/:pageSlug': {
    pageSlug: seededRouteIdentities.staticPageSlug,
  },
  'public:/useful-info/group/:groupSlug': {
    groupSlug: seededRouteIdentities.staticGroupSlug,
  },
  'admin:/appeals/:id': { id: seededRouteIdentities.appealId },
  'admin:/broadcasts/:broadcastId': {
    broadcastId: seededRouteIdentities.broadcastId,
  },
  'admin:/broadcasts/new/:videoKind': { videoKind: 'board_meeting' },
  'admin:/calendar/:eventId': {
    eventId: seededRouteIdentities.calendarEventId,
  },
  'admin:/community-structure/:unitId': {
    unitId: seededRouteIdentities.communityUnitId,
  },
  'admin:/documents/:documentId': {
    documentId: seededRouteIdentities.documentId,
  },
  'admin:/documents/archives/:archiveSlug': {
    archiveSlug: seededRouteIdentities.documentArchiveSlug,
  },
  'admin:/economic-profile/:section': {
    section: seededRouteIdentities.economicSection,
  },
  'admin:/enterprises/:enterpriseId': {
    enterpriseId: seededRouteIdentities.enterpriseId,
  },
  'admin:/invest-projects/:projectId': {
    projectId: seededRouteIdentities.investmentProjectId,
  },
  'admin:/jobs/applications/:applicationId': {
    applicationId: seededRouteIdentities.jobApplicationId,
  },
  'admin:/jobs/vacancies/:vacancyId': {
    vacancyId: seededRouteIdentities.jobVacancyId,
  },
  'admin:/municipality-profile/feedback/:feedbackId': {
    feedbackId: seededRouteIdentities.municipalityFeedbackId,
  },
  'admin:/news/:articleId': {
    articleId: seededRouteIdentities.newsArticleId,
  },
  'admin:/petitions/:petitionId': {
    petitionId: seededRouteIdentities.collectingPetitionId,
  },
  'admin:/petitions/:petitionId/signers': {
    petitionId: seededRouteIdentities.collectingPetitionId,
  },
  'admin:/public-discussions/acts/:id': {
    id: seededRouteIdentities.discussionActId,
  },
  'admin:/public-discussions/consultations/:id': {
    id: seededRouteIdentities.discussionConsultationId,
  },
  'admin:/services/:serviceId': {
    serviceId: seededRouteIdentities.serviceId,
  },
  'admin:/services/sections/:sectionId': {
    sectionId: seededRouteIdentities.serviceSectionId,
  },
  'admin:/static-pages/:pageId': {
    pageId: seededRouteIdentities.staticPageId,
  },
  'admin:/survey/:surveyId': {
    surveyId: seededRouteIdentities.activeSurveyId,
  },
  'admin:/survey/:surveyId/comments': {
    surveyId: seededRouteIdentities.activeSurveyId,
  },
  'admin:/survey/:surveyId/results': {
    surveyId: seededRouteIdentities.finishedSurveyId,
  },
  'admin:/survey/:surveyId/submissions': {
    surveyId: seededRouteIdentities.activeSurveyId,
  },
} as const satisfies Readonly<Record<string, RouteParameterValues>>

const memberRouteKeys = new Set([
  'public:/appeals/submit',
  'public:/jobs/submit/:id',
  'public:/petitions/submit',
  'public:/profile',
  'public:/user/jobs',
  'public:/user/petitions',
])

const redirectTargets = {
  'public:/static-pages': '/useful-info',
  'public:/static-pages/:pageSlug': `/useful-info/${seededRouteIdentities.staticPageSlug}`,
  'public:/static-pages/group/:groupSlug': `/useful-info/group/${seededRouteIdentities.staticGroupSlug}`,
} as const satisfies Readonly<Record<string, string>>

const materializeRoute = (route: BrowserRoute): string => {
  const parameters = [
    ...route.path.matchAll(/:([A-Za-z][A-Za-z0-9_]*)/gu),
  ].flatMap((match) => (match[1] ? [match[1]] : []))
  if (parameters.length === 0) {
    return route.path
  }

  const values: RouteParameterValues | undefined =
    dynamicRouteParameters[
      routeKey(route) as keyof typeof dynamicRouteParameters
    ]
  if (!values) {
    throw new Error(
      `No seeded parameters are configured for ${routeKey(route)}.`,
    )
  }

  const unusedParameters = Object.keys(values).filter(
    (parameter) => !parameters.includes(parameter),
  )
  if (unusedParameters.length > 0) {
    throw new Error(
      `Seeded route ${routeKey(route)} has unused parameters: ${unusedParameters.join(', ')}.`,
    )
  }

  return route.path.replace(
    /:([A-Za-z][A-Za-z0-9_]*)/gu,
    (_placeholder, parameter: string) => {
      const value = values[parameter]
      if (!value) {
        throw new Error(
          `Seeded route ${routeKey(route)} has no value for :${parameter}.`,
        )
      }
      return encodeURIComponent(value)
    },
  )
}

export function collectSeededBrowserRouteCases(): readonly SeededBrowserRouteCase[] {
  const routes: readonly BrowserRoute[] = (
    ['public', 'admin'] as const
  ).flatMap((surface) =>
    checkedInFeatureRoutePaths[surface].map((path) => ({ path, surface })),
  )
  const inventoryKeys = new Set(routes.map(routeKey))
  const dynamicInventoryKeys = new Set(
    routes.filter((route) => route.path.includes(':')).map(routeKey),
  )
  const missingDynamicRoutes = [...dynamicInventoryKeys].filter(
    (key) => !(key in dynamicRouteParameters),
  )
  const staleDynamicRoutes = Object.keys(dynamicRouteParameters).filter(
    (key) => !dynamicInventoryKeys.has(key),
  )
  const staleMemberRoutes = [...memberRouteKeys].filter(
    (key) => !inventoryKeys.has(key),
  )
  const staleRedirects = Object.keys(redirectTargets).filter(
    (key) => !inventoryKeys.has(key),
  )

  const configurationErrors = [
    ...missingDynamicRoutes.map((key) => `missing dynamic route ${key}`),
    ...staleDynamicRoutes.map((key) => `stale dynamic route ${key}`),
    ...staleMemberRoutes.map((key) => `stale member route ${key}`),
    ...staleRedirects.map((key) => `stale redirect ${key}`),
  ]
  if (configurationErrors.length > 0) {
    throw new Error(
      `Seeded browser-route configuration is not exhaustive:\n${configurationErrors.join('\n')}`,
    )
  }

  return routes.map((route) => {
    const key = routeKey(route)
    const targetPath = redirectTargets[key as keyof typeof redirectTargets]
    return {
      ...route,
      access:
        route.surface === 'admin'
          ? 'manager'
          : memberRouteKeys.has(key)
            ? 'member'
            : 'anonymous',
      concretePath: materializeRoute(route),
      expectation: targetPath
        ? {
            kind: 'redirect',
            redirectStatus: 301,
            targetPath,
            targetStatus: 200,
          }
        : { kind: 'render', status: 200 },
    }
  })
}
