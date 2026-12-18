import { appealsFeatureDefinition } from '@dosvit/appeals/definition'
import {
  dosvitAdminApiScopes,
  dosvitAdminOnlyApiScopes,
  dosvitManagerApiScopes,
} from '@dosvit/auth-logto/access-policy'
import { broadcastsFeatureDefinition } from '@dosvit/broadcasts/definition'
import { budgetSimulatorFeatureDefinition } from '@dosvit/budget-simulator/definition'
import { calendarFeatureDefinition } from '@dosvit/calendar/definition'
import { communityStructureFeatureDefinition } from '@dosvit/community-structure/definition'
import { documentsFeatureDefinition } from '@dosvit/documents/definition'
import { eDataSpendingFeatureDefinition } from '@dosvit/e-data-spending/definition'
import { economicProfileFeatureDefinition } from '@dosvit/economic-profile/definition'
import { enterprisesRegistryFeatureDefinition } from '@dosvit/enterprises-registry/definition'
import { genderEqualityFeatureDefinition } from '@dosvit/gender-equality/definition'
import { investmentProjectsFeatureDefinition } from '@dosvit/invest-projects/definition'
import { jobsFeatureDefinition } from '@dosvit/jobs-feature/definition'
import { landingFeatureDefinition } from '@dosvit/landing/definition'
import { linksFeatureDefinition } from '@dosvit/links/definition'
import { municipalityProfileFeatureDefinition } from '@dosvit/municipality-profile/definition'
import { newsFeatureDefinition } from '@dosvit/news/definition'
import { openBudgetFeatureDefinition } from '@dosvit/open-budget/definition'
import { participationBudgetFeatureDefinition } from '@dosvit/participation-budget/definition'
import { petitionsFeatureDefinition } from '@dosvit/petitions/definition'
import { prozorroTendersFeatureDefinition } from '@dosvit/prozorro-tenders/definition'
import { publicDiscussionsFeatureDefinition } from '@dosvit/public-discussions/definition'
import { servicesFeatureDefinition } from '@dosvit/services/definition'
import { staticPagesFeatureDefinition } from '@dosvit/static-pages/definition'
import { surveyFeatureDefinition } from '@dosvit/survey/definition'
import { describe, expect, it } from 'vitest'

const compiledFeatureDefinitions = [
  appealsFeatureDefinition,
  broadcastsFeatureDefinition,
  budgetSimulatorFeatureDefinition,
  calendarFeatureDefinition,
  communityStructureFeatureDefinition,
  documentsFeatureDefinition,
  eDataSpendingFeatureDefinition,
  economicProfileFeatureDefinition,
  enterprisesRegistryFeatureDefinition,
  genderEqualityFeatureDefinition,
  investmentProjectsFeatureDefinition,
  jobsFeatureDefinition,
  landingFeatureDefinition,
  linksFeatureDefinition,
  municipalityProfileFeatureDefinition,
  newsFeatureDefinition,
  openBudgetFeatureDefinition,
  participationBudgetFeatureDefinition,
  petitionsFeatureDefinition,
  prozorroTendersFeatureDefinition,
  publicDiscussionsFeatureDefinition,
  servicesFeatureDefinition,
  staticPagesFeatureDefinition,
  surveyFeatureDefinition,
] as const

const sharedAdminScopes = [
  'member-profile:self',
  'member-profile:read-admin',
  'staff-profile:self',
  'municipality-features:manage',
  'members:manage',
  'notifications:manage',
] as const

const featureScopes = compiledFeatureDefinitions.flatMap((definition) =>
  Object.values(definition.permissions),
)

const sortedUnique = (values: readonly string[]): readonly string[] =>
  [...new Set(values)].sort()

describe('compiled administration permission coverage', () => {
  it('requests exactly every compiled feature and shared administration scope', () => {
    expect(sortedUnique(dosvitAdminApiScopes)).toEqual(
      sortedUnique([...featureScopes, ...sharedAdminScopes]),
    )
  })

  it('keeps admin-only operations outside the manager role', () => {
    const adminOnlyScopes = new Set<string>(dosvitAdminOnlyApiScopes)

    expect(sortedUnique(dosvitManagerApiScopes)).toEqual(
      sortedUnique(
        [...featureScopes, ...sharedAdminScopes].filter(
          (scope) => !adminOnlyScopes.has(scope),
        ),
      ),
    )
  })
})
