import { createRemoteLogtoOrganizationTokenVerifier } from '@dosvit/auth-logto'
import { createRemoteLogtoAdminIdTokenVerifier } from '@dosvit/auth-logto/admin-id-token'
import {
  type LogtoApiConfig,
  loadOptionalLogtoApiConfig,
  loadOptionalLogtoManagementConfig,
} from '@dosvit/auth-logto/config'
import {
  createRemoteOrganizationMembershipPort,
  observeOrganizationMembershipPort,
} from '@dosvit/auth-logto/organization-membership'
import { createConfiguredMunicipalityDatabaseRuntime } from '@dosvit/database/runtime-config'
import {
  ObjectStorage,
  readImagorConfig,
  readObjectStorageConfig,
} from '@dosvit/storage'
import { createInngestAppealsSearchPublisher } from './appeals-search-publisher'
import { createInngestBroadcastsSearchPublisher } from './broadcasts-search-publisher'
import { loadBrowserRegressionRuntime } from './browser-regression-auth'
import { createBrowserRegressionOrganizationMembershipPort } from './browser-regression-membership'
import { createInngestCalendarSearchPublisher } from './calendar-search-publisher'
import { createDatabaseContextFactory } from './database-context'
import { createInngestDocumentsBulkPublisher } from './documents-bulk-publisher'
import { createInngestDocumentsSearchPublisher } from './documents-search-publisher'
import { createInngestEDataSpendingSyncPublisher } from './e-data-spending-sync-publisher'
import { createInngestEnterprisesRegistrySearchPublisher } from './enterprises-registry-search-publisher'
import { createOptionalGeocodingGateway } from './geocoding-gateway'
import { createRpcFetch } from './http'
import { createInngestInvestmentProjectsSearchPublisher } from './investment-projects-search-publisher'
import { createInngestJobsSearchPublisher } from './jobs-search-publisher'
import { createInngestMunicipalityFeaturePublisher } from './municipality-feature-publisher'
import { createInngestNewsSearchPublisher } from './news-search-publisher'
import { createInngestOpenBudgetSyncPublisher } from './open-budget-sync-publisher'
import { createInngestPetitionsSearchPublisher } from './petitions-search-publisher'
import { createInngestPublicDiscussionsSearchPublisher } from './public-discussions-search-publisher'
import { createOptionalPublicSearchClient } from './public-search-client'
import type { RequestTokenVerifiers } from './request-auth'
import { createInngestServicesSearchPublisher } from './services-search-publisher'
import {
  createApiInngestClient,
  createInngestStaticPagesSearchPublisher,
} from './static-pages-search-publisher'
import { createInngestSurveySearchPublisher } from './survey-search-publisher'
import { startApiTelemetry } from './telemetry'

export type ApiRuntime = {
  /** The whole API surface as one Web handler: `/rpc`, `/health/live`, `/health/ready`. */
  readonly fetch: (request: Request) => Promise<Response>
  readonly close: () => Promise<void>
}

export type ConfiguredLogtoRequestTokenVerifiers = {
  readonly organizationToken: NonNullable<
    RequestTokenVerifiers['organizationToken']
  >
  readonly adminIdToken: NonNullable<RequestTokenVerifiers['adminIdToken']>
}

export const createLogtoRequestTokenVerifiers = (
  config: LogtoApiConfig,
): ConfiguredLogtoRequestTokenVerifiers => ({
  organizationToken: {
    audience: config.organizationTokenAudience,
    systemOrganizationId: config.systemOrganizationId,
    verifier: createRemoteLogtoOrganizationTokenVerifier({
      issuer: config.issuer,
      audience: config.organizationTokenAudience,
      jwksUrl: config.jwksUrl,
    }),
  },
  adminIdToken: {
    audience: config.adminIdTokenAudience,
    systemOrganizationId: config.systemOrganizationId,
    verifier: createRemoteLogtoAdminIdTokenVerifier({
      issuer: config.issuer,
      audience: config.adminIdTokenAudience,
      jwksUrl: config.jwksUrl,
    }),
  },
})

/*
 * Builds the API as a plain fetch handler over an explicit environment.
 *
 * The wiring lives here rather than in `main.ts` so that the server entry is
 * the only part of the API that knows it is running under Bun. A serverless
 * host that offers Node — Netlify Functions, for the seeded deploy preview —
 * mounts this same handler without a second copy of the composition root.
 */
