import { isDeepStrictEqual } from 'node:util'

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
import { createStaticPagesTestFixture } from '@dosvit/static-pages/server/test-fixture'
import { createSurveyTestFixture } from '@dosvit/survey/server/test-fixture'
import { and, count, eq, inArray } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'
import {
  buildDatabaseUrl,
  type LocalDatabaseConfig,
  type LoginOwnerDatabaseIdentity,
  loadLocalDatabaseConfig,
} from './local-database-config'
import { createMemberProfileTestFixture } from './member-profile-test-fixture'
import { migratePlatformDatabase } from './migrate-local-databases'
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
  tenantMigrationLedger,
  territorialDistricts,
  territorialUnits,
} from './platform/schema'
import { provisionLocalDatabases } from './provision-local-databases'
import { resetLocalTestTenantDatabases } from './reset-local-test-fleet'
import { createMunicipalityDatabaseRuntime } from './runtime'
import {
  seedTestMunicipality,
  seedTestMunicipalityRegistry,
} from './seed-test-municipality'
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
import {
  inspectLocalTenantMigrationFleet,
  runLocalTenantMigrationFleet,
  type TenantFleetInspection,
} from './tenant-fleet-migrator'
import { loadTenantMigrationPlan } from './tenant-migration-plan'
import {
  type TestMunicipalitySeed,
  testMunicipality,
} from './test-municipality'
import { testMunicipalities } from './test-municipality-fleet'
import { assertAppealsSeed } from './verify-appeals-seed'
import { assertBudgetSimulatorSeed } from './verify-budget-simulator-seed'
import { assertEDataSpendingSeed } from './verify-e-data-spending-seed'
import { assertGenderEqualitySeed } from './verify-gender-equality-seed'
import { assertJobsSeed } from './verify-jobs-seed'
import { assertMemberProfileSeed } from './verify-member-profile-seed'
import { assertMunicipalityProfileSeed } from './verify-municipality-profile-seed'
import { assertNotificationSeed } from './verify-notification-seed'
import { assertOpenBudgetSeed } from './verify-open-budget-seed'
import { assertParticipationBudgetSeed } from './verify-participation-budget-seed'
import { assertPetitionsSeed } from './verify-petitions-seed'
import { assertProzorroTendersSeed } from './verify-prozorro-tenders-seed'
import { assertPublicDiscussionsSeed } from './verify-public-discussions-seed'
import { assertStaffProfileSeed } from './verify-staff-profile-seed'
import { assertSurveySeed } from './verify-survey-seed'
import { verifyTestActorAudit } from './verify-test-actor-audit'

const getPostgresErrorCode = (error: unknown): string | undefined => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined
  }
  return String(error.code)
}

const assertAppealsRequiresInitialStatus = async (
  client: Client,
): Promise<void> => {
  await client.query('begin')
  try {
    await client.query(
      'update appeal_statuses set is_initial = false where is_initial',
    )
    await client.query('commit')
  } catch (error) {
    await client.query('rollback')
    if (getPostgresErrorCode(error) === '23514') {
      return
    }
    throw error
  }
  await client.query(
    "update appeal_statuses set is_initial = (code = 'submitted')",
  )
  throw new Error(
    'Appeals accepted a workflow without an active initial status',
  )
}

const assertCannotConnect = async (
  config: LocalDatabaseConfig,
  identity: LoginOwnerDatabaseIdentity,
  forbiddenDatabase: string,
): Promise<void> => {
  const client = new Client({
    connectionString: buildDatabaseUrl(config, {
      ...identity,
      database: forbiddenDatabase,
    }),
    application_name: 'dosvit-database-isolation-verifier',
    connectionTimeoutMillis: 5_000,
  })
  let connected = false

  try {
    await client.connect()
    connected = true
  } catch (error) {
    if (getPostgresErrorCode(error) === '42501') {
      return
    }
    throw error
  } finally {
    if (connected) {
      await client.end()
    }
  }

  throw new Error(
    `Database isolation failed: role ${identity.user} connected to ${forbiddenDatabase}`,
  )
}

const assertRoleIsolation = async (
  config: LocalDatabaseConfig,
): Promise<void> => {
  type RolePosture = {
    readonly rolname: string
    readonly rolcanlogin: boolean
    readonly rolinherit: boolean
    readonly rolsuper: boolean
    readonly rolcreatedb: boolean
    readonly rolcreaterole: boolean
    readonly rolreplication: boolean
    readonly rolbypassrls: boolean
    readonly rolconnlimit: number
    readonly memberOf: string[]
    readonly hasMembers: string[]
  }

  const client = new Client({
    connectionString: buildDatabaseUrl(config, config.admin),
    application_name: 'dosvit-role-isolation-verifier',
    connectionTimeoutMillis: 5_000,
  })
  await client.connect()

  try {
    const expectedRoles = [
      { name: config.logto.user, canLogin: true },
      { name: config.platform.owner, canLogin: false },
      { name: config.platform.user, canLogin: true },
      ...config.testTenants.flatMap((target) => [
        { name: target.owner, canLogin: false },
        { name: target.user, canLogin: true },
      ]),
    ]
    const result = await client.query<RolePosture>({
      text: `
        select
          role.rolname,
          role.rolcanlogin,
          role.rolinherit,
          role.rolsuper,
          role.rolcreatedb,
          role.rolcreaterole,
          role.rolreplication,
          role.rolbypassrls,
          role.rolconnlimit,
          coalesce(
            (
              select jsonb_agg(
                granted_role.rolname
                order by granted_role.rolname
              )
              from pg_auth_members membership
              join pg_roles granted_role
                on granted_role.oid = membership.roleid
              where membership.member = role.oid
            ),
            '[]'::jsonb
          ) as "memberOf",
          coalesce(
            (
              select jsonb_agg(
                member_role.rolname
                order by member_role.rolname
              )
              from pg_auth_members membership
              join pg_roles member_role
                on member_role.oid = membership.member
              where membership.roleid = role.oid
            ),
            '[]'::jsonb
          ) as "hasMembers"
        from pg_roles role
        where role.rolname = any($1::text[])
      `,
      values: [expectedRoles.map((role) => role.name)],
    })

    for (const expected of expectedRoles) {
      const role = result.rows.find(
        (candidate) => candidate.rolname === expected.name,
      )
      const logtoRolePrefix = `logto_tenant_${config.logto.database}`
      const hasSafeMemberships =
        expected.name === config.logto.user
          ? role?.hasMembers.length === 0 &&
            role.memberOf.includes(logtoRolePrefix) &&
            role.memberOf.every((membership) =>
              membership.startsWith(logtoRolePrefix),
            )
          : role?.hasMembers.length === 0 && role.memberOf.length === 0
      if (
        !role ||
        role.rolcanlogin !== expected.canLogin ||
        role.rolinherit ||
        role.rolsuper ||
        role.rolcreatedb ||
        role.rolcreaterole ||
        role.rolreplication ||
        role.rolbypassrls ||
        !hasSafeMemberships ||
        (expected.canLogin && role.rolconnlimit !== 20)
      ) {
        throw new Error(
          `Role isolation posture does not match for ${expected.name}: ${JSON.stringify({ expected, role, hasSafeMemberships })}`,
        )
      }
    }
  } finally {
    await client.end()
  }
}

const assertCannotCreateInPublic = async (
  config: LocalDatabaseConfig,
  identity: LoginOwnerDatabaseIdentity,
): Promise<void> => {
  const client = new Client({
    connectionString: buildDatabaseUrl(config, identity),
    application_name: 'dosvit-runtime-ddl-verifier',
    connectionTimeoutMillis: 5_000,
  })
  await client.connect()
  await client.query('begin')

  try {
    try {
      await client.query(
        'create table public.__dosvit_privilege_probe (id integer)',
      )
    } catch (error) {
      if (getPostgresErrorCode(error) === '42501') {
        return
      }
      throw error
    }
    throw new Error(
      `Least-privilege check failed: runtime role ${identity.user} can create tables`,
    )
  } finally {
    await client.query('rollback')
    await client.end()
  }
}

const assertLogtoDatabasePosture = async (
  config: LocalDatabaseConfig,
): Promise<void> => {
  const admin = new Client({
    connectionString: buildDatabaseUrl(config, config.admin),
    application_name: 'dosvit-logto-database-posture-verifier',
    connectionTimeoutMillis: 5_000,
  })
  await admin.connect()

  try {
    const databaseResult = await admin.query<{
      readonly owner: string
      readonly publicHasAccess: boolean
    }>({
      text: `
        select
          pg_get_userbyid(database.datdba) as owner,
          exists(
            select 1
            from aclexplode(
              coalesce(
                database.datacl,
                acldefault('d', database.datdba)
              )
            ) access
            where access.grantee = 0
          ) as "publicHasAccess"
        from pg_database database
        where database.datname = $1
      `,
      values: [config.logto.database],
    })
    if (
      databaseResult.rows[0]?.owner !== config.logto.user ||
      databaseResult.rows[0].publicHasAccess
    ) {
      throw new Error('Logto database owner or PUBLIC posture is unsafe')
    }
  } finally {
    await admin.end()
  }

  const logto = new Client({
    connectionString: buildDatabaseUrl(config, config.logto),
    application_name: 'dosvit-logto-migration-capability-verifier',
    connectionTimeoutMillis: 5_000,
  })
  await logto.connect()
  await logto.query('begin')

  try {
    const schemaResult = await logto.query<{
      readonly owner: string
      readonly publicHasAccess: boolean
    }>(`
      select
        pg_get_userbyid(namespace.nspowner) as owner,
        exists(
          select 1
          from aclexplode(
            coalesce(
              namespace.nspacl,
              acldefault('n', namespace.nspowner)
            )
          ) access
          where access.grantee = 0
        ) as "publicHasAccess"
      from pg_namespace namespace
      where namespace.nspname = 'public'
    `)
    if (
      schemaResult.rows[0]?.owner !== config.logto.user ||
      schemaResult.rows[0].publicHasAccess
    ) {
      throw new Error('Logto public schema owner or PUBLIC posture is unsafe')
    }

    await logto.query('create schema __dosvit_logto_migration_capability_probe')
    await logto.query(`
      create table public.__dosvit_logto_migration_capability_probe (
        id integer primary key
      )
    `)
  } finally {
    await logto.query('rollback')
    await logto.end()
  }
}

const assertFleetStates = (
  inspections: readonly TenantFleetInspection[],
  expected: ReadonlyMap<string, string>,
): void => {
  if (inspections.length !== expected.size) {
    throw new Error(
      `Expected ${expected.size} fleet states, received ${inspections.length}`,
    )
  }

  for (const inspection of inspections) {
    const expectedState = expected.get(inspection.municipalityId)
    if (inspection.state.kind !== expectedState) {
      throw new Error(
        `Expected ${inspection.municipalityKey} to be ${expectedState}, received ${inspection.state.kind}`,
      )
    }
  }
}

