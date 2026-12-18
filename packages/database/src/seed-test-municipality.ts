import { createAppealsTestFixture } from '@dosvit/appeals/server/test-fixture'
import { createBroadcastsTestFixture } from '@dosvit/broadcasts/server/test-fixture'
import { createBudgetSimulatorTestFixture } from '@dosvit/budget-simulator/server/test-fixture'
import { createCalendarTestFixture } from '@dosvit/calendar/server/test-fixture'
import { createCommunityStructureTestFixture } from '@dosvit/community-structure/server/test-fixture'
import { collectManagedImageObjectIds } from '@dosvit/contracts/rich-text'
import { createDocumentsTestFixture } from '@dosvit/documents/server/test-fixture'
import { createEDataSpendingTestFixture } from '@dosvit/e-data-spending/server/test-fixture'
import { createEconomicProfileTestFixture } from '@dosvit/economic-profile/server/test-fixture'
import { createEnterprisesRegistryTestFixture } from '@dosvit/enterprises-registry/server/test-fixture'
import { createGenderEqualityTestFixture } from '@dosvit/gender-equality/server/test-fixture'
import { createInvestmentProjectsTestFixture } from '@dosvit/invest-projects/server/test-fixture'
import { createJobsTestFixture } from '@dosvit/jobs-feature/server/test-fixture'
import { createLandingTestFixture } from '@dosvit/landing/server/test-fixture'
import { createLinksTestFixture } from '@dosvit/links/server/test-fixture'
import { createMunicipalityProfileTestFixture } from '@dosvit/municipality-profile/server/test-fixture'
import { createNewsTestFixture } from '@dosvit/news/server/test-fixture'
import { createOpenBudgetTestFixture } from '@dosvit/open-budget/server/test-fixture'
import { createParticipationBudgetTestFixture } from '@dosvit/participation-budget/server/test-fixture'
import { createPetitionsTestFixture } from '@dosvit/petitions/server/test-fixture'
import { createProzorroTendersTestFixture } from '@dosvit/prozorro-tenders/server/test-fixture'
import { createPublicDiscussionsTestFixture } from '@dosvit/public-discussions/server/test-fixture'
import { createServicesTestFixture } from '@dosvit/services/server/test-fixture'
import { createStaticPagesTestFixture } from '@dosvit/static-pages/server/test-fixture'
import { deterministicTestObjectSha256 } from '@dosvit/stored-objects/test-fixture-content'
import { createSurveyTestFixture } from '@dosvit/survey/server/test-fixture'
import { eq, ne } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'
import {
  buildDatabaseUrl,
  type DatabaseIdentity,
  type LocalDatabaseConfig,
  loadLocalDatabaseConfig,
} from './local-database-config'
import { createMemberProfileTestFixture } from './member-profile-test-fixture'
import { createNotificationTestFixture } from './notification-test-fixture'
import {
  municipalities,
  municipalityBranding,
  municipalityDomains,
  municipalityFeatures,
  municipalityGeography,
  municipalityLegacyRoutes,
  regions,
  settlementTypes,
  tenantDatabases,
  territorialDistricts,
  territorialUnits,
} from './platform/schema'
import { createStaffProfileTestFixture } from './staff-profile-test-fixture'
import {
  appealFiles,
  appealNotificationDeliveries,
  appealSettings,
  appealSettingsDocuments,
  appealState,
  appealStatusEvents,
  appealStatuses,
  appealStatusTransitions,
  appeals,
  appealTopics,
  auditEvents,
  broadcastAboutSections,
  broadcastVideos,
  budgetSimulatorSettings,
  calendarEventAttachments,
  calendarEventGalleryItems,
  calendarEventInlineImages,
  calendarEvents,
  calendarEventTagLinks,
  calendarEventTags,
  calendarEventTypes,
  citizenServiceDocumentLinks,
  citizenServiceOnlineLinks,
  citizenServiceProviderLinks,
  citizenServiceRates,
  citizenServiceRegulatoryLinks,
  citizenServices,
  citizenServiceTemplates,
  communityStructureCommissions,
  communityStructureElectedTerms,
  communityStructureParties,
  communityStructureUnitDocuments,
  communityStructureUnitFiles,
  communityStructureUnitReports,
  communityStructureUnits,
  documentArchiveDirectories,
  documentArchiveFiles,
  documentArchives,
  documentAttachments,
  documentBusinessStatuses,
  documentCategories,
  documentConvocations,
  documentKeywordLinks,
  documentKeywords,
  documentRelations,
  documentSessions,
  documents,
  documentTagLinks,
  documentTags,
  documentTypes,
  economicProfileAssets,
  economicProfileSections,
  eDataSpendingContractOwners,
  eDataSpendingContracts,
  eDataSpendingImportCheckpoints,
  eDataSpendingImportRejections,
  eDataSpendingImportRuns,
  eDataSpendingSettings,
  eDataSpendingTransactionOwners,
  eDataSpendingTransactions,
  enterpriseAssets,
  enterpriseDocumentLinks,
  enterpriseOfferings,
  enterpriseOwnershipTypes,
  enterpriseScheduleEntries,
  enterpriseSectors,
  enterprises,
  genderEqualitySections,
  genderEqualitySettings,
  investmentProjectAddresses,
  investmentProjectCategories,
  investmentProjectDocuments,
  investmentProjectFundingSources,
  investmentProjectGalleryItems,
  investmentProjectProjectTags,
  investmentProjects,
  investmentProjectTags,
  jobApplicationResumeFiles,
  jobApplications,
  jobCategories,
  jobOutboxIntents,
  jobReminders,
  jobSettings,
  jobVacancies,
  jobVacancyCompetitionResults,
  jobVacancyRequirements,
  landingGalleryItems,
  landingInformers,
  landingPartners,
  landingSections,
  landingSettings,
  landingShortcuts,
  landingUsefulLinks,
  linksExternalLinks,
  memberProfiles,
  municipalityFeedback,
  municipalityFeedbackAttachments,
  municipalityHotlineContacts,
  municipalityOfficeHours,
  municipalityProfiles,
  newsArticleDocuments,
  newsArticleGalleryItems,
  newsArticleInlineImages,
  newsArticles,
  newsArticleTags,
  newsCategories,
  newsTags,
  notificationAttempts,
  notificationRequests,
  notificationSuppressions,
  openBudgetAttachments,
  openBudgetClassifiers,
  openBudgetEntries,
  openBudgetOfficialProjections,
  openBudgetPeriods,
  openBudgetSettings,
  openBudgetValues,
  participationBudgetProjects,
  participationBudgetSettings,
  participationBudgetSnapshots,
  participationBudgetStages,
  petitionCategories,
  petitionFiles,
  petitionHelp,
  petitionLifecycleEvents,
  petitionNotificationDeliveries,
  petitionOutboxIntents,
  petitionReceptionContacts,
  petitionReceptionPoints,
  petitionReceptionSchedules,
  petitionSettings,
  petitionSettingsDocuments,
  petitionSettingsNews,
  petitionState,
  petitions,
  petitionVotes,
  prozorroTenderImportRuns,
  prozorroTenderOwners,
  prozorroTenderSettings,
  prozorroTenders,
  publicDiscussionActDocuments,
  publicDiscussionActLifecycleIntents,
  publicDiscussionActReactions,
  publicDiscussionActs,
  publicDiscussionActTags,
  publicDiscussionCategories,
  publicDiscussionCommentReactions,
  publicDiscussionComments,
  publicDiscussionConsultationActs,
  publicDiscussionConsultationLifecycleIntents,
  publicDiscussionConsultations,
  publicDiscussionSectionReactions,
  publicDiscussionSections,
  publicDiscussionsSettings,
  publicDiscussionTags,
  publicDiscussionTypes,
  serviceCatalogSections,
  serviceCatalogSettings,
  staffProfiles,
  staticPageDocuments,
  staticPageGalleryItems,
  staticPageGroups,
  staticPageSlugRedirects,
  staticPages,
  storedObjects,
  surveyAnswers,
  surveyAnswerVariants,
  surveyAttachments,
  surveyCategories,
  surveyCommentReactions,
  surveyComments,
  surveyDocuments,
  surveyLifecycleIntents,
  surveyQuestions,
  surveySettings,
  surveySubmissions,
  surveys,
  surveyVariants,
  tenantActors,
  tenantIdentity,
} from './tenant/schema'
import type { TestMunicipalitySeed } from './test-municipality'
import { testMunicipalities } from './test-municipality-fleet'

const testSeedLockNamespace = 1_414_743_363
const testNameTokenPattern = /(^|_)test(_|$)/
const loopbackHosts = new Set(['127.0.0.1', '::1', '[::1]', 'localhost'])

type TestMunicipalityTarget = {
  readonly fixture: TestMunicipalitySeed
  readonly identity: DatabaseIdentity
}

const getTestMunicipalityTargets = (
  config: LocalDatabaseConfig,
): readonly TestMunicipalityTarget[] =>
  testMunicipalities.map((fixture, index) => {
    const identity = config.testTenants[index]
    if (!identity) {
      throw new Error(`Missing database target for test fixture ${fixture.key}`)
    }
    return { fixture, identity }
  })

export const assertTestMunicipalitySeedTarget = (
  config: LocalDatabaseConfig,
  allowRemote = process.env.DOSVIT_ALLOW_REMOTE_TEST_SEED === 'true',
): void => {
  for (const { fixture, identity } of getTestMunicipalityTargets(config)) {
    if (
      !testNameTokenPattern.test(identity.database) ||
      !testNameTokenPattern.test(identity.owner) ||
      !testNameTokenPattern.test(identity.user)
    ) {
      throw new Error(
        'Refusing to seed: every test tenant database, owner, and runtime role must contain a standalone "test" token',
      )
    }
    if (
      identity.database === config.platform.database ||
      identity.database === config.admin.database
    ) {
      throw new Error(
        'Refusing to seed: a test tenant must not reuse the platform or admin database',
      )
    }
    if (
      !fixture.hostname.endsWith('.localhost') ||
      !fixture.profile.email.endsWith('.test') ||
      !fixture.name.includes('Вигадана')
    ) {
      throw new Error(
        'Refusing to seed: every fixture must be unmistakably fake and use reserved test-only hostname and email suffixes',
      )
    }
  }

  if (!loopbackHosts.has(config.host) && !allowRemote) {
    throw new Error(
      'Refusing to seed a non-local PostgreSQL host. Set DOSVIT_ALLOW_REMOTE_TEST_SEED=true only for an isolated test environment.',
    )
  }
}

const connectPlatform = async (
  config: LocalDatabaseConfig,
  applicationName: string,
): Promise<Client> => {
  const client = new Client({
    connectionString: buildDatabaseUrl(config, config.platform),
    application_name: applicationName,
    connectionTimeoutMillis: 5_000,
  })
  await client.connect()
  return client
}

const acquireSeedLock = async (
  client: Client,
  lockName: string,
): Promise<void> => {
  await client.query("set statement_timeout = '30s'")
  await client.query({
    text: 'select pg_advisory_lock($1::integer, hashtext($2))',
    values: [testSeedLockNamespace, lockName],
  })
  await client.query('set statement_timeout = 0')
}

const clearStaleTestMunicipalities = async (
  config: LocalDatabaseConfig,
  retainedMunicipalityIds: readonly string[],
): Promise<void> => {
  const client = new Client({
    connectionString: buildDatabaseUrl(config, {
      ...config.admin,
      database: config.platform.database,
    }),
    application_name: 'dosvit-test-registry-cleanup',
    connectionTimeoutMillis: 5_000,
  })
  await client.connect()
  try {
    /*
     * Nothing stale means nothing to bypass. The triggers below are lifted
     * with `session_replication_role`, which only a superuser may set, and a
     * managed cluster — the one behind a seeded deploy preview — never grants
     * that. Checking first keeps the ordinary case, a fleet that already holds
     * exactly the fixtures it should, from needing a privilege it never uses.
     */
    const stale = await client.query<{ readonly id: string }>({
      text: `
        select id
        from municipalities
        where is_test = true
          and not (id = any($1::uuid[]))
        limit 1
      `,
      values: [retainedMunicipalityIds],
    })
    if (stale.rows.length === 0) {
      return
    }

    await client.query('begin')
    // Both journals are append-only in normal operation. The test-fleet
    // reset owns only unmistakably synthetic municipalities, so bypass their
    // immutability triggers for those rows and restore normal FK behavior
    // before deleting the municipality and its cascaded test data.
    await client.query('set local session_replication_role = replica')
    for (const table of [
      'logto_membership_operations',
      'platform_audit_events',
    ] as const) {
      await client.query({
        text: `
          delete from ${table}
          where municipality_id in (
            select id
            from municipalities
            where is_test = true
              and not (id = any($1::uuid[]))
          )
        `,
        values: [retainedMunicipalityIds],
      })
    }
    await client.query('set local session_replication_role = origin')
    await client.query({
      text: `
        delete from municipalities
        where is_test = true
          and not (id = any($1::uuid[]))
      `,
      values: [retainedMunicipalityIds],
    })
    await client.query('commit')
  } catch (error) {
    await client.query('rollback').catch(() => undefined)
    throw error
  } finally {
    await client.end()
  }
}

export const seedTestMunicipalityRegistry = async (
  config: LocalDatabaseConfig,
): Promise<void> => {
  assertTestMunicipalitySeedTarget(config)
  const targets = getTestMunicipalityTargets(config)
  const platformClient = await connectPlatform(
    config,
    'dosvit-test-registry-seeder',
  )

  try {
    await acquireSeedLock(
      platformClient,
      'dosvit:test-municipality-fleet-registry',
    )
    const platform = drizzle({
      client: platformClient,
      casing: 'snake_case',
    })
    const fixtureIds = targets.map(({ fixture }) => fixture.id)
    await clearStaleTestMunicipalities(config, fixtureIds)
    const sharedGeography = targets[0]?.fixture.territorialUnit
    if (
      !sharedGeography ||
      targets.some(
        ({ fixture }) =>
          fixture.territorialUnit.regionId !== sharedGeography.regionId ||
          fixture.territorialUnit.districtId !== sharedGeography.districtId ||
          fixture.territorialUnit.settlementTypeId !==
            sharedGeography.settlementTypeId,
      )
    ) {
      throw new Error(
        'Fictional municipality geography must use one deterministic test reference spine',
      )
    }

    await platform.transaction(async (transaction) => {
      await transaction
        .insert(regions)
        .values({
          id: sharedGeography.regionId,
          name: 'Неіснуюча область тестового флоту',
          createdAt: testMunicipalities[0].seededAt,
          updatedAt: testMunicipalities[0].seededAt,
        })
        .onConflictDoUpdate({
          target: regions.id,
          set: {
            name: 'Неіснуюча область тестового флоту',
            updatedAt: testMunicipalities[0].seededAt,
          },
        })
      await transaction
        .insert(settlementTypes)
        .values({
          id: sharedGeography.settlementTypeId,
          name: 'вигадане тестове місто',
          createdAt: testMunicipalities[0].seededAt,
          updatedAt: testMunicipalities[0].seededAt,
        })
        .onConflictDoUpdate({
          target: settlementTypes.id,
          set: {
            name: 'вигадане тестове місто',
            updatedAt: testMunicipalities[0].seededAt,
          },
        })
      await transaction
        .insert(territorialDistricts)
        .values({
          id: sharedGeography.districtId,
          regionId: sharedGeography.regionId,
          name: 'Неіснуючий тестовий район',
          createdAt: testMunicipalities[0].seededAt,
          updatedAt: testMunicipalities[0].seededAt,
        })
        .onConflictDoUpdate({
          target: territorialDistricts.id,
          set: {
            regionId: sharedGeography.regionId,
            name: 'Неіснуючий тестовий район',
            updatedAt: testMunicipalities[0].seededAt,
          },
        })

      for (const { fixture, identity } of targets) {
        const seededAt = fixture.seededAt
        const economicProfileFixture = createEconomicProfileTestFixture(
          fixture.id,
          fixture.name,
          {
            id: fixture.territorialUnit.id,
            name: fixture.territorialUnit.name,
          },
          seededAt,
        )
        const economicProfileTerritorialUnit =
          economicProfileFixture.coreProjection.territorialUnits[0]
        if (!economicProfileTerritorialUnit) {
          throw new Error(
            `Economic Profile fixture has no territorial unit for ${fixture.key}`,
          )
        }
        await transaction
          .insert(municipalities)
          .values({
            id: fixture.id,
            key: fixture.key,
            name: fixture.name,
            shortName: fixture.shortName,
            regionName: fixture.regionName,
            timezone: fixture.timezone,
            theme: fixture.theme,
            defaultFeatureKey: fixture.defaultFeatureKey,
            logtoOrganizationId: fixture.logtoOrganizationId,
            menuEnabled: true,
            isTest: true,
            createdAt: seededAt,
            updatedAt: seededAt,
          })
          .onConflictDoUpdate({
            target: municipalities.id,
            set: {
              key: fixture.key,
              name: fixture.name,
              shortName: fixture.shortName,
              regionName: fixture.regionName,
              timezone: fixture.timezone,
              theme: fixture.theme,
              defaultFeatureKey: fixture.defaultFeatureKey,
              logtoOrganizationId: fixture.logtoOrganizationId,
              menuEnabled: true,
              isTest: true,
              createdAt: seededAt,
              updatedAt: seededAt,
            },
          })

        await transaction
          .delete(territorialUnits)
          .where(eq(territorialUnits.municipalityId, fixture.id))
        await transaction.insert(territorialUnits).values({
          id: fixture.territorialUnit.id,
          municipalityId: fixture.id,
          districtId: fixture.territorialUnit.districtId,
          settlementTypeId: fixture.territorialUnit.settlementTypeId,
          name: fixture.territorialUnit.name,
          legacySlug: fixture.territorialUnit.legacySlug,
          areaSquareKilometers:
            economicProfileTerritorialUnit.areaSquareKilometres === null
              ? null
              : Number(economicProfileTerritorialUnit.areaSquareKilometres),
          population: economicProfileTerritorialUnit.population,
          createdAt: seededAt,
          updatedAt: seededAt,
        })
        await transaction
          .insert(municipalityGeography)
          .values({
            municipalityId: fixture.id,
            regionId: fixture.territorialUnit.regionId,
            administrativeCenterId: fixture.territorialUnit.id,
            createdAt: seededAt,
            updatedAt: seededAt,
          })
          .onConflictDoUpdate({
            target: municipalityGeography.municipalityId,
            set: {
              regionId: fixture.territorialUnit.regionId,
              administrativeCenterId: fixture.territorialUnit.id,
              updatedAt: seededAt,
            },
          })

        await transaction
          .insert(municipalityBranding)
          .values({
            municipalityId: fixture.id,
            metaTitle: fixture.branding.metaTitle,
            metaDescription: fixture.branding.metaDescription,
            logoObjectId: fixture.branding.logoObjectId,
            shareImageObjectId: fixture.branding.shareImageObjectId,
            legacyLogoSourcePath: null,
            legacyShareImageSourcePath: null,
            createdAt: seededAt,
            updatedAt: seededAt,
          })
          .onConflictDoUpdate({
            target: municipalityBranding.municipalityId,
            set: {
              metaTitle: fixture.branding.metaTitle,
              metaDescription: fixture.branding.metaDescription,
              logoObjectId: fixture.branding.logoObjectId,
              shareImageObjectId: fixture.branding.shareImageObjectId,
              legacyLogoSourcePath: null,
              legacyShareImageSourcePath: null,
              updatedAt: seededAt,
            },
          })

        await transaction
          .delete(municipalityDomains)
          .where(eq(municipalityDomains.municipalityId, fixture.id))
        await transaction.insert(municipalityDomains).values({
          id: fixture.domainId,
          municipalityId: fixture.id,
          hostname: fixture.hostname,
          isPrimary: true,
          createdAt: seededAt,
          updatedAt: seededAt,
        })

        await transaction
          .delete(municipalityLegacyRoutes)
          .where(eq(municipalityLegacyRoutes.municipalityId, fixture.id))
        if (fixture.legacyRoutes.length > 0) {
          await transaction.insert(municipalityLegacyRoutes).values(
            fixture.legacyRoutes.map((route) => ({
              id: route.id,
              municipalityId: fixture.id,
              featureKey: route.featureKey,
              fromPath: route.fromPath,
              toPath: route.toPath,
              createdAt: seededAt,
              updatedAt: seededAt,
            })),
          )
        }

        await transaction
          .insert(tenantDatabases)
          .values({
            municipalityId: fixture.id,
            clusterKey: fixture.databaseClusterKey,
            databaseName: identity.database,
            databaseOwner: identity.owner,
            databaseRole: identity.user,
            status: 'provisioning',
            createdAt: seededAt,
            updatedAt: seededAt,
          })
          .onConflictDoUpdate({
            target: tenantDatabases.municipalityId,
            set: {
              clusterKey: fixture.databaseClusterKey,
              databaseName: identity.database,
              databaseOwner: identity.owner,
              databaseRole: identity.user,
              status: 'provisioning',
              createdAt: seededAt,
              updatedAt: seededAt,
            },
          })

        await transaction
          .delete(municipalityFeatures)
          .where(eq(municipalityFeatures.municipalityId, fixture.id))
        for (const feature of fixture.enabledFeatures) {
          await transaction.insert(municipalityFeatures).values({
            municipalityId: fixture.id,
            featureKey: feature.key,
            enabled: true,
            navigationEnabled: feature.navigationEnabled,
            navigationOrder: feature.navigationOrder,
            adminNavigationEnabled:
              feature.adminNavigationEnabled ?? feature.navigationEnabled,
            extendedNavigationEnabled:
              feature.extendedNavigationEnabled ?? false,
            extendedNavigationOrder: feature.extendedNavigationOrder ?? null,
            createdAt: seededAt,
            updatedAt: seededAt,
          })
        }
        for (const feature of fixture.disabledFeatures) {
          await transaction.insert(municipalityFeatures).values({
            municipalityId: fixture.id,
            featureKey: feature.key,
            enabled: false,
            navigationEnabled: feature.navigationEnabled,
            navigationOrder: feature.navigationOrder,
            adminNavigationEnabled: feature.adminNavigationEnabled ?? false,
            extendedNavigationEnabled:
              feature.extendedNavigationEnabled ?? false,
            extendedNavigationOrder: feature.extendedNavigationOrder ?? null,
            createdAt: seededAt,
            updatedAt: seededAt,
          })
        }
      }
    })
  } finally {
    await platformClient.end()
  }
}

