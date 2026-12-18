import { createAppealsTestFixture } from '@dosvit/appeals/server/test-fixture'
import { createBudgetSimulatorTestFixture } from '@dosvit/budget-simulator/server/test-fixture'
import { createEDataSpendingTestFixture } from '@dosvit/e-data-spending/server/test-fixture'
import { createEconomicProfileTestFixture } from '@dosvit/economic-profile/server/test-fixture'
import { createGenderEqualityTestFixture } from '@dosvit/gender-equality/server/test-fixture'
import { createInvestmentProjectsTestFixture } from '@dosvit/invest-projects/server/test-fixture'
import { createJobsTestFixture } from '@dosvit/jobs-feature/server/test-fixture'
import { createOpenBudgetTestFixture } from '@dosvit/open-budget/server/test-fixture'
import { createParticipationBudgetTestFixture } from '@dosvit/participation-budget/server/test-fixture'
import { createPetitionsTestFixture } from '@dosvit/petitions/server/test-fixture'
import { createProzorroTendersTestFixture } from '@dosvit/prozorro-tenders/server/test-fixture'
import { createPublicDiscussionsTestFixture } from '@dosvit/public-discussions/server/test-fixture'
import { createServicesTestFixture } from '@dosvit/services/server/test-fixture'
import { createSurveyTestFixture } from '@dosvit/survey/server/test-fixture'
import { describe, expect, it } from 'vitest'

import { loadLocalDatabaseConfig } from './local-database-config'
import { assertTestMunicipalitySeedTarget } from './seed-test-municipality'
import { testMunicipality } from './test-municipality'
import { testMunicipalities } from './test-municipality-fleet'