const insertStaleTestRows = async (
  config: LocalDatabaseConfig,
): Promise<void> => {
  const client = new Client({
    connectionString: buildDatabaseUrl(config, config.testTenant),
    application_name: 'dosvit-stale-seed-verifier',
    connectionTimeoutMillis: 5_000,
  })
  await client.connect()

  try {
    const tenant = drizzle({ client, casing: 'snake_case' })
    const staleId = '00000000-0000-4000-8000-000000000099'
    await tenant.insert(municipalityProfiles).values({
      municipalityId: staleId,
      name: 'Застаріла вигадана громада',
      shortName: 'Застаріла',
      description: 'Цей рядок має бути видалений повторним seed.',
      email: 'stale@example.test',
      phone: '+380 00 000 00 00',
      addressLine: 'неіснуюча адреса',
      latitude: '0.0000000',
      longitude: '0.0000000',
      contactsTitle: 'Застарілої громади',
      contactsEnabled: false,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
    await tenant.insert(tenantIdentity).values({
      municipalityId: staleId,
      databaseName: config.testTenant.database,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
    const staleGroupId = '10000000-0000-4000-8000-000000000099'
    await tenant.insert(staticPageGroups).values({
      id: staleGroupId,
      slug: 'zastarila-hrupa',
      title: 'Застаріла тестова група',
      menuIcon: null,
      isActive: true,
      sort: 999,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
    await tenant.insert(staticPages).values({
      id: '10000000-0000-4000-8000-000000000098',
      groupId: staleGroupId,
      slug: 'zastarila-storinka',
      title: 'Застаріла тестова сторінка',
      body: { type: 'doc', content: [{ type: 'paragraph' }] },
      bodyHtml: '<p></p>',
      state: 'draft',
      publishedAt: null,
      inMenu: false,
      menuIcon: null,
      sort: 999,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
    await tenant.insert(communityStructureUnits).values({
      id: '21000000-0000-4000-8000-000000000099',
      slug: 'zastarilyi-testovyi-pidrozdil',
      kind: 'department',
      status: 'active',
      displayInStructure: true,
      sortOrder: 999,
      parentId: null,
      managerId: null,
      title: 'Застарілий тестовий підрозділ',
      description: 'Цей рядок має бути видалений повторним seed.',
      staffLabel: null,
      edrpou: null,
      familyName: null,
      givenName: null,
      patronymic: null,
      position: null,
      officeStatus: null,
      departedOn: null,
      displayAfterDeparture: false,
      education: null,
      birthDate: null,
      showBirthDate: false,
      activities: [],
      authorities: [],
      phones: [],
      emails: [],
      websites: [],
      address: null,
      addressData: null,
      schedule: [],
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
    const staleSectorId = '30000000-0000-4000-8000-000000000090'
    const staleOwnershipTypeId = '30000000-0000-4000-8000-000000000091'
    await tenant.insert(enterpriseSectors).values({
      id: staleSectorId,
      title: 'Застаріла тестова галузь',
      color: '#000000',
      isActive: true,
      sortOrder: 999,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
    await tenant.insert(enterpriseOwnershipTypes).values({
      id: staleOwnershipTypeId,
      title: 'Застаріла тестова власність',
      isActive: true,
      sortOrder: 999,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
    await tenant.insert(enterprises).values({
      id: '30000000-0000-4000-8000-000000000092',
      slug: 'zastarile-testove-pidpryiemstvo',
      status: 'inactive',
      sectorId: staleSectorId,
      ownershipTypeId: staleOwnershipTypeId,
      propertyType: 'private',
      edrpou: null,
      employeeCount: null,
      title: 'Застаріле тестове підприємство',
      managerName: null,
      description: 'Цей рядок має бути видалений повторним seed.',
      phones: [],
      emails: [],
      website: null,
      territorialUnitId: '30000000-0000-4000-8000-000000000093',
      addressLocality: 'Неіснуючий населений пункт',
      addressStreet: 'вул. Застаріла',
      addressBuilding: '99',
      addressPostcode: null,
      latitude: 0,
      longitude: 0,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
      publishedAt: null,
      archivedAt: null,
    })
    const staleNewsCategoryId = '51000000-0000-4000-8000-000000000090'
    const staleNewsTagId = '51000000-0000-4000-8000-000000000091'
    const staleNewsArticleId = '51000000-0000-4000-8000-000000000092'
    await tenant.insert(newsCategories).values({
      id: staleNewsCategoryId,
      slug: 'zastarila-testova-katehoriia',
      label: 'Застаріла тестова категорія',
      description: 'Цей рядок має бути видалений повторним seed.',
      color: '#000000',
      isActive: true,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
    await tenant.insert(newsTags).values({
      id: staleNewsTagId,
      slug: 'zastarilyi-testovyi-teh',
      label: 'Застарілий тестовий тег',
      color: null,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
    await tenant.insert(newsArticles).values({
      id: staleNewsArticleId,
      slug: 'zastarila-testova-novyna',
      title: 'Застаріла тестова новина',
      teaser: 'Цей рядок має бути видалений повторним seed.',
      categoryId: staleNewsCategoryId,
      body: { type: 'doc', content: [{ type: 'paragraph' }] },
      bodyHtml: '<p></p>',
      state: 'draft',
      publishedAt: null,
      isPinned: false,
      isHighlighted: false,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
    await tenant.insert(newsArticleTags).values({
      articleId: staleNewsArticleId,
      tagId: staleNewsTagId,
    })
    await tenant.insert(publicDiscussionCategories).values({
      id: '81000000-0000-4000-8000-000000009999',
      name: 'Застаріла тестова категорія обговорень',
      color: '#000000',
      isActive: true,
      revision: 0,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
    await tenant.insert(surveyCategories).values({
      id: '84000000-0000-4000-8000-000000009999',
      slug: 'zastarile-testove-opytuvannia',
      name: 'Застаріла тестова категорія опитувань',
      color: '#000000',
      isActive: true,
      revision: 0,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
      archivedAt: null,
    })
    await tenant.insert(appealTopics).values({
      id: '91000000-0000-4000-8000-000000009999',
      code: 'stale-fictional-topic',
      label: 'Застаріла тестова тема звернень',
      color: '#000000',
      isActive: true,
      position: 999,
      revision: 0,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
    await tenant.insert(petitionCategories).values({
      id: '85000000-0000-4000-8000-000000009999',
      code: 'stale-fictional-petition',
      label: 'Застаріла тестова категорія петицій',
      color: '#000000',
      isActive: true,
      position: 999,
      revision: 0,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
    await tenant.insert(jobCategories).values({
      id: '94000000-0000-4000-8000-000000009999',
      name: 'Застаріла тестова категорія вакансій',
      color: '#000000',
      isActive: true,
      revision: 0,
      createdAt: testMunicipality.seededAt,
      updatedAt: testMunicipality.seededAt,
    })
  } finally {
    await client.end()
  }
}

const verifySeededFleet = async (
  config: LocalDatabaseConfig,
  migrationCount: number,
): Promise<void> => {
  const platformClient = new Client({
    connectionString: buildDatabaseUrl(config, config.platform),
    application_name: 'dosvit-seeded-fleet-verifier',
    connectionTimeoutMillis: 5_000,
  })
  await platformClient.connect()

  try {
    const platform = drizzle({
      client: platformClient,
      casing: 'snake_case',
    })
    const fixtureIds = testMunicipalities.map((fixture) => fixture.id)
    const [municipalityCount] = await platform
      .select({ value: count() })
      .from(municipalities)
      .where(inArray(municipalities.id, fixtureIds))
    const [domainCount] = await platform
      .select({ value: count() })
      .from(municipalityDomains)
      .where(inArray(municipalityDomains.municipalityId, fixtureIds))
    const [databaseCount] = await platform
      .select({ value: count() })
      .from(tenantDatabases)
      .where(inArray(tenantDatabases.municipalityId, fixtureIds))
    const [featureCount] = await platform
      .select({ value: count() })
      .from(municipalityFeatures)
      .where(inArray(municipalityFeatures.municipalityId, fixtureIds))
    const featureRows = await platform
      .select()
      .from(municipalityFeatures)
      .where(inArray(municipalityFeatures.municipalityId, fixtureIds))
    const [ledgerCount] = await platform
      .select({ value: count() })
      .from(tenantMigrationLedger)
      .where(
        and(
          inArray(tenantMigrationLedger.municipalityId, fixtureIds),
          eq(tenantMigrationLedger.status, 'applied'),
        ),
      )
    const sharedGeography = testMunicipalities[0]?.territorialUnit
    if (!sharedGeography) {
      throw new Error('The fictional municipality geography fixture is empty')
    }
    const regionRows = await platform
      .select()
      .from(regions)
      .where(eq(regions.id, sharedGeography.regionId))
    const settlementTypeRows = await platform
      .select()
      .from(settlementTypes)
      .where(eq(settlementTypes.id, sharedGeography.settlementTypeId))
    const districtRows = await platform
      .select()
      .from(territorialDistricts)
      .where(eq(territorialDistricts.id, sharedGeography.districtId))
    const territorialUnitRows = await platform
      .select()
      .from(territorialUnits)
      .where(
        inArray(
          territorialUnits.id,
          testMunicipalities.map((fixture) => fixture.territorialUnit.id),
        ),
      )
    const municipalityGeographyRows = await platform
      .select()
      .from(municipalityGeography)
      .where(inArray(municipalityGeography.municipalityId, fixtureIds))
    const municipalityBrandingRows = await platform
      .select()
      .from(municipalityBranding)
      .where(inArray(municipalityBranding.municipalityId, fixtureIds))
    const municipalityLegacyRouteRows = await platform
      .select()
      .from(municipalityLegacyRoutes)
      .where(inArray(municipalityLegacyRoutes.municipalityId, fixtureIds))

    const actual = {
      municipalities: municipalityCount?.value,
      domains: domainCount?.value,
      databases: databaseCount?.value,
      features: featureCount?.value,
      ledger: ledgerCount?.value,
    }
    const expected = {
      municipalities: 3,
      domains: 3,
      databases: 3,
      features: testMunicipalities.reduce(
        (total, fixture) =>
          total +
          fixture.enabledFeatures.length +
          fixture.disabledFeatures.length,
        0,
      ),
      ledger: migrationCount * 3,
    }
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error(
        `Fleet registry counts differ: ${JSON.stringify({ actual, expected })}`,
      )
    }
    for (const fixture of testMunicipalities) {
      const branding = municipalityBrandingRows.find(
        (row) => row.municipalityId === fixture.id,
      )
      if (
        !branding ||
        branding.metaTitle !== fixture.branding.metaTitle ||
        branding.metaDescription !== fixture.branding.metaDescription ||
        branding.logoObjectId !== fixture.branding.logoObjectId ||
        branding.shareImageObjectId !== fixture.branding.shareImageObjectId ||
        branding.legacyLogoSourcePath !== null ||
        branding.legacyShareImageSourcePath !== null ||
        branding.createdAt.toISOString() !== fixture.seededAt.toISOString() ||
        branding.updatedAt.toISOString() !== fixture.seededAt.toISOString()
      ) {
        throw new Error(
          `Municipality branding differs for ${fixture.key}: ${JSON.stringify({ branding })}`,
        )
      }
      const actualLegacyRoutes = municipalityLegacyRouteRows.filter(
        (route) => route.municipalityId === fixture.id,
      )
      if (
        actualLegacyRoutes.length !== fixture.legacyRoutes.length ||
        fixture.legacyRoutes.some(
          (expectedRoute) =>
            !actualLegacyRoutes.some(
              (route) =>
                route.id === expectedRoute.id &&
                route.fromPath === expectedRoute.fromPath &&
                route.featureKey === expectedRoute.featureKey &&
                route.toPath === expectedRoute.toPath &&
                route.createdAt.toISOString() ===
                  fixture.seededAt.toISOString() &&
                route.updatedAt.toISOString() ===
                  fixture.seededAt.toISOString(),
            ),
        )
      ) {
        throw new Error(
          `Legacy routes differ for ${fixture.key}: ${JSON.stringify({ actualLegacyRoutes, expectedLegacyRoutes: fixture.legacyRoutes })}`,
        )
      }
      const expectedFeatures = [
        ...fixture.enabledFeatures.map(
          (feature: TestMunicipalitySeed['enabledFeatures'][number]) => ({
            key: feature.key,
            navigationEnabled: feature.navigationEnabled,
            navigationOrder: feature.navigationOrder,
            adminNavigationEnabled:
              feature.adminNavigationEnabled ?? feature.navigationEnabled,
            extendedNavigationEnabled:
              feature.extendedNavigationEnabled ?? false,
            extendedNavigationOrder: feature.extendedNavigationOrder ?? null,
            enabled: true,
          }),
        ),
        ...fixture.disabledFeatures.map(
          (feature: TestMunicipalitySeed['disabledFeatures'][number]) => ({
            key: feature.key,
            navigationEnabled: feature.navigationEnabled,
            navigationOrder: feature.navigationOrder,
            adminNavigationEnabled: feature.adminNavigationEnabled ?? false,
            extendedNavigationEnabled:
              feature.extendedNavigationEnabled ?? false,
            extendedNavigationOrder: feature.extendedNavigationOrder ?? null,
            enabled: false,
          }),
        ),
      ]
      const actualFeatures = featureRows.filter(
        (row) => row.municipalityId === fixture.id,
      )
      if (
        actualFeatures.length !== expectedFeatures.length ||
        expectedFeatures.some(
          (expectedFeature) =>
            !actualFeatures.some(
              (row) =>
                row.featureKey === expectedFeature.key &&
                row.enabled === expectedFeature.enabled &&
                row.navigationEnabled === expectedFeature.navigationEnabled &&
                row.navigationOrder === expectedFeature.navigationOrder &&
                row.adminNavigationEnabled ===
                  expectedFeature.adminNavigationEnabled &&
                row.extendedNavigationEnabled ===
                  expectedFeature.extendedNavigationEnabled &&
                row.extendedNavigationOrder ===
                  expectedFeature.extendedNavigationOrder,
            ),
        )
      ) {
        throw new Error(
          `Feature registry differs for ${fixture.key}: ${JSON.stringify({ actualFeatures, expectedFeatures })}`,
        )
      }
    }

    const readyResult = await platformClient.query<{ readonly count: number }>({
      text: `
        select count(*)::integer as count
        from tenant_databases
        where municipality_id = any($1::uuid[])
          and status = 'ready'
      `,
      values: [fixtureIds],
    })
    if (readyResult.rows[0]?.count !== 3) {
      throw new Error('Not every fictional municipality route is ready')
    }

    const fixtureByTerritorialUnitId = new Map<
      string,
      (typeof testMunicipalities)[number]
    >(
      testMunicipalities.map((fixture) => [
        fixture.territorialUnit.id,
        fixture,
      ]),
    )
    const fixtureByMunicipalityId = new Map<
      string,
      (typeof testMunicipalities)[number]
    >(testMunicipalities.map((fixture) => [fixture.id, fixture]))
    if (
      regionRows.length !== 1 ||
      regionRows[0]?.name !== 'Неіснуюча область тестового флоту' ||
      settlementTypeRows.length !== 1 ||
      settlementTypeRows[0]?.name !== 'вигадане тестове місто' ||
      districtRows.length !== 1 ||
      districtRows[0]?.regionId !== sharedGeography.regionId ||
      districtRows[0]?.name !== 'Неіснуючий тестовий район' ||
      territorialUnitRows.length !== testMunicipalities.length ||
      territorialUnitRows.some((row) => {
        const fixture = fixtureByTerritorialUnitId.get(row.id)
        const economicProfileTerritorialUnit = fixture
          ? createEconomicProfileTestFixture(
              fixture.id,
              fixture.name,
              {
                id: fixture.territorialUnit.id,
                name: fixture.territorialUnit.name,
              },
              fixture.seededAt,
            ).coreProjection.territorialUnits[0]
          : undefined
        return (
          !fixture ||
          !economicProfileTerritorialUnit ||
          row.municipalityId !== fixture.id ||
          row.districtId !== fixture.territorialUnit.districtId ||
          row.settlementTypeId !== fixture.territorialUnit.settlementTypeId ||
          row.name !== fixture.territorialUnit.name ||
          row.legacySlug !== fixture.territorialUnit.legacySlug ||
          row.areaSquareKilometers !==
            Number(economicProfileTerritorialUnit.areaSquareKilometres) ||
          row.population !== economicProfileTerritorialUnit.population
        )
      }) ||
      municipalityGeographyRows.length !== testMunicipalities.length ||
      municipalityGeographyRows.some((row) => {
        const fixture = fixtureByMunicipalityId.get(row.municipalityId)
        return (
          !fixture ||
          row.regionId !== fixture.territorialUnit.regionId ||
          row.administrativeCenterId !== fixture.territorialUnit.id
        )
      })
    ) {
      throw new Error(
        'Fictional municipality geography differs from the canonical seed',
      )
    }
  } finally {
    await platformClient.end()
  }

  for (const [index, fixture] of testMunicipalities.entries()) {
    const identity = config.testTenants[index]
    if (!identity) {
      throw new Error(`Missing database identity for ${fixture.key}`)
    }
    const client = new Client({
      connectionString: buildDatabaseUrl(config, identity),
      application_name: 'dosvit-seeded-fleet-verifier',
      connectionTimeoutMillis: 5_000,
    })
    await client.connect()

    try {
      const tenant = drizzle({ client, casing: 'snake_case' })
      const profiles = await tenant.select().from(municipalityProfiles)
      const municipalityHotlineRows = await tenant
        .select()
        .from(municipalityHotlineContacts)
      const municipalityOfficeHourRows = await tenant
        .select()
        .from(municipalityOfficeHours)
      const municipalityFeedbackRows = await tenant
        .select()
        .from(municipalityFeedback)
      const municipalityFeedbackAttachmentRows = await tenant
        .select()
        .from(municipalityFeedbackAttachments)
      const municipalityProfileObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'municipality-profile'))
      const identities = await tenant.select().from(tenantIdentity)
      const actors = await tenant.select().from(tenantActors)
      const memberProfileRows = await tenant.select().from(memberProfiles)
      const staffProfileRows = await tenant.select().from(staffProfiles)
      const seededAuditEvents = await tenant.select().from(auditEvents)
      const groups = await tenant.select().from(staticPageGroups)
      const pages = await tenant.select().from(staticPages)
      const staticPageRedirectRows = await tenant
        .select()
        .from(staticPageSlugRedirects)
      const staticPageGalleryRows = await tenant
        .select()
        .from(staticPageGalleryItems)
      const staticPageDocumentRows = await tenant
        .select()
        .from(staticPageDocuments)
      const staticPageObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'static-pages'))
      const communityUnits = await tenant.select().from(communityStructureUnits)
      const communityTerms = await tenant
        .select()
        .from(communityStructureElectedTerms)
      const communityParties = await tenant
        .select()
        .from(communityStructureParties)
      const communityCommissions = await tenant
        .select()
        .from(communityStructureCommissions)
      const communityFiles = await tenant
        .select()
        .from(communityStructureUnitFiles)
      const communityReports = await tenant
        .select()
        .from(communityStructureUnitReports)
      const communityDocuments = await tenant
        .select()
        .from(communityStructureUnitDocuments)
      const communityObjects = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'community-structure'))
      const broadcastVideoRows = await tenant.select().from(broadcastVideos)
      const broadcastObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'broadcasts'))
      const broadcastAboutRows = await tenant
        .select()
        .from(broadcastAboutSections)
      const calendarTypeRows = await tenant.select().from(calendarEventTypes)
      const calendarTagRows = await tenant.select().from(calendarEventTags)
      const calendarEventRows = await tenant.select().from(calendarEvents)
      const calendarEventTagRows = await tenant
        .select()
        .from(calendarEventTagLinks)
      const calendarInlineImageRows = await tenant
        .select()
        .from(calendarEventInlineImages)
      const calendarGalleryRows = await tenant
        .select()
        .from(calendarEventGalleryItems)
      const calendarAttachmentRows = await tenant
        .select()
        .from(calendarEventAttachments)
      const calendarObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'calendar'))
      const landingSettingsRows = await tenant.select().from(landingSettings)
      const landingGalleryRows = await tenant.select().from(landingGalleryItems)
      const landingInformerRows = await tenant.select().from(landingInformers)
      const landingShortcutRows = await tenant.select().from(landingShortcuts)
      const landingSectionRows = await tenant.select().from(landingSections)
      const landingPartnerRows = await tenant.select().from(landingPartners)
      const landingUsefulLinkRows = await tenant
        .select()
        .from(landingUsefulLinks)
      const landingObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'landing'))
      const documentTypeRows = await tenant.select().from(documentTypes)
      const documentBusinessStatusRows = await tenant
        .select()
        .from(documentBusinessStatuses)
      const documentCategoryRows = await tenant
        .select()
        .from(documentCategories)
      const documentTagRows = await tenant.select().from(documentTags)
      const documentKeywordRows = await tenant.select().from(documentKeywords)
      const documentConvocationRows = await tenant
        .select()
        .from(documentConvocations)
      const documentSessionRows = await tenant.select().from(documentSessions)
      const documentRows = await tenant.select().from(documents)
      const documentTagLinkRows = await tenant.select().from(documentTagLinks)
      const documentKeywordLinkRows = await tenant
        .select()
        .from(documentKeywordLinks)
      const documentRelationRows = await tenant.select().from(documentRelations)
      const documentAttachmentRows = await tenant
        .select()
        .from(documentAttachments)
      const documentArchiveRows = await tenant.select().from(documentArchives)
      const documentArchiveDirectoryRows = await tenant
        .select()
        .from(documentArchiveDirectories)
      const documentArchiveFileRows = await tenant
        .select()
        .from(documentArchiveFiles)
      const documentObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'documents'))
      const economicProfileSectionRows = await tenant
        .select()
        .from(economicProfileSections)
      const economicProfileAssetRows = await tenant
        .select()
        .from(economicProfileAssets)
      const economicProfileObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'economic-profile'))
      const enterpriseSectorRows = await tenant.select().from(enterpriseSectors)
      const enterpriseOwnershipTypeRows = await tenant
        .select()
        .from(enterpriseOwnershipTypes)
      const enterpriseRows = await tenant.select().from(enterprises)
      const enterpriseScheduleRows = await tenant
        .select()
        .from(enterpriseScheduleEntries)
      const enterpriseOfferingRows = await tenant
        .select()
        .from(enterpriseOfferings)
      const enterpriseAssetRows = await tenant.select().from(enterpriseAssets)
      const enterpriseDocumentRows = await tenant
        .select()
        .from(enterpriseDocumentLinks)
      const enterpriseObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'enterprises-registry'))
      const linksRows = await tenant.select().from(linksExternalLinks)
      const newsCategoryRows = await tenant.select().from(newsCategories)
      const newsTagRows = await tenant.select().from(newsTags)
      const newsArticleRows = await tenant.select().from(newsArticles)
      const newsArticleTagRows = await tenant.select().from(newsArticleTags)
      const newsArticleGalleryRows = await tenant
        .select()
        .from(newsArticleGalleryItems)
      const newsArticleInlineImageRows = await tenant
        .select()
        .from(newsArticleInlineImages)
      const newsArticleDocumentRows = await tenant
        .select()
        .from(newsArticleDocuments)
      const newsObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'news'))
      const investmentProjectCategoryRows = await tenant
        .select()
        .from(investmentProjectCategories)
      const investmentProjectFundingRows = await tenant
        .select()
        .from(investmentProjectFundingSources)
      const investmentProjectTagRows = await tenant
        .select()
        .from(investmentProjectTags)
      const investmentProjectRows = await tenant
        .select()
        .from(investmentProjects)
      const investmentProjectAddressRows = await tenant
        .select()
        .from(investmentProjectAddresses)
      const investmentProjectTagLinkRows = await tenant
        .select()
        .from(investmentProjectProjectTags)
      const investmentProjectGalleryRows = await tenant
        .select()
        .from(investmentProjectGalleryItems)
      const investmentProjectDocumentRows = await tenant
        .select()
        .from(investmentProjectDocuments)
      const investmentProjectObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'invest-projects'))
      const publicDiscussionsSettingsRows = await tenant
        .select()
        .from(publicDiscussionsSettings)
      const publicDiscussionCategoryRows = await tenant
        .select()
        .from(publicDiscussionCategories)
      const publicDiscussionTypeRows = await tenant
        .select()
        .from(publicDiscussionTypes)
      const publicDiscussionTagRows = await tenant
        .select()
        .from(publicDiscussionTags)
      const publicDiscussionActRows = await tenant
        .select()
        .from(publicDiscussionActs)
      const publicDiscussionActLifecycleIntentRows = await tenant
        .select()
        .from(publicDiscussionActLifecycleIntents)
      const publicDiscussionActTagRows = await tenant
        .select()
        .from(publicDiscussionActTags)
      const publicDiscussionActDocumentRows = await tenant
        .select()
        .from(publicDiscussionActDocuments)
      const publicDiscussionSectionRows = await tenant
        .select()
        .from(publicDiscussionSections)
      const publicDiscussionConsultationRows = await tenant
        .select()
        .from(publicDiscussionConsultations)
      const publicDiscussionConsultationLifecycleIntentRows = await tenant
        .select()
        .from(publicDiscussionConsultationLifecycleIntents)
      const publicDiscussionConsultationActRows = await tenant
        .select()
        .from(publicDiscussionConsultationActs)
      const publicDiscussionCommentRows = await tenant
        .select()
        .from(publicDiscussionComments)
      const publicDiscussionActReactionRows = await tenant
        .select()
        .from(publicDiscussionActReactions)
      const publicDiscussionSectionReactionRows = await tenant
        .select()
        .from(publicDiscussionSectionReactions)
      const publicDiscussionCommentReactionRows = await tenant
        .select()
        .from(publicDiscussionCommentReactions)
      const surveySettingsRows = await tenant.select().from(surveySettings)
      const surveyCategoryRows = await tenant.select().from(surveyCategories)
      const surveyRows = await tenant.select().from(surveys)
      const surveyLifecycleIntentRows = await tenant
        .select()
        .from(surveyLifecycleIntents)
      const surveyDocumentRows = await tenant.select().from(surveyDocuments)
      const surveyAttachmentRows = await tenant.select().from(surveyAttachments)
      const surveyQuestionRows = await tenant.select().from(surveyQuestions)
      const surveyVariantRows = await tenant.select().from(surveyVariants)
      const surveySubmissionRows = await tenant.select().from(surveySubmissions)
      const surveyAnswerRows = await tenant.select().from(surveyAnswers)
      const surveyAnswerVariantRows = await tenant
        .select()
        .from(surveyAnswerVariants)
      const surveyCommentRows = await tenant.select().from(surveyComments)
      const surveyReactionRows = await tenant
        .select()
        .from(surveyCommentReactions)
      const surveyObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'survey'))
      const appealSettingsRows = await tenant.select().from(appealSettings)
      const appealStateRows = await tenant.select().from(appealState)
      const appealTopicRows = await tenant.select().from(appealTopics)
      const appealStatusRows = await tenant.select().from(appealStatuses)
      const appealTransitionRows = await tenant
        .select()
        .from(appealStatusTransitions)
      const appealRows = await tenant.select().from(appeals)
      const appealSettingsDocumentRows = await tenant
        .select()
        .from(appealSettingsDocuments)
      const appealFileRows = await tenant.select().from(appealFiles)
      const appealStatusEventRows = await tenant
        .select()
        .from(appealStatusEvents)
      const appealNotificationRows = await tenant
        .select()
        .from(appealNotificationDeliveries)
      const appealObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'appeals'))
      const petitionSettingsRows = await tenant.select().from(petitionSettings)
      const petitionStateRows = await tenant.select().from(petitionState)
      const petitionHelpRows = await tenant.select().from(petitionHelp)
      const petitionCategoryRows = await tenant
        .select()
        .from(petitionCategories)
      const petitionReceptionPointRows = await tenant
        .select()
        .from(petitionReceptionPoints)
      const petitionReceptionScheduleRows = await tenant
        .select()
        .from(petitionReceptionSchedules)
      const petitionReceptionContactRows = await tenant
        .select()
        .from(petitionReceptionContacts)
      const petitionRows = await tenant.select().from(petitions)
      const petitionSettingsNewsRows = await tenant
        .select()
        .from(petitionSettingsNews)
      const petitionSettingsDocumentRows = await tenant
        .select()
        .from(petitionSettingsDocuments)
      const petitionFileRows = await tenant.select().from(petitionFiles)
      const petitionVoteRows = await tenant.select().from(petitionVotes)
      const petitionLifecycleEventRows = await tenant
        .select()
        .from(petitionLifecycleEvents)
      const petitionNotificationRows = await tenant
        .select()
        .from(petitionNotificationDeliveries)
      const petitionOutboxRows = await tenant
        .select()
        .from(petitionOutboxIntents)
      const petitionObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'petitions'))
      const jobSettingsRows = await tenant.select().from(jobSettings)
      const jobCategoryRows = await tenant.select().from(jobCategories)
      const jobVacancyRows = await tenant.select().from(jobVacancies)
      const jobRequirementRows = await tenant
        .select()
        .from(jobVacancyRequirements)
      const jobCompetitionResultRows = await tenant
        .select()
        .from(jobVacancyCompetitionResults)
      const jobApplicationRows = await tenant.select().from(jobApplications)
      const jobResumeFileRows = await tenant
        .select()
        .from(jobApplicationResumeFiles)
      const jobOutboxRows = await tenant.select().from(jobOutboxIntents)
      const jobReminderRows = await tenant.select().from(jobReminders)
      const jobObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'jobs'))
      const prozorroSettingsRows = await tenant
        .select()
        .from(prozorroTenderSettings)
      const prozorroImportRunRows = await tenant
        .select()
        .from(prozorroTenderImportRuns)
      const prozorroTenderRows = await tenant.select().from(prozorroTenders)
      const prozorroOwnerRows = await tenant.select().from(prozorroTenderOwners)
      const eDataSpendingSettingsRows = await tenant
        .select()
        .from(eDataSpendingSettings)
      const eDataSpendingImportRunRows = await tenant
        .select()
        .from(eDataSpendingImportRuns)
      const eDataSpendingCheckpointRows = await tenant
        .select()
        .from(eDataSpendingImportCheckpoints)
      const eDataSpendingTransactionRows = await tenant
        .select()
        .from(eDataSpendingTransactions)
      const eDataSpendingTransactionOwnerRows = await tenant
        .select()
        .from(eDataSpendingTransactionOwners)
      const eDataSpendingContractRows = await tenant
        .select()
        .from(eDataSpendingContracts)
      const eDataSpendingContractOwnerRows = await tenant
        .select()
        .from(eDataSpendingContractOwners)
      const eDataSpendingRejectionRows = await tenant
        .select()
        .from(eDataSpendingImportRejections)
      const openBudgetSettingsRows = await tenant
        .select()
        .from(openBudgetSettings)
      const openBudgetAttachmentRows = await tenant
        .select()
        .from(openBudgetAttachments)
      const openBudgetStoredObjectRows = await tenant
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'open-budget'))
      const openBudgetPeriodRows = await tenant.select().from(openBudgetPeriods)
      const openBudgetClassifierRows = await tenant
        .select()
        .from(openBudgetClassifiers)
      const openBudgetEntryRows = await tenant.select().from(openBudgetEntries)
      const openBudgetValueRows = await tenant.select().from(openBudgetValues)
      const openBudgetOfficialRows = await tenant
        .select()
        .from(openBudgetOfficialProjections)
      const genderEqualitySectionRows = await tenant
        .select()
        .from(genderEqualitySections)
      const genderEqualitySettingsRows = await tenant
        .select()
        .from(genderEqualitySettings)
      const budgetSimulatorSettingsRows = await tenant
        .select()
        .from(budgetSimulatorSettings)
      const participationBudgetSettingsRows = await tenant
        .select()
        .from(participationBudgetSettings)
      const participationBudgetSnapshotRows = await tenant
        .select()
        .from(participationBudgetSnapshots)
      const participationBudgetStageRows = await tenant
        .select()
        .from(participationBudgetStages)
      const participationBudgetProjectRows = await tenant
        .select()
        .from(participationBudgetProjects)
      const notificationRequestRows = await tenant
        .select()
        .from(notificationRequests)
      const notificationAttemptRows = await tenant
        .select()
        .from(notificationAttempts)
      const notificationSuppressionRows = await tenant
        .select()
        .from(notificationSuppressions)
      const staticPagesFixture = createStaticPagesTestFixture(
        fixture.id,
        fixture.name,
        fixture.seededAt,
      )
      const expectedGroupIds = new Set(
        staticPagesFixture.groups.map((group) => group.id),
      )
      const expectedPageIds = new Set(
        staticPagesFixture.pages.map((page) => page.id),
      )
      const expectedStaticPageRedirects = new Map(
        staticPagesFixture.redirects.map((redirect) => [
          redirect.oldSlug,
          redirect.pageId,
        ]),
      )
      const expectedStaticPageGalleryIds = new Set(
        staticPagesFixture.pages.flatMap((page) =>
          page.gallery.map((item) => item.id),
        ),
      )
      const expectedStaticPageDocumentIds = new Set(
        staticPagesFixture.pages.flatMap((page) =>
          page.documents.map((item) => item.id),
        ),
      )
      const expectedStaticPageObjects = new Map(
        staticPagesFixture.storedObjects.map((object) => [object.id, object]),
      )
      const communityFixture = createCommunityStructureTestFixture(
        fixture.id,
        fixture.name,
        fixture.seededAt,
      )
      const expectedCommunityUnitIds = new Set(
        communityFixture.units.map((unit) => unit.id),
      )
      const expectedCommunityTerms = communityFixture.units.flatMap((unit) =>
        unit.kind === 'person' ? unit.electedTerms : [],
      )
      const expectedCommunityTermIds = new Set(
        expectedCommunityTerms.map((term) => term.id),
      )
      const expectedCommunityTermStatuses = new Map(
        expectedCommunityTerms.map((term) => [term.id, term.officeStatus]),
      )
      const expectedParents = new Map(
        communityFixture.units.map((unit) => [unit.id, unit.parentId]),
      )
      const expectedCommunityPartyIds = new Set(
        communityFixture.parties.map((value) => value.id),
      )
      const expectedCommunityCommissionIds = new Set(
        communityFixture.commissions.map((value) => value.id),
      )
      const expectedCommunityFileIds = new Set(
        communityFixture.units.flatMap((unit) =>
          unit.files.map((value) => value.id),
        ),
      )
      const expectedCommunityReportIds = new Set(
        communityFixture.units.flatMap((unit) =>
          unit.reports.map((value) => value.id),
        ),
      )
      const expectedCommunityDocuments = new Set(
        communityFixture.units.flatMap((unit) =>
          unit.relatedDocumentIds.map(
            (documentId) => `${unit.id}:${documentId}`,
          ),
        ),
      )
      const expectedCommunityObjectIds = new Set(
        communityFixture.storedObjects.map((value) => value.id),
      )
      const documentsFixture = createDocumentsTestFixture(
        fixture.id,
        fixture.name,
        fixture.seededAt,
      )
      const economicProfileFixture = createEconomicProfileTestFixture(
        fixture.id,
        fixture.name,
        {
          id: fixture.territorialUnit.id,
          name: fixture.territorialUnit.name,
        },
        fixture.seededAt,
      )
      const expectedEconomicProfileSections = new Map(
        economicProfileFixture.sections.map((section) => [
          section.key,
          section,
        ]),
      )
      const expectedEconomicProfileAssets = new Map(
        economicProfileFixture.assets.map((asset) => [asset.id, asset]),
      )
      const expectedEconomicProfileObjects = new Map(
        economicProfileFixture.storedObjects.map((object) => [
          object.id,
          object,
        ]),
      )
      const broadcastsFixture = createBroadcastsTestFixture(
        fixture.id,
        fixture.name,
        fixture.seededAt,
      )
      const calendarFixture = createCalendarTestFixture(
        fixture.id,
        fixture.name,
        {
          id: fixture.territorialUnit.id,
          label: fixture.territorialUnit.name,
        },
        fixture.seededAt,
      )
      const expectedCalendarTypeIds = new Set(
        calendarFixture.types.map((type) => type.id),
      )
      const expectedCalendarTagIds = new Set(
        calendarFixture.tags.map((tag) => tag.id),
      )
      const expectedCalendarEventIds = new Set(
        (calendarFixture.events ?? []).map((event) => event.id),
      )
      const expectedCalendarEventTagEdges = new Set(
        (calendarFixture.events ?? []).flatMap((event) =>
          event.tags.map((tag) => `${event.id}:${tag.id}`),
        ),
      )
      const expectedCalendarInlineImageEdges = new Set(
        (calendarFixture.events ?? []).flatMap((event) =>
          collectManagedImageObjectIds(event.body).map(
            (objectId) => `${event.id}:${objectId}`,
          ),
        ),
      )
      const expectedCalendarGalleryIds = new Set(
        (calendarFixture.events ?? []).flatMap((event) =>
          event.gallery.map((item) => item.id),
        ),
      )
      const expectedCalendarAttachmentIds = new Set(
        (calendarFixture.events ?? []).flatMap((event) =>
          event.attachments.map((item) => item.id),
        ),
      )
      const expectedCalendarObjects = new Map(
        calendarFixture.storedObjects.map((object) => [object.id, object]),
      )
      const landingFixture = createLandingTestFixture(
        fixture.id,
        fixture.name,
        fixture.seededAt,
      )
      const expectedLandingGallery = new Map(
        landingFixture.gallery.map((item) => [item.id, item]),
      )
      const expectedLandingInformers = new Map(
        landingFixture.informers.map((item) => [item.id, item]),
      )
      const expectedLandingShortcuts = new Map(
        landingFixture.shortcuts.map((item) => [item.id, item]),
      )
      const expectedLandingSections = new Map(
        landingFixture.sections.map((item) => [item.id, item]),
      )
      const expectedLandingPartners = new Map(
        landingFixture.partners.map((item) => [item.id, item]),
      )
      const expectedLandingUsefulLinks = new Map(
        landingFixture.usefulLinks.map((item) => [item.id, item]),
      )
      const expectedLandingObjects = new Map(
        landingFixture.storedObjects.map((object) => [object.id, object]),
      )
      const expectedBroadcastVideoIds = new Set(
        broadcastsFixture.videos.map((video) => video.id),
      )
      const expectedBroadcastObjects = new Map(
        broadcastsFixture.storedObjects.map((object) => [object.id, object]),
      )
      const expectedDocumentTypeIds = new Set(
        documentsFixture.types.map((type) => type.id),
      )
      const expectedDocumentBusinessStatusIds = new Set(
        documentsFixture.businessStatuses.map((status) => status.id),
      )
      const expectedDocumentCategoryIds = new Set(
        documentsFixture.categories.map((category) => category.id),
      )
      const expectedDocumentTagIds = new Set(
        documentsFixture.tags.map((tag) => tag.id),
      )
      const expectedDocumentKeywordIds = new Set(
        documentsFixture.keywords.map((keyword) => keyword.id),
      )
      const expectedDocumentConvocationIds = new Set(
        documentsFixture.convocations.map((convocation) => convocation.id),
      )
      const expectedDocumentSessionIds = new Set(
        documentsFixture.sessions.map((session) => session.id),
      )
      const expectedDocumentIds = new Set(
        documentsFixture.documents.map((document) => document.id),
      )
      const expectedDocumentTagEdges = new Set(
        documentsFixture.documents.flatMap((document) =>
          document.tagIds.map((tagId) => `${document.id}:${tagId}`),
        ),
      )
      const expectedDocumentKeywordEdges = new Set(
        documentsFixture.documents.flatMap((document) =>
          document.keywordIds.map((keywordId) => `${document.id}:${keywordId}`),
        ),
      )
      const expectedDocumentRelations = new Set(
        documentsFixture.documents.flatMap((document) =>
          document.relatedDocumentIds.map(
            (targetId) => `${document.id}:${targetId}`,
          ),
        ),
      )
      const expectedDocumentAttachmentIds = new Set(
        documentsFixture.documents.flatMap((document) =>
          document.files.map((file) => file.id),
        ),
      )
      const expectedDocumentArchiveIds = new Set(
        documentsFixture.archives.map((archive) => archive.id),
      )
      const expectedDocumentArchiveDirectoryIds = new Set(
        documentsFixture.archives.flatMap((archive) =>
          archive.directories.map((directory) => directory.id),
        ),
      )
      const expectedDocumentArchiveFileIds = new Set(
        documentsFixture.archives.flatMap((archive) =>
          archive.files.map((file) => file.id),
        ),
      )
      const expectedDocumentObjects = new Map(
        documentsFixture.storedObjects.map((object) => [object.id, object]),
      )
      const enterprisesRegistryFixture = createEnterprisesRegistryTestFixture(
        fixture.id,
        fixture.name,
        fixture.seededAt,
      )
      const expectedEnterpriseSectorIds = new Set(
        enterprisesRegistryFixture.sectors.map((sector) => sector.id),
      )
      const expectedEnterpriseOwnershipTypeIds = new Set(
        enterprisesRegistryFixture.ownershipTypes.map(
          (ownershipType) => ownershipType.id,
        ),
      )
      const expectedEnterpriseIds = new Set(
        enterprisesRegistryFixture.enterprises.map(
          (enterprise) => enterprise.id,
        ),
      )
      const expectedEnterpriseScheduleIds = new Set(
        enterprisesRegistryFixture.enterprises.flatMap((enterprise) =>
          enterprise.schedule.map((entry) => entry.id),
        ),
      )
      const expectedEnterpriseOfferingIds = new Set(
        enterprisesRegistryFixture.enterprises.flatMap((enterprise) =>
          enterprise.offerings.map((offering) => offering.id),
        ),
      )
      const expectedEnterpriseAssetIds = new Set(
        enterprisesRegistryFixture.enterprises.flatMap((enterprise) => [
          ...(enterprise.mainImage ? [enterprise.mainImage.id] : []),
          ...enterprise.gallery.map((asset) => asset.id),
          ...enterprise.attachments.map((asset) => asset.id),
        ]),
      )
      const expectedEnterpriseDocumentIds = new Set(
        enterprisesRegistryFixture.documentLinks.map((link) => link.id),
      )
      const expectedEnterpriseObjectIds = new Set(
        enterprisesRegistryFixture.storedObjects.map((object) => object.id),
      )
      const linksFixture = createLinksTestFixture(fixture.id, fixture.name)
      const expectedLinkIds = new Set(linksFixture.links.map((link) => link.id))
      const investmentProjectsFixture = createInvestmentProjectsTestFixture(
        fixture.id,
        fixture.name,
        fixture.seededAt,
      )
      const expectedInvestmentCategories = new Map(
        (investmentProjectsFixture.categories ?? []).map((item) => [
          item.id,
          item,
        ]),
      )
      const expectedInvestmentFundingSources = new Map(
        (investmentProjectsFixture.fundingSources ?? []).map((item) => [
          item.id,
          item,
        ]),
      )
      const expectedInvestmentTags = new Map(
        (investmentProjectsFixture.tags ?? []).map((item) => [item.id, item]),
      )
      const expectedInvestmentProjects = new Map(
        (investmentProjectsFixture.projects ?? []).map((item) => [
          item.id,
          item,
        ]),
      )
      const expectedInvestmentAddresses = new Map(
        (investmentProjectsFixture.projects ?? []).flatMap((project) =>
          project.addresses.map(
            (address) =>
              [
                address.id,
                {
                  projectId: project.id,
                  address,
                  timestamp: project.updatedAt,
                },
              ] as const,
          ),
        ),
      )
      const expectedInvestmentTagLinks = new Set(
        (investmentProjectsFixture.projects ?? []).flatMap((project) =>
          project.tags.map((tag) => `${project.id}:${tag.id}`),
        ),
      )
      const expectedInvestmentGallery = new Map(
        (investmentProjectsFixture.projects ?? []).flatMap((project) =>
          project.galleryItems.map(
            (item) =>
              [
                item.id,
                { projectId: project.id, item, timestamp: project.updatedAt },
              ] as const,
          ),
        ),
      )
      const expectedInvestmentDocuments = new Map(
        (investmentProjectsFixture.projects ?? []).flatMap((project) =>
          project.documents.map(
            (item) =>
              [
                item.id,
                { projectId: project.id, item, timestamp: project.updatedAt },
              ] as const,
          ),
        ),
      )
      const expectedInvestmentObjects = new Map(
        investmentProjectsFixture.objectFixtures.map((item) => [
          item.object.id,
          item,
        ]),
      )
      const publicDiscussionsFixture = createPublicDiscussionsTestFixture(
        fixture.id,
        fixture.name,
        fixture.seededAt,
      )
      assertPublicDiscussionsSeed({
        fixture: publicDiscussionsFixture,
        rows: {
          settings: publicDiscussionsSettingsRows,
          categories: publicDiscussionCategoryRows,
          types: publicDiscussionTypeRows,
          tags: publicDiscussionTagRows,
          acts: publicDiscussionActRows,
          actLifecycleIntents: publicDiscussionActLifecycleIntentRows,
          actTags: publicDiscussionActTagRows,
          actDocuments: publicDiscussionActDocumentRows,
          sections: publicDiscussionSectionRows,
          consultations: publicDiscussionConsultationRows,
          consultationLifecycleIntents:
            publicDiscussionConsultationLifecycleIntentRows,
          consultationActs: publicDiscussionConsultationActRows,
          comments: publicDiscussionCommentRows,
          actReactions: publicDiscussionActReactionRows,
          sectionReactions: publicDiscussionSectionReactionRows,
          commentReactions: publicDiscussionCommentReactionRows,
        },
      })
      const surveyFixture = createSurveyTestFixture(
        fixture.id,
        fixture.name,
        fixture.seededAt,
      )
      assertSurveySeed({
        fixture: surveyFixture,
        rows: {
          settings: surveySettingsRows,
          categories: surveyCategoryRows,
          surveys: surveyRows,
          lifecycleIntents: surveyLifecycleIntentRows,
          documents: surveyDocumentRows,
          attachments: surveyAttachmentRows,
          questions: surveyQuestionRows,
          variants: surveyVariantRows,
          submissions: surveySubmissionRows,
          answers: surveyAnswerRows,
          answerVariants: surveyAnswerVariantRows,
          comments: surveyCommentRows,
          reactions: surveyReactionRows,
          objects: surveyObjectRows,
        },
      })
      const appealsFixture = createAppealsTestFixture(
        fixture.id,
        fixture.name,
        fixture.seededAt,
      )
      assertAppealsSeed({
        fixture: appealsFixture,
        rows: {
          settings: appealSettingsRows,
          state: appealStateRows,
          topics: appealTopicRows,
          statuses: appealStatusRows,
          transitions: appealTransitionRows,
          appeals: appealRows,
          settingsDocuments: appealSettingsDocumentRows,
          files: appealFileRows,
          statusEvents: appealStatusEventRows,
          notifications: appealNotificationRows,
          objects: appealObjectRows,
        },
      })
      await assertAppealsRequiresInitialStatus(client)
      const petitionsFixture = createPetitionsTestFixture(fixture.id)
      assertPetitionsSeed({
        fixture: petitionsFixture,
        rows: {
          settings: petitionSettingsRows,
          state: petitionStateRows,
          help: petitionHelpRows,
          categories: petitionCategoryRows,
          receptionPoints: petitionReceptionPointRows,
          receptionSchedules: petitionReceptionScheduleRows,
          receptionContacts: petitionReceptionContactRows,
          petitions: petitionRows,
          settingsNews: petitionSettingsNewsRows,
          settingsDocuments: petitionSettingsDocumentRows,
          files: petitionFileRows,
          votes: petitionVoteRows,
          lifecycleEvents: petitionLifecycleEventRows,
          notifications: petitionNotificationRows,
          outbox: petitionOutboxRows,
          objects: petitionObjectRows,
        },
      })
      const jobsFixture = createJobsTestFixture(
        fixture.id,
        fixture.name,
        {
          id: fixture.territorialUnit.id,
          label: fixture.territorialUnit.name,
        },
        fixture.seededAt,
      )
      assertJobsSeed({
        fixture: jobsFixture,
        rows: {
          settings: jobSettingsRows,
          categories: jobCategoryRows,
          vacancies: jobVacancyRows,
          requirements: jobRequirementRows,
          competitionResults: jobCompetitionResultRows,
          applications: jobApplicationRows,
          resumeFiles: jobResumeFileRows,
          outbox: jobOutboxRows,
          reminders: jobReminderRows,
          objects: jobObjectRows,
        },
      })
      const prozorroTendersFixture = createProzorroTendersTestFixture(
        fixture.id,
        fixture.name,
        fixture.seededAt,
      )
      assertProzorroTendersSeed({
        fixture: prozorroTendersFixture,
        rows: {
          settings: prozorroSettingsRows,
          importRuns: prozorroImportRunRows,
          tenders: prozorroTenderRows,
          owners: prozorroOwnerRows,
        },
      })
      assertEDataSpendingSeed({
        fixture: createEDataSpendingTestFixture(
          fixture.id,
          fixture.name,
          fixture.seededAt,
        ),
        seededAt: fixture.seededAt,
        rows: {
          settings: eDataSpendingSettingsRows,
          importRuns: eDataSpendingImportRunRows,
          checkpoints: eDataSpendingCheckpointRows,
          transactions: eDataSpendingTransactionRows,
          transactionOwners: eDataSpendingTransactionOwnerRows,
          contracts: eDataSpendingContractRows,
          contractOwners: eDataSpendingContractOwnerRows,
          rejections: eDataSpendingRejectionRows,
        },
      })
      const openBudgetFixture = createOpenBudgetTestFixture(
        fixture.id,
        fixture.name,
        fixture.seededAt,
      )
      assertOpenBudgetSeed({
        fixture: openBudgetFixture,
        seededAt: fixture.seededAt,
        rows: {
          settings: openBudgetSettingsRows,
          attachments: openBudgetAttachmentRows,
          storedObjects: openBudgetStoredObjectRows,
          periods: openBudgetPeriodRows,
          classifiers: openBudgetClassifierRows,
          entries: openBudgetEntryRows,
          values: openBudgetValueRows,
          officialProjections: openBudgetOfficialRows,
        },
      })
      assertGenderEqualitySeed({
        fixture: createGenderEqualityTestFixture(
          fixture.id,
          fixture.name,
          fixture.seededAt,
        ),
        seededAt: fixture.seededAt,
        rows: {
          sections: genderEqualitySectionRows,
          settings: genderEqualitySettingsRows,
        },
      })
      assertBudgetSimulatorSeed({
        fixture: createBudgetSimulatorTestFixture(fixture.id, fixture.seededAt),
        seededAt: fixture.seededAt,
        rows: { settings: budgetSimulatorSettingsRows },
      })
      assertParticipationBudgetSeed({
        fixture: createParticipationBudgetTestFixture(
          fixture.id,
          fixture.seededAt,
        ),
        seededAt: fixture.seededAt,
        rows: {
          settings: participationBudgetSettingsRows,
          snapshots: participationBudgetSnapshotRows,
          stages: participationBudgetStageRows,
          projects: participationBudgetProjectRows,
        },
      })
      assertNotificationSeed({
        fixture: createNotificationTestFixture(fixture),
        rows: {
          requests: notificationRequestRows,
          attempts: notificationAttemptRows,
          suppressions: notificationSuppressionRows,
        },
      })
      const memberProfileFixture = createMemberProfileTestFixture(fixture)
      assertMemberProfileSeed({
        fixture: memberProfileFixture,
        municipalityId: fixture.id,
        organizationId: fixture.logtoOrganizationId,
        actors,
        profiles: memberProfileRows,
      })
      assertStaffProfileSeed({
        fixture: createStaffProfileTestFixture(fixture),
        profiles: staffProfileRows,
      })
      assertMunicipalityProfileSeed({
        municipalityId: fixture.id,
        fixture: createMunicipalityProfileTestFixture(
          fixture.id,
          fixture.name,
          fixture.shortName,
          fixture.seededAt,
        ),
        seededAt: fixture.seededAt,
        rows: {
          profiles,
          hotlineContacts: municipalityHotlineRows,
          officeHours: municipalityOfficeHourRows,
          feedback: municipalityFeedbackRows,
          feedbackAttachments: municipalityFeedbackAttachmentRows,
          objects: municipalityProfileObjectRows,
        },
      })
      const newsFixture = createNewsTestFixture(
        fixture.id,
        fixture.name,
        fixture.seededAt,
      )
      const expectedNewsCategoryIds = new Set(
        newsFixture.categories.map((category) => category.id),
      )
      const expectedNewsTagIds = new Set(newsFixture.tags.map((tag) => tag.id))
      const expectedNewsArticleIds = new Set(
        newsFixture.articles.map((article) => article.id),
      )
      const expectedNewsArticleTagEdges = new Set(
        newsFixture.articles.flatMap((article) =>
          article.tags.map((tag) => `${article.id}:${tag.id}`),
        ),
      )
      const expectedNewsGalleryRows = new Map(
        newsFixture.articles.flatMap((article) =>
          article.gallery.map((item) => [item.id, { article, item }] as const),
        ),
      )
      const expectedNewsDocumentEdges = new Set(
        newsFixture.articles.flatMap((article) =>
          article.documents.map((document) => `${article.id}:${document.id}`),
        ),
      )
      const expectedNewsInlineImageEdges = new Set(
        newsFixture.articles.flatMap((article) =>
          collectManagedImageObjectIds(article.body).map(
            (objectId) => `${article.id}:${objectId}`,
          ),
        ),
      )
      const expectedNewsObjects = new Map(
        newsFixture.storedObjects.map((object) => [object.id, object]),
      )
      const expectedAuditEventIds = new Set([
        fixture.actor.seededAuditEventId,
        broadcastsFixture.seededAuditEventId,
        calendarFixture.seededAuditEventId,
        documentsFixture.seededAuditEventId,
        enterprisesRegistryFixture.seededAuditEventId,
        landingFixture.seededAuditEventId,
        newsFixture.seededAuditEventId,
        ...(investmentProjectsFixture.seededAuditEventId
          ? [investmentProjectsFixture.seededAuditEventId]
          : []),
      ])
      const landingSettingsRow = landingSettingsRows[0]
      const economicProfileSeedMatches =
        economicProfileFixture.featureEnabled ===
          fixture.enabledFeatures.some(
            (feature) => feature.key === 'economic-profile',
          ) &&
        economicProfileSectionRows.length ===
          expectedEconomicProfileSections.size &&
        economicProfileSectionRows.every((row) => {
          const expected = expectedEconomicProfileSections.get(row.key)
          return (
            expected !== undefined &&
            row.payloadVersion === expected.payloadVersion &&
            row.isVisible === expected.isVisible &&
            row.revision === expected.revision &&
            isDeepStrictEqual(row.payload, expected.payload) &&
            row.createdAt.toISOString() === expected.createdAt &&
            row.updatedAt.toISOString() === expected.updatedAt
          )
        }) &&
        economicProfileAssetRows.length ===
          expectedEconomicProfileAssets.size &&
        economicProfileAssetRows.every((row) => {
          const expected = expectedEconomicProfileAssets.get(row.id)
          return (
            expected !== undefined &&
            row.sectionKey === expected.sectionKey &&
            row.itemKey === expected.itemKey &&
            row.role === expected.role &&
            row.position === expected.position &&
            row.storedObjectId === expected.storedObjectId &&
            row.alt === expected.alt &&
            row.caption === expected.caption
          )
        }) &&
        economicProfileObjectRows.length ===
          expectedEconomicProfileObjects.size &&
        economicProfileObjectRows.every((row) => {
          const expected = expectedEconomicProfileObjects.get(row.id)
          return (
            expected !== undefined &&
            row.municipalityId === fixture.id &&
            row.ownerFeature === 'economic-profile' &&
            row.objectKey === expected.objectKey &&
            row.originalName === expected.originalName &&
            row.mediaType === expected.mediaType &&
            row.sizeBytes === expected.sizeBytes &&
            row.sha256 === expected.sha256 &&
            row.state === expected.state
          )
        })
      const landingSeedMatches =
        landingSettingsRows.length === 1 &&
        landingSettingsRow?.singleton === true &&
        landingSettingsRow.emblemSize ===
          landingFixture.appearance.emblemSize &&
        landingSettingsRow.titleSize === landingFixture.appearance.titleSize &&
        landingSettingsRow.emblemAlignment ===
          landingFixture.appearance.emblemAlignment &&
        landingSettingsRow.identitySurface ===
          landingFixture.appearance.identitySurface &&
        landingSettingsRow.informersSurface ===
          landingFixture.appearance.informersSurface &&
        landingSettingsRow.coverMode === landingFixture.appearance.coverMode &&
        landingSettingsRow.coverObjectId ===
          landingFixture.appearance.coverObjectId &&
        landingSettingsRow.showCommunityHead ===
          landingFixture.appearance.showCommunityHead &&
        landingSettingsRow.informerSize ===
          landingFixture.appearance.informerSize &&
        landingSettingsRow.informerCardsHaveBackground ===
          landingFixture.appearance.informerCardsHaveBackground &&
        landingSettingsRow.welcomeEnabled ===
          landingFixture.appearance.welcomeEnabled &&
        landingSettingsRow.welcomeText ===
          landingFixture.appearance.welcomeText &&
        landingSettingsRow.shortcutCorner ===
          landingFixture.appearance.shortcutCorner &&
        landingSettingsRow.shortcutShape ===
          landingFixture.appearance.shortcutShape &&
        landingSettingsRow.shortcutSize ===
          landingFixture.appearance.shortcutSize &&
        landingSettingsRow.youtubeVideoId ===
          landingFixture.appearance.youtubeVideoId &&
        landingGalleryRows.length === expectedLandingGallery.size &&
        landingGalleryRows.every((row) => {
          const expected = expectedLandingGallery.get(row.id)
          return (
            expected !== undefined &&
            expected.objectId === row.objectId &&
            expected.altText === row.altText &&
            expected.sortOrder === row.sortOrder
          )
        }) &&
        landingInformerRows.length === expectedLandingInformers.size &&
        landingInformerRows.every((row) => {
          const expected = expectedLandingInformers.get(row.id)
          return (
            expected !== undefined &&
            expected.value === row.value &&
            expected.title === row.title &&
            expected.description === row.description &&
            expected.sortOrder === row.sortOrder
          )
        }) &&
        landingShortcutRows.length === expectedLandingShortcuts.size &&
        landingShortcutRows.every((row) => {
          const expected = expectedLandingShortcuts.get(row.id)
          return (
            expected !== undefined &&
            expected.featureKey === row.featureKey &&
            expected.sortOrder === row.sortOrder
          )
        }) &&
        landingSectionRows.length === expectedLandingSections.size &&
        landingSectionRows.every((row) => {
          const expected = expectedLandingSections.get(row.id)
          return (
            expected !== undefined &&
            expected.contributionKey === row.contributionKey &&
            expected.sortOrder === row.sortOrder
          )
        }) &&
        landingSectionRows.some(
          (row) => row.contributionKey === 'survey.latest-surveys',
        ) &&
        landingPartnerRows.length === expectedLandingPartners.size &&
        landingPartnerRows.every((row) => {
          const expected = expectedLandingPartners.get(row.id)
          return (
            expected !== undefined &&
            expected.logoObjectId === row.logoObjectId &&
            expected.label === row.label &&
            expected.url === row.url &&
            expected.isActive === row.isActive &&
            expected.sortOrder === row.sortOrder
          )
        }) &&
        landingPartnerRows.filter((row) => !row.isActive).length === 1 &&
        landingUsefulLinkRows.length === expectedLandingUsefulLinks.size &&
        landingUsefulLinkRows.every((row) => {
          const expected = expectedLandingUsefulLinks.get(row.id)
          return (
            expected !== undefined &&
            expected.title === row.title &&
            expected.url === row.url &&
            expected.isActive === row.isActive &&
            expected.sortOrder === row.sortOrder
          )
        }) &&
        landingUsefulLinkRows.filter((row) => !row.isActive).length === 1 &&
        landingObjectRows.length === expectedLandingObjects.size &&
        landingObjectRows.every((row) => {
          const expected = expectedLandingObjects.get(row.id)
          return (
            expected !== undefined &&
            expected.municipalityId === row.municipalityId &&
            row.ownerFeature === 'landing' &&
            expected.state === row.state &&
            expected.objectKey === row.objectKey &&
            expected.sha256 === row.sha256
          )
        }) &&
        landingObjectRows.filter((row) => row.state === 'pending').length === 1
      const investmentProjectsSeedMatches =
        investmentProjectsFixture.featureEnabled ===
          fixture.enabledFeatures.some(
            (feature) => feature.key === 'invest-projects',
          ) &&
        investmentProjectCategoryRows.length ===
          expectedInvestmentCategories.size &&
        investmentProjectCategoryRows.every((row) => {
          const expected = expectedInvestmentCategories.get(row.id)
          return (
            expected !== undefined &&
            row.slug === expected.slug &&
            row.name === expected.name &&
            row.color === expected.color &&
            row.isActive === expected.isActive &&
            row.revision === expected.revision &&
            row.createdAt.toISOString() === fixture.seededAt.toISOString() &&
            row.updatedAt.toISOString() === fixture.seededAt.toISOString()
          )
        }) &&
        investmentProjectFundingRows.length ===
          expectedInvestmentFundingSources.size &&
        investmentProjectFundingRows.every((row) => {
          const expected = expectedInvestmentFundingSources.get(row.id)
          return (
            expected !== undefined &&
            row.name === expected.name &&
            row.isActive === expected.isActive &&
            row.revision === expected.revision &&
            row.createdAt.toISOString() === fixture.seededAt.toISOString() &&
            row.updatedAt.toISOString() === fixture.seededAt.toISOString()
          )
        }) &&
        investmentProjectTagRows.length === expectedInvestmentTags.size &&
        investmentProjectTagRows.every((row) => {
          const expected = expectedInvestmentTags.get(row.id)
          return (
            expected !== undefined &&
            row.name === expected.name &&
            row.revision === expected.revision &&
            row.createdAt.toISOString() === fixture.seededAt.toISOString() &&
            row.updatedAt.toISOString() === fixture.seededAt.toISOString()
          )
        }) &&
        investmentProjectRows.length === expectedInvestmentProjects.size &&
        investmentProjectRows.every((row) => {
          const expected = expectedInvestmentProjects.get(row.id)
          return (
            expected !== undefined &&
            row.slug === expected.slug &&
            row.projectNumber === expected.projectNumber &&
            row.title === expected.title &&
            row.introduction === expected.introduction &&
            isDeepStrictEqual(row.descriptionJson, expected.description) &&
            row.descriptionHtml === expected.descriptionHtml &&
            isDeepStrictEqual(row.keyStepsJson, expected.keySteps) &&
            row.keyStepsHtml === expected.keyStepsHtml &&
            row.categoryId === expected.category.id &&
            row.fundingSourceId === (expected.fundingSource?.id ?? null) &&
            row.budgetAmount.toString() === expected.budgetAmount &&
            row.profitabilityPercent === expected.profitabilityPercent &&
            row.paybackMonths === expected.paybackMonths &&
            row.author === expected.author &&
            row.creationOn === expected.creationOn &&
            row.implementationOn === expected.implementationOn &&
            row.completionOn === expected.completionOn &&
            row.lifecycle === expected.lifecycle &&
            row.coverObjectId === (expected.cover?.id ?? null) &&
            row.revision === expected.revision &&
            row.createdAt.toISOString() === expected.createdAt &&
            row.updatedAt.toISOString() === expected.updatedAt
          )
        }) &&
        investmentProjectAddressRows.length ===
          expectedInvestmentAddresses.size &&
        investmentProjectAddressRows.every((row) => {
          const expected = expectedInvestmentAddresses.get(row.id)
          if (!expected) {
            return false
          }
          const address = expected.address
          return (
            row.projectId === expected.projectId &&
            row.position === address.position &&
            row.postcode === address.postcode &&
            row.country === address.country &&
            row.countryCode === address.countryCode &&
            row.city === address.city &&
            row.territorialUnitId === address.territorialUnitId &&
            row.region === address.region &&
            row.district === address.district &&
            row.street === address.street &&
            row.building === address.building &&
            row.apartment === address.apartment &&
            row.latitude === address.latitude &&
            row.longitude === address.longitude &&
            row.revision === address.revision &&
            row.createdAt.toISOString() === expected.timestamp &&
            row.updatedAt.toISOString() === expected.timestamp
          )
        }) &&
        investmentProjectTagLinkRows.length ===
          expectedInvestmentTagLinks.size &&
        investmentProjectTagLinkRows.every((row) =>
          expectedInvestmentTagLinks.has(`${row.projectId}:${row.tagId}`),
        ) &&
        investmentProjectGalleryRows.length ===
          expectedInvestmentGallery.size &&
        investmentProjectGalleryRows.every((row) => {
          const expected = expectedInvestmentGallery.get(row.id)
          return (
            expected !== undefined &&
            row.projectId === expected.projectId &&
            row.objectId === expected.item.object.id &&
            row.caption === expected.item.caption &&
            row.position === expected.item.position &&
            row.createdAt.toISOString() === expected.timestamp &&
            row.updatedAt.toISOString() === expected.timestamp
          )
        }) &&
        investmentProjectDocumentRows.length ===
          expectedInvestmentDocuments.size &&
        investmentProjectDocumentRows.every((row) => {
          const expected = expectedInvestmentDocuments.get(row.id)
          return (
            expected !== undefined &&
            row.projectId === expected.projectId &&
            row.objectId === expected.item.object.id &&
            row.title === expected.item.title &&
            row.position === expected.item.position &&
            row.createdAt.toISOString() === expected.timestamp &&
            row.updatedAt.toISOString() === expected.timestamp
          )
        }) &&
        investmentProjectObjectRows.length === expectedInvestmentObjects.size &&
        investmentProjectObjectRows.every((row) => {
          const expected = expectedInvestmentObjects.get(row.id)
          const extension = expected?.object.originalName.split('.').at(-1)
          return (
            expected !== undefined &&
            extension !== undefined &&
            row.municipalityId === fixture.id &&
            row.ownerFeature === 'invest-projects' &&
            row.objectKey ===
              `originals/${fixture.id}/invest-projects/${row.id}.${extension}` &&
            row.originalName === expected.object.originalName &&
            row.mediaType === expected.object.mediaType &&
            row.sizeBytes === expected.object.sizeBytes &&
            row.sha256 === expected.sha256 &&
            row.state === 'ready' &&
            row.createdAt.toISOString() === fixture.seededAt.toISOString() &&
            row.readyAt?.toISOString() === fixture.seededAt.toISOString()
          )
        })
      if (
        profiles.length !== 1 ||
        profiles[0]?.municipalityId !== fixture.id ||
        profiles[0]?.name !== fixture.name ||
        identities.length !== 1 ||
        identities[0]?.municipalityId !== fixture.id ||
        identities[0]?.databaseName !== identity.database ||
        actors.length !== memberProfileFixture.actors.length ||
        seededAuditEvents.length !== expectedAuditEventIds.size ||
        seededAuditEvents.some(
          (event) =>
            !expectedAuditEventIds.has(event.id) ||
            event.actorId !== fixture.actor.id,
        ) ||
        !economicProfileSeedMatches ||
        !landingSeedMatches ||
        !investmentProjectsSeedMatches ||
        groups.length !== staticPagesFixture.groups.length ||
        groups.some((group) => !expectedGroupIds.has(group.id)) ||
        pages.length !== staticPagesFixture.pages.length ||
        pages.some((page) => !expectedPageIds.has(page.id)) ||
        staticPageRedirectRows.length !== expectedStaticPageRedirects.size ||
        staticPageRedirectRows.some(
          (redirect) =>
            expectedStaticPageRedirects.get(redirect.oldSlug) !==
            redirect.pageId,
        ) ||
        staticPageGalleryRows.length !== expectedStaticPageGalleryIds.size ||
        staticPageGalleryRows.some(
          (item) => !expectedStaticPageGalleryIds.has(item.id),
        ) ||
        staticPageDocumentRows.length !== expectedStaticPageDocumentIds.size ||
        staticPageDocumentRows.some(
          (item) => !expectedStaticPageDocumentIds.has(item.id),
        ) ||
        staticPageObjectRows.length !== expectedStaticPageObjects.size ||
        staticPageObjectRows.some((object) => {
          const expected = expectedStaticPageObjects.get(object.id)
          return (
            !expected ||
            object.municipalityId !== fixture.id ||
            object.ownerFeature !== 'static-pages' ||
            object.state !== expected.state ||
            object.objectKey !== expected.objectKey
          )
        }) ||
        communityUnits.length !== communityFixture.units.length ||
        communityUnits.some(
          (unit) =>
            !expectedCommunityUnitIds.has(unit.id) ||
            unit.parentId !== expectedParents.get(unit.id),
        ) ||
        communityUnits.filter(
          (unit) => unit.kind === 'person' && unit.officeStatus === 'former',
        ).length !== 1 ||
        communityUnits.filter((unit) => unit.status === 'inactive').length !==
          1 ||
        communityTerms.length !== expectedCommunityTerms.length ||
        communityTerms.some(
          (term) =>
            !expectedCommunityTermIds.has(term.id) ||
            term.officeStatus !== expectedCommunityTermStatuses.get(term.id),
        ) ||
        communityParties.length !== communityFixture.parties.length ||
        communityParties.some(
          (value) => !expectedCommunityPartyIds.has(value.id),
        ) ||
        communityCommissions.length !== communityFixture.commissions.length ||
        communityCommissions.some(
          (value) => !expectedCommunityCommissionIds.has(value.id),
        ) ||
        communityFiles.length !== expectedCommunityFileIds.size ||
        communityFiles.some(
          (value) => !expectedCommunityFileIds.has(value.id),
        ) ||
        communityReports.length !== expectedCommunityReportIds.size ||
        communityReports.some(
          (value) => !expectedCommunityReportIds.has(value.id),
        ) ||
        communityDocuments.length !== expectedCommunityDocuments.size ||
        communityDocuments.some(
          (value) =>
            !expectedCommunityDocuments.has(
              `${value.unitId}:${value.documentId}`,
            ),
        ) ||
        communityObjects.length !== expectedCommunityObjectIds.size ||
        communityObjects.some(
          (value) =>
            !expectedCommunityObjectIds.has(value.id) ||
            value.municipalityId !== fixture.id ||
            value.state !== 'ready',
        ) ||
        broadcastVideoRows.length !== broadcastsFixture.videos.length ||
        broadcastVideoRows.some(
          (video) =>
            !expectedBroadcastVideoIds.has(video.id) ||
            video.coverObjectId !==
              (broadcastsFixture.videos.find(
                (expected) => expected.id === video.id,
              )?.cover?.id ?? null),
        ) ||
        broadcastObjectRows.length !== expectedBroadcastObjects.size ||
        broadcastObjectRows.some(
          (object) =>
            !expectedBroadcastObjects.has(object.id) ||
            object.municipalityId !== fixture.id ||
            object.state !== 'ready' ||
            object.mediaType !==
              expectedBroadcastObjects.get(object.id)?.mediaType,
        ) ||
        broadcastVideoRows.filter((video) => video.state === 'published')
          .length !== 3 ||
        broadcastVideoRows.filter((video) => video.kind === 'surveillance')
          .length !== 1 ||
        broadcastAboutRows.length !== broadcastsFixture.aboutSections.length ||
        broadcastAboutRows.some(
          (section) =>
            section.bodyHtml !==
            broadcastsFixture.aboutSections.find(
              (expected) => expected.kind === section.kind,
            )?.bodyHtml,
        ) ||
        calendarTypeRows.length !== calendarFixture.types.length ||
        calendarTypeRows.some(
          (type) => !expectedCalendarTypeIds.has(type.id),
        ) ||
        calendarTagRows.length !== calendarFixture.tags.length ||
        calendarTagRows.some((tag) => !expectedCalendarTagIds.has(tag.id)) ||
        calendarEventRows.length !== (calendarFixture.events ?? []).length ||
        calendarEventRows.some(
          (event) =>
            !expectedCalendarEventIds.has(event.id) ||
            event.territorialUnitId !== fixture.territorialUnit.id,
        ) ||
        calendarEventRows.filter((event) => event.state === 'published')
          .length !== 5 ||
        calendarEventRows.filter((event) => event.state === 'draft').length !==
          1 ||
        calendarEventRows.filter((event) => event.state === 'archived')
          .length !== 1 ||
        calendarEventTagRows.length !== expectedCalendarEventTagEdges.size ||
        calendarEventTagRows.some(
          (edge) =>
            !expectedCalendarEventTagEdges.has(`${edge.eventId}:${edge.tagId}`),
        ) ||
        calendarInlineImageRows.length !==
          expectedCalendarInlineImageEdges.size ||
        calendarInlineImageRows.some(
          (edge) =>
            !expectedCalendarInlineImageEdges.has(
              `${edge.eventId}:${edge.objectId}`,
            ),
        ) ||
        calendarGalleryRows.length !== expectedCalendarGalleryIds.size ||
        calendarGalleryRows.some(
          (item) => !expectedCalendarGalleryIds.has(item.id),
        ) ||
        calendarAttachmentRows.length !== expectedCalendarAttachmentIds.size ||
        calendarAttachmentRows.some(
          (item) => !expectedCalendarAttachmentIds.has(item.id),
        ) ||
        calendarObjectRows.length !== expectedCalendarObjects.size ||
        calendarObjectRows.some((object) => {
          const expected = expectedCalendarObjects.get(object.id)
          return (
            !expected ||
            object.municipalityId !== fixture.id ||
            object.ownerFeature !== 'calendar' ||
            object.state !== expected.state ||
            object.objectKey !== expected.objectKey ||
            object.sha256 !== expected.sha256
          )
        }) ||
        documentTypeRows.length !== documentsFixture.types.length ||
        documentTypeRows.some(
          (type) => !expectedDocumentTypeIds.has(type.id),
        ) ||
        documentBusinessStatusRows.length !==
          documentsFixture.businessStatuses.length ||
        documentBusinessStatusRows.some(
          (status) => !expectedDocumentBusinessStatusIds.has(status.id),
        ) ||
        documentCategoryRows.length !== documentsFixture.categories.length ||
        documentCategoryRows.some(
          (category) => !expectedDocumentCategoryIds.has(category.id),
        ) ||
        documentTagRows.length !== documentsFixture.tags.length ||
        documentTagRows.some((tag) => !expectedDocumentTagIds.has(tag.id)) ||
        documentKeywordRows.length !== documentsFixture.keywords.length ||
        documentKeywordRows.some(
          (keyword) => !expectedDocumentKeywordIds.has(keyword.id),
        ) ||
        documentConvocationRows.length !==
          documentsFixture.convocations.length ||
        documentConvocationRows.some(
          (convocation) => !expectedDocumentConvocationIds.has(convocation.id),
        ) ||
        documentSessionRows.length !== documentsFixture.sessions.length ||
        documentSessionRows.some(
          (session) => !expectedDocumentSessionIds.has(session.id),
        ) ||
        documentRows.length !== documentsFixture.documents.length ||
        documentRows.some(
          (document) => !expectedDocumentIds.has(document.id),
        ) ||
        documentRows.filter((document) => document.state === 'published')
          .length !== 2 ||
        documentRows.filter((document) => document.state === 'draft').length !==
          1 ||
        documentRows.filter((document) => document.state === 'archived')
          .length !== 1 ||
        documentTagLinkRows.length !== expectedDocumentTagEdges.size ||
        documentTagLinkRows.some(
          (edge) =>
            !expectedDocumentTagEdges.has(`${edge.documentId}:${edge.tagId}`),
        ) ||
        documentKeywordLinkRows.length !== expectedDocumentKeywordEdges.size ||
        documentKeywordLinkRows.some(
          (edge) =>
            !expectedDocumentKeywordEdges.has(
              `${edge.documentId}:${edge.keywordId}`,
            ),
        ) ||
        documentRelationRows.length !== expectedDocumentRelations.size ||
        documentRelationRows.some(
          (edge) =>
            !expectedDocumentRelations.has(
              `${edge.sourceDocumentId}:${edge.targetDocumentId}`,
            ),
        ) ||
        documentAttachmentRows.length !== expectedDocumentAttachmentIds.size ||
        documentAttachmentRows.some(
          (attachment) => !expectedDocumentAttachmentIds.has(attachment.id),
        ) ||
        documentArchiveRows.length !== documentsFixture.archives.length ||
        documentArchiveRows.some(
          (archive) => !expectedDocumentArchiveIds.has(archive.id),
        ) ||
        documentArchiveDirectoryRows.length !==
          expectedDocumentArchiveDirectoryIds.size ||
        documentArchiveDirectoryRows.some(
          (directory) => !expectedDocumentArchiveDirectoryIds.has(directory.id),
        ) ||
        documentArchiveFileRows.length !==
          expectedDocumentArchiveFileIds.size ||
        documentArchiveFileRows.some(
          (file) => !expectedDocumentArchiveFileIds.has(file.id),
        ) ||
        documentObjectRows.length !== expectedDocumentObjects.size ||
        documentObjectRows.some((object) => {
          const expected = expectedDocumentObjects.get(object.id)
          return (
            !expected ||
            object.municipalityId !== fixture.id ||
            object.ownerFeature !== 'documents' ||
            object.state !== expected.state ||
            object.objectKey !== expected.objectKey
          )
        }) ||
        enterpriseSectorRows.length !==
          enterprisesRegistryFixture.sectors.length ||
        enterpriseSectorRows.some(
          (sector) => !expectedEnterpriseSectorIds.has(sector.id),
        ) ||
        enterpriseOwnershipTypeRows.length !==
          enterprisesRegistryFixture.ownershipTypes.length ||
        enterpriseOwnershipTypeRows.some(
          (ownershipType) =>
            !expectedEnterpriseOwnershipTypeIds.has(ownershipType.id),
        ) ||
        enterpriseRows.length !==
          enterprisesRegistryFixture.enterprises.length ||
        enterpriseRows.some(
          (enterprise) => !expectedEnterpriseIds.has(enterprise.id),
        ) ||
        enterpriseScheduleRows.length !== expectedEnterpriseScheduleIds.size ||
        enterpriseScheduleRows.some(
          (entry) => !expectedEnterpriseScheduleIds.has(entry.id),
        ) ||
        enterpriseOfferingRows.length !== expectedEnterpriseOfferingIds.size ||
        enterpriseOfferingRows.some(
          (offering) => !expectedEnterpriseOfferingIds.has(offering.id),
        ) ||
        enterpriseAssetRows.length !== expectedEnterpriseAssetIds.size ||
        enterpriseAssetRows.some(
          (asset) => !expectedEnterpriseAssetIds.has(asset.id),
        ) ||
        enterpriseDocumentRows.length !== expectedEnterpriseDocumentIds.size ||
        enterpriseDocumentRows.some(
          (document) => !expectedEnterpriseDocumentIds.has(document.id),
        ) ||
        enterpriseObjectRows.length !== expectedEnterpriseObjectIds.size ||
        enterpriseObjectRows.some(
          (object) => !expectedEnterpriseObjectIds.has(object.id),
        ) ||
        linksRows.length !== linksFixture.links.length ||
        linksRows.some((link) => !expectedLinkIds.has(link.id)) ||
        linksRows.filter((link) => link.isActive).length !== 2 ||
        newsCategoryRows.length !== newsFixture.categories.length ||
        newsCategoryRows.some(
          (category) => !expectedNewsCategoryIds.has(category.id),
        ) ||
        newsTagRows.length !== newsFixture.tags.length ||
        newsTagRows.some((tag) => !expectedNewsTagIds.has(tag.id)) ||
        newsArticleRows.length !== newsFixture.articles.length ||
        newsArticleRows.some((article) => {
          const expected = newsFixture.articles.find(
            (value) => value.id === article.id,
          )
          return (
            !expectedNewsArticleIds.has(article.id) ||
            article.coverObjectId !== (expected?.cover?.id ?? null)
          )
        }) ||
        newsArticleRows.filter((article) => article.isPinned).length !== 1 ||
        newsArticleRows.filter((article) => article.isHighlighted).length !==
          1 ||
        newsArticleTagRows.length !== expectedNewsArticleTagEdges.size ||
        newsArticleTagRows.some(
          (edge) =>
            !expectedNewsArticleTagEdges.has(`${edge.articleId}:${edge.tagId}`),
        ) ||
        newsArticleGalleryRows.length !== expectedNewsGalleryRows.size ||
        newsArticleGalleryRows.some((row) => {
          const expected = expectedNewsGalleryRows.get(row.id)
          return (
            !expected ||
            row.articleId !== expected.article.id ||
            row.objectId !== expected.item.object.id ||
            row.caption !== expected.item.caption ||
            row.sortOrder !== expected.item.sortOrder
          )
        }) ||
        newsArticleInlineImageRows.length !==
          expectedNewsInlineImageEdges.size ||
        newsArticleInlineImageRows.some(
          (row) =>
            !expectedNewsInlineImageEdges.has(
              `${row.articleId}:${row.objectId}`,
            ),
        ) ||
        newsArticleDocumentRows.length !== expectedNewsDocumentEdges.size ||
        newsArticleDocumentRows.some(
          (row) =>
            !expectedNewsDocumentEdges.has(
              `${row.articleId}:${row.documentId}`,
            ),
        ) ||
        newsObjectRows.length !== expectedNewsObjects.size ||
        newsObjectRows.some((row) => {
          const expected = expectedNewsObjects.get(row.id)
          return (
            !expected ||
            row.municipalityId !== fixture.id ||
            row.ownerFeature !== 'news' ||
            row.state !== expected.state ||
            row.objectKey !== expected.objectKey ||
            row.originalName !== expected.originalName ||
            row.mediaType !== expected.mediaType ||
            row.sizeBytes !== expected.sizeBytes ||
            row.sha256 !== expected.sha256
          )
        })
      ) {
        throw new Error(
          `Canonical seed reset failed for ${fixture.key}: ${JSON.stringify({
            economicProfileSeedMatches,
            landingSeedMatches,
            investmentProjectsSeedMatches,
            actualEconomicProfileSections: economicProfileSectionRows.length,
            expectedEconomicProfileSections:
              expectedEconomicProfileSections.size,
            actualEconomicProfileAssets: economicProfileAssetRows.length,
            expectedEconomicProfileAssets: expectedEconomicProfileAssets.size,
            actualEconomicProfileObjects: economicProfileObjectRows.length,
            expectedEconomicProfileObjects: expectedEconomicProfileObjects.size,
            actualAuditEvents: seededAuditEvents.length,
            expectedAuditEvents: expectedAuditEventIds.size,
          })}`,
        )
      }
    } finally {
      await client.end()
    }
  }
}

