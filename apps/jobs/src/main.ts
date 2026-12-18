import { appealsNotificationTemplates } from '@dosvit/appeals/server'
import { loadOptionalLogtoManagementConfig } from '@dosvit/auth-logto/config'
import {
  createRemoteOrganizationMembershipPort,
  observeOrganizationMembershipPort,
} from '@dosvit/auth-logto/organization-membership'
import { createConfiguredMunicipalityDatabaseRuntime } from '@dosvit/database/runtime-config'
import { jobsNotificationTemplates } from '@dosvit/jobs-feature/server'
import {
  createNotificationTemplateRegistry,
  type NotificationTransport,
} from '@dosvit/notification-delivery'
import {
  createSmtpNotificationTransport,
  readSmtpNotificationConfig,
} from '@dosvit/notification-delivery/smtp'
import { createCaptureNotificationTransport } from '@dosvit/notification-delivery/testing'
import { startNodeObservability } from '@dosvit/observability'
import { petitionNotificationTemplates } from '@dosvit/petitions/server'
import { publicDiscussionsNotificationTemplates } from '@dosvit/public-discussions/server'
import {
  createMeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'
import {
  ObjectStorage,
  readImagorConfig,
  readObjectStorageConfig,
} from '@dosvit/storage'
import { surveyNotificationTemplates } from '@dosvit/survey/server'
import { ConnectionState, connect } from 'inngest/connect'
import { createRuntimeAppealsNotificationOperations } from './appeal-notification-operations'
import {
  createAppealsSearchOperations,
  createRuntimeAppealsSearchDataSource,
} from './appeals-operations'
import {
  createBroadcastsSearchOperations,
  createRuntimeBroadcastsSearchDataSource,
} from './broadcasts-operations'
import {
  createCalendarSearchOperations,
  createRuntimeCalendarSearchDataSource,
} from './calendar-operations'
import { createJobsInngestClient } from './client'
import {
  createDocumentsBulkOperations,
  createRuntimeDocumentsBulkDataSource,
} from './documents-bulk-operations'
import {
  createDocumentsSearchOperations,
  createRuntimeDocumentsSearchDataSource,
} from './documents-operations'
import {
  createEDataSpendingSyncOperations,
  createRuntimeEDataSpendingSyncDataSource,
} from './e-data-spending-operations'
import {
  createEnterprisesRegistrySearchOperations,
  createRuntimeEnterprisesRegistrySearchDataSource,
} from './enterprises-registry-operations'
import { createJobsFunctions } from './functions'
import { createJobsHealthHandler } from './health'
import {
  createInvestmentProjectsSearchOperations,
  createRuntimeInvestmentProjectsSearchDataSource,
} from './investment-projects-operations'
import {
  createJobsFeatureSearchOperations,
  createRuntimeJobsSearchDataSource,
} from './jobs-feature-operations'
import { createRuntimeJobsNotificationOperations } from './jobs-notification-operations'
import {
  createNewsSearchOperations,
  createRuntimeNewsSearchDataSource,
} from './news-operations'
import { createRuntimeNotificationDeliveryOperations } from './notification-operations'
import {
  createNotificationQueueOperations,
  createRuntimeNotificationQueueDataSource,
} from './notification-queue-operations'
import { readNotificationWorkerConfig } from './notification-worker-config'
import {
  createInngestExtendedTracingMiddleware,
  createJobsObservabilityMiddleware,
} from './observability-middleware'
import {
  createOpenBudgetSyncOperations,
  createRuntimeOpenBudgetSyncDataSource,
} from './open-budget-operations'
import { createJobsOperationalMetrics } from './operational-metrics'
import {
  createRuntimeStaticPagesSearchDataSource,
  createStaticPagesSearchOperations,
} from './operations'
import { createLogtoMunicipalityNotificationAudienceResolver } from './organization-notification-audience'
import { createRuntimePetitionDeadlineOperations } from './petition-deadline-operations'
import { createRuntimePetitionNotificationOperations } from './petition-notification-operations'
import {
  createPetitionsSearchOperations,
  createRuntimePetitionsSearchDataSource,
} from './petitions-operations'
import {
  createPrivateExportOperations,
  createRuntimePrivateExportDataSource,
} from './private-export-operations'
import {
  createProzorroTendersSyncOperations,
  createRuntimeProzorroTendersSyncDataSource,
} from './prozorro-tenders-operations'
import { readProzorroWorkerConfig } from './prozorro-worker-config'
import { createRuntimePublicDiscussionsLifecycleOperations } from './public-discussions-lifecycle-operations'
import { createRuntimePublicDiscussionsNotificationOperations } from './public-discussions-notification-operations'
import {
  createPublicDiscussionsSearchOperations,
  createRuntimePublicDiscussionsSearchDataSource,
} from './public-discussions-operations'
import {
  createRuntimeServicesSearchDataSource,
  createServicesSearchOperations,
} from './services-operations'
import { createRuntimeSurveyLifecycleOperations } from './survey-lifecycle-operations'
import { createRuntimeSurveyNotificationOperations } from './survey-notification-operations'
import {
  createRuntimeSurveySearchDataSource,
  createSurveySearchOperations,
} from './survey-operations'
import { readJobsWorkerConfig } from './worker-config'

export const runJobsWorker = async (
  environment: Record<string, string | undefined> = process.env,
): Promise<void> => {
  const config = readJobsWorkerConfig(environment)
  const telemetry = startNodeObservability({
    serviceName: 'dosvit-jobs',
    serviceVersion: config.appVersion,
    environment,
  })
  const operationalMetrics = createJobsOperationalMetrics({
    serviceVersion: config.appVersion,
  })
  const notificationConfig = readNotificationWorkerConfig(environment)
  const prozorroConfig = readProzorroWorkerConfig(environment)
  const runtime = createConfiguredMunicipalityDatabaseRuntime({
    applicationName: 'dosvit-jobs',
    environment,
    observer: {
      run: (name, correlation, operation) =>
        telemetry.runOperation(
          { kind: 'database', name, correlation },
          operation,
        ),
      recordPoolState: (state) => telemetry.recordDatabasePoolState(state),
    },
  })
  const logtoManagementConfig = loadOptionalLogtoManagementConfig(environment)
  const notificationAudienceResolver = logtoManagementConfig
    ? createLogtoMunicipalityNotificationAudienceResolver(
        observeOrganizationMembershipPort(
          createRemoteOrganizationMembershipPort({
            endpoint: logtoManagementConfig.endpoint,
            apiIndicator: logtoManagementConfig.managementApiIndicator,
            clientId: logtoManagementConfig.clientId,
            clientSecret: logtoManagementConfig.clientSecret,
          }),
          {
            run: (name, operation) =>
              telemetry.runOperation({ kind: 'external', name }, operation),
          },
        ),
      )
    : undefined
  const searchClient = createMeilisearchClient(
    readMeilisearchConfig(environment),
    { fetch: telemetry.instrumentFetch('meilisearch') },
  )
  const imagorConfig = readImagorConfig(environment)
  const objectStorage = new ObjectStorage(
    readObjectStorageConfig(environment),
    {
      observer: {
        run: (name, operation) =>
          telemetry.runOperation({ kind: 'external', name }, operation),
      },
    },
  )
  const operations = createStaticPagesSearchOperations({
    client: searchClient,
    dataSource: createRuntimeStaticPagesSearchDataSource(runtime),
  })
  const broadcastsOperations = createBroadcastsSearchOperations({
    client: searchClient,
    dataSource: createRuntimeBroadcastsSearchDataSource(runtime),
  })
  const appealsOperations = createAppealsSearchOperations({
    client: searchClient,
    dataSource: createRuntimeAppealsSearchDataSource(runtime),
  })
  const petitionsOperations = createPetitionsSearchOperations({
    client: searchClient,
    dataSource: createRuntimePetitionsSearchDataSource(runtime),
  })
  const jobsFeatureOperations = createJobsFeatureSearchOperations({
    client: searchClient,
    dataSource: createRuntimeJobsSearchDataSource(runtime),
  })
  const investmentProjectsOperations = createInvestmentProjectsSearchOperations(
    {
      client: searchClient,
      dataSource: createRuntimeInvestmentProjectsSearchDataSource(runtime),
    },
  )
  const surveyOperations = createSurveySearchOperations({
    client: searchClient,
    dataSource: createRuntimeSurveySearchDataSource(runtime),
  })
  const surveyLifecycleOperations = createRuntimeSurveyLifecycleOperations({
    runtime,
    ...(notificationAudienceResolver
      ? { audienceResolver: notificationAudienceResolver }
      : {}),
  })
  const enterprisesRegistryOperations =
    createEnterprisesRegistrySearchOperations({
      client: searchClient,
      dataSource: createRuntimeEnterprisesRegistrySearchDataSource(runtime),
    })
  const publicDiscussionsOperations = createPublicDiscussionsSearchOperations({
    client: searchClient,
    dataSource: createRuntimePublicDiscussionsSearchDataSource(
      runtime,
      imagorConfig,
    ),
  })
  const publicDiscussionsLifecycleOperations =
    createRuntimePublicDiscussionsLifecycleOperations({
      runtime,
      ...(notificationAudienceResolver
        ? { audienceResolver: notificationAudienceResolver }
        : {}),
    })
  const newsOperations = createNewsSearchOperations({
    client: searchClient,
    dataSource: createRuntimeNewsSearchDataSource(runtime, imagorConfig),
  })
  const calendarOperations = createCalendarSearchOperations({
    client: searchClient,
    dataSource: createRuntimeCalendarSearchDataSource(runtime, imagorConfig),
  })
  const documentsOperations = createDocumentsSearchOperations({
    client: searchClient,
    dataSource: createRuntimeDocumentsSearchDataSource(runtime),
  })
  const documentsBulkOperations = createDocumentsBulkOperations({
    dataSource: createRuntimeDocumentsBulkDataSource(runtime),
  })
  const eDataSpendingOperations = createEDataSpendingSyncOperations({
    dataSource: createRuntimeEDataSpendingSyncDataSource(runtime),
    upstreamOptions: {
      fetch: telemetry.instrumentFetch('edata-spending'),
    },
  })
  const openBudgetOperations = createOpenBudgetSyncOperations({
    dataSource: createRuntimeOpenBudgetSyncDataSource(runtime),
    sourceOptions: {
      fetch: telemetry.instrumentFetch('open-budget'),
    },
  })
  const servicesOperations = createServicesSearchOperations({
    client: searchClient,
    dataSource: createRuntimeServicesSearchDataSource(runtime, imagorConfig),
  })
  const baseNotificationTransport: NotificationTransport =
    notificationConfig.transport === 'smtp'
      ? createSmtpNotificationTransport(readSmtpNotificationConfig(environment))
      : createCaptureNotificationTransport().transport
  const notificationTransport: NotificationTransport =
    notificationConfig.transport === 'smtp'
      ? {
          send: (message) =>
            telemetry.runOperation(
              { kind: 'external', name: 'smtp.send' },
              () => baseNotificationTransport.send(message),
            ),
        }
      : baseNotificationTransport
  const notificationOperations = createRuntimeNotificationDeliveryOperations({
    runtime,
    templates: createNotificationTemplateRegistry([
      ...appealsNotificationTemplates,
      ...petitionNotificationTemplates,
      ...jobsNotificationTemplates,
      ...surveyNotificationTemplates,
      ...publicDiscussionsNotificationTemplates,
    ]),
    transport: notificationTransport,
    messageIdDomain: notificationConfig.messageIdDomain,
    publicScheme: notificationConfig.publicScheme,
    publicPort: notificationConfig.publicPort,
  })
  const inngest = createJobsInngestClient(config.appVersion, environment, [
    ...(telemetry.enabled ? [createInngestExtendedTracingMiddleware()] : []),
    createJobsObservabilityMiddleware(telemetry, operationalMetrics),
  ])
  const notificationQueueOperations = createNotificationQueueOperations(
    createRuntimeNotificationQueueDataSource(runtime),
  )
  const petitionNotificationOperations =
    createRuntimePetitionNotificationOperations({ runtime })
  const appealsNotificationOperations =
    createRuntimeAppealsNotificationOperations({ runtime })
  const petitionDeadlineOperations = createRuntimePetitionDeadlineOperations({
    runtime,
  })
  const jobsNotificationOperations = createRuntimeJobsNotificationOperations({
    runtime,
  })
  const surveyNotificationOperations =
    createRuntimeSurveyNotificationOperations({ runtime })
  const publicDiscussionsNotificationOperations =
    createRuntimePublicDiscussionsNotificationOperations({ runtime })
  const privateExportOperations = createPrivateExportOperations({
    dataSource: createRuntimePrivateExportDataSource(runtime, objectStorage),
  })
  const prozorroTendersOperations = createProzorroTendersSyncOperations({
    dataSource: createRuntimeProzorroTendersSyncDataSource(runtime),
    initialLookbackHours: prozorroConfig.initialLookbackHours,
    maximumDetailConcurrency: prozorroConfig.detailConcurrency,
    overlapMinutes: prozorroConfig.overlapMinutes,
    upstreamOptions: {
      apiBaseUrl: prozorroConfig.apiBaseUrl,
      fetch: telemetry.instrumentFetch('prozorro'),
      maximumAttempts: prozorroConfig.maximumAttempts,
      maximumPages: prozorroConfig.maximumPages,
      maximumResponseBytes: prozorroConfig.maximumResponseBytes,
      pageSize: prozorroConfig.pageSize,
      timeoutMilliseconds: prozorroConfig.timeoutMilliseconds,
    },
  })
  const functions = createJobsFunctions({
    appealsNotificationOperations,
    appealsOperations,
    broadcastsOperations,
    client: inngest,
    calendarOperations,
    documentsBulkOperations,
    documentsOperations,
    eDataSpendingOperations,
    enterprisesRegistryOperations,
    investmentProjectsOperations,
    jobsFeatureOperations,
    jobsNotificationOperations,
    newsOperations,
    notificationQueueOperations,
    operations,
    notificationOperations,
    openBudgetOperations,
    petitionDeadlineOperations,
    petitionNotificationOperations,
    petitionsOperations,
    privateExportOperations,
    publicDiscussionsLifecycleOperations,
    publicDiscussionsNotificationOperations,
    publicDiscussionsOperations,
    prozorroTendersOperations,
    servicesOperations,
    surveyLifecycleOperations,
    surveyNotificationOperations,
    surveyOperations,
  })

  let connection: Awaited<ReturnType<typeof connect>> | undefined
  const health = createJobsHealthHandler({
    isReady: async () => {
      if (connection?.state !== ConnectionState.ACTIVE) return false
      await runtime.checkPlatformConnection()
      return true
    },
  })
  const healthServer = Bun.serve({
    hostname: config.healthHost,
    port: config.healthPort,
    fetch: health,
  })

  try {
    await runtime.checkPlatformConnection()
    connection = await connect({
      apps: [{ client: inngest, functions: [...functions] }],
      gatewayUrl: config.gatewayUrl,
      instanceId: config.instanceId,
      maxWorkerConcurrency: config.maxWorkerConcurrency,
    })
    console.info('DOSVIT jobs worker is ready.', {
      appVersion: config.appVersion,
      healthPort: healthServer.port,
      instanceId: config.instanceId,
    })
    await connection.closed
  } finally {
    healthServer.stop()
    await runtime.close()
    await telemetry.shutdown()
  }
}

if (import.meta.main) {
  await runJobsWorker()
}
