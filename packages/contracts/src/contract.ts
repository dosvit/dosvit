import type {
  InferContractRouterInputs,
  InferContractRouterOutputs,
} from '@orpc/contract'
import { appealsContract } from './appeals'
import { authorizationContract } from './authorization'
import { broadcastsContract } from './broadcasts'
import { budgetSimulatorContract } from './budget-simulator'
import { calendarContract } from './calendar'
import { communityStructureContract } from './community-structure'
import { documentsContract } from './documents'
import { eDataSpendingContract } from './e-data-spending'
import { economicProfileContract } from './economic-profile'
import { enterprisesRegistryContract } from './enterprises-registry'
import { genderEqualityContract } from './gender-equality'
import { geocodingContract } from './geocoding'
import { investmentProjectsContract } from './invest-projects'
import { jobsContract } from './jobs'
import { landingContract } from './landing'
import { linksContract } from './links'
import { memberProfileContract } from './member-profile'
import { municipalityProfileContract } from './municipality-profile'
import { newsContract } from './news'
import { notificationsContract } from './notifications'
import { openBudgetContract } from './open-budget'
import { organizationMembershipContract } from './organization-membership'
import { participationBudgetContract } from './participation-budget'
import { petitionsContract } from './petitions'
import { platformContract } from './platform'
import { prozorroTendersContract } from './prozorro-tenders'
import { publicDiscussionsContract } from './public-discussions'
import { searchContract } from './search'
import { servicesContract } from './services'
import { staffProfileContract } from './staff-profile'
import { staticPagesContract } from './static-pages'
import { storedObjectsContract } from './stored-objects'
import { surveyContract } from './survey'

export const contract = {
  authorization: authorizationContract,
  appeals: appealsContract,
  broadcasts: broadcastsContract,
  budgetSimulator: budgetSimulatorContract,
  calendar: calendarContract,
  communityStructure: communityStructureContract,
  documents: documentsContract,
  eDataSpending: eDataSpendingContract,
  economicProfile: economicProfileContract,
  enterprisesRegistry: enterprisesRegistryContract,
  genderEquality: genderEqualityContract,
  geocoding: geocodingContract,
  landing: landingContract,
  investmentProjects: investmentProjectsContract,
  jobs: jobsContract,
  links: linksContract,
  memberProfile: memberProfileContract,
  news: newsContract,
  notifications: notificationsContract,
  openBudget: openBudgetContract,
  organizationMembership: organizationMembershipContract,
  petitions: petitionsContract,
  participationBudget: participationBudgetContract,
  publicDiscussions: publicDiscussionsContract,
  prozorroTenders: prozorroTendersContract,
  search: searchContract,
  services: servicesContract,
  platform: platformContract,
  municipalityProfile: municipalityProfileContract,
  storedObjects: storedObjectsContract,
  staticPages: staticPagesContract,
  staffProfile: staffProfileContract,
  survey: surveyContract,
}

export type ContractInputs = InferContractRouterInputs<typeof contract>
export type ContractOutputs = InferContractRouterOutputs<typeof contract>