const verifyRuntimeRouting = async (
  config: LocalDatabaseConfig,
): Promise<void> => {
  const targetsByDatabase = new Map(
    config.testTenants.map((target) => [target.database, target]),
  )
  const runtime = createMunicipalityDatabaseRuntime({
    platform: {
      connectionString: buildDatabaseUrl(config, config.platform),
      application_name: 'dosvit-fleet-routing-verifier',
    },
    resolveTenantConnection(route) {
      const target = targetsByDatabase.get(route.databaseName)
      if (!target || target.user !== route.databaseRole) {
        throw new Error(`Unexpected test route ${route.databaseName}`)
      }
      return {
        host: config.host,
        port: config.port,
        password: target.password,
      }
    },
  })

  try {
    const routeSequence = [
      testMunicipalities[0],
      testMunicipalities[1],
      testMunicipalities[0],
      testMunicipalities[2],
      testMunicipalities[1],
    ]
    for (const fixture of routeSequence) {
      const municipality = await runtime.resolveReadyMunicipality(
        fixture.hostname,
      )
      const legacyRoutes = municipality
        ? await runtime.listMunicipalityLegacyRoutes(municipality.id)
        : []
      const expectedEnabledFeatures = fixture.enabledFeatures.map(
        (feature: TestMunicipalitySeed['enabledFeatures'][number]) => ({
          key: feature.key,
          navigationEnabled: feature.navigationEnabled,
          navigationOrder: feature.navigationOrder,
          adminNavigationEnabled:
            feature.adminNavigationEnabled ?? feature.navigationEnabled,
          extendedNavigationEnabled: feature.extendedNavigationEnabled ?? false,
          extendedNavigationOrder: feature.extendedNavigationOrder ?? null,
        }),
      )
      if (
        !municipality ||
        municipality.id !== fixture.id ||
        municipality.logtoOrganizationId !== fixture.logtoOrganizationId ||
        JSON.stringify(municipality.enabledFeatures) !==
          JSON.stringify(expectedEnabledFeatures) ||
        JSON.stringify(legacyRoutes) !==
          JSON.stringify(
            fixture.legacyRoutes.map(({ fromPath, featureKey, toPath }) => ({
              fromPath,
              featureKey,
              toPath,
            })),
          )
      ) {
        throw new Error(
          `Runtime route mismatch for ${fixture.key}: ${JSON.stringify({
            expectedId: fixture.id,
            actualId: municipality?.id ?? null,
            expectedOrganizationId: fixture.logtoOrganizationId,
            actualOrganizationId: municipality?.logtoOrganizationId ?? null,
            expectedFeatures: expectedEnabledFeatures,
            actualFeatures: municipality?.enabledFeatures ?? null,
            expectedLegacyRoutes: fixture.legacyRoutes,
            actualLegacyRoutes: legacyRoutes,
          })}`,
        )
      }
      const storedMunicipalityId = await runtime.withTenantDatabase(
        municipality,
        async (database) => {
          const [profile] = await database.select().from(municipalityProfiles)
          return profile?.municipalityId
        },
      )
      if (storedMunicipalityId !== fixture.id) {
        throw new Error(`Runtime database crossed tenants for ${fixture.key}`)
      }
      if (
        !(await runtime.territorialUnitBelongsToMunicipality(
          fixture.id,
          fixture.territorialUnit.id,
        ))
      ) {
        throw new Error(
          `Runtime rejected the owned territorial unit for ${fixture.key}`,
        )
      }
      for (const other of testMunicipalities) {
        if (
          other.id !== fixture.id &&
          (await runtime.territorialUnitBelongsToMunicipality(
            fixture.id,
            other.territorialUnit.id,
          ))
        ) {
          throw new Error(
            `Runtime accepted ${other.key} geography for ${fixture.key}`,
          )
        }
      }
    }
  } finally {
    await runtime.close()
  }
}

