import { supportedAppealsSourceVersions } from './appeals/appeals-version'
import { broadcastsVersionDispositions } from './broadcasts/broadcasts-version'
import { budgetSimulatorVersionDispositions } from './budget-simulator/budget-simulator-version'
import { calendarServingVersion } from './calendar/calendar-version'
import { communityStructureVersionDispositions } from './community-structure/community-structure-version'
import { documentsVersionDispositions } from './documents/documents-version'
import { eDataSpendingVersionDispositions } from './e-data-spending/e-data-spending-version'
import { economicProfileServingVersion } from './economic-profile/economic-profile-version'
import { enterprisesRegistryServingVersion } from './enterprises-registry/enterprises-registry-version'
import { genderEqualityVersionDispositions } from './gender-equality/gender-equality-version'
import { supportedInvestmentProjectsSourceVersions } from './invest-projects/invest-projects-version'
import { supportedJobsSourceVersions } from './jobs/jobs-version'
import { landingServingVersions } from './landing/landing-version'
import { linksVersionDispositions } from './links/links-version'
import type { RetainedFeatureMigrationKey } from './migration-catalog-schema'
import { newsServingVersion } from './news/news-version'
import { openBudgetVersionDispositions } from './open-budget/open-budget-version'
import { participationBudgetVersionDispositions } from './participation-budget/participation-budget-version'
import { supportedPetitionsSourceVersions } from './petitions/petitions-version'
import { prozorroTendersVersionDispositions } from './prozorro-tenders/prozorro-tenders-version'
import { publicDiscussionsServingVersion } from './public-discussions/public-discussions-version'
import { servicesVersionDispositions } from './services/services-version'
import { staticPagesSourceVersions } from './static-pages/static-pages-model'
import { surveyServingVersion } from './survey/survey-version'

type VersionDisposition = {
  readonly version: string
  readonly applySupported: boolean
}

const applySupportedVersions = (
  dispositions: readonly VersionDisposition[],
): readonly string[] =>
  dispositions
    .filter(({ applySupported }) => applySupported)
    .map(({ version }) => version)

/** Exact versions accepted by the current source adapters; never semver ranges. */
export const retainedFeatureSourceVersions = {
  appeals: supportedAppealsSourceVersions,
  broadcasts: applySupportedVersions(broadcastsVersionDispositions),
  'budget-simulator': applySupportedVersions(
    budgetSimulatorVersionDispositions,
  ),
  calendar: [calendarServingVersion],
  'community-structure': applySupportedVersions(
    communityStructureVersionDispositions,
  ),
  documents: applySupportedVersions(documentsVersionDispositions),
  'e-data-spending': applySupportedVersions(eDataSpendingVersionDispositions),
  'economic-profile': [economicProfileServingVersion],
  'enterprises-registry': [enterprisesRegistryServingVersion],
  'gender-equality': applySupportedVersions(genderEqualityVersionDispositions),
  'invest-projects': supportedInvestmentProjectsSourceVersions,
  jobs: supportedJobsSourceVersions,
  landing: landingServingVersions,
  links: applySupportedVersions(linksVersionDispositions),
  news: [newsServingVersion],
  'open-budget': applySupportedVersions(openBudgetVersionDispositions),
  'participation-budget': applySupportedVersions(
    participationBudgetVersionDispositions,
  ),
  petitions: supportedPetitionsSourceVersions,
  'prozorro-tenders': applySupportedVersions(
    prozorroTendersVersionDispositions,
  ),
  'public-discussions': [publicDiscussionsServingVersion],
  services: applySupportedVersions(servicesVersionDispositions),
  'static-pages': staticPagesSourceVersions,
  survey: [surveyServingVersion],
} as const satisfies Readonly<
  Record<RetainedFeatureMigrationKey, readonly string[]>
>
