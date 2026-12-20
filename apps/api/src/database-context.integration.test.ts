import { createAppealsTestFixture } from '@dosvit/appeals/server/test-fixture'
import type { LogtoOrganizationTokenVerifier } from '@dosvit/auth-logto'
import { broadcastsFeatureDefinition } from '@dosvit/broadcasts/definition'
import { createBroadcastsTestFixture } from '@dosvit/broadcasts/server/test-fixture'
import { budgetSimulatorFeatureDefinition } from '@dosvit/budget-simulator/definition'
import { createBudgetSimulatorTestFixture } from '@dosvit/budget-simulator/server/test-fixture'
import { createCalendarTestFixture } from '@dosvit/calendar/server/test-fixture'
import type { contract } from '@dosvit/contracts'
import type { BroadcastVideoCreateInput } from '@dosvit/contracts/broadcasts'
import type { DocumentWrite } from '@dosvit/contracts/documents'
import type {
  EnterpriseDetail,
  EnterpriseWrite,
} from '@dosvit/contracts/enterprises-registry'
import type { LinksCreateInput } from '@dosvit/contracts/links'
import type {
  MemberProfileAddress,
  MemberProfileAddressWrite,
} from '@dosvit/contracts/member-profile'
import {
  emptyNewsTiptapDocument,
  type NewsArticleWrite,
} from '@dosvit/contracts/news'
import { notificationManagementPermission } from '@dosvit/contracts/notifications'
import { collectManagedImageObjectIds } from '@dosvit/contracts/rich-text'
import { emptyTiptapDocument } from '@dosvit/contracts/static-pages'
import { createTenantAuditEventRepository } from '@dosvit/database/audit'
import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { createTenantActorProjectionRepository } from '@dosvit/database/tenant-actors'
import {
  auditEvents,
  budgetSimulatorSettings,
  calendarEventInlineImages,
  genderEqualitySections,
  genderEqualitySettings,
  memberProfiles,
  municipalityFeedback,
  newsArticleInlineImages,
  notificationRequests,
  notificationSuppressions,
  openBudgetSettings,
  prozorroTenderImportRuns,
  prozorroTenderSettings,
} from '@dosvit/database/tenant-schema'
import { testMunicipality } from '@dosvit/database/test-municipality'
import { testMunicipalities } from '@dosvit/database/test-municipality-fleet'
import { documentsFeatureDefinition } from '@dosvit/documents/definition'
import { createDocumentsTestFixture } from '@dosvit/documents/server/test-fixture'
import { economicProfileFeatureDefinition } from '@dosvit/economic-profile/definition'
import { economicProfileSections } from '@dosvit/economic-profile/server/schema'
import { createEconomicProfileTestFixture } from '@dosvit/economic-profile/server/test-fixture'
import { enterprisesRegistryFeatureDefinition } from '@dosvit/enterprises-registry/definition'
import { createDrizzleEnterprisesRegistryRepository } from '@dosvit/enterprises-registry/server'
import { createEnterprisesRegistryTestFixture } from '@dosvit/enterprises-registry/server/test-fixture'
import { genderEqualityFeatureDefinition } from '@dosvit/gender-equality/definition'
import { createGenderEqualityTestFixture } from '@dosvit/gender-equality/server/test-fixture'
import { createInvestmentProjectsTestFixture } from '@dosvit/invest-projects/server/test-fixture'
import { createJobsTestFixture } from '@dosvit/jobs-feature/server/test-fixture'
import { createLandingTestFixture } from '@dosvit/landing/server/test-fixture'
import { linksFeatureDefinition } from '@dosvit/links/definition'
import { createLinksTestFixture } from '@dosvit/links/server/test-fixture'
import { municipalityProfileFeatureDefinition } from '@dosvit/municipality-profile/definition'
import { createDrizzleMunicipalityProfileRepository } from '@dosvit/municipality-profile/server'
import { createMunicipalityProfileTestFixture } from '@dosvit/municipality-profile/server/test-fixture'
import { newsFeatureDefinition } from '@dosvit/news/definition'
import { createDrizzleNewsRepository } from '@dosvit/news/server'
import { createNewsTestFixture } from '@dosvit/news/server/test-fixture'
import { createDrizzleNotificationAdministrationRepository } from '@dosvit/notification-delivery/administration'
import { inspectDrizzleNotificationQueue } from '@dosvit/notification-delivery/drizzle-repository'
import { openBudgetFeatureDefinition } from '@dosvit/open-budget/definition'
import { createOpenBudgetTestFixture } from '@dosvit/open-budget/server/test-fixture'
import { createPetitionsTestFixture } from '@dosvit/petitions/server/test-fixture'
import { prozorroTendersFeatureDefinition } from '@dosvit/prozorro-tenders/definition'
import { runProzorroTendersImport } from '@dosvit/prozorro-tenders/server'
import { createProzorroTendersTestFixture } from '@dosvit/prozorro-tenders/server/test-fixture'
import { createPublicDiscussionsTestFixture } from '@dosvit/public-discussions/server/test-fixture'
import { staticPagesFeatureDefinition } from '@dosvit/static-pages/definition'
import {
  createDrizzleStaticPagesRepository,
  sanitizeStaticPageRichText,
} from '@dosvit/static-pages/server'
import { createStaticPagesTestFixture } from '@dosvit/static-pages/server/test-fixture'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'
import type { ContractRouterClient } from '@orpc/contract'
import { eq, inArray, sql } from 'drizzle-orm'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  createDatabaseContextFactory,
  createLocalDatabaseRuntime,
  municipalityHostnameHeader,
} from './database-context'
import { createRpcFetch, requestIdHeader } from './http'
import { projectModules } from './municipality-import/modules'

const temporaryFeatures = [
  {
    key: 'test-bootstrap-before',
    navigationEnabled: false,
    navigationOrder: 5,
  },
  {
    key: 'test-bootstrap-after',
    navigationEnabled: true,
    navigationOrder: 20,
  },
] as const
let expectedEnabledFeatures: readonly {
  readonly key: string
  readonly navigationEnabled: boolean
  readonly navigationOrder: number
}[] = []
let expectedOrganizationId = ''
const seededMunicipalityProfile = createMunicipalityProfileTestFixture(
  testMunicipality.id,
  testMunicipality.name,
  testMunicipality.shortName,
  testMunicipality.seededAt,
)

const databaseConfig = loadLocalDatabaseConfig()
const platformClient = new Client({
  connectionString: buildDatabaseUrl(databaseConfig, databaseConfig.platform),
  application_name: 'dosvit-api-bootstrap-integration-test',
  connectionTimeoutMillis: 5_000,
})
const runtime = createLocalDatabaseRuntime()
const integrationImagorConfig = {
  baseUrl: 'https://imagor.integration.example.test',
  mode: 'unsafe-local',
} as const
const createContext = createDatabaseContextFactory(
  runtime,
  undefined,
  undefined,
  integrationImagorConfig,
)
const rpcFetch = createRpcFetch(createContext, () =>
  runtime.checkPlatformConnection(),
)
const link = new RPCLink({
  url: 'http://127.0.0.1:4000/rpc',
  headers: {
    [municipalityHostnameHeader]: testMunicipality.hostname,
  },
  fetch: (request) => rpcFetch(request),
})
const client: ContractRouterClient<typeof contract> = createORPCClient(link)
let platformConnected = false

const toEnterpriseWrite = (enterprise: EnterpriseDetail): EnterpriseWrite => ({
  slug: enterprise.slug,
  title: enterprise.title,
  sectorId: enterprise.sector.id,
  ownershipTypeId: enterprise.ownershipType.id,
  propertyType: enterprise.propertyType,
  edrpou: enterprise.edrpou,
  employeeCount: enterprise.employeeCount,
  managerName: enterprise.managerName,
  description: enterprise.description,
  phones: [...enterprise.phones],
  emails: [...enterprise.emails],
  website: enterprise.website,
  address: { ...enterprise.address },
  schedule: enterprise.schedule.map((entry) => ({ ...entry })),
  offerings: enterprise.offerings.map((offering) => ({
    id: offering.id,
    kind: offering.kind,
    status: offering.status,
    title: offering.title,
    description: offering.description,
    sortOrder: offering.sortOrder,
  })),
  mainImage: enterprise.mainImage
    ? {
        id: enterprise.mainImage.id,
        objectId: enterprise.mainImage.object.id,
        caption: enterprise.mainImage.caption,
        sortOrder: enterprise.mainImage.sortOrder,
      }
    : null,
  gallery: enterprise.gallery.map((asset) => ({
    id: asset.id,
    objectId: asset.object.id,
    caption: asset.caption,
    sortOrder: asset.sortOrder,
  })),
  attachments: enterprise.attachments.map((asset) => ({
    id: asset.id,
    objectId: asset.object.id,
    caption: asset.caption,
    sortOrder: asset.sortOrder,
  })),
  relatedDocumentIds: [...enterprise.relatedDocumentIds],
})

const writableMemberAddress = (
  address: MemberProfileAddress | null,
): MemberProfileAddressWrite | null => {
  if (!address) return null
  if (address.provider === 'photon') return { ...address, provider: 'photon' }
  if (address.provider === 'manual') return { ...address, provider: 'manual' }
  return null
}

const createAuthenticatedClient = (
  requestId: string,
  scopes: readonly string[] = [
    municipalityProfileFeatureDefinition.writePermission,
    staticPagesFeatureDefinition.permissions.write,
  ],
): ContractRouterClient<typeof contract> => {
  const tokenVerifier: LogtoOrganizationTokenVerifier = {
    async verify(_token, organizationId) {
      return {
        subject: testMunicipality.actor.subject,
        organizationId,
        scopes,
      }
    },
  }
  const authenticatedFetch = createRpcFetch(
    createDatabaseContextFactory(
      runtime,
      { testOrganizationToken: tokenVerifier },
      undefined,
      integrationImagorConfig,
    ),
    () => runtime.checkPlatformConnection(),
  )
  const authenticatedLink = new RPCLink({
    url: 'http://127.0.0.1:4000/rpc',
    headers: {
      authorization: 'Bearer audit-integration-token',
      [municipalityHostnameHeader]: testMunicipality.hostname,
      [requestIdHeader]: requestId,
    },
    fetch: (request) => authenticatedFetch(request),
  })

  return createORPCClient(authenticatedLink)
}

beforeAll(async () => {
  await platformClient.connect()
  platformConnected = true

  for (const feature of temporaryFeatures) {
    await platformClient.query({
      text: `
        insert into municipality_features (
          municipality_id,
          feature_key,
          enabled,
          navigation_enabled,
          navigation_order,
          created_at,
          updated_at
        )
        values ($1, $2, true, $3, $4, $5, $5)
        on conflict (municipality_id, feature_key)
        do update set
          enabled = excluded.enabled,
          navigation_enabled = excluded.navigation_enabled,
          navigation_order = excluded.navigation_order,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at
      `,
      values: [
        testMunicipality.id,
        feature.key,
        feature.navigationEnabled,
        feature.navigationOrder,
        testMunicipality.seededAt,
      ],
    })
  }

  const resolvedMunicipality = await runtime.resolveReadyMunicipality(
    testMunicipality.hostname,
  )
  if (!resolvedMunicipality?.logtoOrganizationId) {
    throw new Error(
      'The test municipality must have a live Logto organization mapping.',
    )
  }
  expectedEnabledFeatures = resolvedMunicipality.enabledFeatures
  expectedOrganizationId = resolvedMunicipality.logtoOrganizationId
})

afterAll(async () => {
  try {
    if (platformConnected) {
      await platformClient.query({
        text: `
          delete from municipality_features
          where municipality_id = $1
            and feature_key = any($2::text[])
        `,
        values: [
          testMunicipality.id,
          temporaryFeatures.map((feature) => feature.key),
        ],
      })
    }
  } finally {
    await Promise.allSettled([
      runtime.close(),
      platformConnected ? platformClient.end() : Promise.resolve(),
    ])
  }
})