const config = loadLocalDatabaseConfig()
const testMunicipalityIds = testMunicipalities.map((fixture) => fixture.id)
const plan = loadTenantMigrationPlan()
if (plan.length < 2) {
  throw new Error('Fleet proof requires at least two tenant migrations')
}

await provisionLocalDatabases(config)
await provisionLocalDatabases(config)
await migratePlatformDatabase(config)
await migratePlatformDatabase(config)
await seedTestMunicipalityRegistry(config)
await resetLocalTestTenantDatabases(config)

const emptyFleet = await inspectLocalTenantMigrationFleet(config, {
  municipalityIds: testMunicipalityIds,
})
assertFleetStates(
  emptyFleet,
  new Map(testMunicipalities.map((fixture) => [fixture.id, 'empty'])),
)

await runLocalTenantMigrationFleet(config, {
  municipalityIds: [testMunicipalities[0].id],
})
await runLocalTenantMigrationFleet(config, {
  municipalityIds: [testMunicipalities[1].id],
  migrationPlan: plan.slice(0, 1),
})

const mixedFleet = await inspectLocalTenantMigrationFleet(config, {
  municipalityIds: testMunicipalityIds,
})
assertFleetStates(
  mixedFleet,
  new Map([
    [testMunicipalities[0].id, 'current'],
    [testMunicipalities[1].id, 'behind'],
    [testMunicipalities[2].id, 'empty'],
  ]),
)