const seedTenantDatabase = async (
  config: LocalDatabaseConfig,
  target: TestMunicipalityTarget,
): Promise<void> => {
  const { fixture, identity } = target
  const tenantClient = new Client({
    connectionString: buildDatabaseUrl(config, identity),
    application_name: 'dosvit-test-tenant-seeder',
    connectionTimeoutMillis: 5_000,
  })
  await tenantClient.connect()

  try {
    await acquireSeedLock(tenantClient, fixture.id)
    const tenant = drizzle({
      client: tenantClient,
      casing: 'snake_case',
    })
    const seededAt = fixture.seededAt
    const staticPagesFixture = createStaticPagesTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const broadcastsFixture = createBroadcastsTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const calendarFixture = createCalendarTestFixture(
      fixture.id,
      fixture.name,
      {
        id: fixture.territorialUnit.id,
        label: fixture.territorialUnit.name,
      },
      seededAt,
    )
    const communityStructureFixture = createCommunityStructureTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const documentsFixture = createDocumentsTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const economicProfileFixture = createEconomicProfileTestFixture(
      fixture.id,
      fixture.name,
      {
        id: fixture.territorialUnit.id,
        name: fixture.territorialUnit.name,
      },
      seededAt,
    )
    const enterprisesRegistryFixture = createEnterprisesRegistryTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const newsFixture = createNewsTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const linksFixture = createLinksTestFixture(fixture.id, fixture.name)
    const investmentProjectsFixture = createInvestmentProjectsTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const landingFixture = createLandingTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const servicesFixture = createServicesTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const publicDiscussionsFixture = createPublicDiscussionsTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const surveyFixture = createSurveyTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const appealsFixture = createAppealsTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const petitionsFixture = createPetitionsTestFixture(fixture.id)
    const jobsFixture = createJobsTestFixture(
      fixture.id,
      fixture.name,
      {
        id: fixture.territorialUnit.id,
        label: fixture.territorialUnit.name,
      },
      seededAt,
    )
    const prozorroTendersFixture = createProzorroTendersTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const openBudgetFixture = createOpenBudgetTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const eDataSpendingFixture = createEDataSpendingTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const genderEqualityFixture = createGenderEqualityTestFixture(
      fixture.id,
      fixture.name,
      seededAt,
    )
    const budgetSimulatorFixture = createBudgetSimulatorTestFixture(
      fixture.id,
      seededAt,
    )
    const participationBudgetFixture = createParticipationBudgetTestFixture(
      fixture.id,
      seededAt,
    )
    const notificationFixture = createNotificationTestFixture(fixture)
    const memberProfileFixture = createMemberProfileTestFixture(fixture)
    const staffProfileFixture = createStaffProfileTestFixture(fixture)
    const municipalityProfileFixture = createMunicipalityProfileTestFixture(
      fixture.id,
      fixture.name,
      fixture.shortName,
      seededAt,
    )

    await tenant.transaction(async (transaction) => {
      await transaction.delete(staffProfiles)
      await transaction.delete(memberProfiles)
      await transaction.delete(municipalityFeedbackAttachments)
      await transaction.delete(municipalityFeedback)
      await transaction.delete(municipalityHotlineContacts)
      await transaction.delete(municipalityOfficeHours)
      await transaction.delete(eDataSpendingImportRejections)
      await transaction.delete(eDataSpendingTransactionOwners)
      await transaction.delete(eDataSpendingContractOwners)
      await transaction.delete(eDataSpendingTransactions)
      await transaction.delete(eDataSpendingContracts)
      await transaction.delete(eDataSpendingImportCheckpoints)
      await transaction.delete(eDataSpendingImportRuns)
      await transaction.delete(eDataSpendingSettings)
      await transaction.delete(genderEqualitySettings)
      await transaction.delete(genderEqualitySections)
      await transaction.delete(budgetSimulatorSettings)
      await transaction.delete(participationBudgetProjects)
      await transaction.delete(participationBudgetStages)
      await transaction.delete(participationBudgetSnapshots)
      await transaction.delete(participationBudgetSettings)
      await transaction.delete(openBudgetAttachments)
      await transaction.delete(openBudgetValues)
      await transaction.delete(openBudgetEntries)
      await transaction.delete(openBudgetClassifiers)
      await transaction.delete(openBudgetPeriods)
      await transaction.delete(openBudgetOfficialProjections)
      await transaction.delete(openBudgetSettings)
      await transaction.delete(prozorroTenderOwners)
      await transaction.delete(prozorroTenders)
      await transaction.delete(prozorroTenderImportRuns)
      await transaction.delete(prozorroTenderSettings)
      await transaction.delete(jobOutboxIntents)
      await transaction.delete(jobApplicationResumeFiles)
      await transaction.delete(jobApplications)
      await transaction.delete(jobReminders)
      await transaction.delete(jobVacancyCompetitionResults)
      await transaction.delete(jobVacancyRequirements)
      await transaction.delete(jobVacancies)
      await transaction.delete(jobCategories)
      await transaction.delete(jobSettings)
      await transaction.delete(petitionOutboxIntents)
      await transaction.delete(petitionNotificationDeliveries)
      await transaction.delete(petitionVotes)
      await transaction.delete(petitionLifecycleEvents)
      await transaction.delete(petitionFiles)
      await transaction.delete(petitions)
      await transaction.delete(petitionSettingsNews)
      await transaction.delete(petitionSettingsDocuments)
      await transaction.delete(petitionReceptionContacts)
      await transaction.delete(petitionReceptionSchedules)
      await transaction.delete(petitionReceptionPoints)
      await transaction.delete(petitionCategories)
      await transaction.delete(petitionHelp)
      await transaction.delete(petitionState)
      await transaction.delete(petitionSettings)
      await transaction.delete(appealNotificationDeliveries)
      await transaction.delete(appealStatusEvents)
      await transaction.delete(appealFiles)
      await transaction.delete(appeals)
      await transaction.delete(appealSettingsDocuments)
      await transaction.delete(appealStatusTransitions)
      await transaction.delete(appealStatuses)
      await transaction.delete(appealTopics)
      await transaction.delete(appealState)
      await transaction.delete(appealSettings)
      await transaction.delete(surveyAnswerVariants)
      await transaction.delete(surveyAnswers)
      await transaction.delete(surveySubmissions)
      await transaction.delete(surveyCommentReactions)
      await transaction.delete(surveyComments)
      await transaction.delete(surveyAttachments)
      await transaction.delete(surveyDocuments)
      await transaction.delete(surveyVariants)
      await transaction.delete(surveyQuestions)
      await transaction.delete(surveyLifecycleIntents)
      await transaction.delete(surveys)
      await transaction.delete(surveyCategories)
      await transaction.delete(surveySettings)
      await transaction.delete(publicDiscussionCommentReactions)
      await transaction.delete(publicDiscussionSectionReactions)
      await transaction.delete(publicDiscussionActReactions)
      await transaction.delete(publicDiscussionComments)
      await transaction.delete(publicDiscussionConsultationActs)
      await transaction.delete(publicDiscussionConsultationLifecycleIntents)
      await transaction.delete(publicDiscussionConsultations)
      await transaction.delete(publicDiscussionActDocuments)
      await transaction.delete(publicDiscussionActTags)
      await transaction.delete(publicDiscussionSections)
      await transaction.delete(publicDiscussionActLifecycleIntents)
      await transaction.delete(publicDiscussionActs)
      await transaction.delete(publicDiscussionTags)
      await transaction.delete(publicDiscussionTypes)
      await transaction.delete(publicDiscussionCategories)
      await transaction.delete(publicDiscussionsSettings)
      await transaction.delete(investmentProjectDocuments)
      await transaction.delete(investmentProjectGalleryItems)
      await transaction.delete(investmentProjectProjectTags)
      await transaction.delete(investmentProjectAddresses)
      await transaction.delete(investmentProjects)
      await transaction.delete(investmentProjectTags)
      await transaction.delete(investmentProjectFundingSources)
      await transaction.delete(investmentProjectCategories)
      await transaction.delete(citizenServiceTemplates)
      await transaction.delete(citizenServiceDocumentLinks)
      await transaction.delete(citizenServiceProviderLinks)
      await transaction.delete(citizenServiceRates)
      await transaction.delete(citizenServiceRegulatoryLinks)
      await transaction.delete(citizenServiceOnlineLinks)
      await transaction.delete(citizenServices)
      await transaction.delete(serviceCatalogSections)
      await transaction.delete(serviceCatalogSettings)
      await transaction.delete(economicProfileAssets)
      await transaction.delete(economicProfileSections)
      await transaction.delete(landingGalleryItems)
      await transaction.delete(landingInformers)
      await transaction.delete(landingShortcuts)
      await transaction.delete(landingSections)
      await transaction.delete(landingPartners)
      await transaction.delete(landingUsefulLinks)
      await transaction.delete(landingSettings)
      await transaction.delete(calendarEventAttachments)
      await transaction.delete(calendarEventGalleryItems)
      await transaction.delete(calendarEventInlineImages)
      await transaction.delete(calendarEventTagLinks)
      await transaction.delete(calendarEvents)
      await transaction.delete(calendarEventTags)
      await transaction.delete(calendarEventTypes)
      await transaction.delete(broadcastVideos)
      await transaction.delete(broadcastAboutSections)
      await transaction.delete(newsArticleDocuments)
      await transaction.delete(newsArticleGalleryItems)
      await transaction.delete(newsArticleInlineImages)
      await transaction.delete(newsArticleTags)
      await transaction.delete(newsArticles)
      await transaction.delete(newsTags)
      await transaction.delete(newsCategories)
      await transaction.delete(staticPageDocuments)
      await transaction.delete(staticPageGalleryItems)
      await transaction.delete(documentArchiveFiles)
      await transaction.delete(documentArchiveDirectories)
      await transaction.delete(documentArchives)
      await transaction.delete(documentAttachments)
      await transaction.delete(documentKeywordLinks)
      await transaction.delete(documentTagLinks)
      await transaction.delete(documentRelations)
      await transaction.delete(documents)
      await transaction.delete(documentSessions)
      await transaction.delete(documentConvocations)
      await transaction.delete(documentKeywords)
      await transaction.delete(documentTags)
      await transaction.delete(documentCategories)
      await transaction.delete(documentBusinessStatuses)
      await transaction.delete(documentTypes)
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'documents'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'broadcasts'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'economic-profile'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'static-pages'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'calendar'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'landing'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'services'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'invest-projects'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'survey'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'appeals'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'petitions'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'jobs'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'news'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'open-budget'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'municipality-profile'))
      await transaction.delete(linksExternalLinks)
      await transaction.delete(enterpriseDocumentLinks)
      await transaction.delete(enterpriseAssets)
      await transaction.delete(enterpriseOfferings)
      await transaction.delete(enterpriseScheduleEntries)
      await transaction.delete(enterprises)
      await transaction.delete(enterpriseOwnershipTypes)
      await transaction.delete(enterpriseSectors)
      await transaction.delete(communityStructureUnitDocuments)
      await transaction.delete(communityStructureUnitFiles)
      await transaction.delete(communityStructureUnitReports)
      await transaction.delete(communityStructureElectedTerms)
      await transaction.delete(communityStructureUnits)
      await transaction.delete(communityStructureParties)
      await transaction.delete(communityStructureCommissions)
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'community-structure'))
      await transaction
        .delete(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'enterprises-registry'))
      await transaction.delete(staticPages)
      await transaction.delete(staticPageGroups)
      await transaction.delete(municipalityProfiles)
      await transaction
        .delete(tenantIdentity)
        .where(ne(tenantIdentity.municipalityId, fixture.id))
      await transaction
        .insert(tenantIdentity)
        .values({
          municipalityId: fixture.id,
          databaseName: identity.database,
          createdAt: seededAt,
          updatedAt: seededAt,
        })
        .onConflictDoUpdate({
          target: tenantIdentity.municipalityId,
          set: {
            databaseName: identity.database,
            updatedAt: seededAt,
          },
        })
      await transaction.insert(municipalityProfiles).values({
        municipalityId: municipalityProfileFixture.profile.municipalityId,
        name: municipalityProfileFixture.profile.name,
        shortName: municipalityProfileFixture.profile.shortName,
        description: municipalityProfileFixture.profile.description,
        email: municipalityProfileFixture.profile.email,
        phone: municipalityProfileFixture.profile.phone,
        addressLine: municipalityProfileFixture.profile.addressLine,
        latitude: String(municipalityProfileFixture.profile.latitude),
        longitude: String(municipalityProfileFixture.profile.longitude),
        regionName: municipalityProfileFixture.profile.regionName,
        administrativeCenterName:
          municipalityProfileFixture.profile.administrativeCenterName,
        edrpou: municipalityProfileFixture.profile.edrpou,
        koatuu: municipalityProfileFixture.profile.koatuu,
        contactsTitle: municipalityProfileFixture.profile.contactsTitle,
        contactsEnabled: municipalityProfileFixture.profile.contactsEnabled,
        hotlineDescription:
          municipalityProfileFixture.profile.hotlineDescription,
        facebookUrl: municipalityProfileFixture.profile.socialLinks.facebook,
        twitterUrl: municipalityProfileFixture.profile.socialLinks.twitter,
        youtubeUrl: municipalityProfileFixture.profile.socialLinks.youtube,
        instagramUrl: municipalityProfileFixture.profile.socialLinks.instagram,
        createdAt: seededAt,
        updatedAt: seededAt,
      })
      if (municipalityProfileFixture.profile.hotlineContacts.length > 0) {
        await transaction.insert(municipalityHotlineContacts).values(
          municipalityProfileFixture.profile.hotlineContacts.map((contact) => ({
            ...contact,
            municipalityId: fixture.id,
            createdAt: seededAt,
            updatedAt: seededAt,
          })),
        )
      }
      if (municipalityProfileFixture.profile.officeHours.length > 0) {
        await transaction.insert(municipalityOfficeHours).values(
          municipalityProfileFixture.profile.officeHours.map((entry) => ({
            ...entry,
            municipalityId: fixture.id,
            createdAt: seededAt,
            updatedAt: seededAt,
          })),
        )
      }
      await transaction.insert(staticPageGroups).values(
        staticPagesFixture.groups.map((group) => ({
          ...group,
          createdAt: seededAt,
          updatedAt: seededAt,
        })),
      )
      await transaction.insert(staticPages).values(
        staticPagesFixture.pages.map((page) => ({
          id: page.id,
          groupId: page.group?.id ?? null,
          slug: page.slug,
          title: page.title,
          body: page.body,
          bodyHtml: page.bodyHtml,
          state: page.state,
          publishedAt: page.publishedAt ? new Date(page.publishedAt) : null,
          inMenu: page.inMenu,
          menuIcon: page.menuIcon,
          sort: page.sort,
          createdAt: seededAt,
          updatedAt: seededAt,
        })),
      )
      await transaction.insert(staticPageSlugRedirects).values(
        staticPagesFixture.redirects.map((redirect) => ({
          oldSlug: redirect.oldSlug,
          pageId: redirect.pageId,
          createdAt: new Date(redirect.createdAt),
        })),
      )
      await transaction.insert(storedObjects).values(
        communityStructureFixture.storedObjects.map((object) => ({
          id: object.id,
          municipalityId: object.municipalityId,
          ownerFeature: object.ownerFeature,
          objectKey: object.objectKey,
          originalName: object.originalName,
          mediaType: object.mediaType,
          sizeBytes: object.sizeBytes,
          sha256: object.sha256,
          state: object.state,
          createdAt: seededAt,
          readyAt: seededAt,
          retiredAt: null,
          deletedAt: null,
        })),
      )
      await transaction.insert(communityStructureParties).values(
        communityStructureFixture.parties.map((value) => ({
          ...value,
          createdAt: new Date(value.createdAt),
          updatedAt: new Date(value.updatedAt),
        })),
      )
      await transaction.insert(communityStructureCommissions).values(
        communityStructureFixture.commissions.map((value) => ({
          ...value,
          createdAt: new Date(value.createdAt),
          updatedAt: new Date(value.updatedAt),
        })),
      )
      await transaction.insert(communityStructureUnits).values(
        communityStructureFixture.units.map((unit) => ({
          id: unit.id,
          slug: unit.slug,
          kind: unit.kind,
          status: unit.status,
          displayInStructure: unit.displayInStructure,
          sortOrder: unit.sortOrder,
          parentId: unit.parentId,
          photoObjectId: unit.photo?.id ?? null,
          managerId: unit.kind === 'department' ? unit.managerId : null,
          title: unit.kind === 'department' ? unit.title : null,
          description: unit.kind === 'department' ? unit.description : null,
          staffLabel: unit.kind === 'department' ? unit.staffLabel : null,
          edrpou: unit.kind === 'department' ? unit.edrpou : null,
          familyName: unit.kind === 'person' ? unit.familyName : null,
          givenName: unit.kind === 'person' ? unit.givenName : null,
          patronymic: unit.kind === 'person' ? unit.patronymic : null,
          position: unit.kind === 'person' ? unit.position : null,
          officeStatus: unit.kind === 'person' ? unit.officeStatus : null,
          departedOn: unit.kind === 'person' ? unit.departedOn : null,
          displayAfterDeparture:
            unit.kind === 'person' ? unit.displayAfterDeparture : false,
          education: unit.kind === 'person' ? unit.education : null,
          birthDate: unit.kind === 'person' ? unit.birthDate : null,
          showBirthDate: unit.kind === 'person' ? unit.showBirthDate : false,
          activities: unit.kind === 'person' ? unit.activities : [],
          authorities: unit.kind === 'person' ? unit.authorities : [],
          phones: unit.phones,
          emails: unit.emails,
          websites: unit.websites,
          address: unit.address,
          addressData: unit.addressData,
          schedule: unit.schedule,
          createdAt: new Date(unit.createdAt),
          updatedAt: new Date(unit.updatedAt),
        })),
      )
      const electedTerms = communityStructureFixture.units.flatMap((unit) =>
        unit.kind === 'person'
          ? unit.electedTerms.map((term) => ({
              id: term.id,
              personId: unit.id,
              role: term.role,
              title: term.title,
              officeStatus: term.officeStatus,
              startsOn: term.startsOn,
              endsOn: term.endsOn,
              displayAfterEnd: term.displayAfterEnd,
              convocation: term.convocation,
              districtNumber: term.districtNumber,
              districtAddresses: term.districtAddresses,
              partyId: term.partyId,
              commissionId: term.commissionId,
              createdAt: seededAt,
              updatedAt: seededAt,
            }))
          : [],
      )
      await transaction
        .insert(communityStructureElectedTerms)
        .values(electedTerms)
      const communityFiles = communityStructureFixture.units.flatMap((unit) =>
        unit.files.map((file) => ({
          id: file.id,
          unitId: unit.id,
          objectId: file.object.id,
          title: file.title,
          sortOrder: file.sortOrder,
          createdAt: seededAt,
          updatedAt: seededAt,
        })),
      )
      if (communityFiles.length > 0) {
        await transaction
          .insert(communityStructureUnitFiles)
          .values(communityFiles)
      }
      const communityReports = communityStructureFixture.units.flatMap((unit) =>
        unit.reports.map((report) => ({
          id: report.id,
          unitId: unit.id,
          objectId: report.object.id,
          title: report.title,
          sortOrder: report.sortOrder,
          createdAt: seededAt,
          updatedAt: seededAt,
        })),
      )
      if (communityReports.length > 0) {
        await transaction
          .insert(communityStructureUnitReports)
          .values(communityReports)
      }
      const communityDocuments = communityStructureFixture.units.flatMap(
        (unit) =>
          unit.relatedDocumentIds.map((documentId, sortOrder) => ({
            unitId: unit.id,
            documentId,
            sortOrder,
          })),
      )
      if (communityDocuments.length > 0) {
        await transaction
          .insert(communityStructureUnitDocuments)
          .values(communityDocuments)
      }
      await transaction.insert(storedObjects).values(
        [
          ...jobsFixture.storedObjects
            .filter((object) => object.ownerFeature === 'jobs')
            .map((object) => {
              const identity = {
                objectId: object.id,
                ownerFeature: object.ownerFeature,
                originalName: object.originalName,
                mediaType: object.mediaType,
                sizeBytes: object.byteSize,
              }
              return {
                id: object.id,
                municipalityId: object.municipalityId,
                ownerFeature: object.ownerFeature,
                objectKey: object.objectKey,
                originalName: object.originalName,
                mediaType: object.mediaType,
                sizeBytes: object.byteSize,
                sha256: deterministicTestObjectSha256(identity),
                state: object.state,
                createdAt: seededAt.toISOString(),
                readyAt:
                  object.state === 'ready' ? seededAt.toISOString() : null,
                retiredAt:
                  object.state === 'retired' ? seededAt.toISOString() : null,
                deletedAt:
                  object.state === 'deleted' ? seededAt.toISOString() : null,
              }
            }),
          ...petitionsFixture.storedObjects
            .filter((object) => object.ownerFeature === 'petitions')
            .map((object) => {
              const identity = {
                objectId: object.id,
                ownerFeature: object.ownerFeature,
                originalName: object.originalName,
                mediaType: object.mediaType,
                sizeBytes: object.byteSize,
              }
              return {
                id: object.id,
                municipalityId: object.municipalityId,
                ownerFeature: object.ownerFeature,
                objectKey: object.objectKey,
                originalName: object.originalName,
                mediaType: object.mediaType,
                sizeBytes: object.byteSize,
                sha256: deterministicTestObjectSha256(identity),
                state: object.state,
                createdAt: seededAt.toISOString(),
                readyAt:
                  object.state === 'ready' ? seededAt.toISOString() : null,
                retiredAt:
                  object.state === 'retired' ? seededAt.toISOString() : null,
                deletedAt:
                  object.state === 'deleted' ? seededAt.toISOString() : null,
              }
            }),
          ...appealsFixture.storedObjects
            .filter((object) => object.ownerFeature === 'appeals')
            .map((object) => {
              const identity = {
                objectId: object.id,
                ownerFeature: object.ownerFeature,
                originalName: object.originalName,
                mediaType: object.mediaType,
                sizeBytes: object.byteSize,
              }
              return {
                id: object.id,
                municipalityId: object.municipalityId,
                ownerFeature: object.ownerFeature,
                objectKey: object.objectKey,
                originalName: object.originalName,
                mediaType: object.mediaType,
                sizeBytes: object.byteSize,
                sha256: deterministicTestObjectSha256(identity),
                state: object.state,
                createdAt: seededAt.toISOString(),
                readyAt:
                  object.state === 'ready' ? seededAt.toISOString() : null,
                retiredAt:
                  object.state === 'retired' ? seededAt.toISOString() : null,
                deletedAt:
                  object.state === 'deleted' ? seededAt.toISOString() : null,
              }
            }),
          ...municipalityProfileFixture.storedObjects.map((object) => {
            const identity = {
              objectId: object.id,
              ownerFeature: object.ownerFeature,
              originalName: object.originalName,
              mediaType: object.mediaType,
              sizeBytes: object.sizeBytes,
            }
            return {
              id: object.id,
              municipalityId: fixture.id,
              ownerFeature: object.ownerFeature,
              objectKey: object.objectKey,
              originalName: object.originalName,
              mediaType: object.mediaType,
              sizeBytes: object.sizeBytes,
              sha256: deterministicTestObjectSha256(identity),
              state: object.state,
              createdAt: seededAt.toISOString(),
              readyAt: object.state === 'ready' ? seededAt.toISOString() : null,
              retiredAt:
                object.state === 'retired' ? seededAt.toISOString() : null,
              deletedAt:
                object.state === 'deleted' ? seededAt.toISOString() : null,
            }
          }),
          ...staticPagesFixture.storedObjects,
          ...documentsFixture.storedObjects,
          ...economicProfileFixture.storedObjects,
          ...calendarFixture.storedObjects,
          ...landingFixture.storedObjects,
          ...servicesFixture.storedObjects,
          ...surveyFixture.storedObjects,
          ...newsFixture.storedObjects,
          ...broadcastsFixture.storedObjects.map((object) => {
            const identity = {
              objectId: object.id,
              ownerFeature: object.ownerFeature,
              originalName: object.originalName,
              mediaType: object.mediaType,
              sizeBytes: object.sizeBytes,
            }
            return {
              id: object.id,
              municipalityId: object.municipalityId,
              ownerFeature: object.ownerFeature,
              objectKey: `originals/${fixture.id}/broadcasts/${object.id}.jpg`,
              originalName: object.originalName,
              mediaType: object.mediaType,
              sizeBytes: object.sizeBytes,
              sha256: deterministicTestObjectSha256(identity),
              state: object.state,
              createdAt: seededAt.toISOString(),
              readyAt: seededAt.toISOString(),
              retiredAt: null,
              deletedAt: null,
            }
          }),
          ...investmentProjectsFixture.objectFixtures.map(
            ({ object, sha256 }) => {
              const extension = object.originalName.split('.').at(-1)
              if (!extension || !/^[a-z0-9]{1,10}$/u.test(extension)) {
                throw new Error(
                  `Invalid Investment Projects fixture extension for ${object.id}`,
                )
              }
              return {
                ...object,
                objectKey: `originals/${fixture.id}/invest-projects/${object.id}.${extension}`,
                sha256,
                state: 'ready' as const,
                createdAt: seededAt.toISOString(),
                readyAt: seededAt.toISOString(),
                retiredAt: null,
                deletedAt: null,
              }
            },
          ),
        ].map((object) => ({
          id: object.id,
          municipalityId: object.municipalityId,
          ownerFeature: object.ownerFeature,
          objectKey: object.objectKey,
          originalName: object.originalName,
          mediaType: object.mediaType,
          sizeBytes: object.sizeBytes,
          sha256: object.sha256,
          state: object.state,
          createdAt: new Date(object.createdAt),
          readyAt: object.readyAt ? new Date(object.readyAt) : null,
          retiredAt: object.retiredAt ? new Date(object.retiredAt) : null,
          deletedAt: object.deletedAt ? new Date(object.deletedAt) : null,
        })),
      )
      if (municipalityProfileFixture.feedback.length > 0) {
        await transaction.insert(municipalityFeedback).values(
          municipalityProfileFixture.feedback.map((feedback) => ({
            id: feedback.id,
            name: feedback.name,
            email: feedback.email,
            subject: feedback.subject,
            message: feedback.message,
            status: feedback.status,
            staffComment: feedback.staffComment,
            submissionRequestId: feedback.submissionRequestId,
            submittedAt: new Date(feedback.submittedAt),
            updatedAt: new Date(feedback.updatedAt),
          })),
        )
        const attachments = municipalityProfileFixture.feedback.flatMap(
          (feedback) =>
            feedback.attachments.map((attachment) => ({
              id: attachment.id,
              feedbackId: feedback.id,
              storedObjectId: attachment.objectId,
              sortOrder: attachment.sortOrder,
              createdAt: new Date(feedback.submittedAt),
            })),
        )
        if (attachments.length > 0) {
          await transaction
            .insert(municipalityFeedbackAttachments)
            .values(attachments)
        }
      }
      if ((investmentProjectsFixture.categories ?? []).length > 0) {
        await transaction.insert(investmentProjectCategories).values(
          (investmentProjectsFixture.categories ?? []).map((category) => ({
            ...category,
            createdAt: seededAt,
            updatedAt: seededAt,
          })),
        )
      }
      if ((investmentProjectsFixture.fundingSources ?? []).length > 0) {
        await transaction.insert(investmentProjectFundingSources).values(
          (investmentProjectsFixture.fundingSources ?? []).map((source) => ({
            ...source,
            createdAt: seededAt,
            updatedAt: seededAt,
          })),
        )
      }
      if ((investmentProjectsFixture.tags ?? []).length > 0) {
        await transaction.insert(investmentProjectTags).values(
          (investmentProjectsFixture.tags ?? []).map((tag) => ({
            ...tag,
            createdAt: seededAt,
            updatedAt: seededAt,
          })),
        )
      }
      if ((investmentProjectsFixture.projects ?? []).length > 0) {
        await transaction.insert(investmentProjects).values(
          (investmentProjectsFixture.projects ?? []).map((project) => ({
            id: project.id,
            slug: project.slug,
            projectNumber: project.projectNumber,
            title: project.title,
            introduction: project.introduction,
            descriptionJson: project.description,
            descriptionHtml: project.descriptionHtml,
            keyStepsJson: project.keySteps,
            keyStepsHtml: project.keyStepsHtml,
            categoryId: project.category.id,
            fundingSourceId: project.fundingSource?.id ?? null,
            budgetAmount: BigInt(project.budgetAmount),
            profitabilityPercent: project.profitabilityPercent,
            paybackMonths: project.paybackMonths,
            author: project.author,
            creationOn: project.creationOn,
            implementationOn: project.implementationOn,
            completionOn: project.completionOn,
            lifecycle: project.lifecycle,
            coverObjectId: project.cover?.id ?? null,
            revision: project.revision,
            createdAt: new Date(project.createdAt),
            updatedAt: new Date(project.updatedAt),
          })),
        )
        await transaction.insert(investmentProjectAddresses).values(
          (investmentProjectsFixture.projects ?? []).flatMap((project) =>
            project.addresses.map((address) => ({
              id: address.id,
              projectId: project.id,
              position: address.position,
              postcode: address.postcode,
              country: address.country,
              countryCode: address.countryCode,
              city: address.city,
              territorialUnitId: address.territorialUnitId,
              region: address.region,
              district: address.district,
              street: address.street,
              building: address.building,
              apartment: address.apartment,
              latitude: address.latitude,
              longitude: address.longitude,
              revision: address.revision,
              createdAt: new Date(project.createdAt),
              updatedAt: new Date(project.updatedAt),
            })),
          ),
        )
        const projectTagValues = (
          investmentProjectsFixture.projects ?? []
        ).flatMap((project) =>
          project.tags.map((tag) => ({
            projectId: project.id,
            tagId: tag.id,
          })),
        )
        if (projectTagValues.length > 0) {
          await transaction
            .insert(investmentProjectProjectTags)
            .values(projectTagValues)
        }
        const galleryValues = (
          investmentProjectsFixture.projects ?? []
        ).flatMap((project) =>
          project.galleryItems.map((item) => ({
            id: item.id,
            projectId: project.id,
            objectId: item.object.id,
            caption: item.caption,
            position: item.position,
            createdAt: new Date(project.createdAt),
            updatedAt: new Date(project.updatedAt),
          })),
        )
        if (galleryValues.length > 0) {
          await transaction
            .insert(investmentProjectGalleryItems)
            .values(galleryValues)
        }
        const documentValues = (
          investmentProjectsFixture.projects ?? []
        ).flatMap((project) =>
          project.documents.map((item) => ({
            id: item.id,
            projectId: project.id,
            objectId: item.object.id,
            title: item.title,
            position: item.position,
            createdAt: new Date(project.createdAt),
            updatedAt: new Date(project.updatedAt),
          })),
        )
        if (documentValues.length > 0) {
          await transaction
            .insert(investmentProjectDocuments)
            .values(documentValues)
        }
      }
      await transaction.insert(economicProfileSections).values(
        economicProfileFixture.sections.map((section) => ({
          key: section.key,
          payloadVersion: section.payloadVersion,
          payload: section.payload,
          isVisible: section.isVisible,
          revision: section.revision,
          createdAt: new Date(section.createdAt),
          updatedAt: new Date(section.updatedAt),
        })),
      )
      if (economicProfileFixture.assets.length > 0) {
        await transaction.insert(economicProfileAssets).values(
          economicProfileFixture.assets.map((asset) => ({
            id: asset.id,
            sectionKey: asset.sectionKey,
            itemKey: asset.itemKey,
            role: asset.role,
            position: asset.position,
            storedObjectId: asset.storedObjectId,
            alt: asset.alt,
            caption: asset.caption,
            createdAt: new Date(asset.createdAt),
            updatedAt: new Date(asset.updatedAt),
          })),
        )
      }
      await transaction.insert(landingSettings).values({
        singleton: true,
        emblemSize: landingFixture.appearance.emblemSize,
        titleSize: landingFixture.appearance.titleSize,
        emblemAlignment: landingFixture.appearance.emblemAlignment,
        identitySurface: landingFixture.appearance.identitySurface,
        informersSurface: landingFixture.appearance.informersSurface,
        coverMode: landingFixture.appearance.coverMode,
        coverObjectId: landingFixture.appearance.coverObjectId,
        showCommunityHead: landingFixture.appearance.showCommunityHead,
        informerSize: landingFixture.appearance.informerSize,
        informerCardsHaveBackground:
          landingFixture.appearance.informerCardsHaveBackground,
        welcomeEnabled: landingFixture.appearance.welcomeEnabled,
        welcomeText: landingFixture.appearance.welcomeText,
        shortcutCorner: landingFixture.appearance.shortcutCorner,
        shortcutShape: landingFixture.appearance.shortcutShape,
        shortcutSize: landingFixture.appearance.shortcutSize,
        youtubeVideoId: landingFixture.appearance.youtubeVideoId,
        createdAt: new Date(landingFixture.appearance.createdAt),
        updatedAt: new Date(landingFixture.appearance.updatedAt),
      })
      await transaction.insert(landingGalleryItems).values(
        landingFixture.gallery.map((item) => ({
          id: item.id,
          objectId: item.objectId,
          altText: item.altText,
          sortOrder: item.sortOrder,
          createdAt: new Date(item.createdAt),
          updatedAt: new Date(item.updatedAt),
        })),
      )
      await transaction.insert(landingInformers).values(
        landingFixture.informers.map((item) => ({
          ...item,
          createdAt: new Date(item.createdAt),
          updatedAt: new Date(item.updatedAt),
        })),
      )
      await transaction.insert(landingShortcuts).values(
        landingFixture.shortcuts.map((item) => ({
          ...item,
          createdAt: new Date(item.createdAt),
          updatedAt: new Date(item.updatedAt),
        })),
      )
      await transaction.insert(landingSections).values(
        landingFixture.sections.map((item) => ({
          ...item,
          createdAt: new Date(item.createdAt),
          updatedAt: new Date(item.updatedAt),
        })),
      )
      await transaction.insert(landingPartners).values(
        landingFixture.partners.map((item) => ({
          id: item.id,
          logoObjectId: item.logoObjectId,
          label: item.label,
          url: item.url,
          isActive: item.isActive,
          sortOrder: item.sortOrder,
          createdAt: new Date(item.createdAt),
          updatedAt: new Date(item.updatedAt),
        })),
      )
      await transaction.insert(landingUsefulLinks).values(
        landingFixture.usefulLinks.map((item) => ({
          ...item,
          createdAt: new Date(item.createdAt),
          updatedAt: new Date(item.updatedAt),
        })),
      )
      await transaction.insert(staticPageGalleryItems).values(
        staticPagesFixture.pages.flatMap((page) =>
          page.gallery.map((item) => ({
            id: item.id,
            pageId: page.id,
            storedObjectId: item.object.id,
            altText: item.altText,
            sort: item.sort,
            createdAt: seededAt,
            updatedAt: seededAt,
          })),
        ),
      )
      await transaction.insert(staticPageDocuments).values(
        staticPagesFixture.pages.flatMap((page) =>
          page.documents.map((item) => ({
            id: item.id,
            pageId: page.id,
            storedObjectId: item.object.id,
            title: item.title,
            sort: item.sort,
            createdAt: seededAt,
            updatedAt: seededAt,
          })),
        ),
      )
      await transaction.insert(documentTypes).values(
        documentsFixture.types.map((type) => ({
          ...type,
          createdAt: seededAt,
          updatedAt: seededAt,
        })),
      )
      await transaction.insert(documentBusinessStatuses).values(
        documentsFixture.businessStatuses.map((status) => ({
          ...status,
          createdAt: seededAt,
          updatedAt: seededAt,
        })),
      )
      await transaction.insert(documentCategories).values(
        documentsFixture.categories.map((category) => ({
          ...category,
          createdAt: seededAt,
          updatedAt: seededAt,
        })),
      )
      await transaction.insert(documentTags).values(
        documentsFixture.tags.map((tag) => ({
          ...tag,
          createdAt: seededAt,
          updatedAt: seededAt,
        })),
      )
      await transaction.insert(documentKeywords).values(
        documentsFixture.keywords.map((keyword) => ({
          ...keyword,
          createdAt: seededAt,
          updatedAt: seededAt,
        })),
      )
      await transaction.insert(documentConvocations).values(
        documentsFixture.convocations.map((convocation) => ({
          ...convocation,
          createdAt: seededAt,
          updatedAt: seededAt,
        })),
      )
      await transaction.insert(documentSessions).values(
        documentsFixture.sessions.map((session) => ({
          id: session.id,
          convocationId: session.convocation?.id ?? null,
          title: session.title,
          sortOrder: session.sortOrder,
          createdAt: seededAt,
          updatedAt: seededAt,
        })),
      )
      await transaction.insert(documents).values(
        documentsFixture.documents.map((document) => ({
          id: document.id,
          number: document.number,
          title: document.title,
          state: document.state,
          typeId: document.typeId,
          businessStatusId: document.businessStatusId,
          categoryId: document.categoryId,
          sessionId: document.sessionId,
          convocationId: document.convocationId,
          responsibleUnitId: document.responsibleUnitId,
          publicationDate: document.publicationDate,
          acceptedOn: document.acceptedOn,
          expiresOn: document.expiresOn,
          createdAt: new Date(document.createdAt),
          updatedAt: new Date(document.updatedAt),
          archivedAt: document.archivedAt
            ? new Date(document.archivedAt)
            : null,
        })),
      )
      await transaction.insert(documentTagLinks).values(
        documentsFixture.documents.flatMap((document) =>
          document.tagIds.map((tagId) => ({
            documentId: document.id,
            tagId,
          })),
        ),
      )
      await transaction.insert(documentKeywordLinks).values(
        documentsFixture.documents.flatMap((document) =>
          document.keywordIds.map((keywordId) => ({
            documentId: document.id,
            keywordId,
          })),
        ),
      )
      await transaction.insert(documentRelations).values(
        documentsFixture.documents.flatMap((document) =>
          document.relatedDocumentIds.map((targetDocumentId) => ({
            sourceDocumentId: document.id,
            targetDocumentId,
          })),
        ),
      )
      await transaction.insert(documentAttachments).values(
        documentsFixture.documents.flatMap((document) =>
          document.files.map((file) => ({
            id: file.id,
            documentId: document.id,
            storedObjectId: file.objectId,
            role: file.role,
            title: file.title,
            sortOrder: file.sortOrder,
            createdAt: new Date(file.createdAt),
            updatedAt: new Date(file.updatedAt),
          })),
        ),
      )
      await transaction.insert(documentArchives).values(
        documentsFixture.archives.map((archive) => ({
          id: archive.id,
          slug: archive.slug,
          title: archive.title,
          year: archive.year,
          state: archive.state,
          sortOrder: archive.sortOrder,
          createdAt: new Date(archive.createdAt),
          updatedAt: new Date(archive.updatedAt),
          archivedAt: archive.archivedAt ? new Date(archive.archivedAt) : null,
        })),
      )
      await transaction.insert(documentArchiveDirectories).values(
        documentsFixture.archives.flatMap((archive) =>
          archive.directories.map((directory) => ({
            id: directory.id,
            archiveId: archive.id,
            parentId: directory.parentId,
            sortOrder: directory.sortOrder,
            createdAt: new Date(archive.createdAt),
            updatedAt: new Date(archive.updatedAt),
          })),
        ),
      )
      await transaction.insert(documentArchiveFiles).values(
        documentsFixture.archives.flatMap((archive) =>
          archive.files.map((file) => ({
            id: file.id,
            archiveId: archive.id,
            directoryId: file.directoryId,
            storedObjectId: file.objectId,
            sortOrder: file.sortOrder,
            createdAt: new Date(archive.createdAt),
            updatedAt: new Date(archive.updatedAt),
          })),
        ),
      )
      await transaction.insert(broadcastVideos).values(
        broadcastsFixture.videos.map((video) => ({
          id: video.id,
          kind: video.kind,
          state: video.state,
          title: video.title,
          description: video.description,
          durationLabel: video.durationLabel,
          youtubeVideoId: video.youtubeVideoId,
          eventAt: new Date(video.eventAt),
          sessionId: video.session?.id ?? null,
          convocationId: video.convocation?.id ?? null,
          coverObjectId: video.cover?.id ?? null,
          createdAt: new Date(video.createdAt),
          updatedAt: new Date(video.updatedAt),
          archivedAt: video.archivedAt ? new Date(video.archivedAt) : null,
        })),
      )
      await transaction.insert(broadcastAboutSections).values(
        broadcastsFixture.aboutSections.map((section) => ({
          kind: section.kind,
          body: section.body,
          bodyHtml: section.bodyHtml,
          createdAt: new Date(section.createdAt),
          updatedAt: new Date(section.updatedAt),
        })),
      )
      await transaction.insert(enterpriseSectors).values(
        enterprisesRegistryFixture.sectors.map((sector) => ({
          id: sector.id,
          title: sector.title,
          color: sector.color,
          isActive: sector.isActive,
          sortOrder: sector.sortOrder,
          createdAt: new Date(sector.createdAt),
          updatedAt: new Date(sector.updatedAt),
        })),
      )
      await transaction.insert(enterpriseOwnershipTypes).values(
        enterprisesRegistryFixture.ownershipTypes.map((ownershipType) => ({
          id: ownershipType.id,
          title: ownershipType.title,
          isActive: ownershipType.isActive,
          sortOrder: ownershipType.sortOrder,
          createdAt: new Date(ownershipType.createdAt),
          updatedAt: new Date(ownershipType.updatedAt),
        })),
      )
      await transaction.insert(enterprises).values(
        enterprisesRegistryFixture.enterprises.map((enterprise) => ({
          id: enterprise.id,
          slug: enterprise.slug,
          status: enterprise.status,
          sectorId: enterprise.sector.id,
          ownershipTypeId: enterprise.ownershipType.id,
          propertyType: enterprise.propertyType,
          edrpou: enterprise.edrpou,
          employeeCount: enterprise.employeeCount,
          title: enterprise.title,
          managerName: enterprise.managerName,
          description: enterprise.description,
          phones: [...enterprise.phones],
          emails: [...enterprise.emails],
          website: enterprise.website,
          territorialUnitId: enterprise.territorialUnitId,
          addressLocality: enterprise.address.locality,
          addressStreet: enterprise.address.street,
          addressBuilding: enterprise.address.building,
          addressPostcode: enterprise.address.postcode,
          latitude: enterprise.address.latitude,
          longitude: enterprise.address.longitude,
          createdAt: new Date(enterprise.createdAt),
          updatedAt: new Date(enterprise.updatedAt),
          publishedAt: enterprise.publishedAt
            ? new Date(enterprise.publishedAt)
            : null,
          archivedAt: enterprise.archivedAt
            ? new Date(enterprise.archivedAt)
            : null,
        })),
      )
      await transaction.insert(enterpriseScheduleEntries).values(
        enterprisesRegistryFixture.enterprises.flatMap((enterprise) =>
          enterprise.schedule.map((entry) => ({
            id: entry.id,
            enterpriseId: enterprise.id,
            label: entry.label,
            workingHours: entry.workingHours,
            breakHours: entry.breakHours,
            sortOrder: entry.sortOrder,
          })),
        ),
      )
      await transaction.insert(enterpriseOfferings).values(
        enterprisesRegistryFixture.enterprises.flatMap((enterprise) =>
          enterprise.offerings.map((offering) => ({
            id: offering.id,
            enterpriseId: enterprise.id,
            kind: offering.kind,
            status: offering.status,
            title: offering.title,
            description: offering.description,
            sortOrder: offering.sortOrder,
            createdAt: new Date(offering.createdAt),
            updatedAt: new Date(offering.updatedAt),
          })),
        ),
      )
      await transaction.insert(storedObjects).values(
        enterprisesRegistryFixture.storedObjects.map((object) => ({
          id: object.id,
          municipalityId: object.municipalityId,
          ownerFeature: object.ownerFeature,
          objectKey: object.objectKey,
          originalName: object.originalName,
          mediaType: object.mediaType,
          sizeBytes: object.sizeBytes,
          sha256: object.sha256,
          state: object.state,
          createdAt: seededAt,
          readyAt: seededAt,
          retiredAt: null,
          deletedAt: null,
        })),
      )
      const enterpriseAssetValues =
        enterprisesRegistryFixture.enterprises.flatMap((enterprise) =>
          [
            ...(enterprise.mainImage
              ? [
                  {
                    role: 'main-image' as const,
                    asset: enterprise.mainImage,
                  },
                ]
              : []),
            ...enterprise.gallery.map((asset) => ({
              role: 'gallery' as const,
              asset,
            })),
            ...enterprise.attachments.map((asset) => ({
              role: 'attachment' as const,
              asset,
            })),
          ].map(({ role, asset }) => ({
            id: asset.id,
            enterpriseId: enterprise.id,
            objectId: asset.object.id,
            role,
            caption: asset.caption,
            sortOrder: asset.sortOrder,
            createdAt: new Date(enterprise.createdAt),
            updatedAt: new Date(enterprise.updatedAt),
          })),
        )
      if (enterpriseAssetValues.length > 0) {
        await transaction.insert(enterpriseAssets).values(enterpriseAssetValues)
      }
      const enterpriseDocumentValues =
        enterprisesRegistryFixture.documentLinks.map((link) => ({
          ...link,
          createdAt: new Date(link.createdAt),
        }))
      if (enterpriseDocumentValues.length > 0) {
        await transaction
          .insert(enterpriseDocumentLinks)
          .values(enterpriseDocumentValues)
      }
      await transaction.insert(newsCategories).values(
        newsFixture.categories.map((category) => ({
          ...category,
          createdAt: seededAt,
          updatedAt: seededAt,
        })),
      )
      await transaction.insert(newsTags).values(
        newsFixture.tags.map((tag) => ({
          ...tag,
          createdAt: seededAt,
          updatedAt: seededAt,
        })),
      )
      await transaction.insert(newsArticles).values(
        newsFixture.articles.map((article) => ({
          id: article.id,
          slug: article.slug,
          title: article.title,
          teaser: article.teaser,
          categoryId: article.category.id,
          body: article.body,
          bodyHtml: article.bodyHtml,
          coverObjectId: article.cover?.id ?? null,
          state: article.state,
          publishedAt: article.publishedAt
            ? new Date(article.publishedAt)
            : null,
          isPinned: article.isPinned,
          isHighlighted: article.isHighlighted,
          createdAt: new Date(article.createdAt),
          updatedAt: new Date(article.updatedAt),
        })),
      )
      await transaction.insert(newsArticleTags).values(
        newsFixture.articles.flatMap((article) =>
          article.tags.map((tag) => ({
            articleId: article.id,
            tagId: tag.id,
          })),
        ),
      )
      await transaction.insert(newsArticleGalleryItems).values(
        newsFixture.articles.flatMap((article) =>
          article.gallery.map((item) => ({
            id: item.id,
            articleId: article.id,
            objectId: item.object.id,
            caption: item.caption,
            sortOrder: item.sortOrder,
            createdAt: seededAt,
            updatedAt: seededAt,
          })),
        ),
      )
      const newsInlineImageRows = newsFixture.articles.flatMap((article) =>
        collectManagedImageObjectIds(article.body).map((objectId) => ({
          articleId: article.id,
          objectId,
        })),
      )
      if (newsInlineImageRows.length > 0) {
        await transaction
          .insert(newsArticleInlineImages)
          .values(newsInlineImageRows)
      }
      await transaction.insert(newsArticleDocuments).values(
        newsFixture.articles.flatMap((article) =>
          article.documents.map((document) => ({
            articleId: article.id,
            documentId: document.id,
          })),
        ),
      )
      await transaction.insert(serviceCatalogSettings).values({
        key: 'default',
        about: servicesFixture.settings.about,
        aboutHtml: servicesFixture.settings.aboutHtml,
        createdAt: new Date(servicesFixture.settings.createdAt),
        updatedAt: new Date(servicesFixture.settings.updatedAt),
      })
      await transaction.insert(serviceCatalogSections).values(
        servicesFixture.sections.map((section) => ({
          id: section.id,
          state: section.state,
          slug: section.slug,
          title: section.title,
          welcome: section.welcome,
          welcomeHtml: section.welcomeHtml,
          iconKey: section.iconKey,
          sortOrder: section.sortOrder,
          parentId: section.parentId,
          responsibleCommunityUnitId:
            section.responsible?.kind === 'community-structure-unit'
              ? section.responsible.id
              : null,
          responsibleEnterpriseId:
            section.responsible?.kind === 'enterprise'
              ? section.responsible.id
              : null,
          newsTagId: section.newsTagId,
          documentTagId: section.documentTagId,
          createdAt: new Date(section.createdAt),
          updatedAt: new Date(section.updatedAt),
          archivedAt: section.archivedAt ? new Date(section.archivedAt) : null,
        })),
      )
      await transaction.insert(citizenServices).values(
        servicesFixture.items.map((item) => ({
          id: item.id,
          state: item.state,
          kind: item.kind,
          sectionId: item.section.id,
          slug: item.slug,
          externalUrl: item.externalUrl,
          title: item.title,
          sortOrder: item.sortOrder,
          body: item.body,
          bodyHtml: item.bodyHtml,
          instructions: item.instructions,
          instructionsHtml: item.instructionsHtml,
          serviceTerm: item.serviceTerm,
          refusal: item.refusal,
          refusalHtml: item.refusalHtml,
          resultText: item.resultText,
          mapUrl: item.mapUrl,
          createdAt: new Date(item.createdAt),
          updatedAt: new Date(item.updatedAt),
          archivedAt: item.archivedAt ? new Date(item.archivedAt) : null,
        })),
      )
      const servicesOnlineLinks = servicesFixture.items.flatMap((item) =>
        item.onlineLinks.map((link) => ({
          id: link.id,
          serviceId: item.id,
          title: link.title,
          url: link.url,
          sortOrder: link.sortOrder,
          createdAt: new Date(link.createdAt),
          updatedAt: new Date(link.updatedAt),
        })),
      )
      if (servicesOnlineLinks.length > 0) {
        await transaction
          .insert(citizenServiceOnlineLinks)
          .values(servicesOnlineLinks)
      }
      const servicesRegulatoryLinks = servicesFixture.items.flatMap((item) =>
        item.regulatoryLinks.map((link) => ({
          id: link.id,
          serviceId: item.id,
          title: link.title,
          url: link.url,
          sortOrder: link.sortOrder,
          createdAt: new Date(link.createdAt),
          updatedAt: new Date(link.updatedAt),
        })),
      )
      if (servicesRegulatoryLinks.length > 0) {
        await transaction
          .insert(citizenServiceRegulatoryLinks)
          .values(servicesRegulatoryLinks)
      }
      const servicesRates = servicesFixture.items.flatMap((item) =>
        item.rates.map((rate) => ({
          id: rate.id,
          serviceId: item.id,
          title: rate.title,
          unit: rate.unit,
          rateText: rate.rateText,
          note: rate.note,
          sortOrder: rate.sortOrder,
          createdAt: new Date(rate.createdAt),
          updatedAt: new Date(rate.updatedAt),
        })),
      )
      if (servicesRates.length > 0) {
        await transaction.insert(citizenServiceRates).values(servicesRates)
      }
      const servicesProviders = servicesFixture.items.flatMap((item) =>
        item.providerIds.map((enterpriseId, sortOrder) => ({
          serviceId: item.id,
          enterpriseId,
          sortOrder,
          createdAt: new Date(item.updatedAt),
          updatedAt: new Date(item.updatedAt),
        })),
      )
      if (servicesProviders.length > 0) {
        await transaction
          .insert(citizenServiceProviderLinks)
          .values(servicesProviders)
      }
      const servicesDocuments = servicesFixture.items.flatMap((item) => [
        ...item.relatedDocumentIds.map((documentId, sortOrder) => ({
          serviceId: item.id,
          documentId,
          purpose: 'related' as const,
          sortOrder,
          createdAt: new Date(item.updatedAt),
          updatedAt: new Date(item.updatedAt),
        })),
        ...item.rateRegulationDocumentIds.map((documentId, sortOrder) => ({
          serviceId: item.id,
          documentId,
          purpose: 'rate-regulation' as const,
          sortOrder,
          createdAt: new Date(item.updatedAt),
          updatedAt: new Date(item.updatedAt),
        })),
      ])
      if (servicesDocuments.length > 0) {
        await transaction
          .insert(citizenServiceDocumentLinks)
          .values(servicesDocuments)
      }
      const servicesTemplates = servicesFixture.items.flatMap((item) =>
        item.templates.map((template) => ({
          id: template.id,
          serviceId: item.id,
          objectId: template.objectId,
          title: template.title,
          sortOrder: template.sortOrder,
          createdAt: new Date(template.createdAt),
          updatedAt: new Date(template.updatedAt),
        })),
      )
      if (servicesTemplates.length > 0) {
        await transaction
          .insert(citizenServiceTemplates)
          .values(servicesTemplates)
      }
      await transaction.insert(calendarEventTypes).values(
        calendarFixture.types.map((type) => ({
          ...type,
          createdAt: new Date(type.createdAt),
          updatedAt: new Date(type.updatedAt),
        })),
      )
      await transaction.insert(calendarEventTags).values(
        calendarFixture.tags.map((tag) => ({
          ...tag,
          createdAt: new Date(tag.createdAt),
          updatedAt: new Date(tag.updatedAt),
        })),
      )
      await transaction.insert(calendarEvents).values(
        (calendarFixture.events ?? []).map((event) => ({
          id: event.id,
          state: event.state,
          slug: event.slug,
          typeId: event.type.id,
          sortOrder: event.sortOrder,
          title: event.title,
          startAt: new Date(event.startAt),
          endAt: new Date(event.endAt),
          communityStructureUnitId:
            event.organizer?.kind === 'community-structure-unit'
              ? event.organizer.unit.id
              : null,
          enterpriseId:
            event.organizer?.kind === 'enterprise'
              ? event.organizer.enterprise.id
              : null,
          territorialUnitId: event.territorialUnit?.id ?? null,
          address: event.address ? { ...event.address } : null,
          registrationUrl: event.registrationUrl,
          body: event.body,
          bodyHtml: event.bodyHtml,
          coverObjectId: event.cover?.id ?? null,
          newsTagId: event.newsTagId,
          documentTagId: event.documentTagId,
          createdAt: new Date(event.createdAt),
          updatedAt: new Date(event.updatedAt),
          archivedAt: event.archivedAt ? new Date(event.archivedAt) : null,
        })),
      )
      await transaction.insert(calendarEventTagLinks).values(
        (calendarFixture.events ?? []).flatMap((event) =>
          event.tags.map((tag) => ({
            eventId: event.id,
            tagId: tag.id,
          })),
        ),
      )
      const calendarInlineImageRows = (calendarFixture.events ?? []).flatMap(
        (event) =>
          collectManagedImageObjectIds(event.body).map((objectId) => ({
            eventId: event.id,
            objectId,
          })),
      )
      if (calendarInlineImageRows.length > 0) {
        await transaction
          .insert(calendarEventInlineImages)
          .values(calendarInlineImageRows)
      }
      await transaction.insert(calendarEventGalleryItems).values(
        (calendarFixture.events ?? []).flatMap((event) =>
          event.gallery.map((item) => ({
            id: item.id,
            eventId: event.id,
            objectId: item.object.id,
            caption: item.caption,
            sortOrder: item.sortOrder,
            createdAt: new Date(event.createdAt),
            updatedAt: new Date(event.updatedAt),
          })),
        ),
      )
      await transaction.insert(calendarEventAttachments).values(
        (calendarFixture.events ?? []).flatMap((event) =>
          event.attachments.map((item) => ({
            id: item.id,
            eventId: event.id,
            objectId: item.object.id,
            title: item.title,
            sortOrder: item.sortOrder,
            createdAt: new Date(event.createdAt),
            updatedAt: new Date(event.updatedAt),
          })),
        ),
      )
      await transaction.insert(linksExternalLinks).values(
        linksFixture.links.map((link) => ({
          ...link,
          createdAt: new Date(link.createdAt),
          updatedAt: new Date(link.updatedAt),
        })),
      )
      await transaction.insert(publicDiscussionsSettings).values({
        key: 'default',
        about: publicDiscussionsFixture.settings.about,
        aboutHtml: publicDiscussionsFixture.settings.aboutHtml,
        sourceHtmlSha256: null,
        revision: publicDiscussionsFixture.settings.revision,
        createdAt: new Date(publicDiscussionsFixture.settings.createdAt),
        updatedAt: new Date(publicDiscussionsFixture.settings.updatedAt),
      })
      await transaction.insert(publicDiscussionCategories).values(
        publicDiscussionsFixture.categories.map((category) => ({
          ...category,
          createdAt: new Date(category.createdAt),
          updatedAt: new Date(category.updatedAt),
        })),
      )
      await transaction.insert(publicDiscussionTypes).values(
        publicDiscussionsFixture.types.map((type) => ({
          ...type,
          createdAt: new Date(type.createdAt),
          updatedAt: new Date(type.updatedAt),
        })),
      )
      await transaction.insert(publicDiscussionTags).values(
        publicDiscussionsFixture.tags.map((tag) => ({
          ...tag,
          createdAt: new Date(tag.createdAt),
          updatedAt: new Date(tag.updatedAt),
        })),
      )
      await transaction.insert(publicDiscussionActs).values(
        publicDiscussionsFixture.acts.map((act) => ({
          id: act.id,
          legacyId: act.legacyId,
          title: act.title,
          lifecycle: act.lifecycle,
          visibility: act.visibility,
          intro: act.intro,
          introHtml: act.introHtml,
          sourceHtmlSha256: null,
          categoryId: act.categoryId,
          typeId: act.typeId,
          authorKind: act.author.kind,
          authorCommunityUnitId:
            act.author.kind === 'community-structure-unit'
              ? act.author.id
              : null,
          authorEnterpriseId:
            act.author.kind === 'enterprise' ? act.author.id : null,
          initiatorKind: act.initiator.kind,
          initiatorCommunityUnitId:
            act.initiator.kind === 'community-structure-unit'
              ? act.initiator.id
              : null,
          initiatorEnterpriseId:
            act.initiator.kind === 'enterprise' ? act.initiator.id : null,
          opensAt: new Date(act.opensAt),
          closesAt: new Date(act.closesAt),
          revision: act.revision,
          createdAt: new Date(act.createdAt),
          updatedAt: new Date(act.updatedAt),
          archivedAt: act.archivedAt ? new Date(act.archivedAt) : null,
          closedAt: act.closedAt ? new Date(act.closedAt) : null,
          closeReason: act.closeReason,
        })),
      )
      const publicDiscussionActLifecycleIntentValues =
        publicDiscussionsFixture.acts.flatMap((act) =>
          act.lifecycle === 'scheduled' || act.lifecycle === 'open'
            ? [
                {
                  actId: act.id,
                  boundary: 'open' as const,
                  dueAt: new Date(act.opensAt),
                  processedAt: null,
                  revision: 0,
                  createdAt: new Date(act.updatedAt),
                  updatedAt: new Date(act.updatedAt),
                },
                {
                  actId: act.id,
                  boundary: 'close' as const,
                  dueAt: new Date(act.closesAt),
                  processedAt: null,
                  revision: 0,
                  createdAt: new Date(act.updatedAt),
                  updatedAt: new Date(act.updatedAt),
                },
              ]
            : [],
        )
      if (publicDiscussionActLifecycleIntentValues.length > 0) {
        await transaction
          .insert(publicDiscussionActLifecycleIntents)
          .values(publicDiscussionActLifecycleIntentValues)
      }
      const publicDiscussionActTagValues =
        publicDiscussionsFixture.acts.flatMap((act) =>
          act.tagIds.map((tagId) => ({ actId: act.id, tagId })),
        )
      if (publicDiscussionActTagValues.length > 0) {
        await transaction
          .insert(publicDiscussionActTags)
          .values(publicDiscussionActTagValues)
      }
      const publicDiscussionActDocumentValues =
        publicDiscussionsFixture.acts.flatMap((act) =>
          act.relatedDocumentIds.map((documentId, position) => ({
            actId: act.id,
            documentId,
            position,
          })),
        )
      if (publicDiscussionActDocumentValues.length > 0) {
        await transaction
          .insert(publicDiscussionActDocuments)
          .values(publicDiscussionActDocumentValues)
      }
      const publicDiscussionSectionValues =
        publicDiscussionsFixture.acts.flatMap((act) =>
          act.sections.map((section) => ({
            id: section.id,
            actId: act.id,
            anchorKey: section.anchorKey,
            title: section.title,
            content: section.content,
            contentHtml: section.contentHtml,
            sourceHtmlSha256: null,
            position: section.position,
          })),
        )
      if (publicDiscussionSectionValues.length > 0) {
        await transaction
          .insert(publicDiscussionSections)
          .values(publicDiscussionSectionValues)
      }
      await transaction.insert(publicDiscussionConsultations).values(
        publicDiscussionsFixture.consultations.map((consultation) => ({
          id: consultation.id,
          legacyId: consultation.legacyId,
          title: consultation.title,
          description: consultation.description,
          descriptionHtml: consultation.descriptionHtml,
          sourceHtmlSha256: null,
          startsAt: new Date(consultation.startsAt),
          visibility: consultation.visibility,
          initiatorKind: consultation.initiator?.kind ?? null,
          initiatorCommunityUnitId:
            consultation.initiator?.kind === 'community-structure-unit'
              ? consultation.initiator.id
              : null,
          initiatorEnterpriseId:
            consultation.initiator?.kind === 'enterprise'
              ? consultation.initiator.id
              : null,
          address: consultation.address,
          addressNote: consultation.addressNote,
          revision: consultation.revision,
          createdAt: new Date(consultation.createdAt),
          updatedAt: new Date(consultation.updatedAt),
          archivedAt: consultation.archivedAt
            ? new Date(consultation.archivedAt)
            : null,
        })),
      )
      const publicDiscussionConsultationLifecycleIntentValues =
        publicDiscussionsFixture.consultations
          .filter((consultation) => consultation.archivedAt === null)
          .map((consultation) => ({
            consultationId: consultation.id,
            dueAt: new Date(consultation.startsAt),
            processedAt: null,
            revision: 0,
            createdAt: new Date(consultation.updatedAt),
            updatedAt: new Date(consultation.updatedAt),
          }))
      if (publicDiscussionConsultationLifecycleIntentValues.length > 0) {
        await transaction
          .insert(publicDiscussionConsultationLifecycleIntents)
          .values(publicDiscussionConsultationLifecycleIntentValues)
      }
      const publicDiscussionConsultationActValues =
        publicDiscussionsFixture.consultations.flatMap((consultation) =>
          consultation.actIds.map((actId, position) => ({
            consultationId: consultation.id,
            actId,
            position,
          })),
        )
      if (publicDiscussionConsultationActValues.length > 0) {
        await transaction
          .insert(publicDiscussionConsultationActs)
          .values(publicDiscussionConsultationActValues)
      }
      if (publicDiscussionsFixture.comments.length > 0) {
        await transaction.insert(publicDiscussionComments).values(
          publicDiscussionsFixture.comments.map((comment) => ({
            id: comment.id,
            actId: comment.target.kind === 'act' ? comment.target.id : null,
            sectionId:
              comment.target.kind === 'section' ? comment.target.id : null,
            parentId: comment.parentId,
            actorId: comment.actor.id,
            actorDisplayName: comment.actor.displayName,
            message: comment.message,
            moderation: comment.moderation,
            createdAt: new Date(comment.createdAt),
            updatedAt: new Date(comment.updatedAt),
          })),
        )
      }
      const publicDiscussionActReactionValues =
        publicDiscussionsFixture.reactions.flatMap((reaction) =>
          reaction.target.kind === 'act'
            ? [
                {
                  actId: reaction.target.id,
                  actorId: reaction.actorId,
                  reaction: reaction.reaction,
                  createdAt: seededAt,
                  updatedAt: seededAt,
                },
              ]
            : [],
        )
      if (publicDiscussionActReactionValues.length > 0) {
        await transaction
          .insert(publicDiscussionActReactions)
          .values(publicDiscussionActReactionValues)
      }
      const publicDiscussionSectionReactionValues =
        publicDiscussionsFixture.reactions.flatMap((reaction) =>
          reaction.target.kind === 'section'
            ? [
                {
                  sectionId: reaction.target.id,
                  actorId: reaction.actorId,
                  reaction: reaction.reaction,
                  createdAt: seededAt,
                  updatedAt: seededAt,
                },
              ]
            : [],
        )
      if (publicDiscussionSectionReactionValues.length > 0) {
        await transaction
          .insert(publicDiscussionSectionReactions)
          .values(publicDiscussionSectionReactionValues)
      }
      const publicDiscussionCommentReactionValues =
        publicDiscussionsFixture.reactions.flatMap((reaction) =>
          reaction.target.kind === 'comment'
            ? [
                {
                  commentId: reaction.target.id,
                  actorId: reaction.actorId,
                  reaction: reaction.reaction,
                  createdAt: seededAt,
                  updatedAt: seededAt,
                },
              ]
            : [],
        )
      if (publicDiscussionCommentReactionValues.length > 0) {
        await transaction
          .insert(publicDiscussionCommentReactions)
          .values(publicDiscussionCommentReactionValues)
      }
      await transaction.insert(surveySettings).values({
        singleton: true,
        about: surveyFixture.about.content,
        aboutHtml: surveyFixture.about.contentHtml,
        revision: surveyFixture.about.revision,
        createdAt: new Date(surveyFixture.about.createdAt),
        updatedAt: new Date(surveyFixture.about.updatedAt),
      })
      await transaction.insert(surveyCategories).values(
        surveyFixture.categories.map((category) => ({
          ...category,
          createdAt: new Date(category.createdAt),
          updatedAt: new Date(category.updatedAt),
          archivedAt: category.archivedAt
            ? new Date(category.archivedAt)
            : null,
        })),
      )
      await transaction.insert(surveys).values(
        surveyFixture.surveys.map((survey) => ({
          id: survey.id,
          legacyId: survey.legacyId,
          title: survey.title,
          description: survey.description,
          descriptionHtml: survey.descriptionHtml,
          categoryId: survey.categoryId,
          lifecycle: survey.lifecycle,
          visibility: survey.visibility,
          startsAt: survey.startsAt ? new Date(survey.startsAt) : null,
          endsAt: survey.endsAt ? new Date(survey.endsAt) : null,
          commentsEnabled: survey.commentsEnabled,
          collectsDemographics: survey.collectsDemographics,
          revision: survey.revision,
          createdAt: new Date(survey.createdAt),
          updatedAt: new Date(survey.updatedAt),
          finishedAt: survey.finishedAt ? new Date(survey.finishedAt) : null,
          archivedAt: survey.archivedAt ? new Date(survey.archivedAt) : null,
          manualFinishReason: survey.manualFinishReason,
        })),
      )
      const surveyLifecycleIntentValues = surveyFixture.surveys.flatMap(
        (survey) =>
          (survey.lifecycle === 'scheduled' || survey.lifecycle === 'active') &&
          survey.startsAt !== null &&
          survey.endsAt !== null
            ? [
                {
                  surveyId: survey.id,
                  boundary: 'start' as const,
                  dueAt: new Date(survey.startsAt),
                  processedAt: null,
                  revision: 0,
                  createdAt: new Date(survey.updatedAt),
                  updatedAt: new Date(survey.updatedAt),
                },
                {
                  surveyId: survey.id,
                  boundary: 'finish' as const,
                  dueAt: new Date(survey.endsAt),
                  processedAt: null,
                  revision: 0,
                  createdAt: new Date(survey.updatedAt),
                  updatedAt: new Date(survey.updatedAt),
                },
              ]
            : [],
      )
      if (surveyLifecycleIntentValues.length > 0) {
        await transaction
          .insert(surveyLifecycleIntents)
          .values(surveyLifecycleIntentValues)
      }
      const surveyDocumentValues = surveyFixture.surveys.flatMap((survey) =>
        survey.relatedDocumentIds.map((documentId) => ({
          surveyId: survey.id,
          documentId,
        })),
      )
      if (surveyDocumentValues.length > 0) {
        await transaction.insert(surveyDocuments).values(surveyDocumentValues)
      }
      const surveyAttachmentValues = surveyFixture.surveys.flatMap((survey) =>
        survey.attachments.map((attachment) => ({
          id: attachment.id,
          surveyId: survey.id,
          objectId: attachment.object.id,
          title: attachment.title,
          position: attachment.position,
          createdAt: new Date(survey.createdAt),
          updatedAt: new Date(survey.updatedAt),
        })),
      )
      if (surveyAttachmentValues.length > 0) {
        await transaction
          .insert(surveyAttachments)
          .values(surveyAttachmentValues)
      }
      const surveyQuestionValues = surveyFixture.surveys.flatMap((survey) =>
        survey.questions.map((question) => ({
          id: question.id,
          surveyId: survey.id,
          type: question.type,
          title: question.title,
          position: question.position,
          minimumSelections:
            question.type === 'multiple' ? question.minimumSelections : null,
          maximumSelections:
            question.type === 'multiple' ? question.maximumSelections : null,
          maximumLength:
            question.type === 'text' ? question.maximumLength : null,
        })),
      )
      if (surveyQuestionValues.length > 0) {
        await transaction.insert(surveyQuestions).values(surveyQuestionValues)
      }
      const surveyVariantValues = surveyFixture.surveys.flatMap((survey) =>
        survey.questions.flatMap((question) =>
          question.type === 'text'
            ? []
            : question.variants.map((variant) => ({
                id: variant.id,
                surveyId: survey.id,
                questionId: question.id,
                title: variant.title,
                position: variant.position,
              })),
        ),
      )
      if (surveyVariantValues.length > 0) {
        await transaction.insert(surveyVariants).values(surveyVariantValues)
      }
      const surveySubmissionValues = surveyFixture.submissions.map(
        ({ actor, submission }) => ({
          id: submission.id,
          surveyId: submission.surveyId,
          actorId: actor.id,
          actorDisplayName: actor.displayName,
          submittedAt: new Date(submission.submittedAt),
          ageBand: submission.demographics?.ageBand ?? null,
          gender: submission.demographics?.gender ?? null,
          consentVersion: submission.demographics?.consentVersion ?? null,
          demographicsCapturedAt: submission.demographics
            ? new Date(submission.demographics.capturedAt)
            : null,
        }),
      )
      if (surveySubmissionValues.length > 0) {
        await transaction
          .insert(surveySubmissions)
          .values(surveySubmissionValues)
      }
      const surveyAnswerValues = surveyFixture.submissions.flatMap(
        ({ submission }) =>
          submission.answers.map((answer) => ({
            id: answer.id,
            surveyId: submission.surveyId,
            submissionId: submission.id,
            questionId: answer.questionId,
            type: answer.type,
            text: answer.type === 'text' ? answer.text : null,
          })),
      )
      if (surveyAnswerValues.length > 0) {
        await transaction.insert(surveyAnswers).values(surveyAnswerValues)
      }
      const surveyAnswerVariantValues = surveyFixture.submissions.flatMap(
        ({ submission }) =>
          submission.answers.flatMap((answer) => {
            if (answer.type === 'text') {
              return []
            }
            const variants =
              answer.type === 'single' ? [answer.variant] : answer.variants
            return variants.map((variant) => ({
              answerId: answer.id,
              questionId: answer.questionId,
              variantId: variant.id,
            }))
          }),
      )
      if (surveyAnswerVariantValues.length > 0) {
        await transaction
          .insert(surveyAnswerVariants)
          .values(surveyAnswerVariantValues)
      }
      if (surveyFixture.comments.length > 0) {
        await transaction.insert(surveyComments).values(
          surveyFixture.comments.map((comment) => ({
            id: comment.id,
            surveyId: comment.target.surveyId,
            parentId: comment.parentId,
            actorId: comment.actor.id,
            actorDisplayName: comment.actor.displayName,
            message: comment.message,
            moderation: comment.moderation,
            revision: comment.revision,
            createdAt: new Date(comment.createdAt),
            updatedAt: new Date(comment.updatedAt),
          })),
        )
      }
      if (surveyFixture.reactions.length > 0) {
        await transaction.insert(surveyCommentReactions).values(
          surveyFixture.reactions.map((reaction) => ({
            commentId: reaction.target.commentId,
            actorId: reaction.actor.id,
            actorDisplayName: reaction.actor.displayName,
            reaction: reaction.reaction,
            createdAt: new Date(reaction.createdAt),
            updatedAt: new Date(reaction.updatedAt),
          })),
        )
      }
      await transaction.insert(appealSettings).values({
        singleton: true,
        profileRequirements: appealsFixture.settings.profileRequirements,
        rulesContent: appealsFixture.settings.rules.content,
        rulesContentHtml: appealsFixture.settings.rules.contentHtml,
        rulesVersion: appealsFixture.settings.rules.version,
        rulesEffectiveAt: new Date(appealsFixture.settings.rules.effectiveAt),
        termsContent: appealsFixture.settings.terms.content,
        termsContentHtml: appealsFixture.settings.terms.contentHtml,
        termsVersion: appealsFixture.settings.terms.version,
        termsEffectiveAt: new Date(appealsFixture.settings.terms.effectiveAt),
        reminderAfterHours: appealsFixture.settings.reminderAfterHours,
        revision: appealsFixture.settings.revision,
        createdAt: new Date(appealsFixture.settings.createdAt),
        updatedAt: new Date(appealsFixture.settings.updatedAt),
      })
      await transaction.insert(appealState).values({
        singleton: true,
        numberSequence: appealsFixture.numberSequence,
        workflowRevision: appealsFixture.workflowRevision,
      })
      await transaction.insert(appealTopics).values(
        appealsFixture.topics.map((topic) => ({
          ...topic,
          createdAt: new Date(topic.createdAt),
          updatedAt: new Date(topic.updatedAt),
        })),
      )
      await transaction.insert(appealStatuses).values(
        appealsFixture.statuses.map((status) => ({
          ...status,
          createdAt: new Date(status.createdAt),
          updatedAt: new Date(status.updatedAt),
        })),
      )
      await transaction
        .insert(appealStatusTransitions)
        .values(appealsFixture.transitionRules.map((transition) => transition))
      await transaction.insert(appeals).values(
        appealsFixture.appeals.map((appeal) => ({
          id: appeal.id,
          number: appeal.number,
          source: appeal.source,
          type: appeal.type,
          isPublic: appeal.isPublic,
          topicId: appeal.topicId,
          statusId: appeal.statusId,
          authorActorId: appeal.author.actorId,
          authorDisplayName: appeal.author.displayName,
          authorEmail: appeal.author.email,
          authorPhone: appeal.author.phone,
          submittedByActorId: appeal.submittedBy.actorId,
          submittedByDisplayName: appeal.submittedBy.displayName,
          submittedByEmail: appeal.submittedBy.email,
          submittedByPhone: appeal.submittedBy.phone,
          body: appeal.body,
          bodyHtml: appeal.bodyHtml,
          bodyText: appeal.bodyText,
          response: appeal.response,
          responseHtml: appeal.responseHtml,
          responseText: appeal.responseText,
          address: appeal.address,
          responsibleKind: appeal.responsible?.kind ?? null,
          responsibleReferenceId: appeal.responsible?.referenceId ?? null,
          responsibleCommunityUnitId:
            appeal.responsible?.kind === 'community-structure-unit' &&
            !appeal.responsible.isHistorical
              ? appeal.responsible.referenceId
              : null,
          responsibleEnterpriseId:
            appeal.responsible?.kind === 'enterprise' &&
            !appeal.responsible.isHistorical
              ? appeal.responsible.referenceId
              : null,
          responsibleTitle: appeal.responsible?.title ?? null,
          responsiblePublicPath: appeal.responsible?.publicPath ?? null,
          responsibleIsHistorical: appeal.responsible?.isHistorical ?? null,
          revision: appeal.revision,
          createdAt: new Date(appeal.createdAt),
          updatedAt: new Date(appeal.updatedAt),
        })),
      )
      const appealSettingsDocumentValues =
        appealsFixture.settings.relatedDocumentIds.map(
          (documentId, position) => ({
            settingsSingleton: true,
            documentId,
            position,
          }),
        )
      if (appealSettingsDocumentValues.length > 0) {
        await transaction
          .insert(appealSettingsDocuments)
          .values(appealSettingsDocumentValues)
      }
      const appealFileValues = appealsFixture.appeals.flatMap((appeal) =>
        appeal.files.map((file) => ({
          id: file.relationId,
          appealId: appeal.id,
          objectId: file.objectId,
          role: file.role,
          title: file.title,
          position: file.position,
          originalName: file.originalName,
          mediaType: file.mediaType,
          byteSize: file.byteSize,
        })),
      )
      if (appealFileValues.length > 0) {
        await transaction.insert(appealFiles).values(appealFileValues)
      }
      const appealStatusEventValues = appealsFixture.appeals.flatMap((appeal) =>
        appeal.history.map((event, position) => ({
          id: event.id,
          appealId: appeal.id,
          position,
          fromStatus: event.fromStatus,
          toStatus: event.toStatus,
          actor: event.actor,
          reason: event.reason,
          createdAt: new Date(event.createdAt),
          imported: event.imported,
        })),
      )
      if (appealStatusEventValues.length > 0) {
        await transaction
          .insert(appealStatusEvents)
          .values(appealStatusEventValues)
      }
      if (appealsFixture.notifications.length > 0) {
        await transaction.insert(appealNotificationDeliveries).values(
          appealsFixture.notifications.map((notification) => ({
            ...notification,
            nextAttemptAt: notification.nextAttemptAt
              ? new Date(notification.nextAttemptAt)
              : null,
            deliveredAt: notification.deliveredAt
              ? new Date(notification.deliveredAt)
              : null,
            createdAt: new Date(notification.createdAt),
            updatedAt: new Date(notification.updatedAt),
          })),
        )
      }
      await transaction.insert(petitionSettings).values({
        singleton: true,
        requiredSignatureCount:
          petitionsFixture.settings.requiredSignatureCount,
        signatureDurationDays: petitionsFixture.settings.signatureDurationDays,
        profileRequirements: petitionsFixture.settings.profileRequirements,
        consentContent: petitionsFixture.settings.consent.content,
        consentContentHtml: petitionsFixture.settings.consent.contentHtml,
        consentVersion: petitionsFixture.settings.consent.version,
        consentEffectiveAt: new Date(
          petitionsFixture.settings.consent.effectiveAt,
        ),
        moderationReminderHours:
          petitionsFixture.settings.moderationReminderHours,
        responseReminderHours: petitionsFixture.settings.responseReminderHours,
        revision: petitionsFixture.settings.revision,
        createdAt: new Date(petitionsFixture.settings.createdAt),
        updatedAt: new Date(petitionsFixture.settings.updatedAt),
      })
      await transaction.insert(petitionState).values({
        singleton: true,
        numberSequence: petitionsFixture.numberSequence,
      })
      await transaction.insert(petitionHelp).values({
        singleton: true,
        content: petitionsFixture.help.content,
        contentHtml: petitionsFixture.help.contentHtml,
        version: petitionsFixture.help.version,
        effectiveAt: new Date(petitionsFixture.help.effectiveAt),
        revision: petitionsFixture.help.revision,
        createdAt: new Date(petitionsFixture.help.createdAt),
        updatedAt: new Date(petitionsFixture.help.updatedAt),
      })
      await transaction.insert(petitionCategories).values(
        petitionsFixture.categories.map((category) => ({
          ...category,
          createdAt: new Date(category.createdAt),
          updatedAt: new Date(category.updatedAt),
        })),
      )
      if (petitionsFixture.receptionPoints.length > 0) {
        await transaction.insert(petitionReceptionPoints).values(
          petitionsFixture.receptionPoints.map((point) => ({
            id: point.id,
            name: point.name,
            address: point.address,
            isActive: point.isActive,
            position: point.position,
            revision: point.revision,
            createdAt: new Date(point.createdAt),
            updatedAt: new Date(point.updatedAt),
          })),
        )
      }
      const petitionReceptionScheduleValues =
        petitionsFixture.receptionPoints.flatMap((point) =>
          point.schedules.map((schedule) => ({
            id: schedule.id,
            receptionPointId: point.id,
            displayDays: schedule.displayDays,
            displayTime: schedule.displayTime,
            normalizedDay: schedule.normalizedDay,
            startsAt: schedule.startsAt,
            endsAt: schedule.endsAt,
            position: schedule.position,
          })),
        )
      if (petitionReceptionScheduleValues.length > 0) {
        await transaction
          .insert(petitionReceptionSchedules)
          .values(petitionReceptionScheduleValues)
      }
      const petitionReceptionContactValues =
        petitionsFixture.receptionPoints.flatMap((point) =>
          point.contacts.map((contact) => ({
            id: contact.id,
            receptionPointId: point.id,
            kind: contact.kind,
            value: contact.value,
            position: contact.position,
          })),
        )
      if (petitionReceptionContactValues.length > 0) {
        await transaction
          .insert(petitionReceptionContacts)
          .values(petitionReceptionContactValues)
      }
      await transaction.insert(petitions).values(
        petitionsFixture.petitions.map((petition) => ({
          id: petition.id,
          number: petition.number,
          source: petition.source,
          lifecycle: petition.lifecycle,
          categoryId: petition.categoryId,
          title: petition.title,
          authorActorId: petition.author.actorId,
          authorDisplayName: petition.author.displayName,
          authorEmail: petition.author.email,
          authorPhone: petition.author.phone,
          submittedByActorId: petition.submittedBy.actorId,
          submittedByDisplayName: petition.submittedBy.displayName,
          submittedByEmail: petition.submittedBy.email,
          submittedByPhone: petition.submittedBy.phone,
          body: petition.body,
          bodyHtml: petition.bodyHtml,
          bodyText: petition.bodyText,
          response: petition.response,
          responseHtml: petition.responseHtml,
          responseText: petition.responseText,
          responsibleKind: petition.responsible?.kind ?? null,
          responsibleReferenceId: petition.responsible?.referenceId ?? null,
          responsibleCommunityUnitId:
            petition.responsible?.kind === 'community-structure-unit' &&
            !petition.responsible.isHistorical
              ? petition.responsible.referenceId
              : null,
          responsibleEnterpriseId:
            petition.responsible?.kind === 'enterprise' &&
            !petition.responsible.isHistorical
              ? petition.responsible.referenceId
              : null,
          responsibleTitle: petition.responsible?.title ?? null,
          responsiblePublicPath: petition.responsible?.publicPath ?? null,
          responsibleIsHistorical: petition.responsible?.isHistorical ?? null,
          requiredSignatureCount: petition.requiredSignatureCount,
          signatureDurationDays: petition.signatureDurationDays,
          publishedAt: petition.publishedAt
            ? new Date(petition.publishedAt)
            : null,
          signatureDeadlineAt: petition.signatureDeadlineAt
            ? new Date(petition.signatureDeadlineAt)
            : null,
          answeredAt: petition.answeredAt
            ? new Date(petition.answeredAt)
            : null,
          revision: petition.revision,
          createdAt: new Date(petition.createdAt),
          updatedAt: new Date(petition.updatedAt),
        })),
      )
      const petitionSettingsNewsValues =
        petitionsFixture.settings.relatedNewsIds.map(
          (newsArticleId, position) => ({
            settingsSingleton: true,
            newsArticleId,
            position,
          }),
        )
      if (petitionSettingsNewsValues.length > 0) {
        await transaction
          .insert(petitionSettingsNews)
          .values(petitionSettingsNewsValues)
      }
      const petitionSettingsDocumentValues =
        petitionsFixture.settings.relatedDocumentIds.map(
          (documentId, position) => ({
            settingsSingleton: true,
            documentId,
            position,
          }),
        )
      if (petitionSettingsDocumentValues.length > 0) {
        await transaction
          .insert(petitionSettingsDocuments)
          .values(petitionSettingsDocumentValues)
      }
      const petitionFileValues = petitionsFixture.petitions.flatMap(
        (petition) =>
          petition.files.map((file) => ({
            id: file.relationId,
            petitionId: petition.id,
            objectId: file.objectId,
            role: file.role,
            title: file.title,
            position: file.position,
            originalName: file.originalName,
            mediaType: file.mediaType,
            byteSize: file.byteSize,
          })),
      )
      if (petitionFileValues.length > 0) {
        await transaction.insert(petitionFiles).values(petitionFileValues)
      }
      const petitionVoteValues = petitionsFixture.petitions.flatMap(
        (petition) =>
          petition.votes.map((vote) => ({
            petitionId: petition.id,
            actorId: vote.actor.actorId,
            actorSnapshot: vote.actor,
            signedAt: new Date(vote.signedAt),
            consentVersion: vote.consentVersion,
            imported: vote.imported,
          })),
      )
      if (petitionVoteValues.length > 0) {
        await transaction.insert(petitionVotes).values(petitionVoteValues)
      }
      const petitionLifecycleEventValues = petitionsFixture.petitions.flatMap(
        (petition) =>
          petition.history.map((event, position) => ({
            id: event.id,
            petitionId: petition.id,
            position,
            fromLifecycle: event.from,
            toLifecycle: event.to,
            actor: event.actor,
            reason: event.reason,
            imported: event.imported,
            createdAt: new Date(event.createdAt),
          })),
      )
      if (petitionLifecycleEventValues.length > 0) {
        await transaction
          .insert(petitionLifecycleEvents)
          .values(petitionLifecycleEventValues)
      }
      if (petitionsFixture.notifications.length > 0) {
        await transaction.insert(petitionNotificationDeliveries).values(
          petitionsFixture.notifications.map((notification) => ({
            ...notification,
            nextAttemptAt: notification.nextAttemptAt
              ? new Date(notification.nextAttemptAt)
              : null,
            deliveredAt: notification.deliveredAt
              ? new Date(notification.deliveredAt)
              : null,
            createdAt: new Date(notification.createdAt),
            updatedAt: new Date(notification.updatedAt),
          })),
        )
      }
      const petitionOutboxValues = (petitionsFixture.outboxIntents ?? []).map(
        (intent) => ({
          ...intent,
          availableAt: new Date(intent.availableAt),
          processedAt: intent.processedAt ? new Date(intent.processedAt) : null,
          createdAt: new Date(intent.createdAt),
        }),
      )
      if (petitionOutboxValues.length > 0) {
        await transaction
          .insert(petitionOutboxIntents)
          .values(petitionOutboxValues)
      }
      await transaction.insert(jobSettings).values({
        singleton: true,
        addressMode: jobsFixture.settings.addressMode,
        addressFields: jobsFixture.settings.addressFields,
        requireBirthDate: jobsFixture.settings.requireBirthDate,
        requirePhone: jobsFixture.settings.requirePhone,
        requireEmail: jobsFixture.settings.requireEmail,
        revision: jobsFixture.settings.revision,
        createdAt: new Date(jobsFixture.settings.createdAt),
        updatedAt: new Date(jobsFixture.settings.updatedAt),
      })
      await transaction.insert(jobCategories).values(
        jobsFixture.categories.map((category) => ({
          ...category,
          createdAt: new Date(category.createdAt),
          updatedAt: new Date(category.updatedAt),
        })),
      )
      await transaction.insert(jobVacancies).values(
        jobsFixture.vacancies.map((vacancy) => ({
          id: vacancy.id,
          legacyId: vacancy.legacyId,
          title: vacancy.title,
          state: vacancy.state,
          categoryId: vacancy.categoryId,
          ownerKind: vacancy.owner.kind,
          ownerCommunityUnitId:
            vacancy.owner.kind === 'community-structure-unit'
              ? vacancy.owner.id
              : null,
          ownerEnterpriseId:
            vacancy.owner.kind === 'enterprise' ? vacancy.owner.id : null,
          contactKind: vacancy.contact?.kind ?? null,
          contactCommunityUnitId:
            vacancy.contact?.kind === 'community-structure-unit'
              ? vacancy.contact.id
              : null,
          contactEnterpriseId:
            vacancy.contact?.kind === 'enterprise' ? vacancy.contact.id : null,
          territorialUnitId: vacancy.territorialUnitId,
          education: vacancy.education,
          experience: vacancy.experience,
          experienceHtml: vacancy.experienceHtml,
          experienceText: vacancy.experienceText,
          languageProficiency: vacancy.languageProficiency,
          appointmentType: vacancy.appointmentType,
          appointmentNote: vacancy.appointmentNote,
          legislationKnowledge: vacancy.legislationKnowledge,
          legislationKnowledgeHtml: vacancy.legislationKnowledgeHtml,
          legislationKnowledgeText: vacancy.legislationKnowledgeText,
          employmentType: vacancy.employmentType,
          civilServiceCategory: vacancy.civilServiceCategory,
          salaryAmount: BigInt(vacancy.salaryAmount),
          salaryNote: vacancy.salaryNote,
          applicationsCloseAt: vacancy.applicationsCloseAt
            ? new Date(vacancy.applicationsCloseAt)
            : null,
          competitionAt: vacancy.competitionAt
            ? new Date(vacancy.competitionAt)
            : null,
          competitionAddress: vacancy.competitionAddress,
          revision: vacancy.revision,
          archivedAt: vacancy.archivedAt ? new Date(vacancy.archivedAt) : null,
          createdAt: new Date(vacancy.createdAt),
          updatedAt: new Date(vacancy.updatedAt),
        })),
      )
      const jobRequirementValues = jobsFixture.vacancies.flatMap((vacancy) => [
        ...vacancy.additionalRequirements.map((requirement) => ({
          ...requirement,
          vacancyId: vacancy.id,
          kind: 'additional-requirement' as const,
        })),
        ...vacancy.responsibilities.map((requirement) => ({
          ...requirement,
          vacancyId: vacancy.id,
          kind: 'responsibility' as const,
        })),
        ...vacancy.requiredDocuments.map((requirement) => ({
          ...requirement,
          vacancyId: vacancy.id,
          kind: 'required-document' as const,
        })),
      ])
      if (jobRequirementValues.length > 0) {
        await transaction
          .insert(jobVacancyRequirements)
          .values(jobRequirementValues)
      }
      const jobCompetitionResultValues = jobsFixture.vacancies.flatMap(
        (vacancy) =>
          vacancy.competitionResult
            ? [
                {
                  id: vacancy.competitionResult.relationId,
                  vacancyId: vacancy.id,
                  objectId: vacancy.competitionResult.objectId,
                  originalName: vacancy.competitionResult.originalName,
                  mediaType: vacancy.competitionResult.mediaType,
                  byteSize: vacancy.competitionResult.byteSize,
                },
              ]
            : [],
      )
      if (jobCompetitionResultValues.length > 0) {
        await transaction
          .insert(jobVacancyCompetitionResults)
          .values(jobCompetitionResultValues)
      }
      await transaction.insert(jobApplications).values(
        jobsFixture.applications.map((application) => ({
          id: application.id,
          legacyId: application.legacyId,
          vacancyId: application.vacancyId,
          applicantActorId: application.applicant.actorId,
          applicantSnapshot: application.applicant,
          submittedByActorId: application.submittedByActorId,
          source: application.source,
          status: application.status,
          resumeKind: application.resume.kind,
          resumeDocument:
            application.resume.kind === 'text'
              ? application.resume.document
              : null,
          resumeHtml:
            application.resume.kind === 'text' ? application.resume.html : null,
          resumeText:
            application.resume.kind === 'text' ? application.resume.text : null,
          accompanyingText: application.accompanyingText,
          internalNotes: application.internalNotes,
          internalNotesHtml: application.internalNotesHtml,
          anonymizedAt: application.anonymizedAt
            ? new Date(application.anonymizedAt)
            : null,
          revision: application.revision,
          submittedAt: new Date(application.submittedAt),
          updatedAt: new Date(application.updatedAt),
        })),
      )
      const jobResumeFileValues = jobsFixture.applications.flatMap(
        (application) =>
          application.resume.kind === 'file'
            ? [
                {
                  id: application.resume.file.relationId,
                  applicationId: application.id,
                  objectId: application.resume.file.objectId,
                  originalName: application.resume.file.originalName,
                  mediaType: application.resume.file.mediaType,
                  byteSize: application.resume.file.byteSize,
                },
              ]
            : [],
      )
      if (jobResumeFileValues.length > 0) {
        await transaction
          .insert(jobApplicationResumeFiles)
          .values(jobResumeFileValues)
      }
      const jobOutboxValues = (jobsFixture.outboxIntents ?? []).map(
        (intent) => ({
          ...intent,
          availableAt: new Date(intent.availableAt),
          createdAt: new Date(intent.createdAt),
        }),
      )
      if (jobOutboxValues.length > 0) {
        await transaction.insert(jobOutboxIntents).values(jobOutboxValues)
      }
      const jobReminderValues = (jobsFixture.reminders ?? []).map(
        (reminder) => ({
          ...reminder,
          dueAt: new Date(reminder.dueAt),
          deliveredAt: reminder.deliveredAt
            ? new Date(reminder.deliveredAt)
            : null,
        }),
      )
      if (jobReminderValues.length > 0) {
        await transaction.insert(jobReminders).values(jobReminderValues)
      }
      await transaction.insert(prozorroTenderSettings).values({
        singleton: true,
        relatedDocumentsTagId:
          prozorroTendersFixture.settings.relatedDocumentsTagId,
        revision: prozorroTendersFixture.settings.revision,
        createdAt: seededAt,
        updatedAt: seededAt,
      })
      await transaction.insert(prozorroTenderImportRuns).values(
        prozorroTendersFixture.importRuns.map((run) => ({
          id: run.id,
          idempotencyKey: run.idempotencyKey,
          state: run.state,
          startedAt: new Date(run.startedAt),
          finishedAt: run.finishedAt ? new Date(run.finishedAt) : null,
          discovered: run.discovered,
          fetched: run.fetched,
          created: run.created,
          updated: run.updated,
          unchanged: run.unchanged,
          rejected: run.rejected,
          retired: run.retired,
          failureCode: run.failureCode,
        })),
      )
      await transaction.insert(prozorroTenders).values(
        prozorroTendersFixture.tenders.map((tender) => ({
          id: tender.id,
          sourceId: tender.sourceId,
          tenderId: tender.tenderId,
          title: tender.title,
          description: tender.description,
          procuringEntityEdrpou: tender.procuringEntityEdrpou,
          status: tender.status,
          statusGroup: tender.statusGroup,
          procurementMethod: tender.procurementMethod,
          procurementMethodType: tender.procurementMethodType,
          numberOfBids: tender.numberOfBids,
          publishedAt: tender.publishedAt ? new Date(tender.publishedAt) : null,
          sourceModifiedAt: new Date(tender.sourceModifiedAt),
          enquiryPeriodStartAt: tender.enquiryPeriod.startAt
            ? new Date(tender.enquiryPeriod.startAt)
            : null,
          enquiryPeriodEndAt: tender.enquiryPeriod.endAt
            ? new Date(tender.enquiryPeriod.endAt)
            : null,
          tenderPeriodStartAt: tender.tenderPeriod.startAt
            ? new Date(tender.tenderPeriod.startAt)
            : null,
          tenderPeriodEndAt: tender.tenderPeriod.endAt
            ? new Date(tender.tenderPeriod.endAt)
            : null,
          valueAmount: tender.value?.amount ?? null,
          valueCurrency: tender.value?.currency ?? null,
          valueAddedTaxIncluded: tender.value?.valueAddedTaxIncluded ?? null,
          externalUrl: tender.externalUrl,
          sourcePayloadSha256: tender.sourcePayloadSha256,
          lastSeenImportRunId: tender.lastSeenImportRunId,
          lastSeenAt: new Date(tender.lastSeenAt),
          isCurrent: tender.isCurrent,
        })),
      )
      const prozorroOwnerValues = prozorroTendersFixture.tenders.flatMap(
        (tender) =>
          tender.owners.map((owner) => ({
            tenderId: tender.id,
            kind: owner.kind,
            ownerId: owner.id,
            edrpou: owner.edrpou,
            title: owner.title,
            publicPath: owner.publicPath,
          })),
      )
      if (prozorroOwnerValues.length > 0) {
        await transaction
          .insert(prozorroTenderOwners)
          .values(prozorroOwnerValues)
      }
      await transaction.insert(eDataSpendingSettings).values({
        singleton: true,
        about: eDataSpendingFixture.about.document,
        aboutHtml: eDataSpendingFixture.about.html,
        revision: eDataSpendingFixture.about.revision,
        createdAt: seededAt,
        updatedAt: new Date(eDataSpendingFixture.about.updatedAt),
      })
      await transaction.insert(eDataSpendingImportRuns).values(
        eDataSpendingFixture.importRuns.map((run) => ({
          id: run.id,
          idempotencyKey: run.idempotencyKey,
          sourceKind: run.sourceKind,
          trigger: run.trigger,
          scopeFingerprint: run.scopeFingerprint,
          state: run.state,
          startedAt: new Date(run.startedAt),
          finishedAt: run.finishedAt ? new Date(run.finishedAt) : null,
          fetched: run.fetched,
          accepted: run.accepted,
          updated: run.updated,
          unchanged: run.unchanged,
          rejected: run.rejected,
          adapterContractVersion: run.adapterContractVersion,
          failureCode: run.failureCode,
        })),
      )
      if (eDataSpendingFixture.transactions.length > 0) {
        await transaction.insert(eDataSpendingTransactions).values(
          eDataSpendingFixture.transactions.map((record) => ({
            id: record.id,
            sourceId: record.sourceId,
            documentNumber: record.documentNumber,
            documentDate: record.documentDate,
            transactionDate: new Date(record.transactionDate),
            paymentType: record.paymentType,
            sourceName: record.sourceName,
            amount: record.amount.amount,
            currency: record.amount.currency,
            payerEdrpou: record.payer.edrpou,
            payerName: record.payer.name,
            recipientEdrpou: record.recipient.edrpou,
            recipientName: record.recipient.name,
            paymentDetails: record.paymentDetails,
            additionalDetails: record.additionalDetails,
            externalUrl: record.externalUrl,
            sourceHash: record.sourceHash,
            adapterContractVersion: record.adapterContractVersion,
            firstFetchedAt: new Date(record.firstFetchedAt),
            lastSeenAt: new Date(record.lastSeenAt),
            lastImportRunId: record.lastImportRunId,
            isCurrent: record.isCurrent,
          })),
        )
        await transaction.insert(eDataSpendingTransactionOwners).values(
          eDataSpendingFixture.transactions.flatMap((record) =>
            record.owners.map((owner) => ({
              transactionId: record.id,
              kind: owner.kind,
              ownerId: owner.id,
              edrpou: owner.edrpou,
              title: owner.title,
              publicPath: owner.publicPath,
              firstObservedAt: seededAt,
              lastObservedAt: seededAt,
            })),
          ),
        )
      }
      if (eDataSpendingFixture.contracts.length > 0) {
        await transaction.insert(eDataSpendingContracts).values(
          eDataSpendingFixture.contracts.map((record) => ({
            id: record.id,
            sourceId: record.sourceId,
            disposerEdrpou: record.disposerEdrpou,
            documentNumber: record.documentNumber,
            documentDate: record.documentDate,
            signedDate: record.signedDate,
            subject: record.subject,
            reason: record.reason,
            amount: record.amount.amount,
            currency: record.amount.currency,
            contractors: record.contractors,
            externalUrl: record.externalUrl,
            sourceHash: record.sourceHash,
            adapterContractVersion: record.adapterContractVersion,
            firstFetchedAt: new Date(record.firstFetchedAt),
            lastSeenAt: new Date(record.lastSeenAt),
            lastImportRunId: record.lastImportRunId,
            isCurrent: record.isCurrent,
          })),
        )
        await transaction.insert(eDataSpendingContractOwners).values(
          eDataSpendingFixture.contracts.flatMap((record) =>
            record.owners.map((owner) => ({
              contractId: record.id,
              kind: owner.kind,
              ownerId: owner.id,
              edrpou: owner.edrpou,
              title: owner.title,
              publicPath: owner.publicPath,
              firstObservedAt: seededAt,
              lastObservedAt: seededAt,
            })),
          ),
        )
      }
      await transaction.insert(eDataSpendingImportCheckpoints).values(
        eDataSpendingFixture.checkpoints.map((checkpoint) => ({
          sourceKind: checkpoint.sourceKind,
          ownerEdrpou: checkpoint.ownerEdrpou,
          adapterContractVersion: checkpoint.adapterContractVersion,
          scopeFingerprint: checkpoint.scopeFingerprint,
          continuationToken: checkpoint.continuationToken,
          lastImportRunId:
            checkpoint.sourceKind === 'transaction'
              ? eDataSpendingFixture.ids.transactionRun
              : eDataSpendingFixture.ids.contractRun,
          updatedAt: new Date(checkpoint.updatedAt),
        })),
      )
      const eDataSpendingRejectionFixtureRows =
        eDataSpendingFixture.rejections ?? []
      if (eDataSpendingRejectionFixtureRows.length > 0) {
        await transaction.insert(eDataSpendingImportRejections).values(
          eDataSpendingRejectionFixtureRows.map((rejection) => ({
            ...rejection,
            occurredAt: new Date(rejection.occurredAt),
          })),
        )
      }
      await transaction.insert(openBudgetSettings).values({
        singleton: true,
        mode: openBudgetFixture.settings.mode,
        officialBudgetId: openBudgetFixture.settings.officialBudgetId,
        titleText: openBudgetFixture.settings.titleText,
        relatedDocumentsTagId: openBudgetFixture.settings.relatedDocumentsTagId,
        responsibleUnitId: openBudgetFixture.settings.responsibleUnitId,
        showParticipationBudget:
          openBudgetFixture.settings.showParticipationBudget,
        revision: openBudgetFixture.settings.revision,
        createdAt: seededAt,
        updatedAt: seededAt,
      })
      if (openBudgetFixture.attachments.length > 0) {
        await transaction.insert(storedObjects).values(
          openBudgetFixture.attachments.map((attachment) => ({
            id: attachment.objectId,
            municipalityId: fixture.id,
            ownerFeature: 'open-budget',
            objectKey: attachment.objectKey,
            originalName: attachment.originalName,
            mediaType: attachment.mediaType,
            sizeBytes: attachment.sizeBytes,
            sha256: attachment.sha256,
            state: 'ready' as const,
            createdAt: new Date(attachment.createdAt),
            readyAt: new Date(attachment.readyAt),
          })),
        )
        await transaction.insert(openBudgetAttachments).values(
          openBudgetFixture.attachments.map((attachment) => ({
            storedObjectId: attachment.objectId,
            sort: attachment.sort,
            createdAt: new Date(attachment.createdAt),
            updatedAt: new Date(attachment.readyAt),
          })),
        )
      }
      if (openBudgetFixture.periods.length > 0) {
        await transaction.insert(openBudgetPeriods).values(
          openBudgetFixture.periods.map((period) => ({
            id: period.id,
            year: period.year,
            quarter: period.quarter,
            revision: period.revision,
            createdAt: seededAt,
            updatedAt: new Date(period.updatedAt),
          })),
        )
      }
      if (openBudgetFixture.classifiers.length > 0) {
        await transaction.insert(openBudgetClassifiers).values(
          openBudgetFixture.classifiers.map((classifier) => ({
            id: classifier.id,
            type: classifier.type,
            code: classifier.code,
            name: classifier.name,
            alias: classifier.alias,
            isDefault: classifier.isDefault,
            isTotal: classifier.isTotal,
            isProfitable: classifier.isProfitable,
            sortOrder: classifier.sortOrder,
            createdAt: seededAt,
            updatedAt: seededAt,
          })),
        )
        const openBudgetEntryValues = openBudgetFixture.classifiers.flatMap(
          (classifier) =>
            classifier.entries.map((entry) => ({
              id: entry.id,
              classifierId: classifier.id,
              code: entry.code,
              name: entry.name,
              groupCode: entry.groupCode,
              groupName: entry.groupName,
              isTransfer: entry.isTransfer,
              sortOrder: entry.sortOrder,
              createdAt: seededAt,
              updatedAt: seededAt,
            })),
        )
        if (openBudgetEntryValues.length > 0) {
          await transaction
            .insert(openBudgetEntries)
            .values(openBudgetEntryValues)
        }
        const periodIdByKey = new Map(
          openBudgetFixture.periods.map((period) => [
            `${period.year}:${period.quarter}`,
            period.id,
          ]),
        )
        const openBudgetValueRows = openBudgetFixture.classifiers.flatMap(
          (classifier) =>
            classifier.entries.flatMap((entry) =>
              entry.values.map((value) => {
                const periodId = periodIdByKey.get(
                  `${value.period.year}:${value.period.quarter}`,
                )
                if (!periodId) {
                  throw new Error(
                    `Open Budget fixture value has no period ${value.period.year} Q${value.period.quarter}.`,
                  )
                }
                return {
                  periodId,
                  entryId: entry.id,
                  plan: value.plan,
                  fact: value.fact,
                }
              }),
            ),
        )
        if (openBudgetValueRows.length > 0) {
          await transaction.insert(openBudgetValues).values(openBudgetValueRows)
        }
      }
      if (openBudgetFixture.officialProjections.length > 0) {
        await transaction.insert(openBudgetOfficialProjections).values(
          openBudgetFixture.officialProjections.map((projection) => ({
            budgetId: projection.budgetId,
            title: projection.title,
            periodLabel: projection.periodLabel,
            currency: projection.currency,
            incomePlan: projection.incomePlan,
            incomeFact: projection.incomeFact,
            expenditurePlan: projection.expenditurePlan,
            expenditureFact: projection.expenditureFact,
            externalUrl: projection.externalUrl,
            sourceUpdatedAt: projection.sourceUpdatedAt
              ? new Date(projection.sourceUpdatedAt)
              : null,
            fetchedAt: new Date(projection.fetchedAt),
            sourcePayloadSha256: projection.sourcePayloadSha256,
          })),
        )
      }
      await transaction.insert(genderEqualitySections).values(
        genderEqualityFixture.sections.map((section) => ({
          key: section.key,
          body: section.body,
          bodyHtml: section.bodyHtml,
          isPublished: section.isPublished,
          revision: section.revision,
          createdAt: seededAt,
          updatedAt: new Date(section.updatedAt),
        })),
      )
      await transaction.insert(genderEqualitySettings).values({
        key: 'default',
        newsTagId: genderEqualityFixture.settings.newsTagId,
        documentsTagId: genderEqualityFixture.settings.documentsTagId,
        revision: genderEqualityFixture.settings.revision,
        createdAt: seededAt,
        updatedAt: new Date(genderEqualityFixture.settings.updatedAt),
      })
      await transaction.insert(budgetSimulatorSettings).values({
        key: 'default',
        providerPath: budgetSimulatorFixture.settings.providerPath,
        revision: budgetSimulatorFixture.settings.revision,
        createdAt: seededAt,
        updatedAt: new Date(budgetSimulatorFixture.settings.updatedAt),
      })
      await transaction.insert(participationBudgetSettings).values({
        key: 'default',
        providerBaseUrl: participationBudgetFixture.settings.providerBaseUrl,
        revision: participationBudgetFixture.settings.revision,
        createdAt: seededAt,
        updatedAt: new Date(participationBudgetFixture.settings.updatedAt),
      })
      if (participationBudgetFixture.snapshot) {
        const snapshot = participationBudgetFixture.snapshot
        await transaction.insert(participationBudgetSnapshots).values({
          key: 'current',
          providerBaseUrl: snapshot.providerBaseUrl,
          sessionStartsAt: snapshot.sessionStartsAt
            ? new Date(snapshot.sessionStartsAt)
            : null,
          projectsCount: snapshot.projectsCount,
          budget: snapshot.budget,
          capturedAt: new Date(snapshot.capturedAt),
        })
        if (snapshot.stages.length > 0) {
          await transaction.insert(participationBudgetStages).values(
            snapshot.stages.map((stage, sortOrder) => ({
              snapshotKey: 'current',
              key: stage.key,
              endsAt: new Date(stage.endsAt),
              sortOrder,
            })),
          )
        }
        if (snapshot.projects.length > 0) {
          await transaction.insert(participationBudgetProjects).values(
            snapshot.projects.map((project, sortOrder) => ({
              id: project.id,
              snapshotKey: 'current',
              code: project.code,
              name: project.name,
              createdAt: new Date(project.createdAt),
              categoryName: project.category?.name ?? null,
              categoryColor: project.category?.color ?? null,
              status: project.status,
              authorDisplayName: project.authorDisplayName,
              budget: project.budget,
              externalUrl: project.externalUrl,
              sortOrder,
            })),
          )
        }
      }
      for (const notification of notificationFixture.requests) {
        await transaction
          .insert(notificationRequests)
          .values(notification)
          .onConflictDoUpdate({
            target: notificationRequests.id,
            set: {
              state: notification.state,
              attemptCount: notification.attemptCount,
              availableAt: notification.availableAt,
              leaseToken: notification.leaseToken,
              leaseUntil: notification.leaseUntil,
              providerMessageId: notification.providerMessageId,
              lastErrorCode: notification.lastErrorCode,
              deliveredAt: notification.deliveredAt,
              updatedAt: notification.updatedAt,
            },
          })
      }
      for (const attempt of notificationFixture.attempts) {
        await transaction
          .insert(notificationAttempts)
          .values(attempt)
          .onConflictDoNothing({ target: notificationAttempts.id })
      }
      for (const suppression of notificationFixture.suppressions) {
        await transaction
          .insert(notificationSuppressions)
          .values(suppression)
          // Suppression identity and history are immutable after creation.
          // A repeat seed must preserve an operator's lift instead of trying
          // to reactivate the historical row through its guarded trigger.
          .onConflictDoNothing({ target: notificationSuppressions.id })
      }
      const projectedActors = await transaction
        .insert(tenantActors)
        .values({
          id: fixture.actor.id,
          municipalityId: fixture.id,
          logtoSubject: fixture.actor.subject,
          logtoOrganizationId: fixture.logtoOrganizationId,
          displayName: fixture.actor.displayName,
          email: fixture.actor.email,
          phone: fixture.actor.phone,
          createdAt: seededAt,
          updatedAt: seededAt,
        })
        .onConflictDoUpdate({
          target: [
            tenantActors.municipalityId,
            tenantActors.logtoOrganizationId,
            tenantActors.logtoSubject,
          ],
          set: {
            displayName: fixture.actor.displayName,
            email: fixture.actor.email,
            phone: fixture.actor.phone,
            updatedAt: seededAt,
          },
        })
        .returning({ id: tenantActors.id })
      const projectedActor = projectedActors[0]
      if (!projectedActor || projectedActors.length !== 1) {
        throw new Error(
          `Actor seed did not return exactly one row for ${fixture.key}`,
        )
      }
      const additionalActors = memberProfileFixture.actors.filter(
        ({ id }) => id !== projectedActor.id,
      )
      if (additionalActors.length > 0) {
        for (const actor of additionalActors) {
          await transaction
            .insert(tenantActors)
            .values({
              id: actor.id,
              municipalityId: fixture.id,
              logtoSubject: actor.subject,
              logtoOrganizationId: fixture.logtoOrganizationId,
              displayName: actor.displayName,
              email: actor.email,
              phone: actor.phone,
              createdAt: seededAt,
              updatedAt: seededAt,
            })
            .onConflictDoUpdate({
              target: [
                tenantActors.municipalityId,
                tenantActors.logtoOrganizationId,
                tenantActors.logtoSubject,
              ],
              set: {
                displayName: actor.displayName,
                email: actor.email,
                phone: actor.phone,
                updatedAt: seededAt,
              },
            })
        }
      }
      await transaction.insert(memberProfiles).values(
        memberProfileFixture.profiles.map((profile) => ({
          id: profile.id,
          actorId: profile.actorId,
          birthDate: profile.birthDate,
          registrationAddress: profile.registrationAddress,
          livingAddress: profile.livingAddress,
          socialStatus: profile.socialStatus,
          preferentialCategory: profile.preferentialCategory,
          revision: profile.revision,
          createdAt: new Date(profile.createdAt),
          updatedAt: new Date(profile.updatedAt),
        })),
      )
      await transaction.insert(staffProfiles).values({
        id: staffProfileFixture.id,
        actorId: staffProfileFixture.actorId,
        position: staffProfileFixture.position,
        revision: staffProfileFixture.revision,
        createdAt: new Date(staffProfileFixture.createdAt),
        updatedAt: new Date(staffProfileFixture.updatedAt),
      })
      const investmentProjectsSeedAuditId =
        investmentProjectsFixture.seededAuditEventId
      if (
        investmentProjectsSeedAuditId &&
        (investmentProjectsFixture.projects ?? []).length > 0
      ) {
        await transaction
          .insert(auditEvents)
          .values({
            id: investmentProjectsSeedAuditId,
            municipalityId: fixture.id,
            actorType: 'authenticated',
            actorId: projectedActor.id,
            actorSubject: fixture.actor.subject,
            actorOrganizationId: fixture.logtoOrganizationId,
            actorDisplayName: fixture.actor.displayName,
            systemActor: null,
            requestId: `seed:${fixture.key}:invest-projects`,
            featureKey: 'invest-projects',
            action: 'test-municipality.feature.seeded',
            targetType: 'invest-projects',
            targetId: fixture.id,
            details: {
              fixture: fixture.key,
              fixtureVersion: investmentProjectsFixture.fixtureVersion,
              sourceVariant: investmentProjectsFixture.sourceVariant,
              purpose: 'repeatable-feature-seed',
            },
            occurredAt: seededAt,
            recordedAt: seededAt,
          })
          .onConflictDoNothing({ target: auditEvents.id })
      }
      await transaction
        .insert(auditEvents)
        .values({
          id: fixture.actor.seededAuditEventId,
          municipalityId: fixture.id,
          actorType: 'authenticated',
          actorId: projectedActor.id,
          actorSubject: fixture.actor.subject,
          actorOrganizationId: fixture.logtoOrganizationId,
          actorDisplayName: fixture.actor.displayName,
          systemActor: null,
          requestId: `seed:${fixture.key}`,
          featureKey: 'municipality-profile',
          action: 'test-municipality.seeded',
          targetType: 'municipality',
          targetId: fixture.id,
          details: {
            fixture: fixture.key,
            purpose: 'repeatable-test-seed',
          },
          occurredAt: seededAt,
          recordedAt: seededAt,
        })
        .onConflictDoNothing({ target: auditEvents.id })
      await transaction
        .insert(auditEvents)
        .values({
          id: landingFixture.seededAuditEventId,
          municipalityId: fixture.id,
          actorType: 'authenticated',
          actorId: projectedActor.id,
          actorSubject: fixture.actor.subject,
          actorOrganizationId: fixture.logtoOrganizationId,
          actorDisplayName: fixture.actor.displayName,
          systemActor: null,
          requestId: `seed:${fixture.key}:landing`,
          featureKey: 'landing',
          action: 'test-municipality.feature.seeded',
          targetType: 'landing',
          targetId: fixture.id,
          details: {
            fixture: fixture.key,
            purpose: 'repeatable-feature-seed',
          },
          occurredAt: seededAt,
          recordedAt: seededAt,
        })
        .onConflictDoNothing({ target: auditEvents.id })
      await transaction
        .insert(auditEvents)
        .values({
          id: calendarFixture.seededAuditEventId,
          municipalityId: fixture.id,
          actorType: 'authenticated',
          actorId: projectedActor.id,
          actorSubject: fixture.actor.subject,
          actorOrganizationId: fixture.logtoOrganizationId,
          actorDisplayName: fixture.actor.displayName,
          systemActor: null,
          requestId: `seed:${fixture.key}:calendar`,
          featureKey: 'calendar',
          action: 'test-municipality.feature.seeded',
          targetType: 'calendar',
          targetId: fixture.id,
          details: {
            fixture: fixture.key,
            purpose: 'repeatable-feature-seed',
          },
          occurredAt: seededAt,
          recordedAt: seededAt,
        })
        .onConflictDoNothing({ target: auditEvents.id })
      await transaction
        .insert(auditEvents)
        .values({
          id: enterprisesRegistryFixture.seededAuditEventId,
          municipalityId: fixture.id,
          actorType: 'authenticated',
          actorId: projectedActor.id,
          actorSubject: fixture.actor.subject,
          actorOrganizationId: fixture.logtoOrganizationId,
          actorDisplayName: fixture.actor.displayName,
          systemActor: null,
          requestId: `seed:${fixture.key}:enterprises-registry`,
          featureKey: 'enterprises-registry',
          action: 'test-municipality.feature.seeded',
          targetType: 'enterprises-registry',
          targetId: fixture.id,
          details: {
            fixture: fixture.key,
            purpose: 'repeatable-feature-seed',
          },
          occurredAt: seededAt,
          recordedAt: seededAt,
        })
        .onConflictDoNothing({ target: auditEvents.id })
      await transaction
        .insert(auditEvents)
        .values({
          id: documentsFixture.seededAuditEventId,
          municipalityId: fixture.id,
          actorType: 'authenticated',
          actorId: projectedActor.id,
          actorSubject: fixture.actor.subject,
          actorOrganizationId: fixture.logtoOrganizationId,
          actorDisplayName: fixture.actor.displayName,
          systemActor: null,
          requestId: `seed:${fixture.key}:documents`,
          featureKey: 'documents',
          action: 'test-municipality.feature.seeded',
          targetType: 'documents',
          targetId: fixture.id,
          details: {
            fixture: fixture.key,
            purpose: 'repeatable-feature-seed',
          },
          occurredAt: seededAt,
          recordedAt: seededAt,
        })
        .onConflictDoNothing({ target: auditEvents.id })
      await transaction
        .insert(auditEvents)
        .values({
          id: broadcastsFixture.seededAuditEventId,
          municipalityId: fixture.id,
          actorType: 'authenticated',
          actorId: projectedActor.id,
          actorSubject: fixture.actor.subject,
          actorOrganizationId: fixture.logtoOrganizationId,
          actorDisplayName: fixture.actor.displayName,
          systemActor: null,
          requestId: `seed:${fixture.key}:broadcasts`,
          featureKey: 'broadcasts',
          action: 'test-municipality.feature.seeded',
          targetType: 'broadcasts',
          targetId: fixture.id,
          details: {
            fixture: fixture.key,
            purpose: 'repeatable-feature-seed',
          },
          occurredAt: seededAt,
          recordedAt: seededAt,
        })
        .onConflictDoNothing({ target: auditEvents.id })
      await transaction
        .insert(auditEvents)
        .values({
          id: newsFixture.seededAuditEventId,
          municipalityId: fixture.id,
          actorType: 'authenticated',
          actorId: projectedActor.id,
          actorSubject: fixture.actor.subject,
          actorOrganizationId: fixture.logtoOrganizationId,
          actorDisplayName: fixture.actor.displayName,
          systemActor: null,
          requestId: `seed:${fixture.key}:news`,
          featureKey: 'news',
          action: 'test-municipality.feature.seeded',
          targetType: 'news',
          targetId: fixture.id,
          details: {
            fixture: fixture.key,
            purpose: 'repeatable-feature-seed',
          },
          occurredAt: seededAt,
          recordedAt: seededAt,
        })
        .onConflictDoNothing({ target: auditEvents.id })
    })
  } finally {
    await tenantClient.end()
  }
}