describe('testMunicipality', () => {
  it('uses stable test-only identity and routing values', () => {
    expect(testMunicipality.id).toBe('00000000-0000-4000-8000-000000000001')
    expect(testMunicipality.hostname.endsWith('.localhost')).toBe(true)
    expect(testMunicipality.profile.email.endsWith('.test')).toBe(true)
    expect(testMunicipality.name).toContain('Вигадана')
    expect(testMunicipality.profile.description).toContain('не існує')
    expect(testMunicipality.profile.latitude).toBe('0.0000000')
    expect(testMunicipality.profile.longitude).toBe('0.0000000')
    expect(testMunicipality.logtoOrganizationId).toBe('org_test_hromada')
    expect(testMunicipality.actor.subject).toBe('user_test_hromada')
    expect(testMunicipality.actor.email.endsWith('.test')).toBe(true)
    expect(testMunicipality.databaseClusterKey).toBe('local-primary')
    expect(testMunicipality.enabledFeatures.map(({ key }) => key)).toEqual([
      'municipality-profile',
      'static-pages',
      'community-structure',
      'enterprises-registry',
      'news',
      'documents',
      'links',
      'broadcasts',
      'calendar',
      'landing',
      'economic-profile',
      'services',
      'invest-projects',
      'public-discussions',
      'survey',
      'appeals',
      'petitions',
      'jobs',
      'prozorro-tenders',
      'open-budget',
      'e-data-spending',
      'gender-equality',
      'budget-simulator',
      'participation-budget',
    ])
    expect(testMunicipality.disabledFeatures).toEqual([])
  })

  it('defines three stable and unmistakably fictional databases', () => {
    expect(testMunicipalities).toHaveLength(3)
    expect(new Set(testMunicipalities.map(({ id }) => id)).size).toBe(3)
    expect(
      new Set(testMunicipalities.map(({ hostname }) => hostname)).size,
    ).toBe(3)
    expect(new Set(testMunicipalities.map(({ actor }) => actor.id)).size).toBe(
      3,
    )
    expect(
      new Set(testMunicipalities.map(({ actor }) => actor.seededAuditEventId))
        .size,
    ).toBe(3)

    for (const municipality of testMunicipalities) {
      expect(municipality.name).toContain('Вигадана')
      expect(municipality.hostname.endsWith('.localhost')).toBe(true)
      expect(municipality.profile.email.endsWith('.test')).toBe(true)
      expect(municipality.actor.email.endsWith('.test')).toBe(true)
      expect(municipality.actor.subject.startsWith('user_test_')).toBe(true)
      const economicProfile = createEconomicProfileTestFixture(
        municipality.id,
        municipality.name,
        {
          id: municipality.territorialUnit.id,
          name: municipality.territorialUnit.name,
        },
        municipality.seededAt,
      )
      const services = createServicesTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const investmentProjects = createInvestmentProjectsTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const publicDiscussions = createPublicDiscussionsTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const survey = createSurveyTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const appeals = createAppealsTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const petitions = createPetitionsTestFixture(municipality.id)
      const jobs = createJobsTestFixture(
        municipality.id,
        municipality.name,
        {
          id: municipality.territorialUnit.id,
          label: municipality.territorialUnit.name,
        },
        municipality.seededAt,
      )
      const prozorroTenders = createProzorroTendersTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const openBudget = createOpenBudgetTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const eDataSpending = createEDataSpendingTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const genderEquality = createGenderEqualityTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const budgetSimulator = createBudgetSimulatorTestFixture(
        municipality.id,
        municipality.seededAt,
      )
      const participationBudget = createParticipationBudgetTestFixture(
        municipality.id,
        municipality.seededAt,
      )
      const expectedFeatureKeys = testMunicipality.enabledFeatures
        .map(({ key }) => key)
        .filter(
          (key) =>
            (key !== 'economic-profile' || economicProfile.featureEnabled) &&
            (key !== 'services' || services.featureEnabled) &&
            (key !== 'invest-projects' || investmentProjects.featureEnabled) &&
            (key !== 'public-discussions' ||
              publicDiscussions.featureEnabled) &&
            (key !== 'survey' || survey.featureEnabled) &&
            (key !== 'appeals' || appeals.featureEnabled) &&
            (key !== 'petitions' || petitions.featureEnabled) &&
            (key !== 'jobs' || jobs.featureEnabled) &&
            (key !== 'prozorro-tenders' || prozorroTenders.featureEnabled) &&
            (key !== 'open-budget' || openBudget.featureEnabled) &&
            (key !== 'e-data-spending' || eDataSpending.featureEnabled) &&
            (key !== 'gender-equality' || genderEquality.featureEnabled) &&
            (key !== 'budget-simulator' || budgetSimulator.featureEnabled) &&
            (key !== 'participation-budget' ||
              participationBudget.featureEnabled),
        )
      expect(municipality.enabledFeatures.map(({ key }) => key)).toEqual(
        expectedFeatureKeys,
      )
    }
    expect(
      testMunicipalities
        .map((municipality) =>
          createBudgetSimulatorTestFixture(
            municipality.id,
            municipality.seededAt,
          ),
        )
        .map(({ scenario, featureEnabled }) => ({
          scenario,
          featureEnabled,
        })),
    ).toEqual([
      { scenario: 'rich', featureEnabled: true },
      { scenario: 'sparse', featureEnabled: true },
      { scenario: 'disabled-retained', featureEnabled: false },
    ])
    expect(
      testMunicipalities
        .map((municipality) =>
          createParticipationBudgetTestFixture(
            municipality.id,
            municipality.seededAt,
          ),
        )
        .map(({ scenario, featureEnabled }) => ({
          scenario,
          featureEnabled,
        })),
    ).toEqual([
      { scenario: 'rich', featureEnabled: true },
      { scenario: 'sparse', featureEnabled: true },
      { scenario: 'disabled-retained', featureEnabled: false },
    ])
    expect(
      testMunicipalities
        .map((municipality) =>
          createJobsTestFixture(
            municipality.id,
            municipality.name,
            {
              id: municipality.territorialUnit.id,
              label: municipality.territorialUnit.name,
            },
            municipality.seededAt,
          ),
        )
        .map(({ scenario, featureEnabled }) => ({
          scenario,
          featureEnabled,
        })),
    ).toEqual([
      { scenario: 'rich', featureEnabled: true },
      { scenario: 'sparse', featureEnabled: true },
      { scenario: 'disabled-retained', featureEnabled: false },
    ])
    expect(
      testMunicipalities
        .map((municipality) =>
          createEDataSpendingTestFixture(
            municipality.id,
            municipality.name,
            municipality.seededAt,
          ),
        )
        .map(({ scenario, featureEnabled }) => ({
          scenario,
          featureEnabled,
        })),
    ).toEqual([
      { scenario: 'rich', featureEnabled: true },
      { scenario: 'sparse', featureEnabled: true },
      { scenario: 'disabled-retained', featureEnabled: false },
    ])
    expect(
      testMunicipalities
        .map((municipality) =>
          createGenderEqualityTestFixture(
            municipality.id,
            municipality.name,
            municipality.seededAt,
          ),
        )
        .map(({ scenario, featureEnabled }) => ({
          scenario,
          featureEnabled,
        })),
    ).toEqual([
      { scenario: 'rich', featureEnabled: true },
      { scenario: 'sparse', featureEnabled: true },
      { scenario: 'disabled-retained', featureEnabled: false },
    ])
    expect(
      testMunicipalities
        .map((municipality) =>
          createOpenBudgetTestFixture(
            municipality.id,
            municipality.name,
            municipality.seededAt,
          ),
        )
        .map(({ scenario, featureEnabled }) => ({
          scenario,
          featureEnabled,
        })),
    ).toEqual([
      { scenario: 'rich', featureEnabled: true },
      { scenario: 'sparse', featureEnabled: true },
      { scenario: 'disabled-retained', featureEnabled: false },
    ])
    expect(
      testMunicipalities
        .map((municipality) =>
          createProzorroTendersTestFixture(
            municipality.id,
            municipality.name,
            municipality.seededAt,
          ),
        )
        .map(({ scenario, featureEnabled }) => ({
          scenario,
          featureEnabled,
        })),
    ).toEqual([
      { scenario: 'rich', featureEnabled: true },
      { scenario: 'sparse', featureEnabled: true },
      { scenario: 'disabled-retained', featureEnabled: false },
    ])
    expect(testMunicipalities[1].disabledFeatures).toEqual([
      {
        key: 'invest-projects',
        navigationEnabled: false,
        navigationOrder: 130,
      },
    ])
    expect(testMunicipalities[2].disabledFeatures).toEqual([
      {
        key: 'public-discussions',
        navigationEnabled: false,
        navigationOrder: 110,
      },
      {
        key: 'survey',
        navigationEnabled: false,
        navigationOrder: 120,
      },
      {
        key: 'appeals',
        navigationEnabled: false,
        navigationOrder: 130,
      },
      {
        key: 'petitions',
        navigationEnabled: false,
        navigationOrder: 140,
      },
      {
        key: 'jobs',
        navigationEnabled: false,
        navigationOrder: 150,
      },
      {
        key: 'prozorro-tenders',
        navigationEnabled: false,
        navigationOrder: 160,
      },
      {
        key: 'open-budget',
        navigationEnabled: false,
        navigationOrder: 170,
      },
      {
        key: 'e-data-spending',
        navigationEnabled: false,
        navigationOrder: 210,
      },
      {
        key: 'gender-equality',
        navigationEnabled: false,
        navigationOrder: 220,
      },
      {
        key: 'budget-simulator',
        navigationEnabled: false,
        navigationOrder: 230,
      },
      {
        key: 'participation-budget',
        navigationEnabled: false,
        navigationOrder: 240,
      },
    ])
  })

  it('allows only an unmistakably isolated test target', () => {
    const config = loadLocalDatabaseConfig({})

    expect(() => assertTestMunicipalitySeedTarget(config)).not.toThrow()
    expect(() =>
      assertTestMunicipalitySeedTarget({ ...config, host: 'postgres' }, false),
    ).toThrow(/non-local PostgreSQL host/)
    expect(() =>
      assertTestMunicipalitySeedTarget({ ...config, host: 'postgres' }, true),
    ).not.toThrow()
    const unsafePrimary = {
      ...config.testTenant,
      database: 'real_municipality',
    }
    expect(() =>
      assertTestMunicipalitySeedTarget({
        ...config,
        testTenant: unsafePrimary,
        testTenants: [
          unsafePrimary,
          config.testTenants[1],
          config.testTenants[2],
        ],
      }),
    ).toThrow(/standalone "test" token/)
  })
})