const injectedFailure = await runLocalTenantMigrationFleet(config, {
  municipalityIds: testMunicipalityIds,
  throwOnFailure: false,
  beforeMigration({ route, migration, attempt }) {
    if (
      route.municipalityId === testMunicipalities[2].id &&
      migration.id === plan[1]?.id &&
      attempt === 1
    ) {
      throw new Error('Injected deterministic fleet migration failure')
    }
  },
})
if (
  injectedFailure.failedCount !== 1 ||
  injectedFailure.tenants.find(
    ({ municipalityId }) => municipalityId === testMunicipalities[2].id,
  )?.after.kind !== 'behind'
) {
  throw new Error('Injected fleet failure was not isolated and recorded')
}

const platformClient = new Client({
  connectionString: buildDatabaseUrl(config, config.platform),
  application_name: 'dosvit-fleet-ledger-verifier',
  connectionTimeoutMillis: 5_000,
})
await platformClient.connect()

try {
  const failedLedger = await platformClient.query<{
    readonly status: string
    readonly attemptCount: number
    readonly lastError: string | null
  }>({
    text: `
      select
        status,
        attempt_count as "attemptCount",
        last_error as "lastError"
      from tenant_migration_ledger
      where municipality_id = $1
        and database_name = $2
        and migration_id = $3
    `,
    values: [
      testMunicipalities[2].id,
      config.testTenants[2].database,
      plan[1]?.id,
    ],
  })
  if (
    failedLedger.rows[0]?.status !== 'failed' ||
    failedLedger.rows[0].attemptCount !== 1 ||
    !failedLedger.rows[0].lastError?.includes('Injected deterministic')
  ) {
    throw new Error('Failed migration ledger evidence is incomplete')
  }
} finally {
  await platformClient.end()
}

