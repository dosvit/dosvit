import { appealsRouter } from '@dosvit/appeals/server'
import { broadcastsRouter } from '@dosvit/broadcasts/server'
import { budgetSimulatorRouter } from '@dosvit/budget-simulator/server'
import { calendarRouter } from '@dosvit/calendar/server'
import { communityStructureRouter } from '@dosvit/community-structure/server'
import { contract } from '@dosvit/contracts'
import { documentsRouter } from '@dosvit/documents/server'
import { eDataSpendingRouter } from '@dosvit/e-data-spending/server'
import { economicProfileRouter } from '@dosvit/economic-profile/server'
import { enterprisesRegistryRouter } from '@dosvit/enterprises-registry/server'
import { genderEqualityRouter } from '@dosvit/gender-equality/server'
import { investmentProjectsRouter } from '@dosvit/invest-projects/server'
import { jobsRouter } from '@dosvit/jobs-feature/server'
import { landingRouter } from '@dosvit/landing/server'
import { linksRouter } from '@dosvit/links/server'
import { memberProfileRouter } from '@dosvit/member-profile/server'
import { municipalityProfileRouter } from '@dosvit/municipality-profile/server'
import { newsRouter } from '@dosvit/news/server'
import { openBudgetRouter } from '@dosvit/open-budget/server'
import { participationBudgetRouter } from '@dosvit/participation-budget/server'
import { petitionsRouter } from '@dosvit/petitions/server'
import { prozorroTendersRouter } from '@dosvit/prozorro-tenders/server'
import { publicDiscussionsRouter } from '@dosvit/public-discussions/server'
import { servicesRouter } from '@dosvit/services/server'
import { staffProfileRouter } from '@dosvit/staff-profile/server'
import { staticPagesRouter } from '@dosvit/static-pages/server'
import { surveyRouter } from '@dosvit/survey/server'
import { implement } from '@orpc/server'

import { authorizationRouter } from './authorization-router'
import type { Context } from './context'
import { geocodingRouter } from './geocoding-router'
import { notificationsRouter } from './notifications-router'
import { organizationMembershipRouter } from './organization-membership-router'
import { platformRouter } from './platform-router'
import { searchRouter } from './search-router'
import { storedObjectsRouter } from './stored-objects-router'

const os = implement(contract).$context<Context>()

export const router = os.router({
  authorization: authorizationRouter,
  appeals: appealsRouter,
  broadcasts: broadcastsRouter,
  budgetSimulator: budgetSimulatorRouter,
  calendar: calendarRouter,
  platform: platformRouter,
  communityStructure: communityStructureRouter,
  documents: documentsRouter,
  eDataSpending: eDataSpendingRouter,
  economicProfile: economicProfileRouter,
  enterprisesRegistry: enterprisesRegistryRouter,
  genderEquality: genderEqualityRouter,
  geocoding: geocodingRouter,
  landing: landingRouter,
  investmentProjects: investmentProjectsRouter,
  jobs: jobsRouter,
  links: linksRouter,
  memberProfile: memberProfileRouter,
  municipalityProfile: municipalityProfileRouter,
  news: newsRouter,
  notifications: notificationsRouter,
  openBudget: openBudgetRouter,
  organizationMembership: organizationMembershipRouter,
  participationBudget: participationBudgetRouter,
  petitions: petitionsRouter,
  publicDiscussions: publicDiscussionsRouter,
  prozorroTenders: prozorroTendersRouter,
  search: searchRouter,
  services: servicesRouter,
  storedObjects: storedObjectsRouter,
  staticPages: staticPagesRouter,
  staffProfile: staffProfileRouter,
  survey: surveyRouter,
})