export const seedTestMunicipalityData = async (
  config: LocalDatabaseConfig,
): Promise<void> => {
  assertTestMunicipalitySeedTarget(config)
  const targets = getTestMunicipalityTargets(config)
  const platformClient = await connectPlatform(
    config,
    'dosvit-test-data-seeder',
  )
  const platform = drizzle({
    client: platformClient,
    casing: 'snake_case',
  })

  try {
    for (const target of targets) {
      const { fixture } = target
      try {
        await seedTenantDatabase(config, target)
        const readyRows = await platform
          .update(tenantDatabases)
          .set({ status: 'ready', updatedAt: fixture.seededAt })
          .where(eq(tenantDatabases.municipalityId, fixture.id))
          .returning({ municipalityId: tenantDatabases.municipalityId })
        if (readyRows.length !== 1) {
          throw new Error(
            `Test municipality route disappeared while seeding ${fixture.key}`,
          )
        }
      } catch (error) {
        await platform
          .update(tenantDatabases)
          .set({ status: 'failed', updatedAt: fixture.seededAt })
          .where(eq(tenantDatabases.municipalityId, fixture.id))
        throw error
      }
    }
  } finally {
    await platformClient.end()
  }
}

export const seedTestMunicipality = async (
  config: LocalDatabaseConfig,
): Promise<void> => {
  await seedTestMunicipalityRegistry(config)
  await seedTestMunicipalityData(config)
}

if (import.meta.main) {
  const config = loadLocalDatabaseConfig()
  await seedTestMunicipality(config)
  console.info(
    `Seeded ${testMunicipalities.length} fictional municipality databases`,
  )
}