const resumed = await runLocalTenantMigrationFleet(config, {
  municipalityIds: testMunicipalityIds,
})
const resumedTenant = resumed.tenants.find(
  ({ municipalityId }) => municipalityId === testMunicipalities[2].id,
)
if (
  resumed.failedCount !== 0 ||
  resumedTenant?.before.kind !== 'behind' ||
  resumedTenant.after.kind !== 'current' ||
  resumedTenant.appliedMigrationIds.length !== plan.length - 1
) {
  throw new Error('Fleet migration did not resume from the failed migration')
}

const checksumClient = new Client({
  connectionString: buildDatabaseUrl(config, config.platform),
  application_name: 'dosvit-fleet-checksum-verifier',
  connectionTimeoutMillis: 5_000,
})
await checksumClient.connect()

try {
  await checksumClient.query({
    text: `
      update tenant_migration_ledger
      set checksum = $4
      where municipality_id = $1
        and database_name = $2
        and migration_id = $3
    `,
    values: [
      testMunicipalities[1].id,
      config.testTenants[1].database,
      plan[1]?.id,
      '0'.repeat(64),
    ],
  })
  const checksumFailure = await runLocalTenantMigrationFleet(config, {
    municipalityIds: [testMunicipalities[1].id],
    throwOnFailure: false,
  })
  if (
    checksumFailure.failedCount !== 1 ||
    !checksumFailure.tenants[0]?.error?.includes('checksum mismatch')
  ) {
    throw new Error('Platform ledger checksum mismatch was not rejected')
  }
  await checksumClient.query({
    text: `
      update tenant_migration_ledger
      set checksum = $4
      where municipality_id = $1
        and database_name = $2
        and migration_id = $3
    `,
    values: [
      testMunicipalities[1].id,
      config.testTenants[1].database,
      plan[1]?.id,
      plan[1]?.checksum,
    ],
  })
} finally {
  await checksumClient.end()
}