export const createApiRuntime = (
  environment: Readonly<Record<string, string | undefined>> = process.env,
): ApiRuntime => {
  const telemetryRuntime = startApiTelemetry(environment)
  const databaseRuntime = createConfiguredMunicipalityDatabaseRuntime({
    applicationName: 'dosvit-api',
    environment: environment,
    observer: {
      run: (name, correlation, operation) =>
        telemetryRuntime.runOperation(
          { kind: 'database', name, correlation },
          operation,
        ),
      recordPoolState: (state) =>
        telemetryRuntime.recordDatabasePoolState(state),
    },
  })
  const browserRegressionRuntime = loadBrowserRegressionRuntime(environment)
  const logtoConfig = browserRegressionRuntime
    ? null
    : loadOptionalLogtoApiConfig(environment)
  const requestTokenVerifiers = browserRegressionRuntime
    ? { testOrganizationToken: browserRegressionRuntime.verifier }
    : logtoConfig
      ? createLogtoRequestTokenVerifiers(logtoConfig)
      : {}
  const logtoManagementConfig = browserRegressionRuntime
    ? null
    : loadOptionalLogtoManagementConfig(environment)
  const organizationMembership = browserRegressionRuntime
    ? createBrowserRegressionOrganizationMembershipPort(
        browserRegressionRuntime.fixedNow,
      )
    : logtoManagementConfig
      ? observeOrganizationMembershipPort(
          createRemoteOrganizationMembershipPort({
            endpoint: logtoManagementConfig.endpoint,
            apiIndicator: logtoManagementConfig.managementApiIndicator,
            clientId: logtoManagementConfig.clientId,
            clientSecret: logtoManagementConfig.clientSecret,
          }),
          {
            run: (name, operation) =>
              telemetryRuntime.runOperation(
                { kind: 'external', name },
                operation,
              ),
          },
        )
      : undefined
  const objectStorage = new ObjectStorage(
    readObjectStorageConfig(environment),
    {
      observer: {
        run: (name, operation) =>
          telemetryRuntime.runOperation({ kind: 'external', name }, operation),
      },
    },
  )
  const imagorConfig = readImagorConfig(environment)
  const inngest = createApiInngestClient(environment)
  const municipalityFeaturePublisher =
    createInngestMunicipalityFeaturePublisher((event) => inngest.send(event))
  const staticPagesSearchPublisher = createInngestStaticPagesSearchPublisher(
    (event) => inngest.send(event),
  )
  const newsSearchPublisher = createInngestNewsSearchPublisher((event) =>
    inngest.send(event),
  )
  const calendarSearchPublisher = createInngestCalendarSearchPublisher(
    (event) => inngest.send(event),
  )
  const documentsSearchPublisher = createInngestDocumentsSearchPublisher(
    (event) => inngest.send(event),
  )
  const documentsBulkPublisher = createInngestDocumentsBulkPublisher((event) =>
    inngest.send(event),
  )
  const eDataSpendingSyncPublisher = createInngestEDataSpendingSyncPublisher(
    (event) => inngest.send(event),
  )
  const openBudgetSyncPublisher = createInngestOpenBudgetSyncPublisher(
    (event) => inngest.send(event),
  )
  const servicesSearchPublisher = createInngestServicesSearchPublisher(
    (event) => inngest.send(event),
  )
  const broadcastsSearchPublisher = createInngestBroadcastsSearchPublisher(
    (event) => inngest.send(event),
  )
  const appealsSearchPublisher = createInngestAppealsSearchPublisher((event) =>
    inngest.send(event),
  )
  const petitionsSearchPublisher = createInngestPetitionsSearchPublisher(
    (event) => inngest.send(event),
  )
  const jobsSearchPublisher = createInngestJobsSearchPublisher((event) =>
    inngest.send(event),
  )
  const investmentProjectsSearchPublisher =
    createInngestInvestmentProjectsSearchPublisher((event) =>
      inngest.send(event),
    )
  const surveySearchPublisher = createInngestSurveySearchPublisher((event) =>
    inngest.send(event),
  )
  const enterprisesRegistrySearchPublisher =
    createInngestEnterprisesRegistrySearchPublisher((event) =>
      inngest.send(event),
    )
  const publicDiscussionsSearchPublisher =
    createInngestPublicDiscussionsSearchPublisher((event) =>
      inngest.send(event),
    )
  const publicSearchClient = createOptionalPublicSearchClient(environment, {
    fetch: telemetryRuntime.instrumentFetch('meilisearch'),
  })
  const geocodingGateway = createOptionalGeocodingGateway(environment, {
    fetch: telemetryRuntime.instrumentFetch('photon'),
  })
  const fetch = createRpcFetch(
    createDatabaseContextFactory(
      databaseRuntime,
      requestTokenVerifiers,
      objectStorage,
      imagorConfig,
      staticPagesSearchPublisher,
      publicSearchClient,
      geocodingGateway,
      newsSearchPublisher,
      calendarSearchPublisher,
      documentsSearchPublisher,
      servicesSearchPublisher,
      broadcastsSearchPublisher,
      appealsSearchPublisher,
      petitionsSearchPublisher,
      jobsSearchPublisher,
      investmentProjectsSearchPublisher,
      surveySearchPublisher,
      enterprisesRegistrySearchPublisher,
      publicDiscussionsSearchPublisher,
      municipalityFeaturePublisher,
      organizationMembership,
      documentsBulkPublisher,
      eDataSpendingSyncPublisher,
      openBudgetSyncPublisher,
      browserRegressionRuntime
        ? {
            now: browserRegressionRuntime.now,
            browserRegressionPresentationAliases:
              browserRegressionRuntime.presentationAliases,
          }
        : undefined,
    ),
    () => databaseRuntime.checkPlatformConnection(),
    { writeRequestLog: telemetryRuntime.writeRequestLog },
  )

  return {
    fetch,
    close: async () => {
      await databaseRuntime.close()
      await telemetryRuntime.shutdown()
    },
  }
}