describe('database-backed API context', () => {
  it('replaces the seeded service tree and interlinked directories in a transaction', async () => {
    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality) throw new Error('Missing test municipality')
    const rollback = new Error('Roll back the import fixture')
    await runtime.withTenantDatabase(municipality, async (database) => {
      await expect(
        database.transaction(async (tx) => {
          const sections = await tx.execute(
            sql`select id from service_catalog_sections where parent_id is not null and icon_key is null`,
          )
          expect(sections.rows.length).toBeGreaterThan(0)
          await projectModules(
            tx,
            [
              'community-structure',
              'documents',
              'enterprises-registry',
              'services',
              'calendar',
              'news',
              'jobs',
              'survey',
              'public-discussions',
            ],
            new Date().toISOString(),
            [],
            () => {},
          )
          const remaining = await tx.execute(
            sql`select id from service_catalog_sections`,
          )
          expect(remaining.rows).toHaveLength(0)
          throw rollback
        }),
      ).rejects.toBe(rollback)
    })
  })

  it('reports ready when the platform database is reachable', async () => {
    const response = await rpcFetch(
      new Request('http://127.0.0.1:4000/health/ready', {
        headers: {
          [requestIdHeader]: 'database-readiness-integration-test',
        },
      }),
    )

    expect(response.status).toBe(200)
    expect(response.headers.get(requestIdHeader)).toBe(
      'database-readiness-integration-test',
    )
    await expect(response.json()).resolves.toEqual({ status: 'ready' })
  })

  it('persists tenant-local notification operations with redacted atomic audit attribution', async () => {
    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality?.logtoOrganizationId) {
      throw new Error('Notification test municipality route disappeared')
    }
    const organizationId = municipality.logtoOrganizationId

    const suffix = crypto.randomUUID().slice(0, 8)
    const recipientEmail = `notification-admin-${suffix}@example.test`
    const rollbackRecipientEmail = `notification-rollback-${suffix}@example.test`
    const createdAt = new Date(Date.now() - 60_000)
    const retryRequestId = crypto.randomUUID()
    const suppressionRequestId = crypto.randomUUID()
    const rollbackRequestId = crypto.randomUUID()
    const futureRequestId = crypto.randomUUID()
    const expiredLeaseRequestId = crypto.randomUUID()
    const requestIds = {
      retry: `notification-retry-${suffix}`,
      cancel: `notification-cancel-${suffix}`,
      suppress: `notification-suppress-${suffix}`,
      lift: `notification-lift-${suffix}`,
      duplicate: `notification-duplicate-${suffix}`,
      rollback: `notification-rollback-${suffix}`,
    } as const
    const requestRow = (
      id: string,
      idempotencyKey: string,
      state: 'failed' | 'pending',
      email = recipientEmail,
    ) => ({
      id,
      featureKey: 'petitions',
      templateKey: 'petition-published',
      templateVersion: 1,
      recipientEmail: email,
      recipientDisplayName: 'Вигадана одержувачка',
      payload: { privateMarker: `must-not-enter-audit-${suffix}` },
      idempotencyKey,
      state,
      attemptCount: state === 'failed' ? 1 : 0,
      availableAt: createdAt,
      leaseToken: null,
      leaseUntil: null,
      providerMessageId: null,
      lastErrorCode: state === 'failed' ? 'smtp-unavailable' : null,
      deliveredAt: null,
      createdAt,
      updatedAt: createdAt,
    })

    const queueObservedAt = new Date()
    const baselineQueue = await runtime.withTenantDatabase(
      municipality,
      (database) => inspectDrizzleNotificationQueue(database, queueObservedAt),
    )
    await runtime.withTenantDatabase(municipality, (database) =>
      database.insert(notificationRequests).values([
        requestRow(
          retryRequestId,
          `notification-admin:${suffix}:retry`,
          'failed',
        ),
        requestRow(
          suppressionRequestId,
          `notification-admin:${suffix}:suppress`,
          'pending',
        ),
        requestRow(
          rollbackRequestId,
          `notification-admin:${suffix}:rollback`,
          'pending',
          rollbackRecipientEmail,
        ),
        {
          ...requestRow(
            futureRequestId,
            `notification-admin:${suffix}:future`,
            'pending',
          ),
          availableAt: new Date(queueObservedAt.getTime() + 60 * 60 * 1_000),
        },
        {
          ...requestRow(
            expiredLeaseRequestId,
            `notification-admin:${suffix}:expired-lease`,
            'pending',
          ),
          state: 'processing',
          attemptCount: 1,
          leaseToken: crypto.randomUUID(),
          leaseUntil: new Date(queueObservedAt.getTime() - 30_000),
        },
      ]),
    )

    try {
      const queue = await runtime.withTenantDatabase(municipality, (database) =>
        inspectDrizzleNotificationQueue(database, queueObservedAt),
      )
      expect(queue.readyCount).toBe(baselineQueue.readyCount + 3)
      expect(queue.oldestReadyAt?.getTime()).toBeLessThanOrEqual(
        createdAt.getTime(),
      )

      const retryClient = createAuthenticatedClient(requestIds.retry, [
        notificationManagementPermission,
      ])
      const listed = await retryClient.notifications.listRequests({
        page: 1,
        pageSize: 10,
        states: ['failed'],
        recipientQuery: recipientEmail,
      })
      expect(listed.items).toHaveLength(1)
      expect(listed.items[0]).toMatchObject({
        id: retryRequestId,
        recipientEmail,
        state: 'failed',
      })
      expect(JSON.stringify(listed)).not.toContain(
        `must-not-enter-audit-${suffix}`,
      )

      await expect(
        retryClient.notifications.retryRequest({ requestId: retryRequestId }),
      ).resolves.toEqual({ success: true })
      await expect(
        createAuthenticatedClient(requestIds.cancel, [
          notificationManagementPermission,
        ]).notifications.cancelRequest({ requestId: retryRequestId }),
      ).resolves.toEqual({ success: true })

      const createdSuppression = await createAuthenticatedClient(
        requestIds.suppress,
        [notificationManagementPermission],
      ).notifications.createSuppression({
        recipientEmail,
        featureKey: 'petitions',
        templateKey: 'petition-published',
        reasonCode: 'manual-suppression',
      })
      expect(createdSuppression).toMatchObject({
        recipientEmail,
        featureKey: 'petitions',
        templateKey: 'petition-published',
        liftedAt: null,
      })
      await expect(
        createAuthenticatedClient(requestIds.duplicate, [
          notificationManagementPermission,
        ]).notifications.createSuppression({
          recipientEmail,
          featureKey: 'petitions',
          templateKey: 'petition-published',
          reasonCode: 'manual-suppression',
        }),
      ).rejects.toMatchObject({ code: 'CONFLICT' })
      await expect(
        createAuthenticatedClient(requestIds.lift, [
          notificationManagementPermission,
        ]).notifications.liftSuppression({
          suppressionId: createdSuppression.id,
        }),
      ).resolves.toEqual({ success: true })

      const successfulRequestIds = [
        requestIds.retry,
        requestIds.cancel,
        requestIds.suppress,
        requestIds.lift,
      ]
      const [storedRequests, storedAudits, storedSuppressions] =
        await runtime.withTenantDatabase(municipality, async (database) =>
          Promise.all([
            database
              .select()
              .from(notificationRequests)
              .where(
                inArray(notificationRequests.id, [
                  retryRequestId,
                  suppressionRequestId,
                ]),
              ),
            database
              .select()
              .from(auditEvents)
              .where(inArray(auditEvents.requestId, successfulRequestIds)),
            database
              .select()
              .from(notificationSuppressions)
              .where(eq(notificationSuppressions.id, createdSuppression.id)),
          ]),
        )
      expect(
        new Map(storedRequests.map((request) => [request.id, request.state])),
      ).toEqual(
        new Map([
          [retryRequestId, 'cancelled'],
          [suppressionRequestId, 'suppressed'],
        ]),
      )
      expect(storedSuppressions[0]?.liftedAt).not.toBeNull()
      expect(storedAudits.map((event) => event.action).sort()).toEqual([
        'notifications.request.cancelled',
        'notifications.request.retried',
        'notifications.suppression.created',
        'notifications.suppression.lifted',
      ])
      for (const audit of storedAudits) {
        expect(audit).toMatchObject({
          municipalityId: municipality.id,
          actorId: testMunicipality.actor.id,
          actorSubject: testMunicipality.actor.subject,
          actorOrganizationId: organizationId,
          featureKey: 'notifications',
        })
      }
      expect(JSON.stringify(storedAudits)).not.toContain(recipientEmail)
      expect(JSON.stringify(storedAudits)).not.toContain(
        `must-not-enter-audit-${suffix}`,
      )

      const rollbackFailure = `notification audit rollback ${suffix}`
      await runtime.withTenantDatabase(municipality, async (database) => {
        const scope = {
          municipalityId: municipality.id,
          organizationId,
        }
        const repository = createDrizzleNotificationAdministrationRepository(
          database,
          {
            municipalityId: municipality.id,
            createAuditWriter: (transaction) => {
              const writer = createTenantAuditEventRepository(
                transaction,
                scope,
              )
              return {
                async append(event) {
                  await writer.append(event)
                  throw new Error(rollbackFailure)
                },
              }
            },
          },
        )
        await expect(
          repository.cancelRequest(rollbackRequestId, {
            actor: {
              id: testMunicipality.actor.id,
              municipalityId: '00000000-0000-4000-8000-000000000101',
              subject: testMunicipality.actor.subject,
              organizationId,
              displayName: testMunicipality.actor.displayName,
            },
            requestId: `${requestIds.rollback}-cross-tenant`,
            occurredAt: new Date(),
          }),
        ).rejects.toThrow(/another municipality database/u)
        await expect(
          repository.cancelRequest(rollbackRequestId, {
            actor: {
              id: testMunicipality.actor.id,
              municipalityId: municipality.id,
              subject: testMunicipality.actor.subject,
              organizationId,
              displayName: testMunicipality.actor.displayName,
            },
            requestId: requestIds.rollback,
            occurredAt: new Date(),
          }),
        ).rejects.toThrow(rollbackFailure)

        const [rolledBackRequest, rolledBackAudits] = await Promise.all([
          database
            .select({ state: notificationRequests.state })
            .from(notificationRequests)
            .where(eq(notificationRequests.id, rollbackRequestId)),
          database
            .select()
            .from(auditEvents)
            .where(eq(auditEvents.requestId, requestIds.rollback)),
        ])
        expect(rolledBackRequest).toEqual([{ state: 'pending' }])
        expect(rolledBackAudits).toEqual([])
      })
    } finally {
      await runtime.withTenantDatabase(municipality, async (database) => {
        await database
          .delete(notificationSuppressions)
          .where(eq(notificationSuppressions.recipientEmail, recipientEmail))
        await database
          .delete(notificationRequests)
          .where(
            inArray(notificationRequests.id, [
              retryRequestId,
              suppressionRequestId,
              rollbackRequestId,
              futureRequestId,
              expiredLeaseRequestId,
            ]),
          )
      })
    }
  })

  it('reads and writes Economic Profile through the tenant-bound API context', async () => {
    const publicCategory = await client.economicProfile.getCategory({
      category: 'general',
    })
    expect(publicCategory.category).toBe('general')
    expect(publicCategory.sections).toHaveLength(3)
    expect(JSON.stringify(publicCategory)).toContain(testMunicipality.name)

    const requestId = `economic-profile-api-${crypto.randomUUID()}`
    const authenticatedClient = createAuthenticatedClient(requestId, [
      economicProfileFeatureDefinition.permissions.read,
      economicProfileFeatureDefinition.permissions.write,
    ])
    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality) {
      throw new Error('Economic Profile test municipality disappeared')
    }
    const original = await runtime.withTenantDatabase(
      municipality,
      async (database) => {
        const [row] = await database
          .select()
          .from(economicProfileSections)
          .where(eq(economicProfileSections.key, 'general'))
          .limit(1)
        if (!row) {
          throw new Error('Seeded Economic Profile general section disappeared')
        }
        return row
      },
    )

    try {
      const section =
        await authenticatedClient.economicProfile.admin.getSection({
          key: 'general',
        })
      if (section.payload.kind !== 'general') {
        throw new Error('Economic Profile general payload was not preserved')
      }
      const updated =
        await authenticatedClient.economicProfile.admin.saveSection({
          key: 'general',
          payloadVersion: 1,
          expectedRevision: section.revision,
          payload: {
            ...section.payload,
            legalEntitiesCount: section.payload.legalEntitiesCount,
          },
        })
      expect(updated.revision).toBe(section.revision + 1)
    } finally {
      await runtime.withTenantDatabase(municipality, (database) =>
        database
          .update(economicProfileSections)
          .set({
            payloadVersion: original.payloadVersion,
            payload: original.payload,
            isVisible: original.isVisible,
            revision: original.revision,
            createdAt: original.createdAt,
            updatedAt: original.updatedAt,
          })
          .where(eq(economicProfileSections.key, original.key)),
      )
    }
  })

  it('returns bootstrap data with enabled features in navigation order', async () => {
    const bootstrap = await client.platform.bootstrap({})

    expect(bootstrap).toEqual({
      municipality: {
        id: testMunicipality.id,
        key: testMunicipality.key,
        name: testMunicipality.name,
        shortName: testMunicipality.shortName,
        regionName: testMunicipality.regionName,
        timezone: testMunicipality.timezone,
        locale: 'uk-UA',
        theme: testMunicipality.theme,
        hostname: testMunicipality.hostname,
        organizationId: expectedOrganizationId,
        branding: {
          metaTitle: testMunicipality.branding.metaTitle,
          metaDescription: testMunicipality.branding.metaDescription,
          logoUrl: expect.stringContaining(
            'imagor.integration.example.test/unsafe/',
          ),
          shareImageUrl: expect.stringContaining(
            'imagor.integration.example.test/unsafe/',
          ),
        },
      },
      navigation: {
        menuEnabled: true,
        defaultFeatureKey: testMunicipality.defaultFeatureKey,
        enabledFeatures: expectedEnabledFeatures,
      },
    })
  })

  it('returns one exact seeded municipality redirect without cross-tenant data', async () => {
    const [expected] = testMunicipality.legacyRoutes
    if (!expected) throw new Error('The test municipality redirect is missing')

    await expect(
      client.platform.legacyRedirect({ fromPath: expected.fromPath }),
    ).resolves.toEqual({
      redirect: {
        fromPath: expected.fromPath,
        featureKey: expected.featureKey,
        toPath: expected.toPath,
      },
    })
    await expect(
      client.platform.legacyRedirect({ fromPath: '/not-a-seeded-route' }),
    ).resolves.toEqual({ redirect: null })
  })

  it('resolves the hostname and reads the profile from its tenant database', async () => {
    const profile = await client.municipalityProfile.get({})

    expect(profile).toMatchObject({
      municipalityId: testMunicipality.id,
      name: testMunicipality.name,
      shortName: testMunicipality.shortName,
      description: seededMunicipalityProfile.profile.description,
      email: testMunicipality.profile.email,
      phone: testMunicipality.profile.phone,
      addressLine: testMunicipality.profile.addressLine,
      latitude: Number(testMunicipality.profile.latitude),
      longitude: Number(testMunicipality.profile.longitude),
      chief: {
        slug: 'holova-vyhadanoi-hromady',
        name: 'Прикладенко Олена Тестівна',
        photo: {
          mediaType: 'image/jpeg',
          imageUrl: expect.stringContaining('imagor.integration.example.test'),
        },
      },
      createdAt: testMunicipality.seededAt.toISOString(),
      updatedAt: expect.any(String),
    })
  })

  it('persists anonymous feedback and a Tiptap staff response through the API', async () => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const subject = `Вигадане інтеграційне звернення ${suffix}`
    const receipt = await client.municipalityProfile.feedback.submit({
      name: 'Вигадана Інтеграційна Мешканка',
      email: `feedback-${suffix}@example.test`,
      subject,
      message: 'Повністю вигадане повідомлення для інтеграційної перевірки.',
      attachmentObjectIds: [],
      personalDataConsent: true,
    })
    const updateRequestId = `feedback-rich-comment-${suffix}`
    const adminClient = createAuthenticatedClient(updateRequestId, [
      municipalityProfileFeatureDefinition.permissions.feedbackRead,
      municipalityProfileFeatureDefinition.permissions.feedbackManage,
    ])
    const staffComment = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Опрацьовано у вигаданому інтеграційному сценарії.',
              marks: [{ type: 'bold' }],
            },
          ],
        },
      ],
    } as const

    try {
      const inbox = await adminClient.municipalityProfile.feedback.admin.list({
        page: 1,
        pageSize: 20,
        search: subject,
      })
      expect(inbox.items).toEqual([
        expect.objectContaining({
          id: receipt.id,
          subject,
          status: 'new',
          hasStaffComment: false,
        }),
      ])

      await expect(
        adminClient.municipalityProfile.feedback.admin.update({
          id: receipt.id,
          status: 'processed',
          staffComment,
        }),
      ).resolves.toMatchObject({
        id: receipt.id,
        status: 'processed',
        staffComment,
      })
      await expect(
        adminClient.municipalityProfile.feedback.admin.get({ id: receipt.id }),
      ).resolves.toMatchObject({ staffComment })
    } finally {
      const municipality = await runtime.resolveReadyMunicipality(
        testMunicipality.hostname,
      )
      if (municipality) {
        await runtime.withTenantDatabase(municipality, async (database) => {
          await database
            .delete(municipalityFeedback)
            .where(eq(municipalityFeedback.id, receipt.id))
        })
      }
    }
  })

  it('serves, searches, and audits the municipality-local member profile without exposing actor ids', async () => {
    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality)
      throw new Error('Member-profile municipality disappeared')
    const requestId = `member-profile-api-${crypto.randomUUID()}`
    const authenticatedClient = createAuthenticatedClient(requestId, [
      'member-profile:self',
      'member-profile:read-admin',
    ])
    const original = await runtime.withTenantDatabase(
      municipality,
      async (database) => {
        const [row] = await database
          .select()
          .from(memberProfiles)
          .where(eq(memberProfiles.actorId, testMunicipality.actor.id))
          .limit(1)
        if (!row) throw new Error('Seeded member profile disappeared')
        return row
      },
    )
    const testStatus = `Вигаданий інтеграційний статус ${crypto.randomUUID()}`

    try {
      const profile = await authenticatedClient.memberProfile.me.get({})
      expect(profile).toMatchObject({
        id: original.id,
        displayName: testMunicipality.actor.displayName,
        birthDate: '1988-04-12',
      })
      expect(profile).not.toHaveProperty('actorId')

      const picker = await authenticatedClient.memberProfile.admin.search({
        query: testMunicipality.actor.email,
        page: 1,
        pageSize: 20,
      })
      expect(picker.items).toHaveLength(1)
      expect(picker.items[0]).toMatchObject({
        memberProfileId: original.id,
        displayName: testMunicipality.actor.displayName,
      })
      expect(picker.items[0]).not.toHaveProperty('actorId')
      expect(picker.items[0]).not.toHaveProperty('birthDate')
      expect(picker.items[0]).not.toHaveProperty('registrationAddress')

      const updated = await authenticatedClient.memberProfile.me.update({
        expectedRevision: profile.revision,
        birthDate: profile.birthDate,
        registrationAddress: writableMemberAddress(profile.registrationAddress),
        livingAddress: writableMemberAddress(profile.livingAddress),
        socialStatus: testStatus,
        preferentialCategory: profile.preferentialCategory,
      })
      expect(updated).toMatchObject({
        socialStatus: testStatus,
        revision: profile.revision + 1,
      })

      const [event] = await runtime.withTenantDatabase(
        municipality,
        (database) =>
          database
            .select()
            .from(auditEvents)
            .where(eq(auditEvents.requestId, requestId))
            .limit(1),
      )
      expect(event).toMatchObject({
        featureKey: 'member-profile',
        action: 'member-profile.updated',
        targetId: original.id,
      })
      expect(event?.details).toMatchObject({
        changedFields: ['socialStatus'],
        previousRevision: profile.revision,
        revision: profile.revision + 1,
      })
      expect(JSON.stringify(event?.details)).not.toContain(testStatus)
    } finally {
      await runtime.withTenantDatabase(municipality, (database) =>
        database
          .update(memberProfiles)
          .set({
            birthDate: original.birthDate,
            registrationAddress: original.registrationAddress,
            livingAddress: original.livingAddress,
            socialStatus: original.socialStatus,
            preferentialCategory: original.preferentialCategory,
            revision: original.revision,
            createdAt: original.createdAt,
            updatedAt: original.updatedAt,
          })
          .where(eq(memberProfiles.id, original.id)),
      )
    }
  })

  it('routes every fictional municipality to its own tenant database', async () => {
    for (const municipality of testMunicipalities) {
      const profileFixture = createMunicipalityProfileTestFixture(
        municipality.id,
        municipality.name,
        municipality.shortName,
        municipality.seededAt,
      )
      const municipalityLink = new RPCLink({
        url: 'http://127.0.0.1:4000/rpc',
        headers: {
          [municipalityHostnameHeader]: municipality.hostname,
        },
        fetch: (request) => rpcFetch(request),
      })
      const municipalityClient: ContractRouterClient<typeof contract> =
        createORPCClient(municipalityLink)

      await expect(
        municipalityClient.municipalityProfile.get({}),
      ).resolves.toMatchObject({
        municipalityId: municipality.id,
        name: municipality.name,
        description: profileFixture.profile.description,
      })
    }
  })

  it('enforces Economic Profile enablement for every fictional municipality', async () => {
    for (const municipality of testMunicipalities) {
      const fixture = createEconomicProfileTestFixture(
        municipality.id,
        municipality.name,
        municipality.territorialUnit,
        municipality.seededAt,
      )
      const municipalityClient: ContractRouterClient<typeof contract> =
        createORPCClient(
          new RPCLink({
            url: 'http://127.0.0.1:4000/rpc',
            headers: {
              [municipalityHostnameHeader]: municipality.hostname,
            },
            fetch: (request) => rpcFetch(request),
          }),
        )
      const categoryRequest = municipalityClient.economicProfile.getCategory({
        category: 'general',
      })

      if (!fixture.featureEnabled) {
        await expect(categoryRequest).rejects.toMatchObject({
          code: 'NOT_FOUND',
        })
        continue
      }

      const category = await categoryRequest
      expect(category.category).toBe('general')
      expect(JSON.stringify(category)).toContain(municipality.name)
    }
  })

  it('routes Investment Projects only for the enabled fictional municipality', async () => {
    for (const municipality of testMunicipalities) {
      const fixture = createInvestmentProjectsTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const municipalityClient: ContractRouterClient<typeof contract> =
        createORPCClient(
          new RPCLink({
            url: 'http://127.0.0.1:4000/rpc',
            headers: {
              [municipalityHostnameHeader]: municipality.hostname,
            },
            fetch: (request) => rpcFetch(request),
          }),
        )
      const request = municipalityClient.investmentProjects.list({})

      if (!fixture.featureEnabled) {
        await expect(request).rejects.toMatchObject({ code: 'NOT_FOUND' })
        continue
      }

      const result = await request
      expect(result.total).toBe(3)
      expect(result.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            slug: 'velykyi-testovyi-tsentr',
            budgetAmount: '3000000000',
          }),
        ]),
      )
    }
  })

  it('routes Public Discussions only for enabled fictional municipalities', async () => {
    for (const municipality of testMunicipalities) {
      const fixture = createPublicDiscussionsTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const municipalityClient: ContractRouterClient<typeof contract> =
        createORPCClient(
          new RPCLink({
            url: 'http://127.0.0.1:4000/rpc',
            headers: {
              [municipalityHostnameHeader]: municipality.hostname,
            },
            fetch: (request) => rpcFetch(request),
          }),
        )
      const request = municipalityClient.publicDiscussions.overview({})

      if (!fixture.featureEnabled) {
        await expect(request).rejects.toMatchObject({ code: 'NOT_FOUND' })
        continue
      }

      await expect(request).resolves.toMatchObject({
        aboutHtml: fixture.settings.aboutHtml,
      })
    }
  })

  it('routes Appeals only for enabled fictional municipalities', async () => {
    for (const municipality of testMunicipalities) {
      const fixture = createAppealsTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const municipalityClient: ContractRouterClient<typeof contract> =
        createORPCClient(
          new RPCLink({
            url: 'http://127.0.0.1:4000/rpc',
            headers: {
              [municipalityHostnameHeader]: municipality.hostname,
            },
            fetch: (request) => rpcFetch(request),
          }),
        )
      const request = municipalityClient.appeals.public.overview({})

      if (!fixture.featureEnabled) {
        await expect(request).rejects.toMatchObject({ code: 'NOT_FOUND' })
        continue
      }

      await expect(request).resolves.toMatchObject({
        rules: { contentHtml: fixture.settings.rules.contentHtml },
        statistics: {
          publicAppeals: expect.any(Number),
          resolvedAppeals: expect.any(Number),
        },
      })
    }
  })

  it('routes Petitions only for enabled fictional municipalities', async () => {
    for (const municipality of testMunicipalities) {
      const fixture = createPetitionsTestFixture(municipality.id)
      const municipalityClient: ContractRouterClient<typeof contract> =
        createORPCClient(
          new RPCLink({
            url: 'http://127.0.0.1:4000/rpc',
            headers: {
              [municipalityHostnameHeader]: municipality.hostname,
            },
            fetch: (request) => rpcFetch(request),
          }),
        )
      const request = municipalityClient.petitions.public.overview({})

      if (!fixture.featureEnabled) {
        await expect(request).rejects.toMatchObject({ code: 'NOT_FOUND' })
        continue
      }

      await expect(request).resolves.toMatchObject({
        consent: { version: fixture.settings.consent.version },
        statistics: {
          publicPetitions: expect.any(Number),
          signatures: expect.any(Number),
        },
      })
    }
  })

  it('routes Jobs only for enabled fictional municipalities', async () => {
    for (const municipality of testMunicipalities) {
      const fixture = createJobsTestFixture(
        municipality.id,
        municipality.name,
        {
          id: municipality.territorialUnit.id,
          label: municipality.territorialUnit.name,
        },
        municipality.seededAt,
      )
      const municipalityClient: ContractRouterClient<typeof contract> =
        createORPCClient(
          new RPCLink({
            url: 'http://127.0.0.1:4000/rpc',
            headers: {
              [municipalityHostnameHeader]: municipality.hostname,
            },
            fetch: (request) => rpcFetch(request),
          }),
        )
      const request = municipalityClient.jobs.vacancies.list({})

      if (!fixture.featureEnabled) {
        await expect(request).rejects.toMatchObject({ code: 'NOT_FOUND' })
        continue
      }

      const result = await request
      expect(result.total).toBeGreaterThan(0)
      expect(result.items.every((item) => item.state !== 'draft')).toBe(true)
    }
  })

  it("routes only each municipality's durable Prozorro read model", async () => {
    const allSourceIds = new Set(
      testMunicipalities.flatMap((municipality) =>
        createProzorroTendersTestFixture(
          municipality.id,
          municipality.name,
          municipality.seededAt,
        ).tenders.map((tender) => tender.sourceId),
      ),
    )

    for (const municipality of testMunicipalities) {
      const fixture = createProzorroTendersTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const municipalityClient: ContractRouterClient<typeof contract> =
        createORPCClient(
          new RPCLink({
            url: 'http://127.0.0.1:4000/rpc',
            headers: {
              [municipalityHostnameHeader]: municipality.hostname,
            },
            fetch: (request) => rpcFetch(request),
          }),
        )
      const request = municipalityClient.prozorroTenders.public.list({})

      if (!fixture.featureEnabled) {
        await expect(request).rejects.toMatchObject({ code: 'NOT_FOUND' })
        continue
      }

      const result = await request
      const expectedCurrent = fixture.tenders.filter(
        (tender) => tender.isCurrent && tender.owners.length > 0,
      )
      expect(result.total).toBe(expectedCurrent.length)
      expect(result.items.map((tender) => tender.sourceId).sort()).toEqual(
        expectedCurrent.map((tender) => tender.sourceId).sort(),
      )
      for (const tender of result.items) {
        expect(allSourceIds.has(tender.sourceId)).toBe(true)
        expect(
          fixture.tenders.some(
            (fixtureTender) => fixtureTender.sourceId === tender.sourceId,
          ),
        ).toBe(true)
      }
    }
  })

  it("routes each municipality's Open Budget mode and retained data", async () => {
    for (const municipality of testMunicipalities) {
      const fixture = createOpenBudgetTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const municipalityClient: ContractRouterClient<typeof contract> =
        createORPCClient(
          new RPCLink({
            url: 'http://127.0.0.1:4000/rpc',
            headers: {
              [municipalityHostnameHeader]: municipality.hostname,
            },
            fetch: (request) => rpcFetch(request),
          }),
        )
      const request = municipalityClient.openBudget.public.page({})

      if (!fixture.featureEnabled) {
        await expect(request).rejects.toMatchObject({ code: 'NOT_FOUND' })
        continue
      }

      const result = await request
      expect(result.settings.mode).toBe(fixture.settings.mode)
      expect(result.attachments).toEqual(
        fixture.attachments.map(
          ({
            objectKey: _objectKey,
            sha256: _sha256,
            createdAt: _createdAt,
            readyAt: _readyAt,
            ...attachment
          }) => attachment,
        ),
      )
      if (fixture.settings.mode === 'official') {
        expect(result.classifiers).toEqual([])
        expect(result.officialProjection?.budgetId).toBe(
          fixture.settings.officialBudgetId,
        )
      } else {
        expect(result.officialProjection).toBeNull()
        expect(result.availablePeriods.map(({ id }) => id).sort()).toEqual(
          fixture.periods.map(({ id }) => id).sort(),
        )
      }
    }
  })

  it('persists and audits Open Budget settings behind organization scopes', async () => {
    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality) {
      throw new Error('Open Budget test municipality disappeared.')
    }
    const original = await runtime.withTenantDatabase(
      municipality,
      async (database) => {
        const [row] = await database.select().from(openBudgetSettings)
        if (!row) {
          throw new Error('Seeded Open Budget settings disappeared.')
        }
        return row
      },
    )
    const requestId = `open-budget-settings-${crypto.randomUUID()}`
    const authenticatedClient = createAuthenticatedClient(requestId, [
      openBudgetFeatureDefinition.permissions.readAdmin,
      openBudgetFeatureDefinition.permissions.configure,
    ])

    try {
      await expect(
        authenticatedClient.openBudget.admin.overview({}),
      ).resolves.toMatchObject({
        settings: { revision: original.revision },
        attachments: [
          expect.objectContaining({ mediaType: 'application/pdf' }),
        ],
      })
      const updated = await authenticatedClient.openBudget.admin.updateSettings(
        {
          expectedRevision: original.revision,
          mode: original.mode,
          officialBudgetId: original.officialBudgetId,
          titleText: 'Оновлений вигаданий бюджет',
          relatedDocumentsTagId: original.relatedDocumentsTagId,
          responsibleUnitId: original.responsibleUnitId,
          showParticipationBudget: original.showParticipationBudget,
        },
      )
      expect(updated).toMatchObject({
        titleText: 'Оновлений вигаданий бюджет',
        revision: original.revision + 1,
      })

      const persisted = await runtime.withTenantDatabase(
        municipality,
        async (database) => {
          const settings = await database.select().from(openBudgetSettings)
          const events = await database
            .select()
            .from(auditEvents)
            .where(eq(auditEvents.requestId, requestId))
          return { settings, events }
        },
      )
      expect(persisted.settings).toHaveLength(1)
      expect(persisted.settings[0]).toMatchObject({
        titleText: 'Оновлений вигаданий бюджет',
        revision: original.revision + 1,
      })
      expect(persisted.events).toEqual([
        expect.objectContaining({
          featureKey: 'open-budget',
          action: 'open-budget.settings.updated',
          requestId,
          targetType: 'open-budget-settings',
          targetId: 'singleton',
        }),
      ])
    } finally {
      await runtime.withTenantDatabase(municipality, async (database) => {
        await database
          .update(openBudgetSettings)
          .set({
            mode: original.mode,
            officialBudgetId: original.officialBudgetId,
            titleText: original.titleText,
            relatedDocumentsTagId: original.relatedDocumentsTagId,
            responsibleUnitId: original.responsibleUnitId,
            showParticipationBudget: original.showParticipationBudget,
            revision: original.revision,
            createdAt: original.createdAt,
            updatedAt: original.updatedAt,
          })
          .where(eq(openBudgetSettings.singleton, true))
      })
    }
  })

  it('persists and audits Gender Equality content behind organization scopes', async () => {
    const publicContent = await client.genderEquality.public.content({})
    const genderFixture = createGenderEqualityTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const expectedRelatedNewsIds = createNewsTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
      .articles.filter(
        (article) =>
          article.state === 'published' &&
          article.publishedAt !== null &&
          new Date(article.publishedAt).getTime() <= Date.now() &&
          article.category.isActive &&
          article.tags.some(
            ({ id }) => id === genderFixture.settings.newsTagId,
          ),
      )
      .sort((left, right) => {
        const byPublication =
          new Date(right.publishedAt ?? 0).getTime() -
          new Date(left.publishedAt ?? 0).getTime()
        return (
          byPublication ||
          new Date(right.updatedAt).getTime() -
            new Date(left.updatedAt).getTime() ||
          left.id.localeCompare(right.id)
        )
      })
      .map(({ id }) => id)
    expect(publicContent.sections).toHaveLength(8)
    expect(publicContent.relatedNews.map(({ id }) => id)).toEqual(
      expectedRelatedNewsIds,
    )
    expect(publicContent.relatedDocuments).toHaveLength(1)

    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality) {
      throw new Error('Gender Equality test municipality disappeared.')
    }
    const original = await runtime.withTenantDatabase(
      municipality,
      async (database) => {
        const [row] = await database
          .select()
          .from(genderEqualitySections)
          .where(eq(genderEqualitySections.key, 'what-is-gender-equality'))
          .limit(1)
        if (!row) {
          throw new Error('Seeded Gender Equality section disappeared.')
        }
        return row
      },
    )
    const requestId = `gender-equality-api-${crypto.randomUUID()}`
    const authenticatedClient = createAuthenticatedClient(requestId, [
      genderEqualityFeatureDefinition.permissions.read,
      genderEqualityFeatureDefinition.permissions.write,
    ])

    try {
      const overview = await authenticatedClient.genderEquality.admin.overview(
        {},
      )
      const section = overview.sections.find(
        ({ key }) => key === 'what-is-gender-equality',
      )
      if (!section) {
        throw new Error('Gender Equality overview omitted a fixed section.')
      }
      const updated =
        await authenticatedClient.genderEquality.admin.updateSection({
          key: section.key,
          body: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: 'Повністю вигадане інтеграційне оновлення.',
                  },
                ],
              },
            ],
          },
          isPublished: section.isPublished,
          expectedRevision: section.revision,
        })
      expect(updated.revision).toBe(section.revision + 1)
      expect(updated.bodyHtml).toContain('вигадане інтеграційне оновлення')

      const storedEvents = await runtime.withTenantDatabase(
        municipality,
        (database) =>
          database
            .select()
            .from(auditEvents)
            .where(eq(auditEvents.requestId, requestId)),
      )
      expect(storedEvents).toHaveLength(1)
      expect(storedEvents[0]).toMatchObject({
        municipalityId: testMunicipality.id,
        featureKey: 'gender-equality',
        action: 'gender-equality.section.updated',
        targetType: 'gender-equality-section',
        targetId: section.key,
      })
    } finally {
      await runtime.withTenantDatabase(municipality, async (database) => {
        await database
          .update(genderEqualitySections)
          .set({
            body: original.body,
            bodyHtml: original.bodyHtml,
            isPublished: original.isPublished,
            revision: original.revision,
            createdAt: original.createdAt,
            updatedAt: original.updatedAt,
          })
          .where(eq(genderEqualitySections.key, original.key))
      })
    }
  })

  it("routes each municipality's Gender Equality publication state", async () => {
    for (const municipality of testMunicipalities) {
      const fixture = createGenderEqualityTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const municipalityClient: ContractRouterClient<typeof contract> =
        createORPCClient(
          new RPCLink({
            url: 'http://127.0.0.1:4000/rpc',
            headers: {
              [municipalityHostnameHeader]: municipality.hostname,
            },
            fetch: (request) => rpcFetch(request),
          }),
        )
      const request = municipalityClient.genderEquality.public.content({})

      if (!fixture.featureEnabled) {
        await expect(request).rejects.toMatchObject({ code: 'NOT_FOUND' })
        continue
      }
      const result = await request
      expect(result.sections.map(({ key }) => key)).toEqual(
        fixture.sections
          .filter(({ isPublished }) => isPublished)
          .map(({ key }) => key),
      )
      if (fixture.scenario === 'sparse') {
        expect(result.sections.map(({ key }) => key)).toEqual([
          'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
        ])
      }
    }
  })

  it("routes each municipality's Budget Simulator provider state", async () => {
    for (const municipality of testMunicipalities) {
      const fixture = createBudgetSimulatorTestFixture(
        municipality.id,
        municipality.seededAt,
      )
      const municipalityClient: ContractRouterClient<typeof contract> =
        createORPCClient(
          new RPCLink({
            url: 'http://127.0.0.1:4000/rpc',
            headers: {
              [municipalityHostnameHeader]: municipality.hostname,
            },
            fetch: (request) => rpcFetch(request),
          }),
        )
      const request = municipalityClient.budgetSimulator.public.page({})

      if (!fixture.featureEnabled) {
        await expect(request).rejects.toMatchObject({ code: 'NOT_FOUND' })
        continue
      }
      const result = await request
      expect(result.settings).toEqual(fixture.settings)
      if (fixture.settings.providerPath === null) {
        expect(result.presentation).toMatchObject({
          status: 'unconfigured',
          externalUrl: null,
          embedAllowed: false,
        })
      } else {
        expect(result.presentation).toMatchObject({
          status: 'external-link-only',
          providerHost: 'simulator.cost.ua',
          externalUrl: `https://simulator.cost.ua/${fixture.settings.providerPath}/`,
          embedUrl: null,
          embedAllowed: false,
        })
      }
    }
  })

  it('persists and audits Budget Simulator settings behind organization scopes', async () => {
    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality) {
      throw new Error('Budget Simulator test municipality disappeared.')
    }
    const original = await runtime.withTenantDatabase(
      municipality,
      async (database) => {
        const [row] = await database.select().from(budgetSimulatorSettings)
        if (!row) {
          throw new Error('Seeded Budget Simulator settings disappeared.')
        }
        return row
      },
    )
    const requestId = `budget-simulator-settings-${crypto.randomUUID()}`
    const authenticatedClient = createAuthenticatedClient(requestId, [
      budgetSimulatorFeatureDefinition.permissions.read,
      budgetSimulatorFeatureDefinition.permissions.write,
    ])

    try {
      await expect(
        authenticatedClient.budgetSimulator.admin.overview({}),
      ).resolves.toMatchObject({ settings: { revision: original.revision } })
      const updated =
        await authenticatedClient.budgetSimulator.admin.updateSettings({
          expectedRevision: original.revision,
          providerPath: 'fictional-test-hromada-updated',
        })
      expect(updated).toMatchObject({
        providerPath: 'fictional-test-hromada-updated',
        revision: original.revision + 1,
      })

      const persisted = await runtime.withTenantDatabase(
        municipality,
        async (database) => ({
          settings: await database.select().from(budgetSimulatorSettings),
          events: await database
            .select()
            .from(auditEvents)
            .where(eq(auditEvents.requestId, requestId)),
        }),
      )
      expect(persisted.settings).toHaveLength(1)
      expect(persisted.settings[0]).toMatchObject({
        key: 'default',
        providerPath: 'fictional-test-hromada-updated',
        revision: original.revision + 1,
      })
      expect(persisted.events).toEqual([
        expect.objectContaining({
          featureKey: 'budget-simulator',
          action: 'budget-simulator.settings.updated',
          requestId,
          targetType: 'budget-simulator-settings',
          targetId: 'default',
        }),
      ])
    } finally {
      await runtime.withTenantDatabase(municipality, async (database) => {
        await database
          .update(budgetSimulatorSettings)
          .set({
            providerPath: original.providerPath,
            revision: original.revision,
            createdAt: original.createdAt,
            updatedAt: original.updatedAt,
          })
          .where(eq(budgetSimulatorSettings.key, 'default'))
      })
    }
  })

  it('persists and audits Prozorro settings behind organization scopes', async () => {
    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality) {
      throw new Error('Prozorro test municipality disappeared.')
    }
    const original = await runtime.withTenantDatabase(
      municipality,
      async (database) => {
        const [row] = await database.select().from(prozorroTenderSettings)
        if (!row) {
          throw new Error('Seeded Prozorro settings disappeared.')
        }
        return row
      },
    )
    const requestId = `prozorro-settings-${crypto.randomUUID()}`
    const authenticatedClient = createAuthenticatedClient(requestId, [
      prozorroTendersFeatureDefinition.permissions.readAdmin,
      prozorroTendersFeatureDefinition.permissions.configure,
    ])

    try {
      await expect(
        authenticatedClient.prozorroTenders.admin.overview({}),
      ).resolves.toMatchObject({ settings: { revision: original.revision } })
      const updated =
        await authenticatedClient.prozorroTenders.admin.updateSettings({
          expectedRevision: original.revision,
          relatedDocumentsTagId: null,
        })
      expect(updated).toEqual({
        relatedDocumentsTagId: null,
        revision: original.revision + 1,
      })

      const persisted = await runtime.withTenantDatabase(
        municipality,
        async (database) => {
          const settings = await database.select().from(prozorroTenderSettings)
          const events = await database
            .select()
            .from(auditEvents)
            .where(eq(auditEvents.requestId, requestId))
          return { settings, events }
        },
      )
      expect(persisted.settings).toHaveLength(1)
      expect(persisted.settings[0]).toMatchObject({
        relatedDocumentsTagId: null,
        revision: original.revision + 1,
      })
      expect(persisted.events).toEqual([
        expect.objectContaining({
          featureKey: 'prozorro-tenders',
          action: 'prozorro-tenders.settings.updated',
          requestId,
          targetType: 'prozorro-tenders-settings',
          targetId: 'singleton',
        }),
      ])
    } finally {
      await runtime.withTenantDatabase(municipality, async (database) => {
        await database
          .update(prozorroTenderSettings)
          .set({
            relatedDocumentsTagId: original.relatedDocumentsTagId,
            revision: original.revision,
            createdAt: original.createdAt,
            updatedAt: original.updatedAt,
          })
          .where(eq(prozorroTenderSettings.singleton, true))
      })
    }
  })

  it('persists a failed fake-upstream import without retiring public tenders', async () => {
    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality) {
      throw new Error('Prozorro test municipality disappeared.')
    }
    const context = await createContext(
      new Request('http://127.0.0.1:4000/rpc', {
        headers: {
          [municipalityHostnameHeader]: testMunicipality.hostname,
        },
      }),
      `prozorro-import-context-${crypto.randomUUID()}`,
    )
    const fixture = createProzorroTendersTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const owner = fixture.tenders[0]?.owners[0]
    if (!owner) {
      throw new Error('Prozorro test fixture has no owner projection.')
    }
    const before = await context.prozorroTendersRepository.listPublic({
      page: 1,
      pageSize: 100,
      sort: 'source-modified-desc',
      ownerIds: [],
      edrpous: [],
      statuses: [],
      statusGroups: [],
      procurementMethodTypes: [],
    })
    const runId = crypto.randomUUID()

    try {
      await expect(
        runProzorroTendersImport(
          {
            id: runId,
            idempotencyKey: `integration-fake-failure:${runId}`,
            startedAt: new Date('2026-02-01T00:00:00.000Z'),
          },
          {
            repository: context.prozorroTendersRepository,
            owners: {
              listActiveOwners: async () => [owner],
            },
            upstream: {
              discoverTenderReferences: async () => {
                throw new Error('injected fake upstream outage')
              },
              fetchTender: async () => {
                throw new Error('fake detail endpoint must not be called')
              },
            },
            now: () => new Date('2026-02-01T00:05:00.000Z'),
          },
        ),
      ).rejects.toMatchObject({ code: 'discovery-unavailable' })

      const after = await context.prozorroTendersRepository.listPublic({
        page: 1,
        pageSize: 100,
        sort: 'source-modified-desc',
        ownerIds: [],
        edrpous: [],
        statuses: [],
        statusGroups: [],
        procurementMethodTypes: [],
      })
      expect(after.items).toEqual(before.items)
      const failedRuns = await runtime.withTenantDatabase(
        municipality,
        (database) =>
          database
            .select()
            .from(prozorroTenderImportRuns)
            .where(eq(prozorroTenderImportRuns.id, runId)),
      )
      expect(failedRuns).toEqual([
        expect.objectContaining({
          id: runId,
          state: 'failed',
          failureCode: 'discovery-unavailable',
        }),
      ])
    } finally {
      await runtime.withTenantDatabase(municipality, (database) =>
        database
          .delete(prozorroTenderImportRuns)
          .where(eq(prozorroTenderImportRuns.id, runId)),
      )
    }
  })

  it('routes each seeded Calendar through its municipality tenant adapter', async () => {
    for (const municipality of testMunicipalities) {
      const fixture = createCalendarTestFixture(
        municipality.id,
        municipality.name,
        {
          id: municipality.territorialUnit.id,
          label: municipality.territorialUnit.name,
        },
        municipality.seededAt,
      )
      const publishedEvents = (fixture.events ?? []).filter(
        (event) => event.state === 'published',
      )
      const expected = publishedEvents[0]
      if (!expected) {
        throw new Error(
          `Calendar fixture is incomplete for ${municipality.key}`,
        )
      }
      const municipalityClient: ContractRouterClient<typeof contract> =
        createORPCClient(
          new RPCLink({
            url: 'http://127.0.0.1:4000/rpc',
            headers: {
              [municipalityHostnameHeader]: municipality.hostname,
            },
            fetch: (request) => rpcFetch(request),
          }),
        )

      await expect(municipalityClient.calendar.list({})).resolves.toMatchObject(
        {
          total: publishedEvents.length,
          items: expect.arrayContaining([
            expect.objectContaining({
              id: expected.id,
              territorialUnit: {
                id: municipality.territorialUnit.id,
                label: municipality.territorialUnit.name,
              },
            }),
          ]),
        },
      )
      const detail = await municipalityClient.calendar.get({
        slug: expected.slug,
      })
      expect(detail).toMatchObject({
        id: expected.id,
        slug: expected.slug,
        title: expected.title,
      })
      expect(detail.bodyHtml).toContain(
        `${integrationImagorConfig.baseUrl}/unsafe/fit-in/1600x0/`,
      )
      expect(detail.bodyHtml).toContain(
        'alt="Вигаданий простір проведення події"',
      )
      const expectedInlineObjectIds = collectManagedImageObjectIds(
        expected.body,
      )
      const readyMunicipality = await runtime.resolveReadyMunicipality(
        municipality.hostname,
      )
      if (!readyMunicipality) {
        throw new Error(`Municipality ${municipality.key} is not ready.`)
      }
      const inlineImageRows = await runtime.withTenantDatabase(
        readyMunicipality,
        (database) =>
          database
            .select()
            .from(calendarEventInlineImages)
            .where(eq(calendarEventInlineImages.eventId, expected.id)),
      )
      expect(
        inlineImageRows
          .map((row) => row.objectId)
          .sort((left, right) => left.localeCompare(right)),
      ).toEqual(
        [...expectedInlineObjectIds].sort((left, right) =>
          left.localeCompare(right),
        ),
      )
    }
  })

  it('routes each seeded Landing snapshot and resolves the current head', async () => {
    for (const municipality of testMunicipalities) {
      const fixture = createLandingTestFixture(
        municipality.id,
        municipality.name,
        municipality.seededAt,
      )
      const municipalityClient: ContractRouterClient<typeof contract> =
        createORPCClient(
          new RPCLink({
            url: 'http://127.0.0.1:4000/rpc',
            headers: {
              [municipalityHostnameHeader]: municipality.hostname,
            },
            fetch: (request) => rpcFetch(request),
          }),
        )

      const page = await municipalityClient.landing.page({})
      expect(page.appearance.cover?.id).toBe(fixture.appearance.coverObjectId)
      expect(page.gallery.map((item) => item.id)).toEqual(
        fixture.gallery.map((item) => item.id),
      )
      const expectedContributionKeys = [
        'news.latest-news',
        'documents.latest-documents',
        'calendar.latest-events',
        'links.external-links',
        ...(municipality.enabledFeatures.some(
          (feature) => feature.key === 'services',
        )
          ? ['services.latest-services']
          : []),
        ...(municipality.enabledFeatures.some(
          (feature) => feature.key === 'survey',
        )
          ? ['survey.latest-surveys']
          : []),
      ]
      expect(page.sections.map((section) => section.contributionKey)).toEqual(
        expectedContributionKeys,
      )
      expect(page.partners).toHaveLength(5)
      expect(page.usefulLinks).toHaveLength(2)
      expect(page.communityHead).toMatchObject({
        id: fixture.communityHead.id,
        name: 'Прикладенко Олена Тестівна',
        profilePath: '/cc-structure/unit/holova-vyhadanoi-hromady',
        photoUrl: null,
      })
    }
  })

  it('serves only the seeded public Static Pages content', async () => {
    const fixture = createStaticPagesTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const pageWithMedia = fixture.pages.find(
      (page) =>
        page.state === 'published' &&
        page.gallery.length > 0 &&
        page.documents.length > 0,
    )
    if (!pageWithMedia) {
      throw new Error('The Static Pages media fixture is incomplete')
    }
    const index = await client.staticPages.list({})

    expect(index.groups).toHaveLength(1)
    expect(index.groups[0]?.pages).toHaveLength(1)
    expect(index.pages).toHaveLength(1)

    const groupSlug = index.groups[0]?.slug
    const ungroupedSlug = index.pages[0]?.slug
    if (!groupSlug || !ungroupedSlug) {
      throw new Error('The Static Pages seed must expose a group and a page')
    }

    const [group, page] = await Promise.all([
      client.staticPages.listGroup({ slug: groupSlug }),
      client.staticPages.get({ slug: ungroupedSlug }),
    ])

    expect(group.pages).toHaveLength(1)
    expect(page.slug).toBe(ungroupedSlug)
    expect(page.bodyHtml).toContain('<p>')
    const historicalSlug = fixture.redirects[0]
    if (!historicalSlug) {
      throw new Error('The Static Pages redirect seed is missing')
    }
    const redirectTarget = fixture.pages.find(
      (candidate) => candidate.id === historicalSlug.pageId,
    )
    if (!redirectTarget) {
      throw new Error('The Static Pages redirect target is missing')
    }
    await expect(
      client.staticPages.resolveRedirect({ slug: historicalSlug.oldSlug }),
    ).resolves.toEqual({
      slug: redirectTarget.slug,
    })
    await expect(
      client.staticPages.get({ slug: pageWithMedia.slug }),
    ).resolves.toMatchObject({
      gallery: [
        {
          id: pageWithMedia.gallery[0]?.id,
          object: { state: 'ready', mediaType: 'image/png' },
        },
      ],
      documents: [
        {
          id: pageWithMedia.documents[0]?.id,
          object: { state: 'ready', mediaType: 'application/pdf' },
        },
      ],
    })
  })

  it('authorizes Static Pages media links against the tenant database', async () => {
    const fixture = createStaticPagesTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const publicPage = fixture.pages.find(
      (page) =>
        page.state === 'published' &&
        page.gallery.length > 0 &&
        page.documents.length > 0,
    )
    const draftPage = fixture.pages.find(
      (page) => page.state === 'draft' && page.documents.length > 0,
    )
    const gallery = publicPage?.gallery[0]
    const document = publicPage?.documents[0]
    const privateDocument = draftPage?.documents[0]
    if (!gallery || !document || !privateDocument) {
      throw new Error('The Static Pages media fixture is incomplete')
    }

    const createDownloadUrl = vi.fn(
      async () => 'https://objects.example.test/private?signature=static-page',
    )
    const createImageUrl = vi.fn(
      async () => 'https://images.example.test/signed/static-page.webp',
    )
    const downloadFetch = createRpcFetch(
      async (request, requestId) => ({
        ...(await createContext(request, requestId)),
        staticPagesDownloadSigner: { createDownloadUrl, createImageUrl },
      }),
      () => runtime.checkPlatformConnection(),
    )
    const downloadClient: ContractRouterClient<typeof contract> =
      createORPCClient(
        new RPCLink({
          url: 'http://127.0.0.1:4000/rpc',
          headers: {
            [municipalityHostnameHeader]: testMunicipality.hostname,
          },
          fetch: (request) => downloadFetch(request),
        }),
      )

    await expect(
      downloadClient.staticPages.media.download({
        kind: 'gallery',
        relationId: gallery.id,
      }),
    ).resolves.toMatchObject({
      url: 'https://objects.example.test/private?signature=static-page',
      originalName: gallery.object.originalName,
      mediaType: 'image/png',
    })
    await expect(
      downloadClient.staticPages.media.download({
        kind: 'document',
        relationId: document.id,
      }),
    ).resolves.toMatchObject({
      originalName: document.object.originalName,
      mediaType: 'application/pdf',
    })
    await expect(
      downloadClient.staticPages.media.image({
        relationId: gallery.id,
        variant: 'detail',
      }),
    ).resolves.toEqual({
      url: 'https://images.example.test/signed/static-page.webp',
    })
    expect(createImageUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'gallery',
        relationId: gallery.id,
      }),
      'detail',
    )
    expect(createDownloadUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        relationId: gallery.id,
        objectKey: expect.stringContaining(
          `/${testMunicipality.id}/static-pages/`,
        ),
      }),
      60,
    )
    await expect(
      downloadClient.staticPages.media.download({
        kind: 'document',
        relationId: privateDocument.id,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      client.staticPages.media.download({
        kind: 'gallery',
        relationId: gallery.id,
      }),
    ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' })
  })

  it('uses the seeded News visibility rules for list and detail reads', async () => {
    const fixture = createNewsTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const visibleArticle = fixture.articles.find(
      (article) =>
        article.state === 'published' &&
        article.category.isActive &&
        article.publishedAt !== null &&
        new Date(article.publishedAt).getTime() < Date.now() &&
        !article.isPinned,
    )
    const scheduledArticle = fixture.articles.find(
      (article) =>
        article.state === 'published' &&
        article.publishedAt !== null &&
        new Date(article.publishedAt).getUTCFullYear() === 2099,
    )
    const inactiveCategoryArticle = fixture.articles.find(
      (article) => article.state === 'published' && !article.category.isActive,
    )
    const pinnedArticle = fixture.articles.find((article) => article.isPinned)
    if (
      !visibleArticle ||
      !scheduledArticle ||
      !inactiveCategoryArticle ||
      !pinnedArticle
    ) {
      throw new Error('The News visibility fixture is incomplete')
    }

    const listing = await client.news.list({
      page: 1,
      pageSize: 50,
      categoryIds: [],
      tagIds: [],
    })
    const listedIds = [
      ...(listing.pinned ? [listing.pinned.id] : []),
      ...listing.items.map((article) => article.id),
    ]

    expect(listing.pinned?.id).toBe(pinnedArticle.id)
    expect(listedIds).toContain(visibleArticle.id)
    expect(listedIds).not.toContain(scheduledArticle.id)
    expect(listedIds).not.toContain(inactiveCategoryArticle.id)
    await expect(
      client.news.get({ slug: visibleArticle.slug }),
    ).resolves.toMatchObject({ id: visibleArticle.id })
    const pinnedDetail = await client.news.get({ slug: pinnedArticle.slug })
    const inlineImage = fixture.storedObjects.find((object) =>
      collectManagedImageObjectIds(pinnedArticle.body).includes(object.id),
    )
    if (!inlineImage) {
      throw new Error('The seeded News inline image is missing.')
    }
    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality) {
      throw new Error('The seeded municipality disappeared.')
    }
    expect(pinnedDetail.bodyHtml).toContain(
      `${integrationImagorConfig.baseUrl}/unsafe/fit-in/1600x0/`,
    )
    expect(pinnedDetail.bodyHtml).toContain(
      'alt="Вигадана світлина центру громади"',
    )
    await expect(
      runtime.withTenantDatabase(municipality, (database) =>
        database
          .select()
          .from(newsArticleInlineImages)
          .where(eq(newsArticleInlineImages.articleId, pinnedArticle.id)),
      ),
    ).resolves.toEqual([
      { articleId: pinnedArticle.id, objectId: inlineImage.id },
    ])
    await expect(
      client.news.get({ slug: scheduledArticle.slug }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      client.news.get({ slug: inactiveCategoryArticle.slug }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('uses the seeded Documents file-readiness and lifecycle visibility rules', async () => {
    const fixture = createDocumentsTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const publicDocument = fixture.documents.find(
      (document) => document.state === 'published',
    )
    const draftDocument = fixture.documents.find(
      (document) => document.state === 'draft',
    )
    const publishedArchive = fixture.archives.find(
      (archive) => archive.state === 'published',
    )
    if (!publicDocument || !draftDocument || !publishedArchive) {
      throw new Error('The Documents visibility fixture is incomplete')
    }

    const [overview, listing, archives, detail] = await Promise.all([
      client.documents.overview({}),
      client.documents.list({
        page: 1,
        pageSize: 50,
        typeIds: [],
        businessStatusIds: [],
        categoryIds: [],
        tagIds: [],
        sessionIds: [],
        convocationIds: [],
        order: 'publication-desc',
      }),
      client.documents.archives.list({}),
      client.documents.get({ id: publicDocument.id }),
    ])

    expect(overview.flatMap((group) => group.items)).toHaveLength(2)
    expect(listing.total).toBe(2)
    expect(listing.items.map((document) => document.id)).toContain(
      publicDocument.id,
    )
    expect(detail.files[0]?.object?.state).toBe('ready')
    expect(archives.map((archive) => archive.id)).toEqual([publishedArchive.id])
    await expect(
      client.documents.get({ id: draftDocument.id }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('authorizes Documents download links against the tenant database', async () => {
    const fixture = createDocumentsTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const publicRelation = fixture.documents.find(
      (document) => document.state === 'published',
    )?.files[1]
    const privateRelation = fixture.documents.find(
      (document) => document.state === 'archived',
    )?.files[0]
    if (!publicRelation || !privateRelation) {
      throw new Error('The Documents download fixture is incomplete')
    }

    const createDownloadUrl = vi.fn(
      async () => 'https://objects.example.test/private?signature=database',
    )
    const downloadFetch = createRpcFetch(
      async (request, requestId) => ({
        ...(await createContext(request, requestId)),
        documentsDownloadSigner: { createDownloadUrl },
      }),
      () => runtime.checkPlatformConnection(),
    )
    const downloadClient: ContractRouterClient<typeof contract> =
      createORPCClient(
        new RPCLink({
          url: 'http://127.0.0.1:4000/rpc',
          headers: {
            [municipalityHostnameHeader]: testMunicipality.hostname,
          },
          fetch: (request) => downloadFetch(request),
        }),
      )

    await expect(
      downloadClient.documents.files.download({
        source: 'document',
        relationId: publicRelation.id,
      }),
    ).resolves.toMatchObject({
      url: 'https://objects.example.test/private?signature=database',
      originalName: 'додаток-один.xlsx',
    })
    expect(createDownloadUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'document',
        relationId: publicRelation.id,
        objectKey: expect.stringContaining(
          `/${testMunicipality.id}/documents/`,
        ),
      }),
      60,
    )
    await expect(
      downloadClient.documents.files.download({
        source: 'document',
        relationId: privateRelation.id,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      client.documents.files.download({
        source: 'document',
        relationId: publicRelation.id,
      }),
    ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' })
  })

  it('serves only active Links in deterministic fixture order', async () => {
    const fixture = createLinksTestFixture(
      testMunicipality.id,
      testMunicipality.name,
    )
    const links = await client.links.list({})

    expect(links.map((link) => link.id)).toEqual(
      fixture.links.filter((link) => link.isActive).map((link) => link.id),
    )
    expect(links.every((link) => !('isActive' in link))).toBe(true)
  })

  it('serves published Broadcasts, including future-dated records', async () => {
    const fixture = createBroadcastsTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const futureVideo = fixture.videos.find(
      (video) =>
        video.state === 'published' &&
        video.kind === 'board_meeting' &&
        video.eventAt.startsWith('2099'),
    )
    if (!futureVideo) {
      throw new Error('The Broadcasts visibility fixture is incomplete')
    }

    const [boardMeetings, surveillance, about] = await Promise.all([
      client.broadcasts.list({
        kind: 'board_meeting',
        page: 1,
        pageSize: 20,
        sessionIds: [],
        convocationIds: [],
      }),
      client.broadcasts.list({
        kind: 'surveillance',
        page: 1,
        pageSize: 20,
        sessionIds: [],
        convocationIds: [],
      }),
      client.broadcasts.about({ kind: 'board_meeting' }),
    ])

    expect(boardMeetings.total).toBe(2)
    expect(boardMeetings.items.map((video) => video.id)).toContain(
      futureVideo.id,
    )
    const coveredVideo = boardMeetings.items.find((video) => video.cover)
    expect(coveredVideo?.cover).toMatchObject({
      id: fixture.storedObjects[0]?.id,
      mediaType: 'image/jpeg',
      imageUrl: expect.stringContaining('imagor.integration.example.test'),
    })
    expect(surveillance.total).toBe(1)
    expect(about.bodyHtml).toContain('noopener noreferrer')
    await expect(
      client.broadcasts.get({ id: futureVideo.id }),
    ).resolves.toMatchObject({
      youtubeVideoId: futureVideo.youtubeVideoId,
    })
  })

  it('serves only active Enterprises Registry records from the tenant database', async () => {
    const fixture = createEnterprisesRegistryTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const activeEnterprise = fixture.enterprises.find(
      (enterprise) => enterprise.status === 'active',
    )
    const inactiveEnterprise = fixture.enterprises.find(
      (enterprise) => enterprise.status === 'inactive',
    )
    if (!activeEnterprise || !inactiveEnterprise) {
      throw new Error(
        'Enterprises Registry fixture must contain active and inactive records',
      )
    }

    const [directory, facets, detail] = await Promise.all([
      client.enterprisesRegistry.list({
        page: 1,
        pageSize: 20,
        sectorIds: [],
        ownershipTypeIds: [],
        territorialUnitIds: [],
      }),
      client.enterprisesRegistry.facets({}),
      client.enterprisesRegistry.get({ slug: activeEnterprise.slug }),
    ])

    expect(directory.total).toBe(1)
    expect(directory.items.map((enterprise) => enterprise.id)).toEqual([
      activeEnterprise.id,
    ])
    expect(directory.items[0]?.mainImage?.object.imageUrl).toContain(
      'imagor.integration.example.test',
    )
    expect(facets.sectors).toHaveLength(1)
    expect(detail.id).toBe(activeEnterprise.id)
    expect(detail.gallery[0]?.object.imageUrl).toContain(
      'imagor.integration.example.test',
    )
    expect(detail.attachments).toEqual([])
    expect(detail.relatedDocuments.map((document) => document.id)).toEqual(
      activeEnterprise.relatedDocumentIds,
    )
    await expect(
      client.enterprisesRegistry.get({ slug: inactiveEnterprise.slug }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('rejects enterprise geography owned by another municipality before writing or auditing', async () => {
    const fixture = createEnterprisesRegistryTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const activeEnterprise = fixture.enterprises.find(
      (enterprise) => enterprise.status === 'active',
    )
    const otherMunicipality = testMunicipalities.find(
      (municipality) => municipality.id !== testMunicipality.id,
    )
    if (!activeEnterprise || !otherMunicipality) {
      throw new Error('Cross-municipality Enterprise fixture is incomplete')
    }

    const suffix = crypto.randomUUID().slice(0, 8)
    const scopes = [
      enterprisesRegistryFeatureDefinition.permissions.read,
      enterprisesRegistryFeatureDefinition.permissions.write,
    ]
    const createRequestId = `enterprise-geography-create-${suffix}`
    const updateRequestId = `enterprise-geography-update-${suffix}`
    const invalidWrite: EnterpriseWrite = {
      ...toEnterpriseWrite(activeEnterprise),
      slug: `cross-municipality-${suffix}`,
      title: `Чужа географія ${suffix}`,
      schedule: [],
      offerings: [],
      address: {
        ...activeEnterprise.address,
        territorialUnitId: otherMunicipality.territorialUnit.id,
      },
    }

    await expect(
      createAuthenticatedClient(
        createRequestId,
        scopes,
      ).enterprisesRegistry.admin.create({
        status: 'inactive',
        enterprise: invalidWrite,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    const beforeUpdate = await createAuthenticatedClient(
      `enterprise-geography-read-${suffix}`,
      scopes,
    ).enterprisesRegistry.admin.get({ id: activeEnterprise.id })
    await expect(
      createAuthenticatedClient(
        updateRequestId,
        scopes,
      ).enterprisesRegistry.admin.update({
        id: activeEnterprise.id,
        enterprise: {
          ...toEnterpriseWrite(beforeUpdate),
          address: {
            ...beforeUpdate.address,
            territorialUnitId: otherMunicipality.territorialUnit.id,
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      createAuthenticatedClient(
        `enterprise-geography-reread-${suffix}`,
        scopes,
      ).enterprisesRegistry.admin.get({ id: activeEnterprise.id }),
    ).resolves.toEqual(beforeUpdate)

    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality) {
      throw new Error('Test municipality route disappeared')
    }
    const failedAuditEvents = await runtime.withTenantDatabase(
      municipality,
      (database) =>
        database
          .select()
          .from(auditEvents)
          .where(
            inArray(auditEvents.requestId, [createRequestId, updateRequestId]),
          ),
    )
    expect(failedAuditEvents).toEqual([])
  })

  it('binds enabled features and the Logto organization to context', async () => {
    const context = await createContext(
      new Request('http://127.0.0.1:4000/rpc', {
        headers: {
          [municipalityHostnameHeader]: testMunicipality.hostname,
        },
      }),
      'database-context-integration-test',
    )

    expect(context.municipality).toEqual({
      id: testMunicipality.id,
      key: testMunicipality.key,
      name: testMunicipality.name,
      shortName: testMunicipality.shortName,
      regionName: testMunicipality.regionName,
      timezone: testMunicipality.timezone,
      locale: 'uk-UA',
      theme: testMunicipality.theme,
      hostname: testMunicipality.hostname,
      organizationId: expectedOrganizationId,
      branding: {
        metaTitle: testMunicipality.branding.metaTitle,
        metaDescription: testMunicipality.branding.metaDescription,
        logoUrl:
          'https://imagor.integration.example.test/unsafe/fit-in/320x320/filters:format(webp):quality(88)/00000000-0000-4000-8000-000000000001/municipality-profile/47000000-0000-4000-8000-000000000202.png',
        shareImageUrl:
          'https://imagor.integration.example.test/unsafe/1200x630/smart/filters:format(webp):quality(86)/00000000-0000-4000-8000-000000000001/municipality-profile/47000000-0000-4000-8000-000000000202.png',
      },
      menuEnabled: true,
      defaultFeatureKey: testMunicipality.defaultFeatureKey,
      enabledFeatures: expectedEnabledFeatures,
      enabledFeatureKeys: expectedEnabledFeatures.map((feature) => feature.key),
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
        'gender-equality',
        'landing',
        'invest-projects',
        'jobs',
        'links',
        'municipality-profile',
        'news',
        'open-budget',
        'participation-budget',
        'petitions',
        'public-discussions',
        'prozorro-tenders',
        'services',
        'static-pages',
        'survey',
      ],
    })
  })

  it('verifies a Bearer token against the resolved municipality organization', async () => {
    const verify = vi.fn(
      async (_token: string, expectedOrganizationId: string) => ({
        subject: 'user_test_manager',
        organizationId: expectedOrganizationId,
        scopes: ['municipality-profile:write'],
      }),
    )
    const tokenVerifier: LogtoOrganizationTokenVerifier = { verify }
    const createAuthenticatedContext = createDatabaseContextFactory(runtime, {
      testOrganizationToken: tokenVerifier,
    })

    const context = await createAuthenticatedContext(
      new Request('http://127.0.0.1:4000/rpc', {
        headers: {
          authorization: 'Bearer integration-token',
          [municipalityHostnameHeader]: testMunicipality.hostname,
        },
      }),
      'database-auth-integration-test',
    )

    expect(verify).toHaveBeenCalledWith(
      'integration-token',
      expectedOrganizationId,
    )
    expect(context.actor).toEqual({
      actorId: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
      ),
      displayName: null,
      email: null,
      phone: null,
      tokenKind: 'organization-access-token',
      authorizationKind: 'municipality',
      subject: 'user_test_manager',
      organizationId: expectedOrganizationId,
      scopes: ['municipality-profile:write'],
    })

    const repeatedContext = await createAuthenticatedContext(
      new Request('http://127.0.0.1:4000/rpc', {
        headers: {
          authorization: 'Bearer integration-token',
          [municipalityHostnameHeader]: testMunicipality.hostname,
        },
      }),
      'database-auth-repeat-integration-test',
    )
    expect(repeatedContext.actor?.actorId).toBe(context.actor?.actorId)
  })

  it('records successful feature writes with stable request attribution', async () => {
    const originalProfile = await client.municipalityProfile.get({})
    const profileRequestId = `audit-profile-${crypto.randomUUID()}`
    const savedProfile = await createAuthenticatedClient(
      profileRequestId,
    ).municipalityProfile.update({
      name: `${originalProfile.name} · аудит`,
      shortName: originalProfile.shortName,
      description: originalProfile.description,
      email: originalProfile.email,
      phone: originalProfile.phone,
      addressLine: originalProfile.addressLine,
      latitude: originalProfile.latitude,
      longitude: originalProfile.longitude,
      regionName: originalProfile.regionName,
      administrativeCenterName: originalProfile.administrativeCenterName,
      edrpou: originalProfile.edrpou,
      koatuu: originalProfile.koatuu,
      contactsTitle: originalProfile.contactsTitle,
      contactsEnabled: originalProfile.contactsEnabled,
      hotlineDescription: originalProfile.hotlineDescription,
      hotlineContacts: originalProfile.hotlineContacts,
      officeHours: originalProfile.officeHours,
      socialLinks: originalProfile.socialLinks,
    })

    const suffix = crypto.randomUUID().slice(0, 8)
    const createRequestId = `audit-static-create-${suffix}`
    const createdPage = await createAuthenticatedClient(
      createRequestId,
    ).staticPages.admin.create({
      slug: `audit-test-${suffix}`,
      title: `Аудит створення ${suffix}`,
      groupId: null,
      body: emptyTiptapDocument,
      inMenu: false,
      menuIcon: null,
      sort: 900_000,
    })
    const updateRequestId = `audit-static-update-${suffix}`
    const updatedPage = await createAuthenticatedClient(
      updateRequestId,
    ).staticPages.admin.update({
      id: createdPage.id,
      slug: createdPage.slug,
      title: `${createdPage.title} · оновлено`,
      groupId: createdPage.group?.id ?? null,
      body: createdPage.body,
      inMenu: createdPage.inMenu,
      menuIcon: createdPage.menuIcon,
      sort: createdPage.sort,
    })

    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality) {
      throw new Error('Test municipality route disappeared')
    }
    const requestIds = [profileRequestId, createRequestId, updateRequestId]
    const storedEvents = await runtime.withTenantDatabase(
      municipality,
      (database) =>
        database
          .select()
          .from(auditEvents)
          .where(inArray(auditEvents.requestId, requestIds)),
    )
    const eventsByRequest = new Map(
      storedEvents.map((event) => [event.requestId, event]),
    )
    const profileEvent = eventsByRequest.get(profileRequestId)
    if (!profileEvent?.actorId) {
      throw new Error('Profile audit actor was not recorded')
    }

    expect(storedEvents).toHaveLength(3)
    expect(profileEvent).toMatchObject({
      municipalityId: testMunicipality.id,
      actorId: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
      ),
      actorSubject: testMunicipality.actor.subject,
      actorOrganizationId: expectedOrganizationId,
      requestId: profileRequestId,
      featureKey: 'municipality-profile',
      action: 'municipality-profile.updated',
      targetType: 'municipality-profile',
      targetId: testMunicipality.id,
      occurredAt: new Date(savedProfile.updatedAt),
    })
    expect(eventsByRequest.get(createRequestId)).toMatchObject({
      actorId: profileEvent.actorId,
      actorOrganizationId: expectedOrganizationId,
      requestId: createRequestId,
      featureKey: 'static-pages',
      action: 'static-pages.page.created',
      targetType: 'static-page',
      targetId: createdPage.id,
      details: {
        slug: createdPage.slug,
        state: 'draft',
      },
      occurredAt: new Date(createdPage.createdAt),
    })
    expect(eventsByRequest.get(updateRequestId)).toMatchObject({
      actorId: profileEvent.actorId,
      actorOrganizationId: expectedOrganizationId,
      requestId: updateRequestId,
      featureKey: 'static-pages',
      action: 'static-pages.page.updated',
      targetType: 'static-page',
      targetId: createdPage.id,
      details: {
        slug: createdPage.slug,
        state: 'draft',
      },
      occurredAt: new Date(updatedPage.updatedAt),
    })

    await createAuthenticatedClient(
      `audit-profile-restore-${suffix}`,
    ).municipalityProfile.update({
      name: originalProfile.name,
      shortName: originalProfile.shortName,
      description: originalProfile.description,
      email: originalProfile.email,
      phone: originalProfile.phone,
      addressLine: originalProfile.addressLine,
      latitude: originalProfile.latitude,
      longitude: originalProfile.longitude,
      regionName: originalProfile.regionName,
      administrativeCenterName: originalProfile.administrativeCenterName,
      edrpou: originalProfile.edrpou,
      koatuu: originalProfile.koatuu,
      contactsTitle: originalProfile.contactsTitle,
      contactsEnabled: originalProfile.contactsEnabled,
      hotlineDescription: originalProfile.hotlineDescription,
      hotlineContacts: originalProfile.hotlineContacts,
      officeHours: originalProfile.officeHours,
      socialLinks: originalProfile.socialLinks,
    })
  })

  it('persists the Static Pages lifecycle, group ordering, menu, and audit trail', async () => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const scopes = [
      staticPagesFeatureDefinition.permissions.read,
      staticPagesFeatureDefinition.permissions.write,
      staticPagesFeatureDefinition.permissions.publish,
      staticPagesFeatureDefinition.permissions.groups,
    ]
    const expectedEvents: {
      readonly requestId: string
      readonly action: string
      readonly targetType: string
    }[] = []
    const mutationClient = (
      label: string,
      action: string,
      targetType: string,
    ) => {
      const requestId = `static-lifecycle-${label}-${suffix}`
      expectedEvents.push({ requestId, action, targetType })
      return createAuthenticatedClient(requestId, scopes)
    }

    const group = await mutationClient(
      'group-create',
      'static-pages.group.created',
      'static-page-group',
    ).staticPages.groups.create({
      slug: `integration-group-${suffix}`,
      title: `Інтеграційна група ${suffix}`,
      menuIcon: 'book-open',
      isActive: true,
    })
    const page = await mutationClient(
      'page-create',
      'static-pages.page.created',
      'static-page',
    ).staticPages.admin.create({
      slug: `integration-page-${suffix}`,
      title: `Інтеграційна сторінка ${suffix}`,
      groupId: group.id,
      body: emptyTiptapDocument,
      inMenu: true,
      menuIcon: 'info',
      sort: 1,
    })
    await mutationClient(
      'group-update',
      'static-pages.group.updated',
      'static-page-group',
    ).staticPages.groups.update({
      id: group.id,
      slug: group.slug,
      title: `${group.title} · оновлено`,
      menuIcon: group.menuIcon,
      isActive: true,
    })

    const groupReader = createAuthenticatedClient(
      `static-lifecycle-groups-read-${suffix}`,
      scopes,
    )
    const groups = await groupReader.staticPages.groups.list({})
    await mutationClient(
      'groups-reorder',
      'static-pages.groups.reordered',
      'static-page-groups',
    ).staticPages.groups.reorder({
      orderedIds: [
        group.id,
        ...groups
          .filter((candidate) => candidate.id !== group.id)
          .map((candidate) => candidate.id),
      ],
    })
    await mutationClient(
      'page-publish',
      'static-pages.page.published',
      'static-page',
    ).staticPages.admin.setPublication({
      id: page.id,
      state: 'published',
      publishedAt: null,
    })
    const renamedPage = await mutationClient(
      'page-rename',
      'static-pages.page.updated',
      'static-page',
    ).staticPages.admin.update({
      id: page.id,
      slug: `integration-page-renamed-${suffix}`,
      title: page.title,
      groupId: page.group?.id ?? null,
      body: page.body,
      inMenu: page.inMenu,
      menuIcon: page.menuIcon,
      sort: page.sort,
    })

    const menu = await client.staticPages.menu({})
    expect(
      menu.groups.find((candidate) => candidate.id === group.id),
    ).toMatchObject({
      path: `/useful-info/group/${group.slug}`,
      items: [
        {
          id: page.id,
          path: `/useful-info/${renamedPage.slug}`,
        },
      ],
    })
    await expect(
      client.staticPages.resolveRedirect({ slug: page.slug }),
    ).resolves.toEqual({ slug: renamedPage.slug })
    await expect(
      client.staticPages.get({ slug: page.slug }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    await mutationClient(
      'page-unpublish',
      'static-pages.page.unpublished',
      'static-page',
    ).staticPages.admin.setPublication({ id: page.id, state: 'draft' })
    await mutationClient(
      'page-archive',
      'static-pages.page.archived',
      'static-page',
    ).staticPages.admin.archive({ id: page.id })
    await mutationClient(
      'page-restore',
      'static-pages.page.restored',
      'static-page',
    ).staticPages.admin.setPublication({ id: page.id, state: 'draft' })
    await mutationClient(
      'page-rearchive',
      'static-pages.page.archived',
      'static-page',
    ).staticPages.admin.archive({ id: page.id })
    await mutationClient(
      'page-remove',
      'static-pages.page.removed',
      'static-page',
    ).staticPages.admin.remove({ id: page.id })
    await mutationClient(
      'group-remove',
      'static-pages.group.removed',
      'static-page-group',
    ).staticPages.groups.remove({ id: group.id })

    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality) {
      throw new Error('Test municipality route disappeared')
    }
    const storedEvents = await runtime.withTenantDatabase(
      municipality,
      (database) =>
        database
          .select()
          .from(auditEvents)
          .where(
            inArray(
              auditEvents.requestId,
              expectedEvents.map((event) => event.requestId),
            ),
          ),
    )
    const eventsByRequest = new Map(
      storedEvents.map((event) => [event.requestId, event]),
    )
    expect(storedEvents).toHaveLength(expectedEvents.length)
    for (const expected of expectedEvents) {
      expect(eventsByRequest.get(expected.requestId)).toMatchObject({
        municipalityId: testMunicipality.id,
        actorSubject: testMunicipality.actor.subject,
        actorOrganizationId: expectedOrganizationId,
        requestId: expected.requestId,
        featureKey: 'static-pages',
        action: expected.action,
        targetType: expected.targetType,
      })
    }
  })

  it('persists News editing, publication, pin displacement, and audit attribution', async () => {
    const fixture = createNewsTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const activeCategory = fixture.categories.find(
      (category) => category.isActive,
    )
    const tag = fixture.tags[0]
    const priorPinned = fixture.articles.find((article) => article.isPinned)
    if (!activeCategory || !tag || !priorPinned) {
      throw new Error('The News lifecycle fixture is incomplete')
    }

    const suffix = crypto.randomUUID().slice(0, 8)
    const scopes = [
      newsFeatureDefinition.permissions.read,
      newsFeatureDefinition.permissions.write,
      newsFeatureDefinition.permissions.publish,
    ]
    const createRequestId = `news-create-${suffix}`
    const updateRequestId = `news-update-${suffix}`
    const publishRequestId = `news-publish-${suffix}`
    const requestIds = [createRequestId, updateRequestId, publishRequestId]
    const article: NewsArticleWrite = {
      slug: `integration-news-${suffix}`,
      title: `Інтеграційна новина ${suffix}`,
      teaser: 'Вигаданий матеріал для перевірки реального API новин.',
      categoryId: activeCategory.id,
      tagIds: [tag.id],
      body: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Початковий текст новини.' }],
          },
        ],
      },
      coverObjectId: priorPinned.cover?.id ?? null,
      gallery: priorPinned.gallery.map((item) => ({
        objectId: item.object.id,
        caption: item.caption,
        sortOrder: item.sortOrder,
      })),
      documentIds: priorPinned.documents.map((document) => document.id),
      isPinned: false,
      isHighlighted: false,
    }
    let createdId: string | null = null

    try {
      const created = await createAuthenticatedClient(
        createRequestId,
        scopes,
      ).news.admin.create(article)
      createdId = created.id
      expect(created).toMatchObject({
        slug: article.slug,
        state: 'draft',
        publishedAt: null,
        isPinned: false,
        bodyHtml: '<p>Початковий текст новини.</p>',
        cover: { id: priorPinned.cover?.id },
        gallery: priorPinned.gallery.map((item) => ({
          object: { id: item.object.id },
          caption: item.caption,
          sortOrder: item.sortOrder,
        })),
        documents: priorPinned.documents.map((document) => ({
          id: document.id,
        })),
      })

      const updated = await createAuthenticatedClient(
        updateRequestId,
        scopes,
      ).news.admin.update({
        ...article,
        id: created.id,
        title: `${article.title} · оновлено`,
        isPinned: true,
      })
      expect(updated).toMatchObject({
        title: `${article.title} · оновлено`,
        state: 'draft',
        isPinned: true,
      })

      const published = await createAuthenticatedClient(
        publishRequestId,
        scopes,
      ).news.admin.publish({
        id: created.id,
        publishedAt: null,
      })
      expect(published).toMatchObject({
        state: 'published',
        isPinned: true,
        publishedAt: expect.any(String),
      })
      await expect(
        client.news.get({ slug: article.slug }),
      ).resolves.toMatchObject({
        id: created.id,
        title: `${article.title} · оновлено`,
      })
      await expect(
        createAuthenticatedClient(
          `news-prior-pin-read-${suffix}`,
          scopes,
        ).news.admin.get({ id: priorPinned.id }),
      ).resolves.toMatchObject({ isPinned: false })

      const municipality = await runtime.resolveReadyMunicipality(
        testMunicipality.hostname,
      )
      if (!municipality) {
        throw new Error('Test municipality route disappeared')
      }
      const storedEvents = await runtime.withTenantDatabase(
        municipality,
        (database) =>
          database
            .select()
            .from(auditEvents)
            .where(inArray(auditEvents.requestId, requestIds)),
      )
      const eventsByRequest = new Map(
        storedEvents.map((event) => [event.requestId, event]),
      )

      expect(storedEvents).toHaveLength(requestIds.length)
      expect(eventsByRequest.get(createRequestId)).toMatchObject({
        municipalityId: testMunicipality.id,
        actorId: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
        ),
        actorSubject: testMunicipality.actor.subject,
        actorOrganizationId: expectedOrganizationId,
        requestId: createRequestId,
        featureKey: 'news',
        action: 'news.article.created',
        targetType: 'news-article',
        targetId: created.id,
        details: {
          previousState: null,
          state: 'draft',
          isPinned: false,
          displacedPinnedArticleId: null,
          objectIds: [
            ...(priorPinned.cover ? [priorPinned.cover.id] : []),
            ...priorPinned.gallery.map((item) => item.object.id),
          ],
          documentIds: priorPinned.documents.map((document) => document.id),
        },
      })
      expect(eventsByRequest.get(updateRequestId)).toMatchObject({
        actorId: eventsByRequest.get(createRequestId)?.actorId,
        actorSubject: testMunicipality.actor.subject,
        actorOrganizationId: expectedOrganizationId,
        requestId: updateRequestId,
        featureKey: 'news',
        action: 'news.article.updated',
        targetType: 'news-article',
        targetId: created.id,
        details: {
          previousState: 'draft',
          state: 'draft',
          isPinned: true,
          displacedPinnedArticleId: priorPinned.id,
        },
      })
      expect(eventsByRequest.get(publishRequestId)).toMatchObject({
        actorId: eventsByRequest.get(createRequestId)?.actorId,
        actorSubject: testMunicipality.actor.subject,
        actorOrganizationId: expectedOrganizationId,
        requestId: publishRequestId,
        featureKey: 'news',
        action: 'news.article.published',
        targetType: 'news-article',
        targetId: created.id,
        details: {
          previousState: 'draft',
          state: 'published',
          publishedAt: published.publishedAt,
          isPinned: true,
          displacedPinnedArticleId: null,
        },
      })
    } finally {
      const cleanupClient = (label: string) =>
        createAuthenticatedClient(`news-cleanup-${label}-${suffix}`, scopes)

      if (createdId) {
        const created = await cleanupClient('created-read')
          .news.admin.get({ id: createdId })
          .catch(() => null)
        if (created) {
          if (created.state !== 'archived') {
            await cleanupClient('created-archive').news.admin.archive({
              id: created.id,
            })
          }
          await cleanupClient('created-remove').news.admin.remove({
            id: created.id,
          })
        }
      }

      const currentPriorPin = await cleanupClient('prior-read')
        .news.admin.get({ id: priorPinned.id })
        .catch(() => null)
      if (currentPriorPin && !currentPriorPin.isPinned) {
        const editablePriorPin =
          currentPriorPin.state === 'published'
            ? await cleanupClient('prior-unpublish').news.admin.unpublish({
                id: currentPriorPin.id,
              })
            : currentPriorPin.state === 'archived'
              ? await cleanupClient('prior-restore').news.admin.restore({
                  id: currentPriorPin.id,
                })
              : currentPriorPin
        await cleanupClient('prior-repin').news.admin.update({
          id: editablePriorPin.id,
          slug: editablePriorPin.slug,
          title: editablePriorPin.title,
          teaser: editablePriorPin.teaser,
          categoryId: editablePriorPin.category.id,
          tagIds: editablePriorPin.tags.map((candidate) => candidate.id),
          body: editablePriorPin.body,
          coverObjectId: editablePriorPin.cover?.id ?? null,
          gallery: editablePriorPin.gallery.map((item) => ({
            id: item.id,
            objectId: item.object.id,
            caption: item.caption,
            sortOrder: item.sortOrder,
          })),
          documentIds: editablePriorPin.documents.map(
            (document) => document.id,
          ),
          isPinned: true,
          isHighlighted: false,
        })
        await cleanupClient('prior-republish').news.admin.publish({
          id: editablePriorPin.id,
          publishedAt: priorPinned.publishedAt,
        })
      }
    }
  })

  it('protects cross-feature News tags and merges their references atomically', async () => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const scopes = [
      newsFeatureDefinition.permissions.read,
      newsFeatureDefinition.permissions.dictionaries,
    ]
    const dictionaryClient = (label: string) =>
      createAuthenticatedClient(`news-dictionary-${label}-${suffix}`, scopes)
    const source = await dictionaryClient('source').news.admin.tags.create({
      slug: `integration-source-${suffix}`,
      label: `Джерельний тег ${suffix}`,
      color: null,
    })
    const target = await dictionaryClient('target').news.admin.tags.create({
      slug: `integration-target-${suffix}`,
      label: `Цільовий тег ${suffix}`,
      color: '#2563eb',
    })
    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality) {
      throw new Error('Test municipality route disappeared')
    }
    const settings = await runtime.withTenantDatabase(
      municipality,
      async (database) =>
        (await database.select().from(genderEqualitySettings).limit(1))[0] ??
        null,
    )
    if (!settings) {
      throw new Error('The Gender Equality cross-feature fixture is missing')
    }

    try {
      await runtime.withTenantDatabase(municipality, (database) =>
        database
          .update(genderEqualitySettings)
          .set({ newsTagId: source.id })
          .where(eq(genderEqualitySettings.key, settings.key)),
      )
      await expect(
        dictionaryClient('protected-remove').news.admin.tags.remove({
          id: source.id,
        }),
      ).rejects.toMatchObject({ code: 'CONFLICT' })

      await expect(
        dictionaryClient('merge').news.admin.tags.merge({
          sourceId: source.id,
          targetId: target.id,
        }),
      ).resolves.toEqual(target)

      const [updatedSettings, mergeAudit] = await runtime.withTenantDatabase(
        municipality,
        async (database) => {
          const updated = await database
            .select()
            .from(genderEqualitySettings)
            .where(eq(genderEqualitySettings.key, settings.key))
          const audits = await database
            .select()
            .from(auditEvents)
            .where(eq(auditEvents.requestId, `news-dictionary-merge-${suffix}`))
          return [updated[0] ?? null, audits[0] ?? null] as const
        },
      )
      expect(updatedSettings).toMatchObject({
        newsTagId: target.id,
        revision: settings.revision + 1,
      })
      expect(mergeAudit).toMatchObject({
        featureKey: 'news',
        action: 'news.tag.merged',
        targetType: 'news-tag',
        targetId: source.id,
        details: { mergedIntoTagId: target.id },
      })
    } finally {
      await runtime.withTenantDatabase(municipality, (database) =>
        database
          .update(genderEqualitySettings)
          .set({
            newsTagId: settings.newsTagId,
            revision: settings.revision,
            updatedAt: settings.updatedAt,
          })
          .where(eq(genderEqualitySettings.key, settings.key)),
      )
      await dictionaryClient('cleanup-source')
        .news.admin.tags.remove({ id: source.id })
        .catch(() => undefined)
      await dictionaryClient('cleanup-target')
        .news.admin.tags.remove({ id: target.id })
        .catch(() => undefined)
    }
  })

  it('persists the Documents draft-to-public lifecycle and audit attribution', async () => {
    const fixture = createDocumentsTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const type = fixture.types.find((candidate) => candidate.isActive)
    const status = fixture.businessStatuses.find(
      (candidate) => candidate.isActive,
    )
    const category = fixture.categories.find((candidate) => candidate.isActive)
    const tag = fixture.tags.find((candidate) => candidate.isActive)
    const readyObject = fixture.storedObjects.find(
      (object) => object.state === 'ready',
    )
    if (!type || !status || !category || !tag || !readyObject) {
      throw new Error('The Documents lifecycle fixture is incomplete')
    }

    const suffix = crypto.randomUUID().slice(0, 8)
    const scopes = [
      documentsFeatureDefinition.permissions.read,
      documentsFeatureDefinition.permissions.write,
      documentsFeatureDefinition.permissions.publish,
    ]
    const requestIds = {
      create: `documents-create-${suffix}`,
      update: `documents-update-${suffix}`,
      publish: `documents-publish-${suffix}`,
      unpublish: `documents-unpublish-${suffix}`,
      archive: `documents-archive-${suffix}`,
      remove: `documents-remove-${suffix}`,
    }
    const write: DocumentWrite = {
      number: `ІНТ-${suffix}`,
      title: `Інтеграційний документ ${suffix}`,
      typeId: type.id,
      businessStatusId: status.id,
      categoryId: category.id,
      tagIds: [tag.id],
      keywordIds: [],
      sessionId: null,
      convocationId: null,
      responsibleUnitId: fixture.responsibleUnitIds[0] ?? null,
      publicationDate: '2026-03-01',
      acceptedOn: '2026-02-28',
      expiresOn: null,
      files: [
        {
          objectId: readyObject.id,
          role: 'main',
          title: null,
          sortOrder: 0,
        },
      ],
      relatedDocumentIds: [],
    }
    let createdId: string | null = null

    try {
      const created = await createAuthenticatedClient(
        requestIds.create,
        scopes,
      ).documents.admin.create(write)
      createdId = created.id
      expect(created).toMatchObject({
        state: 'draft',
        number: write.number,
        title: write.title,
      })

      const updated = await createAuthenticatedClient(
        requestIds.update,
        scopes,
      ).documents.admin.update({
        ...write,
        id: created.id,
        title: `${write.title} · оновлено`,
        files: created.files.map((file) => ({
          id: file.id,
          objectId: file.object?.id ?? null,
          role: file.role,
          title: file.title,
          sortOrder: file.sortOrder,
        })),
      })
      expect(updated.files[0]?.id).toBe(created.files[0]?.id)

      const published = await createAuthenticatedClient(
        requestIds.publish,
        scopes,
      ).documents.admin.publish({ id: created.id })
      expect(published.state).toBe('published')
      await expect(
        client.documents.get({ id: created.id }),
      ).resolves.toMatchObject({
        id: created.id,
        title: `${write.title} · оновлено`,
      })

      await createAuthenticatedClient(
        requestIds.unpublish,
        scopes,
      ).documents.admin.unpublish({ id: created.id })
      await expect(
        client.documents.get({ id: created.id }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })

      await createAuthenticatedClient(
        requestIds.archive,
        scopes,
      ).documents.admin.archive({ id: created.id })
      await expect(
        createAuthenticatedClient(
          `documents-archived-read-${suffix}`,
          scopes,
        ).documents.admin.get({ id: created.id }),
      ).resolves.toMatchObject({ state: 'archived' })

      await createAuthenticatedClient(
        requestIds.remove,
        scopes,
      ).documents.admin.remove({ id: created.id })
      createdId = null

      const municipality = await runtime.resolveReadyMunicipality(
        testMunicipality.hostname,
      )
      if (!municipality) {
        throw new Error('Test municipality route disappeared')
      }
      const storedEvents = await runtime.withTenantDatabase(
        municipality,
        (database) =>
          database
            .select()
            .from(auditEvents)
            .where(inArray(auditEvents.requestId, Object.values(requestIds))),
      )
      const eventsByRequest = new Map(
        storedEvents.map((event) => [event.requestId, event]),
      )

      expect(storedEvents).toHaveLength(Object.keys(requestIds).length)
      expect(eventsByRequest.get(requestIds.create)).toMatchObject({
        municipalityId: testMunicipality.id,
        actorSubject: testMunicipality.actor.subject,
        actorOrganizationId: expectedOrganizationId,
        featureKey: 'documents',
        action: 'documents.document.created',
        targetType: 'document',
        targetId: created.id,
      })
      expect(eventsByRequest.get(requestIds.update)?.action).toBe(
        'documents.document.updated',
      )
      expect(eventsByRequest.get(requestIds.publish)?.action).toBe(
        'documents.document.published',
      )
      expect(eventsByRequest.get(requestIds.unpublish)?.action).toBe(
        'documents.document.unpublished',
      )
      expect(eventsByRequest.get(requestIds.archive)?.action).toBe(
        'documents.document.archived',
      )
      expect(eventsByRequest.get(requestIds.remove)?.action).toBe(
        'documents.document.removed',
      )
    } finally {
      if (createdId) {
        const cleanupClient = (label: string) =>
          createAuthenticatedClient(
            `documents-cleanup-${label}-${suffix}`,
            scopes,
          )
        const existing = await cleanupClient('read')
          .documents.admin.get({ id: createdId })
          .catch(() => null)
        if (existing) {
          if (existing.state !== 'archived') {
            await cleanupClient('archive').documents.admin.archive({
              id: existing.id,
            })
          }
          await cleanupClient('remove').documents.admin.remove({
            id: existing.id,
          })
        }
      }
    }
  })

  it('persists Links editing, activation, removal, and audit attribution', async () => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const scopes = [
      linksFeatureDefinition.permissions.read,
      linksFeatureDefinition.permissions.write,
    ]
    const requestIds = {
      create: `links-create-${suffix}`,
      update: `links-update-${suffix}`,
      activation: `links-activation-${suffix}`,
      remove: `links-remove-${suffix}`,
    }
    const input: LinksCreateInput = {
      label: `Інтеграційний сервіс ${suffix}`,
      url: `https://integration-${suffix}.example.test/service`,
      colorToken: 'Blue',
      isActive: true,
    }
    let createdId: string | null = null

    try {
      const created = await createAuthenticatedClient(
        requestIds.create,
        scopes,
      ).links.admin.create(input)
      createdId = created.id
      expect(created).toMatchObject(input)
      await expect(client.links.list({})).resolves.toContainEqual({
        id: created.id,
        label: input.label,
        url: input.url,
        colorToken: input.colorToken,
      })

      const updated = await createAuthenticatedClient(
        requestIds.update,
        scopes,
      ).links.admin.update({
        id: created.id,
        label: `${input.label} · оновлено`,
        url: `http://integration-${suffix}.example.test/archive`,
        colorToken: 'OrangeDark',
      })
      expect(updated).toMatchObject({
        id: created.id,
        label: `${input.label} · оновлено`,
        isActive: true,
      })

      await createAuthenticatedClient(
        requestIds.activation,
        scopes,
      ).links.admin.setActive({
        id: created.id,
        isActive: false,
      })
      expect(
        (await client.links.list({})).some((link) => link.id === created.id),
      ).toBe(false)

      await createAuthenticatedClient(
        requestIds.remove,
        scopes,
      ).links.admin.remove({ id: created.id })
      createdId = null

      const municipality = await runtime.resolveReadyMunicipality(
        testMunicipality.hostname,
      )
      if (!municipality) {
        throw new Error('Test municipality route disappeared')
      }
      const storedEvents = await runtime.withTenantDatabase(
        municipality,
        (database) =>
          database
            .select()
            .from(auditEvents)
            .where(inArray(auditEvents.requestId, Object.values(requestIds))),
      )
      const eventsByRequest = new Map(
        storedEvents.map((event) => [event.requestId, event]),
      )

      expect(storedEvents).toHaveLength(Object.keys(requestIds).length)
      expect(eventsByRequest.get(requestIds.create)).toMatchObject({
        municipalityId: testMunicipality.id,
        actorSubject: testMunicipality.actor.subject,
        actorOrganizationId: expectedOrganizationId,
        featureKey: 'links',
        action: 'links.link.created',
        targetType: 'link',
        targetId: created.id,
      })
      expect(eventsByRequest.get(requestIds.update)?.action).toBe(
        'links.link.updated',
      )
      expect(eventsByRequest.get(requestIds.activation)?.action).toBe(
        'links.link.activation-changed',
      )
      expect(eventsByRequest.get(requestIds.remove)?.action).toBe(
        'links.link.removed',
      )
    } finally {
      if (createdId) {
        await createAuthenticatedClient(
          `links-cleanup-${suffix}`,
          scopes,
        ).links.admin.remove({ id: createdId })
      }
    }
  })

  it('persists the Broadcasts lifecycle, governance, and audit attribution', async () => {
    const fixture = createBroadcastsTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const session = fixture.references.sessions.find(
      (candidate) => candidate.convocation !== null,
    )
    if (!session?.convocation) {
      throw new Error('The Broadcasts governance fixture is incomplete')
    }

    const suffix = crypto.randomUUID().slice(0, 8)
    const scopes = [
      broadcastsFeatureDefinition.permissions.read,
      broadcastsFeatureDefinition.permissions.write,
      broadcastsFeatureDefinition.permissions.publish,
    ]
    const requestIds = {
      create: `broadcasts-create-${suffix}`,
      update: `broadcasts-update-${suffix}`,
      publish: `broadcasts-publish-${suffix}`,
      unpublish: `broadcasts-unpublish-${suffix}`,
      archive: `broadcasts-archive-${suffix}`,
      remove: `broadcasts-remove-${suffix}`,
    }
    const input: BroadcastVideoCreateInput = {
      kind: 'board_meeting',
      title: `Інтеграційна трансляція ${suffix}`,
      description: 'Повністю вигаданий запис для інтеграційного тесту.',
      durationLabel: '12 хв',
      youtubeSource: 'https://youtu.be/TstLive0001',
      eventAt: '2026-03-02T10:00:00.000Z',
      sessionId: session.id,
      convocationId: session.convocation.id,
    }
    let createdId: string | null = null

    try {
      const created = await createAuthenticatedClient(
        requestIds.create,
        scopes,
      ).broadcasts.admin.create(input)
      createdId = created.id
      expect(created).toMatchObject({
        state: 'draft',
        youtubeVideoId: 'TstLive0001',
        session: { id: session.id },
        convocation: { id: session.convocation.id },
      })

      const updated = await createAuthenticatedClient(
        requestIds.update,
        scopes,
      ).broadcasts.admin.update({
        ...input,
        id: created.id,
        expectedUpdatedAt: created.updatedAt,
        title: `${input.title} · оновлено`,
        youtubeSource: 'https://www.youtube.com/watch?v=TstLive0002',
      })
      expect(updated).toMatchObject({
        title: `${input.title} · оновлено`,
        youtubeVideoId: 'TstLive0002',
      })

      await createAuthenticatedClient(
        requestIds.publish,
        scopes,
      ).broadcasts.admin.publish({ id: created.id })
      await expect(
        client.broadcasts.get({ id: created.id }),
      ).resolves.toMatchObject({
        id: created.id,
        youtubeEmbedUrl: 'https://www.youtube-nocookie.com/embed/TstLive0002',
      })

      await createAuthenticatedClient(
        requestIds.unpublish,
        scopes,
      ).broadcasts.admin.unpublish({ id: created.id })
      await expect(
        client.broadcasts.get({ id: created.id }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })

      await createAuthenticatedClient(
        requestIds.archive,
        scopes,
      ).broadcasts.admin.archive({ id: created.id })
      await createAuthenticatedClient(
        requestIds.remove,
        scopes,
      ).broadcasts.admin.remove({ id: created.id })
      createdId = null

      const municipality = await runtime.resolveReadyMunicipality(
        testMunicipality.hostname,
      )
      if (!municipality) {
        throw new Error('Test municipality route disappeared')
      }
      const storedEvents = await runtime.withTenantDatabase(
        municipality,
        (database) =>
          database
            .select()
            .from(auditEvents)
            .where(inArray(auditEvents.requestId, Object.values(requestIds))),
      )
      const eventsByRequest = new Map(
        storedEvents.map((event) => [event.requestId, event]),
      )

      expect(storedEvents).toHaveLength(Object.keys(requestIds).length)
      expect(eventsByRequest.get(requestIds.create)).toMatchObject({
        municipalityId: testMunicipality.id,
        actorSubject: testMunicipality.actor.subject,
        actorOrganizationId: expectedOrganizationId,
        featureKey: 'broadcasts',
        action: 'broadcasts.video.created',
        targetType: 'broadcast-video',
        targetId: created.id,
        details: {
          kind: 'board_meeting',
          state: 'draft',
          sessionId: session.id,
          convocationId: session.convocation.id,
        },
      })
      expect(eventsByRequest.get(requestIds.update)?.action).toBe(
        'broadcasts.video.updated',
      )
      expect(eventsByRequest.get(requestIds.publish)?.action).toBe(
        'broadcasts.video.published',
      )
      expect(eventsByRequest.get(requestIds.unpublish)?.action).toBe(
        'broadcasts.video.unpublished',
      )
      expect(eventsByRequest.get(requestIds.archive)?.action).toBe(
        'broadcasts.video.archived',
      )
      expect(eventsByRequest.get(requestIds.remove)?.action).toBe(
        'broadcasts.video.removed',
      )
    } finally {
      if (createdId) {
        const cleanupClient = (label: string) =>
          createAuthenticatedClient(
            `broadcasts-cleanup-${label}-${suffix}`,
            scopes,
          )
        const existing = await cleanupClient('read')
          .broadcasts.admin.get({ id: createdId })
          .catch(() => null)
        if (existing) {
          if (existing.state !== 'archived') {
            await cleanupClient('archive').broadcasts.admin.archive({
              id: existing.id,
            })
          }
          await cleanupClient('remove').broadcasts.admin.remove({
            id: existing.id,
          })
        }
      }
    }
  })

  it('updates both Broadcasts About sections atomically', async () => {
    const fixture = createBroadcastsTestFixture(
      testMunicipality.id,
      testMunicipality.name,
      testMunicipality.seededAt,
    )
    const suffix = crypto.randomUUID().slice(0, 8)
    const scopes = [
      broadcastsFeatureDefinition.permissions.read,
      broadcastsFeatureDefinition.permissions.write,
    ]
    const requestId = `broadcasts-about-${suffix}`
    const body = (label: string) =>
      ({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: `${label} ${suffix}` }],
          },
        ],
      }) as const

    try {
      const updated = await createAuthenticatedClient(
        requestId,
        scopes,
      ).broadcasts.admin.updateAbout({
        sections: [
          { kind: 'board_meeting', body: body('Засідання') },
          { kind: 'surveillance', body: body('Камери') },
        ],
      })
      expect(updated.map((section) => section.bodyHtml)).toEqual([
        `<p>Засідання ${suffix}</p>`,
        `<p>Камери ${suffix}</p>`,
      ])
      await expect(
        Promise.all([
          client.broadcasts.about({ kind: 'board_meeting' }),
          client.broadcasts.about({ kind: 'surveillance' }),
        ]),
      ).resolves.toMatchObject([
        { bodyHtml: `<p>Засідання ${suffix}</p>` },
        { bodyHtml: `<p>Камери ${suffix}</p>` },
      ])

      const municipality = await runtime.resolveReadyMunicipality(
        testMunicipality.hostname,
      )
      if (!municipality) {
        throw new Error('Test municipality route disappeared')
      }
      const storedEvents = await runtime.withTenantDatabase(
        municipality,
        (database) =>
          database
            .select()
            .from(auditEvents)
            .where(inArray(auditEvents.requestId, [requestId])),
      )
      expect(storedEvents).toMatchObject([
        {
          featureKey: 'broadcasts',
          action: 'broadcasts.about.updated',
          targetType: 'broadcast-about',
          targetId: 'all',
        },
      ])
    } finally {
      await createAuthenticatedClient(
        `broadcasts-about-cleanup-${suffix}`,
        scopes,
      ).broadcasts.admin.updateAbout({
        sections: fixture.aboutSections.map((section) => ({
          kind: section.kind,
          body: section.body,
        })) as [
          {
            kind: 'board_meeting'
            body: (typeof fixture.aboutSections)[number]['body']
          },
          {
            kind: 'surveillance'
            body: (typeof fixture.aboutSections)[number]['body']
          },
        ],
      })
    }
  })

  it('rolls back domain writes when the audit repository rejects attribution', async () => {
    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality?.logtoOrganizationId) {
      throw new Error('Test municipality audit scope disappeared')
    }
    const organizationId = municipality.logtoOrganizationId
    const requestPrefix = `audit-rollback-${crypto.randomUUID()}`
    const createMutation = (requestId: string) =>
      ({
        actor: {
          id: testMunicipality.actor.id,
          municipalityId: '00000000-0000-4000-8000-000000000101',
          subject: testMunicipality.actor.subject,
          organizationId,
          displayName: testMunicipality.actor.displayName,
        },
        requestId,
        occurredAt: new Date('2026-07-31T12:00:00.000Z'),
      }) as const
    const failedRequestIds = [
      `${requestPrefix}-profile`,
      `${requestPrefix}-static-create`,
      `${requestPrefix}-static-update`,
      `${requestPrefix}-static-publication`,
      `${requestPrefix}-static-group`,
      `${requestPrefix}-enterprise-status`,
    ] as const

    await runtime.withTenantDatabase(municipality, async (database) => {
      const scope = {
        municipalityId: municipality.id,
        organizationId,
      }
      const profileRepository = createDrizzleMunicipalityProfileRepository(
        database,
        municipality.id,
        (transaction) => createTenantAuditEventRepository(transaction, scope),
      )
      const profileBefore = await profileRepository.get()
      if (!profileBefore) {
        throw new Error('Test municipality profile disappeared')
      }

      await expect(
        profileRepository.update(
          {
            name: 'Цей профіль має бути відкочений',
            shortName: profileBefore.shortName,
            description: profileBefore.description,
            email: profileBefore.email,
            phone: profileBefore.phone,
            addressLine: profileBefore.addressLine,
            latitude: profileBefore.latitude,
            longitude: profileBefore.longitude,
            regionName: profileBefore.regionName,
            administrativeCenterName: profileBefore.administrativeCenterName,
            edrpou: profileBefore.edrpou,
            koatuu: profileBefore.koatuu,
            contactsTitle: profileBefore.contactsTitle,
            contactsEnabled: profileBefore.contactsEnabled,
            hotlineDescription: profileBefore.hotlineDescription,
            hotlineContacts: profileBefore.hotlineContacts,
            officeHours: profileBefore.officeHours,
            socialLinks: profileBefore.socialLinks,
          },
          createMutation(failedRequestIds[0]),
        ),
      ).rejects.toThrow(/does not belong/u)
      await expect(profileRepository.get()).resolves.toEqual(profileBefore)

      const staticPagesRepository = createDrizzleStaticPagesRepository(
        database,
        (transaction) => createTenantAuditEventRepository(transaction, scope),
      )
      const pagesBefore = await staticPagesRepository.listAdmin({
        page: 1,
        pageSize: 1,
      })
      const body = sanitizeStaticPageRichText(emptyTiptapDocument)
      await expect(
        staticPagesRepository.create(
          {
            slug: `audit-rollback-${crypto.randomUUID().slice(0, 8)}`,
            title: 'Ця сторінка має бути відкочена',
            groupId: null,
            body: body.document,
            bodyHtml: body.html,
            inMenu: false,
            menuIcon: null,
            sort: 900_001,
            gallery: [],
            documents: [],
          },
          createMutation(failedRequestIds[1]),
        ),
      ).rejects.toThrow(/does not belong/u)
      await expect(
        staticPagesRepository.listAdmin({ page: 1, pageSize: 1 }),
      ).resolves.toMatchObject({ total: pagesBefore.total })

      const staticPagesFixture = createStaticPagesTestFixture(
        municipality.id,
        municipality.name,
        testMunicipality.seededAt,
      )
      const fixtureDraft = staticPagesFixture.pages.find(
        (page) => page.state === 'draft',
      )
      if (!fixtureDraft) {
        throw new Error('Test municipality draft page fixture disappeared')
      }
      const pageBefore = await staticPagesRepository.findAdmin(fixtureDraft.id)
      if (!pageBefore) {
        throw new Error('Test municipality draft page disappeared')
      }
      await expect(
        staticPagesRepository.update(
          pageBefore.id,
          {
            slug: pageBefore.slug,
            title: 'Ця назва сторінки має бути відкочена',
            groupId: pageBefore.group?.id ?? null,
            body: pageBefore.body,
            bodyHtml: pageBefore.bodyHtml,
            inMenu: pageBefore.inMenu,
            menuIcon: pageBefore.menuIcon,
            sort: pageBefore.sort,
            gallery: pageBefore.gallery.map((item) => ({
              id: item.id,
              objectId: item.object.id,
              altText: item.altText,
              sort: item.sort,
            })),
            documents: pageBefore.documents.map((item) => ({
              id: item.id,
              objectId: item.object.id,
              title: item.title,
              sort: item.sort,
            })),
          },
          createMutation(failedRequestIds[2]),
        ),
      ).rejects.toThrow(/does not belong/u)
      await expect(
        staticPagesRepository.findAdmin(pageBefore.id),
      ).resolves.toEqual(pageBefore)

      await expect(
        staticPagesRepository.setPublication(
          {
            id: pageBefore.id,
            state: 'published',
            publishedAt: null,
          },
          createMutation(failedRequestIds[3]),
        ),
      ).rejects.toThrow(/does not belong/u)
      await expect(
        staticPagesRepository.findAdmin(pageBefore.id),
      ).resolves.toEqual(pageBefore)

      const groupsBefore = await staticPagesRepository.listGroups()
      await expect(
        staticPagesRepository.createGroup(
          {
            slug: `audit-rollback-group-${crypto.randomUUID().slice(0, 8)}`,
            title: 'Ця група має бути відкочена',
            menuIcon: null,
            isActive: true,
          },
          createMutation(failedRequestIds[4]),
        ),
      ).rejects.toThrow(/does not belong/u)
      await expect(staticPagesRepository.listGroups()).resolves.toEqual(
        groupsBefore,
      )

      const enterprisesRegistryRepository =
        createDrizzleEnterprisesRegistryRepository(database, (transaction) =>
          createTenantAuditEventRepository(transaction, scope),
        )
      const enterprisesRegistryFixture = createEnterprisesRegistryTestFixture(
        municipality.id,
        municipality.name,
        testMunicipality.seededAt,
      )
      const activeEnterprise = enterprisesRegistryFixture.enterprises.find(
        (enterprise) => enterprise.status === 'active',
      )
      if (!activeEnterprise) {
        throw new Error(
          'Test municipality active enterprise fixture disappeared',
        )
      }
      const enterpriseBefore = await enterprisesRegistryRepository.findAdmin(
        activeEnterprise.id,
      )
      if (!enterpriseBefore) {
        throw new Error('Test municipality active enterprise disappeared')
      }
      await expect(
        enterprisesRegistryRepository.setStatus(
          enterpriseBefore.id,
          'inactive',
          createMutation(failedRequestIds[5]),
        ),
      ).rejects.toThrow(/does not belong/u)
      await expect(
        enterprisesRegistryRepository.findAdmin(enterpriseBefore.id),
      ).resolves.toEqual(enterpriseBefore)

      const failedAuditEvents = await database
        .select()
        .from(auditEvents)
        .where(inArray(auditEvents.requestId, failedRequestIds))
      expect(failedAuditEvents).toEqual([])
    })
  })

  it('rolls back a News write and audit append when its audit writer fails', async () => {
    const municipality = await runtime.resolveReadyMunicipality(
      testMunicipality.hostname,
    )
    if (!municipality?.logtoOrganizationId) {
      throw new Error('Test municipality News audit scope disappeared')
    }
    const organizationId = municipality.logtoOrganizationId
    const fixture = createNewsTestFixture(
      municipality.id,
      municipality.name,
      testMunicipality.seededAt,
    )
    const category = fixture.categories.find((candidate) => candidate.isActive)
    const tag = fixture.tags[0]
    const priorPinned = fixture.articles.find((article) => article.isPinned)
    if (!category || !tag || !priorPinned) {
      throw new Error('The News rollback fixture is incomplete')
    }

    const suffix = crypto.randomUUID().slice(0, 8)
    const slug = `news-rollback-${suffix}`
    const requestId = `news-rollback-${suffix}`
    const failureMessage = `deliberate News audit failure ${suffix}`

    await runtime.withTenantDatabase(municipality, async (database) => {
      const scope = {
        municipalityId: municipality.id,
        organizationId,
      }
      const projectedActor = await createTenantActorProjectionRepository(
        database,
        scope,
      ).project({
        subject: testMunicipality.actor.subject,
        profile: {
          displayName: testMunicipality.actor.displayName,
          email: testMunicipality.actor.email,
          phone: testMunicipality.actor.phone,
        },
        observedAt: testMunicipality.seededAt,
      })
      const repository = createDrizzleNewsRepository(
        database,
        (transaction) => {
          const auditRepository = createTenantAuditEventRepository(
            transaction,
            scope,
          )
          return {
            async append(event) {
              await auditRepository.append(event)
              throw new Error(failureMessage)
            },
          }
        },
        undefined,
        {
          municipalityId: municipality.id,
          objectImageUrl: (objectId) =>
            fixture.storedObjects.find((object) => object.id === objectId)
              ?.imageUrl ?? null,
        },
      )
      const priorPinnedBefore = await repository.findAdmin(priorPinned.id)
      if (!priorPinnedBefore) {
        throw new Error('The seeded pinned News article disappeared')
      }

      await expect(
        repository.create(
          {
            slug,
            title: 'Ця новина має бути відкочена',
            teaser: 'Вигаданий матеріал для перевірки атомарного відкочування.',
            categoryId: category.id,
            tagIds: [tag.id],
            body: emptyNewsTiptapDocument,
            isPinned: true,
            isHighlighted: false,
          },
          {
            actor: {
              id: projectedActor.id,
              municipalityId: municipality.id,
              subject: testMunicipality.actor.subject,
              organizationId,
              displayName: testMunicipality.actor.displayName,
            },
            requestId,
            occurredAt: new Date('2026-07-31T12:00:00.000Z'),
          },
        ),
      ).rejects.toThrow(failureMessage)

      await expect(
        repository.listAdmin({
          page: 1,
          pageSize: 20,
          search: slug,
        }),
      ).resolves.toMatchObject({ total: 0, items: [] })
      await expect(repository.findAdmin(priorPinned.id)).resolves.toEqual(
        priorPinnedBefore,
      )
      await expect(
        database
          .select()
          .from(auditEvents)
          .where(inArray(auditEvents.requestId, [requestId])),
      ).resolves.toEqual([])
    })
  })

  it('returns not found for an unknown hostname', async () => {
    const response = await rpcFetch(
      new Request('http://127.0.0.1:4000/rpc/platform/bootstrap', {
        method: 'POST',
        headers: {
          [municipalityHostnameHeader]: 'unknown.dosvit.localhost',
        },
      }),
    )

    expect(response.status).toBe(404)
    await expect(response.text()).resolves.toBe('Municipality not found')
  })
})