const currentFleet = await inspectLocalTenantMigrationFleet(config, {
  municipalityIds: testMunicipalityIds,
})
assertFleetStates(
  currentFleet,
  new Map(testMunicipalities.map((fixture) => [fixture.id, 'current'])),
)

await seedTestMunicipality(config)
await insertStaleTestRows(config)
await seedTestMunicipality(config)
await verifySeededFleet(config, plan.length)
await verifyTestActorAudit(config)

await assertRoleIsolation(config)
await assertLogtoDatabasePosture(config)
await assertCannotConnect(config, config.platform, config.logto.database)
await assertCannotConnect(config, config.logto, config.platform.database)
for (const tenant of config.testTenants) {
  await assertCannotConnect(config, config.platform, tenant.database)
  await assertCannotConnect(config, tenant, config.platform.database)
  await assertCannotConnect(config, tenant, config.logto.database)
  await assertCannotConnect(config, config.logto, tenant.database)
  await assertCannotCreateInPublic(config, tenant)

  for (const otherTenant of config.testTenants) {
    if (otherTenant.database !== tenant.database) {
      await assertCannotConnect(config, tenant, otherTenant.database)
    }
  }
}
await assertCannotCreateInPublic(config, config.platform)
await verifyRuntimeRouting(config)

const finalFleet = await inspectLocalTenantMigrationFleet(config, {
  municipalityIds: testMunicipalityIds,
})
assertFleetStates(
  finalFleet,
  new Map(testMunicipalities.map((fixture) => [fixture.id, 'current'])),
)

const resumeLedgerClient = new Client({
  connectionString: buildDatabaseUrl(config, config.platform),
  application_name: 'dosvit-fleet-resume-ledger-verifier',
  connectionTimeoutMillis: 5_000,
})
await resumeLedgerClient.connect()

try {
  const resumedLedger = await resumeLedgerClient.query<{
    readonly status: string
    readonly attemptCount: number
    readonly lastError: string | null
  }>({
    text: `
      select
        status,
        attempt_count as "attemptCount",
        last_error as "lastError"
      from tenant_migration_ledger
      where municipality_id = $1
        and database_name = $2
        and migration_id = $3
    `,
    values: [
      testMunicipalities[2].id,
      config.testTenants[2].database,
      plan[1]?.id,
    ],
  })
  if (
    resumedLedger.rows[0]?.status !== 'applied' ||
    resumedLedger.rows[0].attemptCount !== 2 ||
    resumedLedger.rows[0].lastError !== null
  ) {
    throw new Error('Migration resume ledger did not converge to applied')
  }
} finally {
  await resumeLedgerClient.end()
}

console.info(
  `Verified isolated Logto database and 3-database municipality fleet: empty/current/behind, injected failure+resume, checksum rejection, credential isolation, and canonical reset (${plan.length} migrations each)`,
)
