import { createHash } from 'node:crypto'

import { jobEventNames } from '@dosvit/job-events'
import { InngestTestEngine, mockCtx } from '@inngest/test'
import { describe, expect, it, vi } from 'vitest'
import type { AppealsNotificationOperations } from './appeal-notification-operations'
import type { AppealsSearchOperations } from './appeals-operations'
import type { BroadcastsSearchOperations } from './broadcasts-operations'
import type { CalendarSearchOperations } from './calendar-operations'
import { createJobsInngestClient } from './client'
import type { DocumentsBulkOperations } from './documents-bulk-operations'
import type { DocumentsSearchOperations } from './documents-operations'
import type { EDataSpendingSyncOperations } from './e-data-spending-operations'
import type { EnterprisesRegistrySearchOperations } from './enterprises-registry-operations'
import {
  appealsSearchProjectionRequestedEvent,
  appealsSearchRebuildRequestedEvent,
  broadcastsSearchProjectionRequestedEvent,
  broadcastsSearchRebuildRequestedEvent,
  calendarSearchProjectionRequestedEvent,
  calendarSearchRebuildRequestedEvent,
  documentsSearchProjectionRequestedEvent,
  documentsSearchRebuildRequestedEvent,
  eDataSpendingSyncRequestedEvent,
  enterprisesRegistrySearchProjectionRequestedEvent,
  enterprisesRegistrySearchRebuildRequestedEvent,
  investmentProjectsSearchProjectionRequestedEvent,
  investmentProjectsSearchRebuildRequestedEvent,
  jobsSearchProjectionRequestedEvent,
  jobsSearchRebuildRequestedEvent,
  municipalityFeatureChangedEvent,
  newsSearchProjectionRequestedEvent,
  newsSearchRebuildRequestedEvent,
  notificationDeliveryRequestedEvent,
  openBudgetSyncRequestedEvent,
  petitionsSearchProjectionRequestedEvent,
  petitionsSearchRebuildRequestedEvent,
  prozorroTendersSyncRequestedEvent,
  publicDiscussionsSearchProjectionRequestedEvent,
  publicDiscussionsSearchRebuildRequestedEvent,
  servicesSearchProjectionRequestedEvent,
  servicesSearchRebuildRequestedEvent,
  staticPageSearchProjectionRequestedEvent,
  staticPagesSearchRebuildRequestedEvent,
  surveySearchProjectionRequestedEvent,
  surveySearchRebuildRequestedEvent,
} from './events'
import {
  appealsNotificationReconciliationConcurrency,
  appealsSearchMutationConcurrency,
  broadcastsSearchMutationConcurrency,
  calendarSearchMutationConcurrency,
  createJobsFunctions,
  documentsSearchMutationConcurrency,
  eDataSpendingSynchronizationConcurrency,
  enterprisesRegistrySearchMutationConcurrency,
  investmentProjectsSearchMutationConcurrency,
  jobsFeatureSearchMutationConcurrency,
  jobsFunctionIds,
  jobsNotificationReconciliationConcurrency,
  newsSearchMutationConcurrency,
  openBudgetSynchronizationConcurrency,
  petitionDeadlineReconciliationConcurrency,
  petitionNotificationReconciliationConcurrency,
  petitionsSearchMutationConcurrency,
  privateExportCleanupConcurrency,
  prozorroTendersSynchronizationConcurrency,
  publicDiscussionsNotificationReconciliationConcurrency,
  publicDiscussionsSearchMutationConcurrency,
  servicesSearchMutationConcurrency,
  staticPagesSearchMutationConcurrency,
  surveyNotificationReconciliationConcurrency,
  surveySearchMutationConcurrency,
} from './functions'
import type { InvestmentProjectsSearchOperations } from './investment-projects-operations'
import type { JobsFeatureSearchOperations } from './jobs-feature-operations'
import type { JobsNotificationOperations } from './jobs-notification-operations'
import type { NewsSearchOperations } from './news-operations'
import type { NotificationDeliveryOperations } from './notification-operations'
import type { NotificationQueueOperations } from './notification-queue-operations'
import type { OpenBudgetSyncOperations } from './open-budget-operations'
import type { StaticPagesSearchOperations } from './operations'
import type { PetitionDeadlineOperations } from './petition-deadline-operations'
import type { PetitionNotificationOperations } from './petition-notification-operations'
import type { PetitionsSearchOperations } from './petitions-operations'
import type { PrivateExportOperations } from './private-export-operations'
import type { ProzorroTendersSyncOperations } from './prozorro-tenders-operations'
import type { PublicDiscussionsLifecycleOperations } from './public-discussions-lifecycle-operations'
import type { PublicDiscussionsNotificationOperations } from './public-discussions-notification-operations'
import type { PublicDiscussionsSearchOperations } from './public-discussions-operations'
import type { ServicesSearchOperations } from './services-operations'
import type { SurveyLifecycleOperations } from './survey-lifecycle-operations'
import type { SurveyNotificationOperations } from './survey-notification-operations'
import type { SurveySearchOperations } from './survey-operations'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '10000000-0000-4000-8000-000000000002'
const recordId = '20000000-0000-4000-8000-000000000001'
const notificationRequestId = '30000000-0000-4000-8000-000000000001'

const projectionEventData = {
  idempotencyKey: 'static-page:record-1:version-7',
  municipalityId,
  recordId,
} as const

const rebuildEventData = {
  generation: 'manual_0001',
  idempotencyKey: 'static-pages:rebuild:manual-1',
  municipalityId,
} as const

const newsProjectionEventData = {
  idempotencyKey: 'news:record-1:version-7',
  municipalityId,
  recordId,
} as const

const newsRebuildEventData = {
  generation: 'manual_0002',
  idempotencyKey: 'news:rebuild:manual-1',
  municipalityId,
} as const

const calendarProjectionEventData = {
  idempotencyKey: 'calendar:record-1:version-7',
  municipalityId,
  recordId,
} as const

const calendarRebuildEventData = {
  generation: 'manual_0003',
  idempotencyKey: 'calendar:rebuild:manual-1',
  municipalityId,
} as const

const documentsProjectionEventData = {
  idempotencyKey: 'documents:record-1:version-7',
  municipalityId,
  recordId,
} as const

const documentsRebuildEventData = {
  generation: 'manual_0004',
  idempotencyKey: 'documents:rebuild:manual-1',
  municipalityId,
} as const

const documentsBulkEventData = {
  idempotencyKey: 'bulk:documents:record-1',
  municipalityId,
  runId: recordId,
} as const

const servicesProjectionEventData = {
  idempotencyKey: 'services:record-1:version-7',
  municipalityId,
  recordId,
} as const

const servicesRebuildEventData = {
  generation: 'manual_0005',
  idempotencyKey: 'services:rebuild:manual-1',
  municipalityId,
} as const

const broadcastsProjectionEventData = {
  idempotencyKey: 'broadcasts:record-1:version-7',
  municipalityId,
  recordId,
} as const

const broadcastsRebuildEventData = {
  generation: 'manual_0006',
  idempotencyKey: 'broadcasts:rebuild:manual-1',
  municipalityId,
} as const

const appealsProjectionEventData = {
  idempotencyKey: 'appeals:record-1:version-7',
  municipalityId,
  recordId,
} as const

const appealsRebuildEventData = {
  generation: 'manual_0007',
  idempotencyKey: 'appeals:rebuild:manual-1',
  municipalityId,
} as const

const petitionsProjectionEventData = {
  idempotencyKey: 'petitions:record-1:version-7',
  municipalityId,
  recordId,
} as const

const petitionsRebuildEventData = {
  generation: 'manual_0008',
  idempotencyKey: 'petitions:rebuild:manual-1',
  municipalityId,
} as const

const jobsProjectionEventData = {
  idempotencyKey: 'jobs:record-1:version-7',
  municipalityId,
  recordId,
} as const

const jobsRebuildEventData = {
  generation: 'manual_0009',
  idempotencyKey: 'jobs:rebuild:manual-1',
  municipalityId,
} as const

const investmentProjectsProjectionEventData = {
  idempotencyKey: 'invest-projects:record-1:version-7',
  municipalityId,
  recordId,
} as const

const investmentProjectsRebuildEventData = {
  generation: 'manual_0010',
  idempotencyKey: 'invest-projects:rebuild:manual-1',
  municipalityId,
} as const

const surveyProjectionEventData = {
  idempotencyKey: 'survey:record-1:version-7',
  municipalityId,
  recordId,
} as const

const surveyRebuildEventData = {
  generation: 'manual_0011',
  idempotencyKey: 'survey:rebuild:manual-1',
  municipalityId,
} as const

const enterprisesRegistryProjectionEventData = {
  idempotencyKey: 'enterprises-registry:record-1:version-7',
  municipalityId,
  recordId,
} as const

const enterprisesRegistryRebuildEventData = {
  generation: 'manual_0012',
  idempotencyKey: 'enterprises-registry:rebuild:manual-1',
  municipalityId,
} as const

const publicDiscussionsProjectionEventData = {
  idempotencyKey: 'public-discussions:act:record-1:version-7',
  kind: 'act',
  municipalityId,
  recordId,
} as const

const publicDiscussionsRebuildEventData = {
  generation: 'manual_0013',
  idempotencyKey: 'public-discussions:rebuild:manual-1',
  municipalityId,
} as const

const featureChangeEventData = {
  enabled: true,
  featureKey: 'static-pages',
  idempotencyKey: 'feature-change-001',
  municipalityId,
  occurredAt: '2026-07-31T09:00:00.000+03:00',
} as const

const notificationEventData = {
  idempotencyKey: 'notification:request-1',
  municipalityId,
  requestId: notificationRequestId,
} as const

const prozorroSyncEventData = {
  idempotencyKey: 'manual:prozorro:001',
  lookbackHours: 72,
  municipalityId,
} as const

const eDataSpendingSyncEventData = {
  idempotencyKey: 'manual:e-data:001',
  municipalityId,
  sourceKind: 'transaction',
} as const

const openBudgetSyncEventData = {
  idempotencyKey: 'manual:open-budget:001',
  municipalityId,
} as const

const createOperations = () =>
  ({
    checkStaticPagesAccess: vi.fn<
      StaticPagesSearchOperations['checkStaticPagesAccess']
    >(async () => 'enabled'),
    rebuildStaticPages: vi.fn<
      StaticPagesSearchOperations['rebuildStaticPages']
    >(async () => ({
      indexedDocuments: 3,
      indexedMunicipalities: 1,
      liveIndexUid: 'dosvit_static_pages_v1',
      skippedMunicipalities: 0,
    })),
    syncStaticPage: vi.fn<StaticPagesSearchOperations['syncStaticPage']>(
      async ({
        municipalityId: resolvedMunicipalityId,
        recordId: resolvedRecordId,
      }) => ({
        access: 'enabled',
        action: 'upserted',
        municipalityId: resolvedMunicipalityId,
        recordId: resolvedRecordId,
      }),
    ),
  }) satisfies StaticPagesSearchOperations

const createNewsOperations = () =>
  ({
    checkNewsAccess: vi.fn<NewsSearchOperations['checkNewsAccess']>(
      async () => 'enabled',
    ),
    rebuildNews: vi.fn<NewsSearchOperations['rebuildNews']>(async () => ({
      indexedDocuments: 4,
      indexedMunicipalities: 1,
      liveIndexUid: 'dosvit_news_v1',
      skippedMunicipalities: 0,
    })),
    syncNewsArticle: vi.fn<NewsSearchOperations['syncNewsArticle']>(
      async (input) => ({
        access: 'enabled',
        action: 'upserted',
        municipalityId: input.municipalityId,
        recordId: input.recordId,
      }),
    ),
  }) satisfies NewsSearchOperations

const createCalendarOperations = () =>
  ({
    checkCalendarAccess: vi.fn<CalendarSearchOperations['checkCalendarAccess']>(
      async () => 'enabled',
    ),
    rebuildCalendar: vi.fn<CalendarSearchOperations['rebuildCalendar']>(
      async () => ({
        indexedDocuments: 5,
        indexedMunicipalities: 1,
        liveIndexUid: 'dosvit_calendar_v1',
        skippedMunicipalities: 0,
      }),
    ),
    syncCalendarEvent: vi.fn<CalendarSearchOperations['syncCalendarEvent']>(
      async (input) => ({
        access: 'enabled',
        action: 'upserted',
        municipalityId: input.municipalityId,
        recordId: input.recordId,
      }),
    ),
  }) satisfies CalendarSearchOperations

const createDocumentsOperations = () =>
  ({
    checkDocumentsAccess: vi.fn<
      DocumentsSearchOperations['checkDocumentsAccess']
    >(async () => 'enabled'),
    rebuildDocuments: vi.fn<DocumentsSearchOperations['rebuildDocuments']>(
      async () => ({
        indexedDocuments: 6,
        indexedMunicipalities: 1,
        liveIndexUid: 'dosvit_documents_v1',
        skippedMunicipalities: 0,
      }),
    ),
    syncDocument: vi.fn<DocumentsSearchOperations['syncDocument']>(
      async (input) => ({
        access: 'enabled',
        action: 'upserted',
        municipalityId: input.municipalityId,
        recordId: input.recordId,
      }),
    ),
  }) satisfies DocumentsSearchOperations

const createDocumentsBulkOperations = () =>
  ({
    processBulk: vi.fn<DocumentsBulkOperations['processBulk']>(
      async (input) => ({
        kind: 'saved',
        municipalityId: input.municipalityId,
        runId: input.runId,
        status: {
          id: input.runId,
          idempotencyKey: 'documents-bulk:admin-input',
          state: 'completed',
          total: 1,
          waiting: 0,
          succeeded: 1,
          failed: 0,
          rows: [
            {
              position: 0,
              state: 'succeeded',
              title: 'Масовий документ',
              documentId: recordId,
              error: null,
            },
          ],
          createdAt: '2026-08-01T06:00:00.000Z',
          startedAt: '2026-08-01T06:01:00.000Z',
          completedAt: '2026-08-01T06:01:00.000Z',
        },
      }),
    ),
  }) satisfies DocumentsBulkOperations

const createServicesOperations = () =>
  ({
    checkServicesAccess: vi.fn<ServicesSearchOperations['checkServicesAccess']>(
      async () => 'enabled',
    ),
    rebuildServices: vi.fn<ServicesSearchOperations['rebuildServices']>(
      async () => ({
        indexedDocuments: 2,
        indexedMunicipalities: 1,
        liveIndexUid: 'dosvit_services_v1',
        skippedMunicipalities: 0,
      }),
    ),
    syncService: vi.fn<ServicesSearchOperations['syncService']>(
      async (input) => ({
        access: 'enabled',
        action: 'upserted',
        municipalityId: input.municipalityId,
        recordId: input.recordId,
      }),
    ),
  }) satisfies ServicesSearchOperations

const createBroadcastsOperations = () =>
  ({
    checkBroadcastsAccess: vi.fn<
      BroadcastsSearchOperations['checkBroadcastsAccess']
    >(async () => 'enabled'),
    rebuildBroadcasts: vi.fn<BroadcastsSearchOperations['rebuildBroadcasts']>(
      async () => ({
        indexedDocuments: 3,
        indexedMunicipalities: 1,
        liveIndexUid: 'dosvit_broadcasts_v1',
        skippedMunicipalities: 0,
      }),
    ),
    syncBroadcast: vi.fn<BroadcastsSearchOperations['syncBroadcast']>(
      async (input) => ({
        access: 'enabled',
        action: 'upserted',
        municipalityId: input.municipalityId,
        recordId: input.recordId,
      }),
    ),
  }) satisfies BroadcastsSearchOperations

const createAppealsOperations = () =>
  ({
    checkAppealsAccess: vi.fn<AppealsSearchOperations['checkAppealsAccess']>(
      async () => 'enabled',
    ),
    rebuildAppeals: vi.fn<AppealsSearchOperations['rebuildAppeals']>(
      async () => ({
        indexedDocuments: 3,
        indexedMunicipalities: 1,
        liveIndexUid: 'dosvit_appeals_v1',
        skippedMunicipalities: 0,
      }),
    ),
    syncAppeal: vi.fn<AppealsSearchOperations['syncAppeal']>(async (input) => ({
      access: 'enabled',
      action: 'upserted',
      municipalityId: input.municipalityId,
      recordId: input.recordId,
    })),
  }) satisfies AppealsSearchOperations

const createPetitionsOperations = () =>
  ({
    checkPetitionsAccess: vi.fn<
      PetitionsSearchOperations['checkPetitionsAccess']
    >(async () => 'enabled'),
    rebuildPetitions: vi.fn<PetitionsSearchOperations['rebuildPetitions']>(
      async () => ({
        indexedDocuments: 5,
        indexedMunicipalities: 1,
        liveIndexUid: 'dosvit_petitions_v1',
        skippedMunicipalities: 0,
      }),
    ),
    syncPetition: vi.fn<PetitionsSearchOperations['syncPetition']>(
      async (input) => ({
        access: 'enabled',
        action: 'upserted',
        municipalityId: input.municipalityId,
        recordId: input.recordId,
      }),
    ),
  }) satisfies PetitionsSearchOperations

const createJobsFeatureOperations = () =>
  ({
    checkJobsAccess: vi.fn<JobsFeatureSearchOperations['checkJobsAccess']>(
      async () => 'enabled',
    ),
    rebuildJobs: vi.fn<JobsFeatureSearchOperations['rebuildJobs']>(
      async () => ({
        indexedDocuments: 4,
        indexedMunicipalities: 1,
        liveIndexUid: 'dosvit_jobs_v1',
        skippedMunicipalities: 0,
      }),
    ),
    syncVacancy: vi.fn<JobsFeatureSearchOperations['syncVacancy']>(
      async (input) => ({
        access: 'enabled',
        action: 'upserted',
        municipalityId: input.municipalityId,
        recordId: input.recordId,
      }),
    ),
  }) satisfies JobsFeatureSearchOperations

const createInvestmentProjectsOperations = () =>
  ({
    checkInvestmentProjectsAccess: vi.fn<
      InvestmentProjectsSearchOperations['checkInvestmentProjectsAccess']
    >(async () => 'enabled'),
    rebuildInvestmentProjects: vi.fn<
      InvestmentProjectsSearchOperations['rebuildInvestmentProjects']
    >(async () => ({
      indexedDocuments: 4,
      indexedMunicipalities: 1,
      liveIndexUid: 'dosvit_invest-projects_v1',
      skippedMunicipalities: 0,
    })),
    syncProject: vi.fn<InvestmentProjectsSearchOperations['syncProject']>(
      async (input) => ({
        access: 'enabled',
        action: 'upserted',
        municipalityId: input.municipalityId,
        recordId: input.recordId,
      }),
    ),
  }) satisfies InvestmentProjectsSearchOperations

const createSurveyOperations = () =>
  ({
    checkSurveyAccess: vi.fn<SurveySearchOperations['checkSurveyAccess']>(
      async () => 'enabled',
    ),
    rebuildSurvey: vi.fn<SurveySearchOperations['rebuildSurvey']>(async () => ({
      indexedDocuments: 4,
      indexedMunicipalities: 1,
      liveIndexUid: 'dosvit_survey_v1',
      skippedMunicipalities: 0,
    })),
    syncSurvey: vi.fn<SurveySearchOperations['syncSurvey']>(async (input) => ({
      access: 'enabled',
      action: 'upserted',
      municipalityId: input.municipalityId,
      recordId: input.recordId,
    })),
  }) satisfies SurveySearchOperations

const createEnterprisesRegistryOperations = () =>
  ({
    checkEnterprisesRegistryAccess: vi.fn<
      EnterprisesRegistrySearchOperations['checkEnterprisesRegistryAccess']
    >(async () => 'enabled'),
    rebuildEnterprisesRegistry: vi.fn<
      EnterprisesRegistrySearchOperations['rebuildEnterprisesRegistry']
    >(async () => ({
      indexedDocuments: 4,
      indexedMunicipalities: 1,
      liveIndexUid: 'dosvit_enterprises-registry_v1',
      skippedMunicipalities: 0,
    })),
    syncEnterprise: vi.fn<
      EnterprisesRegistrySearchOperations['syncEnterprise']
    >(async (input) => ({
      access: 'enabled',
      action: 'upserted',
      municipalityId: input.municipalityId,
      recordId: input.recordId,
    })),
  }) satisfies EnterprisesRegistrySearchOperations

const createPublicDiscussionsOperations = () =>
  ({
    checkPublicDiscussionsAccess: vi.fn<
      PublicDiscussionsSearchOperations['checkPublicDiscussionsAccess']
    >(async () => 'enabled'),
    rebuildPublicDiscussions: vi.fn<
      PublicDiscussionsSearchOperations['rebuildPublicDiscussions']
    >(async () => ({
      indexedDocuments: 4,
      indexedMunicipalities: 1,
      liveIndexUid: 'dosvit_public-discussions_v1',
      skippedMunicipalities: 0,
    })),
    syncPublicDiscussionRecord: vi.fn<
      PublicDiscussionsSearchOperations['syncPublicDiscussionRecord']
    >(async (input) => ({
      access: 'enabled',
      action: 'upserted',
      kind: input.kind,
      municipalityId: input.municipalityId,
      recordId: input.recordId,
    })),
  }) satisfies PublicDiscussionsSearchOperations

const createSurveyLifecycleOperations = () =>
  ({
    reconcileMunicipality: vi.fn<
      SurveyLifecycleOperations['reconcileMunicipality']
    >(async (input) => ({
      kind: 'reconciled',
      municipalityId: input.municipalityId,
      inspectedIntents: 0,
      createdNotificationIntents: 0,
      unsupportedRecipientPolicies: 0,
      targets: [],
    })),
    reconcileFleet: vi.fn<SurveyLifecycleOperations['reconcileFleet']>(
      async () => ({
        municipalitiesInspected: 1,
        enabledMunicipalities: 1,
        disabledMunicipalities: 0,
        missingMunicipalities: 0,
        inspectedIntents: 0,
        createdNotificationIntents: 0,
        unsupportedRecipientPolicies: 0,
        targets: [],
      }),
    ),
    acknowledge: vi.fn<SurveyLifecycleOperations['acknowledge']>(
      async (input) => ({
        requestedIntents: input.targets.length,
        acknowledgedIntents: input.targets.length,
        skippedIntents: 0,
        skippedMunicipalities: 0,
        staleIntents: 0,
      }),
    ),
  }) satisfies SurveyLifecycleOperations

const createPublicDiscussionsLifecycleOperations = () =>
  ({
    reconcileMunicipality: vi.fn<
      PublicDiscussionsLifecycleOperations['reconcileMunicipality']
    >(async (input) => ({
      kind: 'reconciled',
      municipalityId: input.municipalityId,
      inspectedIntents: 0,
      createdNotificationIntents: 0,
      unsupportedRecipientPolicies: 0,
      targets: [],
    })),
    reconcileFleet: vi.fn<
      PublicDiscussionsLifecycleOperations['reconcileFleet']
    >(async () => ({
      municipalitiesInspected: 1,
      enabledMunicipalities: 1,
      disabledMunicipalities: 0,
      missingMunicipalities: 0,
      inspectedIntents: 0,
      createdNotificationIntents: 0,
      unsupportedRecipientPolicies: 0,
      targets: [],
    })),
    acknowledge: vi.fn<PublicDiscussionsLifecycleOperations['acknowledge']>(
      async (input) => ({
        requestedIntents: input.targets.length,
        acknowledgedIntents: input.targets.length,
        skippedIntents: 0,
        skippedMunicipalities: 0,
        staleIntents: 0,
      }),
    ),
  }) satisfies PublicDiscussionsLifecycleOperations

const createSurveyNotificationOperations = () =>
  ({
    reconcileMunicipality: vi.fn<
      SurveyNotificationOperations['reconcileMunicipality']
    >(async (input) => ({
      kind: 'reconciled',
      municipalityId: input.municipalityId,
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      terminalRequests: 0,
      dispatches: [],
      targets: [],
    })),
    reconcileFleet: vi.fn<SurveyNotificationOperations['reconcileFleet']>(
      async () => ({
        municipalitiesInspected: 1,
        enabledMunicipalities: 1,
        disabledMunicipalities: 0,
        missingMunicipalities: 0,
        inspectedIntents: 0,
        deferredIntents: 0,
        unresolvedRecipients: 0,
        unsupportedTemplates: 0,
        terminalRequests: 0,
        dispatches: [],
        targets: [],
      }),
    ),
    acknowledge: vi.fn<SurveyNotificationOperations['acknowledge']>(
      async (input) => ({
        requestedIntents: input.targets.length,
        acknowledgedIntents: input.targets.length,
        skippedIntents: 0,
        skippedMunicipalities: 0,
        staleIntents: 0,
      }),
    ),
  }) satisfies SurveyNotificationOperations

const createPublicDiscussionsNotificationOperations = () =>
  ({
    reconcileMunicipality: vi.fn<
      PublicDiscussionsNotificationOperations['reconcileMunicipality']
    >(async (input) => ({
      kind: 'reconciled',
      municipalityId: input.municipalityId,
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      terminalRequests: 0,
      dispatches: [],
      targets: [],
    })),
    reconcileFleet: vi.fn<
      PublicDiscussionsNotificationOperations['reconcileFleet']
    >(async () => ({
      municipalitiesInspected: 1,
      enabledMunicipalities: 1,
      disabledMunicipalities: 0,
      missingMunicipalities: 0,
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      terminalRequests: 0,
      dispatches: [],
      targets: [],
    })),
    acknowledge: vi.fn<PublicDiscussionsNotificationOperations['acknowledge']>(
      async (input) => ({
        requestedIntents: input.targets.length,
        acknowledgedIntents: input.targets.length,
        skippedIntents: 0,
        skippedMunicipalities: 0,
        staleIntents: 0,
      }),
    ),
  }) satisfies PublicDiscussionsNotificationOperations

const createNotificationOperations = () =>
  ({
    deliver: vi.fn<NotificationDeliveryOperations['deliver']>(
      async (input) => ({
        kind: 'delivered',
        attemptCount: 1,
        requestId: input.requestId,
      }),
    ),
  }) satisfies NotificationDeliveryOperations

const createNotificationQueueOperations = () =>
  ({
    inspectFleet: vi.fn<NotificationQueueOperations['inspectFleet']>(
      async ({ now }) => ({
        municipalityCount: 3,
        readyCount: 2,
        oldestReadyAt: '2026-08-02T11:50:00.000Z',
        observedAt: now.toISOString(),
      }),
    ),
  }) satisfies NotificationQueueOperations

const createAppealsNotificationOperations = () =>
  ({
    reconcileMunicipality: vi.fn<
      AppealsNotificationOperations['reconcileMunicipality']
    >(async (input) => ({
      kind: 'reconciled',
      municipalityId: input.municipalityId,
      deliveredNotifications: 0,
      failedNotifications: 0,
      cancelledNotifications: 0,
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      retriedRequests: 0,
      dispatches: [],
    })),
    reconcileFleet: vi.fn<AppealsNotificationOperations['reconcileFleet']>(
      async () => ({
        municipalitiesInspected: 1,
        enabledMunicipalities: 1,
        disabledMunicipalities: 0,
        deliveredNotifications: 0,
        failedNotifications: 0,
        cancelledNotifications: 0,
        inspectedIntents: 0,
        deferredIntents: 0,
        unresolvedRecipients: 0,
        unsupportedTemplates: 0,
        retriedRequests: 0,
        dispatches: [],
      }),
    ),
  }) satisfies AppealsNotificationOperations

const createPetitionNotificationOperations = () =>
  ({
    reconcileMunicipality: vi.fn<
      PetitionNotificationOperations['reconcileMunicipality']
    >(async (input) => ({
      kind: 'reconciled',
      municipalityId: input.municipalityId,
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      dispatches: [],
    })),
    reconcileFleet: vi.fn<PetitionNotificationOperations['reconcileFleet']>(
      async () => ({
        municipalitiesInspected: 1,
        enabledMunicipalities: 1,
        disabledMunicipalities: 0,
        inspectedIntents: 0,
        deferredIntents: 0,
        unresolvedRecipients: 0,
        unsupportedTemplates: 0,
        dispatches: [],
      }),
    ),
  }) satisfies PetitionNotificationOperations

const createPetitionDeadlineOperations = () =>
  ({
    reconcileMunicipality: vi.fn<
      PetitionDeadlineOperations['reconcileMunicipality']
    >(async (input) => ({
      kind: 'reconciled',
      municipalityId: input.municipalityId,
      inspectedIntents: 0,
      transitionedPetitions: 0,
      alreadySettledPetitions: 0,
      targets: [],
    })),
    reconcileFleet: vi.fn<PetitionDeadlineOperations['reconcileFleet']>(
      async () => ({
        municipalitiesInspected: 1,
        enabledMunicipalities: 1,
        disabledMunicipalities: 0,
        missingMunicipalities: 0,
        inspectedIntents: 0,
        transitionedPetitions: 0,
        alreadySettledPetitions: 0,
        targets: [],
      }),
    ),
    markProcessed: vi.fn<PetitionDeadlineOperations['markProcessed']>(
      async (input) => input.targets.length,
    ),
  }) satisfies PetitionDeadlineOperations

const createJobsNotificationOperations = () =>
  ({
    reconcileMunicipality: vi.fn<
      JobsNotificationOperations['reconcileMunicipality']
    >(async (input) => ({
      kind: 'reconciled',
      municipalityId: input.municipalityId,
      scheduledReminders: 0,
      deliveredReminders: 0,
      failedReminders: 0,
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      dispatches: [],
    })),
    reconcileFleet: vi.fn<JobsNotificationOperations['reconcileFleet']>(
      async () => ({
        municipalitiesInspected: 1,
        enabledMunicipalities: 1,
        disabledMunicipalities: 0,
        scheduledReminders: 0,
        deliveredReminders: 0,
        failedReminders: 0,
        inspectedIntents: 0,
        deferredIntents: 0,
        unresolvedRecipients: 0,
        unsupportedTemplates: 0,
        dispatches: [],
      }),
    ),
  }) satisfies JobsNotificationOperations

const createProzorroTendersOperations = () =>
  ({
    synchronizeFleet: vi.fn<ProzorroTendersSyncOperations['synchronizeFleet']>(
      async () => ({
        fetchedDetails: 2,
        scannedReferences: 2,
        targets: [],
      }),
    ),
    synchronizeMunicipality: vi.fn<
      ProzorroTendersSyncOperations['synchronizeMunicipality']
    >(async () => ({
      fetchedDetails: 1,
      scannedReferences: 1,
      targets: [],
    })),
  }) satisfies ProzorroTendersSyncOperations

const createPrivateExportOperations = () =>
  ({
    cleanupFleet: vi.fn<PrivateExportOperations['cleanupFleet']>(async () => ({
      municipalities: 2,
      deleted: 3,
      failed: 0,
      failures: [],
      inspected: 3,
    })),
  }) satisfies PrivateExportOperations

const createEDataSpendingOperations = () =>
  ({
    synchronizeFleet: vi.fn<EDataSpendingSyncOperations['synchronizeFleet']>(
      async () => ({ targets: [] }),
    ),
    synchronizeMunicipality: vi.fn<
      EDataSpendingSyncOperations['synchronizeMunicipality']
    >(async () => ({ targets: [] })),
  }) satisfies EDataSpendingSyncOperations

const createOpenBudgetOperations = () =>
  ({
    synchronizeFleet: vi.fn<OpenBudgetSyncOperations['synchronizeFleet']>(
      async () => ({ targets: [] }),
    ),
    synchronizeMunicipality: vi.fn<
      OpenBudgetSyncOperations['synchronizeMunicipality']
    >(async () => ({ targets: [] })),
  }) satisfies OpenBudgetSyncOperations

const createFunctionsUnderTest = () => {
  const client = createJobsInngestClient('test-build')
  const operations = createOperations()
  const newsOperations = createNewsOperations()
  const calendarOperations = createCalendarOperations()
  const documentsOperations = createDocumentsOperations()
  const documentsBulkOperations = createDocumentsBulkOperations()
  const servicesOperations = createServicesOperations()
  const broadcastsOperations = createBroadcastsOperations()
  const appealsOperations = createAppealsOperations()
  const appealsNotificationOperations = createAppealsNotificationOperations()
  const notificationOperations = createNotificationOperations()
  const notificationQueueOperations = createNotificationQueueOperations()
  const petitionNotificationOperations = createPetitionNotificationOperations()
  const petitionDeadlineOperations = createPetitionDeadlineOperations()
  const jobsNotificationOperations = createJobsNotificationOperations()
  const petitionsOperations = createPetitionsOperations()
  const jobsFeatureOperations = createJobsFeatureOperations()
  const investmentProjectsOperations = createInvestmentProjectsOperations()
  const surveyOperations = createSurveyOperations()
  const surveyLifecycleOperations = createSurveyLifecycleOperations()
  const surveyNotificationOperations = createSurveyNotificationOperations()
  const enterprisesRegistryOperations = createEnterprisesRegistryOperations()
  const publicDiscussionsOperations = createPublicDiscussionsOperations()
  const publicDiscussionsLifecycleOperations =
    createPublicDiscussionsLifecycleOperations()
  const publicDiscussionsNotificationOperations =
    createPublicDiscussionsNotificationOperations()
  const prozorroTendersOperations = createProzorroTendersOperations()
  const privateExportOperations = createPrivateExportOperations()
  const eDataSpendingOperations = createEDataSpendingOperations()
  const openBudgetOperations = createOpenBudgetOperations()
  const functions = createJobsFunctions({
    appealsNotificationOperations,
    appealsOperations,
    broadcastsOperations,
    client,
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
  return {
    appealsNotificationOperations,
    appealsOperations,
    broadcastsOperations,
    client,
    calendarOperations,
    documentsOperations,
    documentsBulkOperations,
    eDataSpendingOperations,
    enterprisesRegistryOperations,
    functions,
    investmentProjectsOperations,
    jobsFeatureOperations,
    jobsNotificationOperations,
    newsOperations,
    notificationQueueOperations,
    notificationOperations,
    openBudgetOperations,
    operations,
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
  }
}

describe('jobs Inngest function registration', () => {
  it('registers the complete function tuple once and in stable order', () => {
    const { client, functions } = createFunctionsUnderTest()

    expect(functions.map((jobFunction) => jobFunction.id())).toEqual([
      jobsFunctionIds.staticPageProjection,
      jobsFunctionIds.staticPagesRebuild,
      jobsFunctionIds.staticPagesFeatureChange,
      jobsFunctionIds.staticPagesPeriodicRebuild,
      jobsFunctionIds.petitionNotificationReconciliation,
      jobsFunctionIds.notificationDelivery,
      jobsFunctionIds.newsArticleProjection,
      jobsFunctionIds.newsRebuild,
      jobsFunctionIds.newsFeatureChange,
      jobsFunctionIds.newsPeriodicRebuild,
      jobsFunctionIds.calendarEventProjection,
      jobsFunctionIds.calendarRebuild,
      jobsFunctionIds.calendarFeatureChange,
      jobsFunctionIds.calendarPeriodicRebuild,
      jobsFunctionIds.documentsDocumentProjection,
      jobsFunctionIds.documentsRebuild,
      jobsFunctionIds.documentsFeatureChange,
      jobsFunctionIds.documentsPeriodicRebuild,
      jobsFunctionIds.documentsBulk,
      jobsFunctionIds.servicesItemProjection,
      jobsFunctionIds.servicesRebuild,
      jobsFunctionIds.servicesFeatureChange,
      jobsFunctionIds.servicesPeriodicRebuild,
      jobsFunctionIds.broadcastsVideoProjection,
      jobsFunctionIds.broadcastsRebuild,
      jobsFunctionIds.broadcastsFeatureChange,
      jobsFunctionIds.broadcastsPeriodicRebuild,
      jobsFunctionIds.appealsRecordProjection,
      jobsFunctionIds.appealsRebuild,
      jobsFunctionIds.appealsFeatureChange,
      jobsFunctionIds.appealsPeriodicRebuild,
      jobsFunctionIds.petitionsRecordProjection,
      jobsFunctionIds.petitionsRebuild,
      jobsFunctionIds.petitionsFeatureChange,
      jobsFunctionIds.petitionsPeriodicRebuild,
      jobsFunctionIds.jobsVacancyProjection,
      jobsFunctionIds.jobsRebuild,
      jobsFunctionIds.jobsFeatureChange,
      jobsFunctionIds.jobsPeriodicRebuild,
      jobsFunctionIds.investmentProjectsProjectProjection,
      jobsFunctionIds.investmentProjectsRebuild,
      jobsFunctionIds.investmentProjectsFeatureChange,
      jobsFunctionIds.investmentProjectsPeriodicRebuild,
      jobsFunctionIds.surveyRecordProjection,
      jobsFunctionIds.surveyRebuild,
      jobsFunctionIds.surveyFeatureChange,
      jobsFunctionIds.surveyPeriodicRebuild,
      jobsFunctionIds.surveyLifecycleReconciliation,
      jobsFunctionIds.enterprisesRegistryEnterpriseProjection,
      jobsFunctionIds.enterprisesRegistryRebuild,
      jobsFunctionIds.enterprisesRegistryFeatureChange,
      jobsFunctionIds.enterprisesRegistryPeriodicRebuild,
      jobsFunctionIds.publicDiscussionsRecordProjection,
      jobsFunctionIds.publicDiscussionsRebuild,
      jobsFunctionIds.publicDiscussionsFeatureChange,
      jobsFunctionIds.publicDiscussionsPeriodicRebuild,
      jobsFunctionIds.publicDiscussionsLifecycleReconciliation,
      jobsFunctionIds.prozorroTendersSynchronization,
      jobsFunctionIds.prozorroTendersPeriodicSynchronization,
      jobsFunctionIds.eDataSpendingSynchronization,
      jobsFunctionIds.eDataSpendingPeriodicSynchronization,
      jobsFunctionIds.openBudgetSynchronization,
      jobsFunctionIds.openBudgetPeriodicSynchronization,
      jobsFunctionIds.privateExportCleanup,
      jobsFunctionIds.jobsNotificationReconciliation,
      jobsFunctionIds.petitionDeadlineReconciliation,
      jobsFunctionIds.appealsNotificationReconciliation,
      jobsFunctionIds.surveyNotificationReconciliation,
      jobsFunctionIds.publicDiscussionsNotificationReconciliation,
      jobsFunctionIds.notificationQueueObservation,
    ])
    expect(
      new Set(client.funcs.map((jobFunction) => jobFunction.id())),
    ).toEqual(new Set(functions.map((jobFunction) => jobFunction.id())))
    expect(
      new Set(client.funcs.map((jobFunction) => jobFunction.id())).size,
    ).toBe(functions.length)
  })

  it('registers bounded daily private export cleanup', () => {
    const { functions } = createFunctionsUnderTest()
    const cleanup = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.privateExportCleanup,
    )

    expect(cleanup?.opts).toMatchObject({
      concurrency: privateExportCleanupConcurrency,
      id: jobsFunctionIds.privateExportCleanup,
      retries: 3,
      timeouts: { finish: '45m', start: '15m' },
      triggers: [{ cron: '13 4 * * *' }],
    })
  })

  it('observes the ready notification queue every five minutes', async () => {
    const { functions, notificationQueueOperations } =
      createFunctionsUnderTest()
    const observation = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.notificationQueueObservation,
    )
    if (!observation) {
      throw new Error('Notification queue observation was not registered.')
    }

    expect(observation.opts).toMatchObject({
      id: jobsFunctionIds.notificationQueueObservation,
      retries: 2,
      timeouts: { finish: '20m', start: '10m' },
      triggers: [{ cron: '*/5 * * * *' }],
    })
    const output = await new InngestTestEngine({
      function: observation,
    }).execute()

    expect(output.error).toBeUndefined()
    expect(notificationQueueOperations.inspectFleet).toHaveBeenCalledOnce()
    expect(output.result).toMatchObject({ municipalityCount: 3, readyCount: 2 })
  })

  it('registers bounded manual and periodic Prozorro synchronization', () => {
    const { functions } = createFunctionsUnderTest()
    const manual = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.prozorroTendersSynchronization,
    )
    const periodic = functions.find(
      (jobFunction) =>
        jobFunction.id() ===
        jobsFunctionIds.prozorroTendersPeriodicSynchronization,
    )

    expect(manual?.opts).toMatchObject({
      concurrency: prozorroTendersSynchronizationConcurrency,
      id: jobsFunctionIds.prozorroTendersSynchronization,
      idempotency:
        'event.data.municipalityId + ":" + event.data.idempotencyKey',
      retries: 2,
      timeouts: { finish: '2h', start: '15m' },
      triggers: [prozorroTendersSyncRequestedEvent],
    })
    expect(manual?.opts.cancelOn).toEqual([
      {
        event: municipalityFeatureChangedEvent,
        if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "prozorro-tenders" && async.data.enabled == false',
      },
    ])
    expect(periodic?.opts).toMatchObject({
      concurrency: prozorroTendersSynchronizationConcurrency,
      id: jobsFunctionIds.prozorroTendersPeriodicSynchronization,
      retries: 2,
      timeouts: { finish: '2h', start: '15m' },
      triggers: [{ cron: '*/15 * * * *' }],
    })
  })

  it('registers bounded official finance synchronization', () => {
    const { functions } = createFunctionsUnderTest()
    const eDataManual = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.eDataSpendingSynchronization,
    )
    const eDataPeriodic = functions.find(
      (jobFunction) =>
        jobFunction.id() ===
        jobsFunctionIds.eDataSpendingPeriodicSynchronization,
    )
    const budgetManual = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.openBudgetSynchronization,
    )
    const budgetPeriodic = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.openBudgetPeriodicSynchronization,
    )

    expect(eDataManual?.opts).toMatchObject({
      concurrency: eDataSpendingSynchronizationConcurrency,
      id: jobsFunctionIds.eDataSpendingSynchronization,
      idempotency:
        'event.data.municipalityId + ":" + event.data.idempotencyKey',
      retries: 2,
      triggers: [eDataSpendingSyncRequestedEvent],
    })
    expect(eDataPeriodic?.opts).toMatchObject({
      concurrency: eDataSpendingSynchronizationConcurrency,
      triggers: [{ cron: '17 */6 * * *' }],
    })
    expect(budgetManual?.opts).toMatchObject({
      concurrency: openBudgetSynchronizationConcurrency,
      id: jobsFunctionIds.openBudgetSynchronization,
      idempotency:
        'event.data.municipalityId + ":" + event.data.idempotencyKey',
      retries: 2,
      triggers: [openBudgetSyncRequestedEvent],
    })
    expect(budgetPeriodic?.opts).toMatchObject({
      concurrency: openBudgetSynchronizationConcurrency,
      triggers: [{ cron: '41 4 * * *' }],
    })
  })

  it('configures projection reconciliation for tenant serialization and disable cancellation', () => {
    const {
      functions: [staticPageProjection],
    } = createFunctionsUnderTest()

    expect(staticPageProjection.opts).toMatchObject({
      concurrency: [
        staticPagesSearchMutationConcurrency,
        {
          key: 'event.data.municipalityId',
          limit: 1,
        },
      ],
      id: jobsFunctionIds.staticPageProjection,
      idempotency:
        'event.data.municipalityId + ":" + event.data.idempotencyKey',
      retries: 5,
      timeouts: {
        finish: '10m',
        start: '5m',
      },
      triggers: [staticPageSearchProjectionRequestedEvent],
    })
    expect(staticPageProjection.opts.cancelOn).toEqual([
      {
        event: municipalityFeatureChangedEvent,
        if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "static-pages" && async.data.enabled == false',
      },
    ])
  })

  it('configures one environment-wide atomic rebuild at a time', () => {
    const {
      functions: [, staticPagesRebuild],
    } = createFunctionsUnderTest()

    expect(staticPagesRebuild.opts).toMatchObject({
      concurrency: staticPagesSearchMutationConcurrency,
      id: jobsFunctionIds.staticPagesRebuild,
      idempotency:
        'event.data.municipalityId + ":" + event.data.idempotencyKey',
      retries: 3,
      timeouts: {
        finish: '45m',
        start: '15m',
      },
      triggers: [staticPagesSearchRebuildRequestedEvent],
    })
  })

  it('configures feature changes as tenant-serialized, filtered rebuild requests', () => {
    const {
      functions: [, , staticPagesFeatureChange],
    } = createFunctionsUnderTest()

    expect(staticPagesFeatureChange.opts).toMatchObject({
      concurrency: {
        key: 'event.data.municipalityId',
        limit: 1,
      },
      id: jobsFunctionIds.staticPagesFeatureChange,
      idempotency:
        'event.data.municipalityId + ":" + event.data.idempotencyKey',
      retries: 5,
      timeouts: {
        finish: '10m',
        start: '5m',
      },
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "static-pages"',
        },
      ],
    })
  })

  it('puts every direct search-index mutation behind the same environment lock', () => {
    const {
      functions: [
        staticPageProjection,
        staticPagesRebuild,
        ,
        staticPagesPeriodicRebuild,
      ],
    } = createFunctionsUnderTest()

    expect(staticPageProjection.opts.concurrency).toContainEqual(
      staticPagesSearchMutationConcurrency,
    )
    expect(staticPagesRebuild.opts.concurrency).toEqual(
      staticPagesSearchMutationConcurrency,
    )
    expect(staticPagesPeriodicRebuild.opts).toMatchObject({
      concurrency: staticPagesSearchMutationConcurrency,
      id: jobsFunctionIds.staticPagesPeriodicRebuild,
      retries: 3,
      timeouts: {
        finish: '45m',
        start: '15m',
      },
      triggers: [{ cron: '17 2 * * *' }],
    })
  })

  it('serializes News projection/rebuild work and registers repair triggers', () => {
    const {
      functions: [
        ,
        ,
        ,
        ,
        ,
        ,
        newsProjection,
        newsRebuild,
        newsFeatureChange,
        newsPeriodicRebuild,
      ],
    } = createFunctionsUnderTest()

    expect(newsProjection.opts).toMatchObject({
      concurrency: [
        newsSearchMutationConcurrency,
        { key: 'event.data.municipalityId', limit: 1 },
      ],
      id: jobsFunctionIds.newsArticleProjection,
      triggers: [newsSearchProjectionRequestedEvent],
    })
    expect(newsRebuild.opts).toMatchObject({
      concurrency: newsSearchMutationConcurrency,
      id: jobsFunctionIds.newsRebuild,
      triggers: [newsSearchRebuildRequestedEvent],
    })
    expect(newsFeatureChange.opts).toMatchObject({
      id: jobsFunctionIds.newsFeatureChange,
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "news"',
        },
      ],
    })
    expect(newsPeriodicRebuild.opts).toMatchObject({
      concurrency: newsSearchMutationConcurrency,
      id: jobsFunctionIds.newsPeriodicRebuild,
      triggers: [{ cron: '37 2 * * *' }],
    })
  })

  it('serializes Calendar projection/rebuild work and registers repair triggers', () => {
    const {
      functions: [
        ,
        ,
        ,
        ,
        ,
        ,
        ,
        ,
        ,
        ,
        calendarProjection,
        calendarRebuild,
        calendarFeatureChange,
        calendarPeriodicRebuild,
      ],
    } = createFunctionsUnderTest()

    expect(calendarProjection.opts).toMatchObject({
      concurrency: [
        calendarSearchMutationConcurrency,
        { key: 'event.data.municipalityId', limit: 1 },
      ],
      id: jobsFunctionIds.calendarEventProjection,
      triggers: [calendarSearchProjectionRequestedEvent],
    })
    expect(calendarRebuild.opts).toMatchObject({
      concurrency: calendarSearchMutationConcurrency,
      id: jobsFunctionIds.calendarRebuild,
      triggers: [calendarSearchRebuildRequestedEvent],
    })
    expect(calendarFeatureChange.opts).toMatchObject({
      id: jobsFunctionIds.calendarFeatureChange,
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "calendar"',
        },
      ],
    })
    expect(calendarPeriodicRebuild.opts).toMatchObject({
      concurrency: calendarSearchMutationConcurrency,
      id: jobsFunctionIds.calendarPeriodicRebuild,
      triggers: [{ cron: '57 2 * * *' }],
    })
  })

  it('serializes Documents projection/rebuild work and registers repair triggers', () => {
    const { functions } = createFunctionsUnderTest()
    const documentsProjection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.documentsDocumentProjection,
    )
    const documentsRebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.documentsRebuild,
    )
    const documentsFeatureChange = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.documentsFeatureChange,
    )
    const documentsPeriodicRebuild = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.documentsPeriodicRebuild,
    )
    if (
      !documentsProjection ||
      !documentsRebuild ||
      !documentsFeatureChange ||
      !documentsPeriodicRebuild
    ) {
      throw new Error('Documents search functions were not registered.')
    }

    expect(documentsProjection.opts).toMatchObject({
      concurrency: [
        documentsSearchMutationConcurrency,
        { key: 'event.data.municipalityId', limit: 1 },
      ],
      id: jobsFunctionIds.documentsDocumentProjection,
      triggers: [documentsSearchProjectionRequestedEvent],
    })
    expect(documentsRebuild.opts).toMatchObject({
      concurrency: documentsSearchMutationConcurrency,
      id: jobsFunctionIds.documentsRebuild,
      triggers: [documentsSearchRebuildRequestedEvent],
    })
    expect(documentsFeatureChange.opts).toMatchObject({
      id: jobsFunctionIds.documentsFeatureChange,
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "documents"',
        },
      ],
    })
    expect(documentsPeriodicRebuild.opts).toMatchObject({
      concurrency: documentsSearchMutationConcurrency,
      id: jobsFunctionIds.documentsPeriodicRebuild,
      triggers: [{ cron: '7 3 * * *' }],
    })
  })

  it('serializes Services projection/rebuild work and registers repair triggers', () => {
    const { functions } = createFunctionsUnderTest()
    const projection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.servicesItemProjection,
    )
    const rebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.servicesRebuild,
    )
    const featureChange = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.servicesFeatureChange,
    )
    const periodicRebuild = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.servicesPeriodicRebuild,
    )
    if (!projection || !rebuild || !featureChange || !periodicRebuild) {
      throw new Error('Services search functions were not registered.')
    }

    expect(projection.opts).toMatchObject({
      concurrency: [
        servicesSearchMutationConcurrency,
        { key: 'event.data.municipalityId', limit: 1 },
      ],
      id: jobsFunctionIds.servicesItemProjection,
      triggers: [servicesSearchProjectionRequestedEvent],
    })
    expect(rebuild.opts).toMatchObject({
      concurrency: servicesSearchMutationConcurrency,
      id: jobsFunctionIds.servicesRebuild,
      triggers: [servicesSearchRebuildRequestedEvent],
    })
    expect(featureChange.opts).toMatchObject({
      id: jobsFunctionIds.servicesFeatureChange,
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "services"',
        },
      ],
    })
    expect(periodicRebuild.opts).toMatchObject({
      concurrency: servicesSearchMutationConcurrency,
      id: jobsFunctionIds.servicesPeriodicRebuild,
      triggers: [{ cron: '27 3 * * *' }],
    })
  })

  it('serializes Broadcasts projection/rebuild work and registers repair triggers', () => {
    const { functions } = createFunctionsUnderTest()
    const projection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.broadcastsVideoProjection,
    )
    const rebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.broadcastsRebuild,
    )
    const featureChange = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.broadcastsFeatureChange,
    )
    const periodicRebuild = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.broadcastsPeriodicRebuild,
    )
    if (!projection || !rebuild || !featureChange || !periodicRebuild) {
      throw new Error('Broadcasts search functions were not registered.')
    }

    expect(projection.opts).toMatchObject({
      concurrency: [
        broadcastsSearchMutationConcurrency,
        { key: 'event.data.municipalityId', limit: 1 },
      ],
      id: jobsFunctionIds.broadcastsVideoProjection,
      triggers: [broadcastsSearchProjectionRequestedEvent],
    })
    expect(rebuild.opts).toMatchObject({
      concurrency: broadcastsSearchMutationConcurrency,
      id: jobsFunctionIds.broadcastsRebuild,
      triggers: [broadcastsSearchRebuildRequestedEvent],
    })
    expect(featureChange.opts).toMatchObject({
      id: jobsFunctionIds.broadcastsFeatureChange,
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "broadcasts"',
        },
      ],
    })
    expect(periodicRebuild.opts).toMatchObject({
      concurrency: broadcastsSearchMutationConcurrency,
      id: jobsFunctionIds.broadcastsPeriodicRebuild,
      triggers: [{ cron: '37 3 * * *' }],
    })
  })

  it('serializes Appeals projection/rebuild work and registers repair triggers', () => {
    const { functions } = createFunctionsUnderTest()
    const projection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.appealsRecordProjection,
    )
    const rebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.appealsRebuild,
    )
    const featureChange = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.appealsFeatureChange,
    )
    const periodicRebuild = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.appealsPeriodicRebuild,
    )
    if (!projection || !rebuild || !featureChange || !periodicRebuild) {
      throw new Error('Appeals search functions were not registered.')
    }

    expect(projection.opts).toMatchObject({
      concurrency: [
        appealsSearchMutationConcurrency,
        { key: 'event.data.municipalityId', limit: 1 },
      ],
      id: jobsFunctionIds.appealsRecordProjection,
      triggers: [appealsSearchProjectionRequestedEvent],
    })
    expect(rebuild.opts).toMatchObject({
      concurrency: appealsSearchMutationConcurrency,
      id: jobsFunctionIds.appealsRebuild,
      triggers: [appealsSearchRebuildRequestedEvent],
    })
    expect(featureChange.opts).toMatchObject({
      id: jobsFunctionIds.appealsFeatureChange,
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "appeals"',
        },
      ],
    })
    expect(periodicRebuild.opts).toMatchObject({
      concurrency: appealsSearchMutationConcurrency,
      id: jobsFunctionIds.appealsPeriodicRebuild,
      triggers: [{ cron: '47 3 * * *' }],
    })
  })

  it('serializes Petitions projection/rebuild work and registers repair triggers', () => {
    const { functions } = createFunctionsUnderTest()
    const projection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.petitionsRecordProjection,
    )
    const rebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.petitionsRebuild,
    )
    const featureChange = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.petitionsFeatureChange,
    )
    const periodicRebuild = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.petitionsPeriodicRebuild,
    )
    if (!projection || !rebuild || !featureChange || !periodicRebuild) {
      throw new Error('Petitions search functions were not registered.')
    }

    expect(projection.opts).toMatchObject({
      concurrency: [
        petitionsSearchMutationConcurrency,
        { key: 'event.data.municipalityId', limit: 1 },
      ],
      id: jobsFunctionIds.petitionsRecordProjection,
      triggers: [petitionsSearchProjectionRequestedEvent],
    })
    expect(projection.opts.cancelOn).toEqual([
      {
        event: municipalityFeatureChangedEvent,
        if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "petitions" && async.data.enabled == false',
      },
    ])
    expect(rebuild.opts).toMatchObject({
      concurrency: petitionsSearchMutationConcurrency,
      id: jobsFunctionIds.petitionsRebuild,
      triggers: [petitionsSearchRebuildRequestedEvent],
    })
    expect(featureChange.opts).toMatchObject({
      id: jobsFunctionIds.petitionsFeatureChange,
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "petitions"',
        },
      ],
    })
    expect(periodicRebuild.opts).toMatchObject({
      concurrency: petitionsSearchMutationConcurrency,
      id: jobsFunctionIds.petitionsPeriodicRebuild,
      triggers: [{ cron: '57 3 * * *' }],
    })
  })

  it('serializes Jobs projection/rebuild work and registers repair triggers', () => {
    const { functions } = createFunctionsUnderTest()
    const projection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.jobsVacancyProjection,
    )
    const rebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.jobsRebuild,
    )
    const featureChange = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.jobsFeatureChange,
    )
    const periodicRebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.jobsPeriodicRebuild,
    )
    if (!projection || !rebuild || !featureChange || !periodicRebuild) {
      throw new Error('Jobs feature search functions were not registered.')
    }

    expect(projection.opts).toMatchObject({
      concurrency: [
        jobsFeatureSearchMutationConcurrency,
        { key: 'event.data.municipalityId', limit: 1 },
      ],
      id: jobsFunctionIds.jobsVacancyProjection,
      triggers: [jobsSearchProjectionRequestedEvent],
    })
    expect(projection.opts.cancelOn).toEqual([
      {
        event: municipalityFeatureChangedEvent,
        if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "jobs" && async.data.enabled == false',
      },
    ])
    expect(rebuild.opts).toMatchObject({
      concurrency: jobsFeatureSearchMutationConcurrency,
      id: jobsFunctionIds.jobsRebuild,
      triggers: [jobsSearchRebuildRequestedEvent],
    })
    expect(featureChange.opts).toMatchObject({
      id: jobsFunctionIds.jobsFeatureChange,
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "jobs"',
        },
      ],
    })
    expect(periodicRebuild.opts).toMatchObject({
      concurrency: jobsFeatureSearchMutationConcurrency,
      id: jobsFunctionIds.jobsPeriodicRebuild,
      triggers: [{ cron: '7 4 * * *' }],
    })
  })

  it('serializes the final public-search projections and registers repair triggers', () => {
    const { functions } = createFunctionsUnderTest()
    const cases = [
      {
        concurrency: investmentProjectsSearchMutationConcurrency,
        cron: '17 4 * * *',
        featureChangeId: jobsFunctionIds.investmentProjectsFeatureChange,
        featureKey: 'invest-projects',
        periodicId: jobsFunctionIds.investmentProjectsPeriodicRebuild,
        projectionEvent: investmentProjectsSearchProjectionRequestedEvent,
        projectionId: jobsFunctionIds.investmentProjectsProjectProjection,
        rebuildEvent: investmentProjectsSearchRebuildRequestedEvent,
        rebuildId: jobsFunctionIds.investmentProjectsRebuild,
      },
      {
        concurrency: surveySearchMutationConcurrency,
        cron: '27 4 * * *',
        featureChangeId: jobsFunctionIds.surveyFeatureChange,
        featureKey: 'survey',
        periodicId: jobsFunctionIds.surveyPeriodicRebuild,
        projectionEvent: surveySearchProjectionRequestedEvent,
        projectionId: jobsFunctionIds.surveyRecordProjection,
        rebuildEvent: surveySearchRebuildRequestedEvent,
        rebuildId: jobsFunctionIds.surveyRebuild,
      },
      {
        concurrency: enterprisesRegistrySearchMutationConcurrency,
        cron: '37 4 * * *',
        featureChangeId: jobsFunctionIds.enterprisesRegistryFeatureChange,
        featureKey: 'enterprises-registry',
        periodicId: jobsFunctionIds.enterprisesRegistryPeriodicRebuild,
        projectionEvent: enterprisesRegistrySearchProjectionRequestedEvent,
        projectionId: jobsFunctionIds.enterprisesRegistryEnterpriseProjection,
        rebuildEvent: enterprisesRegistrySearchRebuildRequestedEvent,
        rebuildId: jobsFunctionIds.enterprisesRegistryRebuild,
      },
      {
        concurrency: publicDiscussionsSearchMutationConcurrency,
        cron: '47 4 * * *',
        featureChangeId: jobsFunctionIds.publicDiscussionsFeatureChange,
        featureKey: 'public-discussions',
        periodicId: jobsFunctionIds.publicDiscussionsPeriodicRebuild,
        projectionEvent: publicDiscussionsSearchProjectionRequestedEvent,
        projectionId: jobsFunctionIds.publicDiscussionsRecordProjection,
        rebuildEvent: publicDiscussionsSearchRebuildRequestedEvent,
        rebuildId: jobsFunctionIds.publicDiscussionsRebuild,
      },
    ] as const

    for (const entry of cases) {
      const projection = functions.find(
        (jobFunction) => jobFunction.id() === entry.projectionId,
      )
      const rebuild = functions.find(
        (jobFunction) => jobFunction.id() === entry.rebuildId,
      )
      const featureChange = functions.find(
        (jobFunction) => jobFunction.id() === entry.featureChangeId,
      )
      const periodic = functions.find(
        (jobFunction) => jobFunction.id() === entry.periodicId,
      )
      if (!projection || !rebuild || !featureChange || !periodic) {
        throw new Error(
          `${entry.featureKey} search functions were not registered.`,
        )
      }

      expect(projection.opts).toMatchObject({
        concurrency: [
          entry.concurrency,
          { key: 'event.data.municipalityId', limit: 1 },
        ],
        id: entry.projectionId,
        triggers: [entry.projectionEvent],
      })
      expect(projection.opts.cancelOn).toEqual([
        {
          event: municipalityFeatureChangedEvent,
          if: `event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "${entry.featureKey}" && async.data.enabled == false`,
        },
      ])
      expect(rebuild.opts).toMatchObject({
        concurrency: entry.concurrency,
        id: entry.rebuildId,
        triggers: [entry.rebuildEvent],
      })
      expect(featureChange.opts).toMatchObject({
        id: entry.featureChangeId,
        triggers: [
          {
            event: municipalityFeatureChangedEvent,
            if: `event.data.featureKey == "${entry.featureKey}"`,
          },
        ],
      })
      expect(periodic.opts).toMatchObject({
        concurrency: entry.concurrency,
        id: entry.periodicId,
        triggers: [{ cron: entry.cron }],
      })
    }
  })

  it('configures notification delivery as bounded and municipality-scoped', () => {
    const {
      functions: [, , , , , notificationDelivery],
    } = createFunctionsUnderTest()

    expect(notificationDelivery.opts).toMatchObject({
      concurrency: {
        key: 'event.data.municipalityId',
        limit: 4,
      },
      id: jobsFunctionIds.notificationDelivery,
      idempotency:
        'event.data.municipalityId + ":" + event.data.idempotencyKey',
      retries: 2,
      timeouts: {
        finish: '2d',
        start: '5m',
      },
      triggers: [notificationDeliveryRequestedEvent],
    })
  })

  it('configures Petitions outbox reconciliation as a serialized repair scan', () => {
    const {
      functions: [, , , , petitionNotificationReconciliation],
    } = createFunctionsUnderTest()

    expect(petitionNotificationReconciliation.opts).toMatchObject({
      concurrency: petitionNotificationReconciliationConcurrency,
      id: jobsFunctionIds.petitionNotificationReconciliation,
      retries: 3,
      timeouts: {
        finish: '20m',
        start: '10m',
      },
      triggers: [{ cron: '*/5 * * * *' }],
    })
  })

  it('configures Petitions deadline reconciliation as a serialized repair scan', () => {
    const { functions } = createFunctionsUnderTest()
    const reconciliation = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.petitionDeadlineReconciliation,
    )

    expect(reconciliation?.opts).toMatchObject({
      concurrency: petitionDeadlineReconciliationConcurrency,
      id: jobsFunctionIds.petitionDeadlineReconciliation,
      retries: 3,
      timeouts: {
        finish: '20m',
        start: '10m',
      },
      triggers: [{ cron: '*/5 * * * *' }],
    })
  })

  it('configures Jobs reminder and outbox reconciliation as a serialized repair scan', () => {
    const { functions } = createFunctionsUnderTest()
    const reconciliation = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.jobsNotificationReconciliation,
    )

    expect(reconciliation?.opts).toMatchObject({
      concurrency: jobsNotificationReconciliationConcurrency,
      id: jobsFunctionIds.jobsNotificationReconciliation,
      retries: 3,
      timeouts: {
        finish: '20m',
        start: '10m',
      },
      triggers: [{ cron: '*/5 * * * *' }],
    })
  })

  it('configures Appeals delivery reconciliation as a serialized repair scan', () => {
    const { functions } = createFunctionsUnderTest()
    const reconciliation = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.appealsNotificationReconciliation,
    )

    expect(reconciliation?.opts).toMatchObject({
      concurrency: appealsNotificationReconciliationConcurrency,
      id: jobsFunctionIds.appealsNotificationReconciliation,
      retries: 3,
      timeouts: {
        finish: '20m',
        start: '10m',
      },
      triggers: [{ cron: '*/5 * * * *' }],
    })
  })

  it.each([
    [
      jobsFunctionIds.surveyNotificationReconciliation,
      surveyNotificationReconciliationConcurrency,
    ],
    [
      jobsFunctionIds.publicDiscussionsNotificationReconciliation,
      publicDiscussionsNotificationReconciliationConcurrency,
    ],
  ] as const)(
    'configures %s as a serialized repair scan',
    (id, concurrency) => {
      const { functions } = createFunctionsUnderTest()
      const reconciliation = functions.find(
        (jobFunction) => jobFunction.id() === id,
      )

      expect(reconciliation?.opts).toMatchObject({
        concurrency,
        id,
        retries: 3,
        timeouts: {
          finish: '20m',
          start: '10m',
        },
        triggers: [{ cron: '*/5 * * * *' }],
      })
    },
  )
})

describe('jobs Inngest function behavior', () => {
  it('reconciles the final feature records and passes rebuild generations through', async () => {
    const {
      enterprisesRegistryOperations,
      functions,
      investmentProjectsOperations,
      publicDiscussionsOperations,
      surveyOperations,
    } = createFunctionsUnderTest()
    const investmentProjection = functions.find(
      (jobFunction) =>
        jobFunction.id() ===
        jobsFunctionIds.investmentProjectsProjectProjection,
    )
    const investmentRebuild = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.investmentProjectsRebuild,
    )
    const surveyProjection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.surveyRecordProjection,
    )
    const surveyRebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.surveyRebuild,
    )
    const enterprisesProjection = functions.find(
      (jobFunction) =>
        jobFunction.id() ===
        jobsFunctionIds.enterprisesRegistryEnterpriseProjection,
    )
    const enterprisesRebuild = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.enterprisesRegistryRebuild,
    )
    const publicDiscussionsProjection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.publicDiscussionsRecordProjection,
    )
    const publicDiscussionsRebuild = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.publicDiscussionsRebuild,
    )
    if (
      !investmentProjection ||
      !investmentRebuild ||
      !surveyProjection ||
      !surveyRebuild ||
      !enterprisesProjection ||
      !enterprisesRebuild ||
      !publicDiscussionsProjection ||
      !publicDiscussionsRebuild
    ) {
      throw new Error('Final public-search functions were not registered.')
    }

    const executions = await Promise.all([
      new InngestTestEngine({ function: investmentProjection }).execute({
        events: [
          {
            data: investmentProjectsProjectionEventData,
            id: `invest-projects-project:${municipalityId}:record-1:version-7`,
            name: jobEventNames.investmentProjectsSearchProjectionRequested,
          },
        ],
      }),
      new InngestTestEngine({ function: investmentRebuild }).execute({
        events: [
          {
            data: investmentProjectsRebuildEventData,
            id: `invest-projects-rebuild:${municipalityId}:manual-1`,
            name: jobEventNames.investmentProjectsSearchRebuildRequested,
          },
        ],
      }),
      new InngestTestEngine({ function: surveyProjection }).execute({
        events: [
          {
            data: surveyProjectionEventData,
            id: `survey-project:${municipalityId}:record-1:version-7`,
            name: jobEventNames.surveySearchProjectionRequested,
          },
        ],
      }),
      new InngestTestEngine({ function: surveyRebuild }).execute({
        events: [
          {
            data: surveyRebuildEventData,
            id: `survey-rebuild:${municipalityId}:manual-1`,
            name: jobEventNames.surveySearchRebuildRequested,
          },
        ],
      }),
      new InngestTestEngine({ function: enterprisesProjection }).execute({
        events: [
          {
            data: enterprisesRegistryProjectionEventData,
            id: `enterprises-registry-project:${municipalityId}:record-1:version-7`,
            name: jobEventNames.enterprisesRegistrySearchProjectionRequested,
          },
        ],
      }),
      new InngestTestEngine({ function: enterprisesRebuild }).execute({
        events: [
          {
            data: enterprisesRegistryRebuildEventData,
            id: `enterprises-registry-rebuild:${municipalityId}:manual-1`,
            name: jobEventNames.enterprisesRegistrySearchRebuildRequested,
          },
        ],
      }),
      new InngestTestEngine({
        function: publicDiscussionsProjection,
      }).execute({
        events: [
          {
            data: publicDiscussionsProjectionEventData,
            id: `public-discussions-project:${municipalityId}:act:record-1:version-7`,
            name: jobEventNames.publicDiscussionsSearchProjectionRequested,
          },
        ],
      }),
      new InngestTestEngine({ function: publicDiscussionsRebuild }).execute({
        events: [
          {
            data: publicDiscussionsRebuildEventData,
            id: `public-discussions-rebuild:${municipalityId}:manual-1`,
            name: jobEventNames.publicDiscussionsSearchRebuildRequested,
          },
        ],
      }),
    ])

    for (const execution of executions) {
      expect(execution.error).toBeUndefined()
    }
    expect(investmentProjectsOperations.syncProject).toHaveBeenCalledWith({
      municipalityId,
      recordId,
    })
    expect(
      investmentProjectsOperations.rebuildInvestmentProjects,
    ).toHaveBeenCalledWith({ generation: 'manual_0010' })
    expect(surveyOperations.syncSurvey).toHaveBeenCalledWith({
      municipalityId,
      recordId,
    })
    expect(surveyOperations.rebuildSurvey).toHaveBeenCalledWith({
      generation: 'manual_0011',
    })
    expect(enterprisesRegistryOperations.syncEnterprise).toHaveBeenCalledWith({
      municipalityId,
      recordId,
    })
    expect(
      enterprisesRegistryOperations.rebuildEnterprisesRegistry,
    ).toHaveBeenCalledWith({ generation: 'manual_0012' })
    expect(
      publicDiscussionsOperations.syncPublicDiscussionRecord,
    ).toHaveBeenCalledWith({
      municipalityId,
      kind: 'act',
      recordId,
    })
    expect(
      publicDiscussionsOperations.rebuildPublicDiscussions,
    ).toHaveBeenCalledWith({ generation: 'manual_0013' })
  })

  it('reconciles one Jobs vacancy and passes rebuild generation through', async () => {
    const { functions, jobsFeatureOperations } = createFunctionsUnderTest()
    const projection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.jobsVacancyProjection,
    )
    const rebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.jobsRebuild,
    )
    if (!projection || !rebuild) {
      throw new Error('Jobs feature search functions were not registered.')
    }

    const projectionOutput = await new InngestTestEngine({
      function: projection,
    }).execute({
      events: [
        {
          data: jobsProjectionEventData,
          id: `jobs-project:${municipalityId}:jobs:record-1:version-7`,
          name: jobEventNames.jobsSearchProjectionRequested,
        },
      ],
    })
    const rebuildOutput = await new InngestTestEngine({
      function: rebuild,
    }).execute({
      events: [
        {
          data: jobsRebuildEventData,
          id: `jobs-rebuild:${municipalityId}:jobs:rebuild:manual-1`,
          name: jobEventNames.jobsSearchRebuildRequested,
        },
      ],
    })

    expect(projectionOutput.error).toBeUndefined()
    expect(rebuildOutput.error).toBeUndefined()
    expect(jobsFeatureOperations.syncVacancy).toHaveBeenCalledWith({
      municipalityId,
      recordId,
    })
    expect(jobsFeatureOperations.rebuildJobs).toHaveBeenCalledWith({
      generation: 'manual_0009',
    })
  })

  it('reconciles one Petition and passes rebuild generation through', async () => {
    const { functions, petitionsOperations } = createFunctionsUnderTest()
    const projection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.petitionsRecordProjection,
    )
    const rebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.petitionsRebuild,
    )
    if (!projection || !rebuild) {
      throw new Error('Petitions search functions were not registered.')
    }

    const projectionOutput = await new InngestTestEngine({
      function: projection,
    }).execute({
      events: [
        {
          data: petitionsProjectionEventData,
          id: `petitions-project:${municipalityId}:petitions:record-1:version-7`,
          name: jobEventNames.petitionsSearchProjectionRequested,
        },
      ],
    })
    const rebuildOutput = await new InngestTestEngine({
      function: rebuild,
    }).execute({
      events: [
        {
          data: petitionsRebuildEventData,
          id: `petitions-rebuild:${municipalityId}:petitions:rebuild:manual-1`,
          name: jobEventNames.petitionsSearchRebuildRequested,
        },
      ],
    })

    expect(projectionOutput.error).toBeUndefined()
    expect(rebuildOutput.error).toBeUndefined()
    expect(petitionsOperations.syncPetition).toHaveBeenCalledWith({
      municipalityId,
      recordId,
    })
    expect(petitionsOperations.rebuildPetitions).toHaveBeenCalledWith({
      generation: 'manual_0008',
    })
  })

  it('reconciles one Appeal and passes rebuild generation through', async () => {
    const { appealsOperations, functions } = createFunctionsUnderTest()
    const projection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.appealsRecordProjection,
    )
    const rebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.appealsRebuild,
    )
    if (!projection || !rebuild) {
      throw new Error('Appeals search functions were not registered.')
    }

    const projectionOutput = await new InngestTestEngine({
      function: projection,
    }).execute({
      events: [
        {
          data: appealsProjectionEventData,
          id: `appeals-project:${municipalityId}:appeals:record-1:version-7`,
          name: jobEventNames.appealsSearchProjectionRequested,
        },
      ],
    })
    const rebuildOutput = await new InngestTestEngine({
      function: rebuild,
    }).execute({
      events: [
        {
          data: appealsRebuildEventData,
          id: `appeals-rebuild:${municipalityId}:appeals:rebuild:manual-1`,
          name: jobEventNames.appealsSearchRebuildRequested,
        },
      ],
    })

    expect(projectionOutput.error).toBeUndefined()
    expect(rebuildOutput.error).toBeUndefined()
    expect(appealsOperations.syncAppeal).toHaveBeenCalledWith({
      municipalityId,
      recordId,
    })
    expect(appealsOperations.rebuildAppeals).toHaveBeenCalledWith({
      generation: 'manual_0007',
    })
  })

  it('reconciles one Broadcast and passes rebuild generation through', async () => {
    const { broadcastsOperations, functions } = createFunctionsUnderTest()
    const projection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.broadcastsVideoProjection,
    )
    const rebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.broadcastsRebuild,
    )
    if (!projection || !rebuild) {
      throw new Error('Broadcasts search functions were not registered.')
    }

    const projectionOutput = await new InngestTestEngine({
      function: projection,
    }).execute({
      events: [
        {
          data: broadcastsProjectionEventData,
          id: `broadcasts-project:${municipalityId}:broadcasts:record-1:version-7`,
          name: jobEventNames.broadcastsSearchProjectionRequested,
        },
      ],
    })
    const rebuildOutput = await new InngestTestEngine({
      function: rebuild,
    }).execute({
      events: [
        {
          data: broadcastsRebuildEventData,
          id: `broadcasts-rebuild:${municipalityId}:broadcasts:rebuild:manual-1`,
          name: jobEventNames.broadcastsSearchRebuildRequested,
        },
      ],
    })

    expect(projectionOutput.error).toBeUndefined()
    expect(rebuildOutput.error).toBeUndefined()
    expect(broadcastsOperations.syncBroadcast).toHaveBeenCalledWith({
      municipalityId,
      recordId,
    })
    expect(broadcastsOperations.rebuildBroadcasts).toHaveBeenCalledWith({
      generation: 'manual_0006',
    })
  })

  it('reconciles one Service and passes rebuild generation through', async () => {
    const { functions, servicesOperations } = createFunctionsUnderTest()
    const projection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.servicesItemProjection,
    )
    const rebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.servicesRebuild,
    )
    if (!projection || !rebuild) {
      throw new Error('Services search functions were not registered.')
    }

    const projectionOutput = await new InngestTestEngine({
      function: projection,
    }).execute({
      events: [
        {
          data: servicesProjectionEventData,
          id: `services-project:${municipalityId}:services:record-1:version-7`,
          name: jobEventNames.servicesSearchProjectionRequested,
        },
      ],
    })
    const rebuildOutput = await new InngestTestEngine({
      function: rebuild,
    }).execute({
      events: [
        {
          data: servicesRebuildEventData,
          id: `services-rebuild:${municipalityId}:services:rebuild:manual-1`,
          name: jobEventNames.servicesSearchRebuildRequested,
        },
      ],
    })

    expect(projectionOutput.error).toBeUndefined()
    expect(rebuildOutput.error).toBeUndefined()
    expect(servicesOperations.syncService).toHaveBeenCalledWith({
      municipalityId,
      recordId,
    })
    expect(servicesOperations.rebuildServices).toHaveBeenCalledWith({
      generation: 'manual_0005',
    })
  })

  it('reconciles one Document from authoritative tenant state', async () => {
    const { functions, documentsOperations } = createFunctionsUnderTest()
    const documentsProjection = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.documentsDocumentProjection,
    )
    if (!documentsProjection) {
      throw new Error('Documents projection function was not registered.')
    }
    const output = await new InngestTestEngine({
      function: documentsProjection,
    }).execute({
      events: [
        {
          data: documentsProjectionEventData,
          id: `documents-project:${municipalityId}:documents:record-1:version-7`,
          name: jobEventNames.documentsSearchProjectionRequested,
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.result).toMatchObject({
      access: 'enabled',
      action: 'upserted',
      municipalityId,
      recordId,
    })
    expect(documentsOperations.syncDocument).toHaveBeenCalledWith({
      municipalityId,
      recordId,
    })
  })

  it('passes a Documents rebuild generation through one atomic step', async () => {
    const { functions, documentsOperations } = createFunctionsUnderTest()
    const documentsRebuild = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.documentsRebuild,
    )
    if (!documentsRebuild) {
      throw new Error('Documents rebuild function was not registered.')
    }
    const output = await new InngestTestEngine({
      function: documentsRebuild,
    }).execute({
      events: [
        {
          data: documentsRebuildEventData,
          id: `documents-rebuild:${municipalityId}:documents:rebuild:manual-1`,
          name: jobEventNames.documentsSearchRebuildRequested,
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(documentsOperations.rebuildDocuments).toHaveBeenCalledWith({
      generation: 'manual_0004',
    })
  })

  it('processes a durable Documents bulk run and requests search reconciliation', async () => {
    const { functions, documentsBulkOperations } = createFunctionsUnderTest()
    const documentsBulk = functions.find(
      (jobFunction) => jobFunction.id() === jobsFunctionIds.documentsBulk,
    )
    if (!documentsBulk) {
      throw new Error('Documents bulk function was not registered.')
    }
    const digest = createHash('sha256')
      .update(municipalityId)
      .update('\0')
      .update(recordId)
      .update('\0')
      .update(documentsBulkEventData.idempotencyKey)
      .update('\0')
      .digest('hex')
    const rebuildEventId = `documents-rebuild:${municipalityId}:bulk:${digest.slice(0, 40)}`
    const output = await new InngestTestEngine({
      function: documentsBulk,
    }).execute({
      events: [
        {
          data: documentsBulkEventData,
          id: `documents-bulk:${municipalityId}:bulk:documents:record-1`,
          name: jobEventNames.documentsBulkRequested,
        },
      ],
      steps: [
        {
          handler: () => ({ ids: [rebuildEventId] }),
          id: 'request-documents-bulk-search-rebuild',
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(documentsBulkOperations.processBulk).toHaveBeenCalledWith({
      municipalityId,
      runId: recordId,
    })
    expect(output.result).toMatchObject({
      kind: 'saved',
      municipalityId,
      runId: recordId,
      rebuildEventId,
    })
    expect(output.ctx.step.sendEvent).toHaveBeenCalledWith(
      'request-documents-bulk-search-rebuild',
      expect.objectContaining({
        data: {
          generation: `bulk_${digest.slice(0, 20)}`,
          idempotencyKey: `bulk:${digest.slice(0, 40)}`,
          municipalityId,
        },
        id: rebuildEventId,
        name: jobEventNames.documentsSearchRebuildRequested,
      }),
    )
  })

  it('reconciles one Calendar event from authoritative tenant state', async () => {
    const {
      functions: [, , , , , , , , , , calendarProjection],
      calendarOperations,
    } = createFunctionsUnderTest()
    const output = await new InngestTestEngine({
      function: calendarProjection,
    }).execute({
      events: [
        {
          data: calendarProjectionEventData,
          id: `calendar-project:${municipalityId}:calendar:record-1:version-7`,
          name: jobEventNames.calendarSearchProjectionRequested,
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.result).toMatchObject({
      access: 'enabled',
      action: 'upserted',
      municipalityId,
      recordId,
    })
    expect(calendarOperations.syncCalendarEvent).toHaveBeenCalledWith({
      municipalityId,
      recordId,
    })
  })

  it('passes a Calendar rebuild generation through one atomic step', async () => {
    const {
      functions: [, , , , , , , , , , , calendarRebuild],
      calendarOperations,
    } = createFunctionsUnderTest()
    const output = await new InngestTestEngine({
      function: calendarRebuild,
    }).execute({
      events: [
        {
          data: calendarRebuildEventData,
          id: `calendar-rebuild:${municipalityId}:calendar:rebuild:manual-1`,
          name: jobEventNames.calendarSearchRebuildRequested,
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(calendarOperations.rebuildCalendar).toHaveBeenCalledWith({
      generation: 'manual_0003',
    })
  })

  it('reconciles one News article from authoritative tenant state', async () => {
    const {
      functions: [, , , , , , newsProjection],
      newsOperations,
    } = createFunctionsUnderTest()
    const output = await new InngestTestEngine({
      function: newsProjection,
    }).execute({
      events: [
        {
          data: newsProjectionEventData,
          id: `news-project:${municipalityId}:news:record-1:version-7`,
          name: jobEventNames.newsSearchProjectionRequested,
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.result).toMatchObject({
      access: 'enabled',
      action: 'upserted',
      municipalityId,
      recordId,
    })
    expect(newsOperations.syncNewsArticle).toHaveBeenCalledWith({
      municipalityId,
      recordId,
    })
  })

  it('passes a News rebuild generation through one atomic step', async () => {
    const {
      functions: [, , , , , , , newsRebuild],
      newsOperations,
    } = createFunctionsUnderTest()
    const output = await new InngestTestEngine({
      function: newsRebuild,
    }).execute({
      events: [
        {
          data: newsRebuildEventData,
          id: `news-rebuild:${municipalityId}:news:rebuild:manual-1`,
          name: jobEventNames.newsSearchRebuildRequested,
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(newsOperations.rebuildNews).toHaveBeenCalledWith({
      generation: 'manual_0002',
    })
  })
  it('runs projection reconciliation with only the event tenant and record', async () => {
    const {
      functions: [staticPageProjection],
      operations,
    } = createFunctionsUnderTest()
    const engine = new InngestTestEngine({
      function: staticPageProjection,
    })

    const output = await engine.execute({
      events: [
        {
          data: projectionEventData,
          id: `sp-project:${municipalityId}:static-page:record-1:version-7`,
          name: jobEventNames.staticPageSearchProjectionRequested,
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.result).toEqual({
      access: 'enabled',
      action: 'upserted',
      municipalityId,
      recordId,
    })
    expect(operations.syncStaticPage).toHaveBeenCalledOnce()
    expect(operations.syncStaticPage).toHaveBeenCalledWith({
      municipalityId,
      recordId,
    })
    expect(output.ctx.step.run).toHaveBeenCalledWith(
      'reconcile-static-page-search-projection',
      expect.any(Function),
    )
  })

  it('passes the requested generation into the one atomic rebuild step', async () => {
    const {
      functions: [, staticPagesRebuild],
      operations,
    } = createFunctionsUnderTest()
    const engine = new InngestTestEngine({
      function: staticPagesRebuild,
    })

    const output = await engine.execute({
      events: [
        {
          data: rebuildEventData,
          id: `sp-rebuild:${municipalityId}:static-pages:rebuild:manual-1`,
          name: jobEventNames.staticPagesSearchRebuildRequested,
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.result).toMatchObject({
      indexedDocuments: 3,
      liveIndexUid: 'dosvit_static_pages_v1',
    })
    expect(operations.rebuildStaticPages).toHaveBeenCalledOnce()
    expect(operations.rebuildStaticPages).toHaveBeenCalledWith({
      generation: 'manual_0001',
    })
    expect(output.ctx.step.run).toHaveBeenCalledWith(
      'rebuild-static-pages-search-index',
      expect.any(Function),
    )
  })

  it.each([true, false])(
    'emits a deterministic rebuild request when static-pages enabled is %s',
    async (enabled) => {
      const {
        functions: [, , staticPagesFeatureChange],
      } = createFunctionsUnderTest()
      const engine = new InngestTestEngine({
        function: staticPagesFeatureChange,
      })

      const output = await engine.execute({
        events: [
          {
            data: {
              ...featureChangeEventData,
              enabled,
            },
            id: `feature-change:${municipalityId}:feature-change-001`,
            name: jobEventNames.municipalityFeatureChanged,
          },
        ],
        steps: [
          {
            handler: () => ({
              ids: [
                `sp-rebuild:${municipalityId}:feature:6b139d1a15fa27774f8fbe1cc41ca4cd1ef0e819`,
              ],
            }),
            id: 'request-static-pages-search-rebuild',
          },
        ],
      })

      expect(output.error).toBeUndefined()
      expect(output.result).toEqual({
        enabled,
        municipalityId,
        rebuildEventId: `sp-rebuild:${municipalityId}:feature:6b139d1a15fa27774f8fbe1cc41ca4cd1ef0e819`,
      })
      expect(output.ctx.step.sendEvent).toHaveBeenCalledOnce()
      expect(output.ctx.step.sendEvent).toHaveBeenCalledWith(
        'request-static-pages-search-rebuild',
        expect.objectContaining({
          data: {
            generation: 'fc_6b139d1a15fa27774f8f',
            idempotencyKey: 'feature:6b139d1a15fa27774f8fbe1cc41ca4cd1ef0e819',
            municipalityId,
          },
          id: `sp-rebuild:${municipalityId}:feature:6b139d1a15fa27774f8fbe1cc41ca4cd1ef0e819`,
          name: jobEventNames.staticPagesSearchRebuildRequested,
          v: '2026-07-31.1',
        }),
      )
    },
  )

  it('derives distinct feature-change rebuild requests for equal keys in two municipalities', async () => {
    const execute = async (resolvedMunicipalityId: string) => {
      const {
        functions: [, , staticPagesFeatureChange],
      } = createFunctionsUnderTest()
      const engine = new InngestTestEngine({
        function: staticPagesFeatureChange,
      })

      return engine.execute({
        events: [
          {
            data: {
              ...featureChangeEventData,
              municipalityId: resolvedMunicipalityId,
            },
            name: jobEventNames.municipalityFeatureChanged,
          },
        ],
        steps: [
          {
            handler: () => ({ ids: [] }),
            id: 'request-static-pages-search-rebuild',
          },
        ],
      })
    }

    const first = await execute(municipalityId)
    const second = await execute(secondMunicipalityId)

    expect(first.error).toBeUndefined()
    expect(second.error).toBeUndefined()
    expect(first.result).toMatchObject({ municipalityId })
    expect(second.result).toMatchObject({
      municipalityId: secondMunicipalityId,
    })
    const firstResult = first.result as { readonly rebuildEventId: string }
    const secondResult = second.result as { readonly rebuildEventId: string }
    expect(firstResult.rebuildEventId).not.toBe(secondResult.rebuildEventId)
    expect(firstResult.rebuildEventId).toContain(municipalityId)
    expect(secondResult.rebuildEventId).toContain(secondMunicipalityId)
  })

  it('uses a deterministic bounded generation for periodic reconciliation', async () => {
    const {
      functions: [, , , staticPagesPeriodicRebuild],
      operations,
    } = createFunctionsUnderTest()
    const runId = 'periodic-reconciliation-test-run'
    const engine = new InngestTestEngine({
      function: staticPagesPeriodicRebuild,
      transformCtx: (context) => ({
        ...mockCtx(context),
        runId,
      }),
    })

    const output = await engine.execute()
    const digest = createHash('sha256').update(runId).update('\0').digest('hex')

    expect(output.error).toBeUndefined()
    expect(operations.rebuildStaticPages).toHaveBeenCalledWith({
      generation: `periodic_${digest.slice(0, 20)}`,
    })
    expect(operations.rebuildStaticPages.mock.calls[0]?.[0].generation).toMatch(
      /^periodic_[0-9a-f]{20}$/u,
    )
    expect(output.ctx.step.run).toHaveBeenCalledWith(
      'periodically-rebuild-static-pages-search-index',
      expect.any(Function),
    )
  })

  it('publishes only deterministic opaque delivery events after materialization', async () => {
    const {
      functions: [, , , , petitionNotificationReconciliation],
      petitionNotificationOperations,
    } = createFunctionsUnderTest()
    const petitionOutboxIntentId = '40000000-0000-4000-8000-000000000001'
    petitionNotificationOperations.reconcileFleet.mockResolvedValue({
      municipalitiesInspected: 1,
      enabledMunicipalities: 1,
      disabledMunicipalities: 0,
      inspectedIntents: 1,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      dispatches: [
        {
          municipalityId,
          requestId: petitionOutboxIntentId,
          idempotencyKey: `petition-outbox:${petitionOutboxIntentId}`,
        },
      ],
    })
    const engine = new InngestTestEngine({
      function: petitionNotificationReconciliation,
    })

    const output = await engine.execute({
      steps: [
        {
          id: 'request-petitions-notification-deliveries-1',
          handler: () => ({ ids: ['delivery-event-id'] }),
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.result).toMatchObject({
      inspectedIntents: 1,
      requestedDeliveries: 1,
    })
    expect(output.ctx.step.run).toHaveBeenCalledWith(
      'materialize-petitions-notification-outboxes',
      expect.any(Function),
    )
    expect(output.ctx.step.sendEvent).toHaveBeenCalledWith(
      'request-petitions-notification-deliveries-1',
      [
        expect.objectContaining({
          id: `notification-delivery:${municipalityId}:petition-outbox:${petitionOutboxIntentId}`,
          name: jobEventNames.notificationDeliveryRequested,
          data: {
            municipalityId,
            requestId: petitionOutboxIntentId,
            idempotencyKey: `petition-outbox:${petitionOutboxIntentId}`,
          },
        }),
      ],
    )
    expect(JSON.stringify(output.ctx.step.sendEvent.mock.calls)).not.toContain(
      '@',
    )
  })

  it('publishes deterministic deadline projections before acknowledging intents', async () => {
    const { functions, petitionDeadlineOperations } = createFunctionsUnderTest()
    const reconciliation = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.petitionDeadlineReconciliation,
    )
    if (!reconciliation) {
      throw new Error('Petitions deadline reconciliation was not registered.')
    }
    const petitionId = '20000000-0000-4000-8000-000000000002'
    const intentId = '40000000-0000-4000-8000-000000000010'
    const target = { intentId, municipalityId, petitionId }
    petitionDeadlineOperations.reconcileFleet.mockResolvedValue({
      municipalitiesInspected: 1,
      enabledMunicipalities: 1,
      disabledMunicipalities: 0,
      missingMunicipalities: 0,
      inspectedIntents: 1,
      transitionedPetitions: 1,
      alreadySettledPetitions: 0,
      targets: [target],
    })
    petitionDeadlineOperations.markProcessed.mockResolvedValue(1)
    const engine = new InngestTestEngine({ function: reconciliation })

    const output = await engine.execute({
      steps: [
        {
          id: 'request-petitions-deadline-search-projections-1',
          handler: () => ({ ids: ['projection-event-id'] }),
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.result).toMatchObject({
      inspectedIntents: 1,
      requestedSearchProjections: 1,
      markedIntents: 1,
    })
    expect(output.ctx.step.sendEvent).toHaveBeenCalledWith(
      'request-petitions-deadline-search-projections-1',
      [
        expect.objectContaining({
          id: `petitions-project:${municipalityId}:deadline:${intentId}`,
          name: jobEventNames.petitionsSearchProjectionRequested,
          data: {
            municipalityId,
            recordId: petitionId,
            idempotencyKey: `deadline:${intentId}`,
          },
        }),
      ],
    )
    expect(petitionDeadlineOperations.markProcessed).toHaveBeenCalledWith({
      targets: [target],
      processedAt: expect.any(Date),
    })
    expect(JSON.stringify(output.ctx.step.sendEvent.mock.calls)).not.toContain(
      '@',
    )
  })

  it('does not acknowledge deadline intents when projection publication fails', async () => {
    const { functions, petitionDeadlineOperations } = createFunctionsUnderTest()
    const reconciliation = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.petitionDeadlineReconciliation,
    )
    if (!reconciliation) {
      throw new Error('Petitions deadline reconciliation was not registered.')
    }
    const target = {
      intentId: '40000000-0000-4000-8000-000000000011',
      municipalityId,
      petitionId: '20000000-0000-4000-8000-000000000003',
    }
    petitionDeadlineOperations.reconcileFleet.mockResolvedValue({
      municipalitiesInspected: 1,
      enabledMunicipalities: 1,
      disabledMunicipalities: 0,
      missingMunicipalities: 0,
      inspectedIntents: 1,
      transitionedPetitions: 1,
      alreadySettledPetitions: 0,
      targets: [target],
    })
    const failure = new Error('Inngest event publication unavailable')
    const engine = new InngestTestEngine({
      function: reconciliation,
      transformCtx: (context) => {
        const mocked = mockCtx(context)
        mocked.step.sendEvent = vi.fn(async () => {
          throw failure
        }) as typeof mocked.step.sendEvent
        return mocked
      },
    })

    const output = await engine.execute()

    expect(output.result).toBeUndefined()
    expect(output.error).toMatchObject({ message: failure.message })
    expect(petitionDeadlineOperations.markProcessed).not.toHaveBeenCalled()
  })

  it('re-emits the same event identity when a pending request is repaired', async () => {
    const {
      functions: [, , , , petitionNotificationReconciliation],
      petitionNotificationOperations,
    } = createFunctionsUnderTest()
    const petitionOutboxIntentId = '40000000-0000-4000-8000-000000000002'
    petitionNotificationOperations.reconcileFleet.mockResolvedValue({
      municipalitiesInspected: 1,
      enabledMunicipalities: 1,
      disabledMunicipalities: 0,
      inspectedIntents: 1,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      dispatches: [
        {
          municipalityId,
          requestId: petitionOutboxIntentId,
          idempotencyKey: `petition-outbox:${petitionOutboxIntentId}`,
        },
      ],
    })
    const engine = new InngestTestEngine({
      function: petitionNotificationReconciliation,
    })

    const executeRepair = () =>
      engine.execute({
        steps: [
          {
            id: 'request-petitions-notification-deliveries-1',
            handler: () => ({ ids: ['delivery-event-id'] }),
          },
        ],
      })
    const first = await executeRepair()
    const repaired = await executeRepair()

    expect(first.error).toBeUndefined()
    expect(repaired.error).toBeUndefined()
    expect(repaired.ctx.step.sendEvent).toHaveBeenCalledWith(
      'request-petitions-notification-deliveries-1',
      [
        expect.objectContaining({
          id: `notification-delivery:${municipalityId}:petition-outbox:${petitionOutboxIntentId}`,
        }),
      ],
    )
    expect(petitionNotificationOperations.reconcileFleet).toHaveBeenCalledTimes(
      2,
    )
  })

  it('publishes only opaque Jobs delivery events after scheduling and materialization', async () => {
    const { functions, jobsNotificationOperations } = createFunctionsUnderTest()
    const reconciliation = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.jobsNotificationReconciliation,
    )
    if (!reconciliation) {
      throw new Error('Jobs notification reconciliation was not registered.')
    }
    const jobsOutboxIntentId = '40000000-0000-4000-8000-000000000003'
    jobsNotificationOperations.reconcileFleet.mockResolvedValue({
      municipalitiesInspected: 1,
      enabledMunicipalities: 1,
      disabledMunicipalities: 0,
      scheduledReminders: 1,
      deliveredReminders: 0,
      failedReminders: 0,
      inspectedIntents: 1,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      dispatches: [
        {
          municipalityId,
          requestId: jobsOutboxIntentId,
          idempotencyKey: `jobs-outbox:${jobsOutboxIntentId}`,
        },
      ],
    })
    const engine = new InngestTestEngine({ function: reconciliation })

    const output = await engine.execute({
      steps: [
        {
          id: 'request-jobs-notification-deliveries-1',
          handler: () => ({ ids: ['delivery-event-id'] }),
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.result).toMatchObject({
      scheduledReminders: 1,
      inspectedIntents: 1,
      requestedDeliveries: 1,
    })
    expect(output.ctx.step.run).toHaveBeenCalledWith(
      'schedule-and-materialize-jobs-notification-outboxes',
      expect.any(Function),
    )
    expect(output.ctx.step.sendEvent).toHaveBeenCalledWith(
      'request-jobs-notification-deliveries-1',
      [
        expect.objectContaining({
          id: `notification-delivery:${municipalityId}:jobs-outbox:${jobsOutboxIntentId}`,
          name: jobEventNames.notificationDeliveryRequested,
          data: {
            municipalityId,
            requestId: jobsOutboxIntentId,
            idempotencyKey: `jobs-outbox:${jobsOutboxIntentId}`,
          },
        }),
      ],
    )
    const serializedEvents = JSON.stringify(
      output.ctx.step.sendEvent.mock.calls,
    )
    expect(serializedEvents).not.toContain('@')
    expect(serializedEvents).not.toContain('resume')
    expect(serializedEvents).not.toContain('Головний спеціаліст')
  })

  it('publishes only deterministic opaque Appeals delivery events', async () => {
    const { appealsNotificationOperations, functions } =
      createFunctionsUnderTest()
    const reconciliation = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.appealsNotificationReconciliation,
    )
    if (!reconciliation) {
      throw new Error('Appeals notification reconciliation was not registered.')
    }
    const appealDeliveryId = '40000000-0000-4000-8000-000000000004'
    appealsNotificationOperations.reconcileFleet.mockResolvedValue({
      municipalitiesInspected: 1,
      enabledMunicipalities: 1,
      disabledMunicipalities: 0,
      deliveredNotifications: 1,
      failedNotifications: 0,
      cancelledNotifications: 0,
      inspectedIntents: 1,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      retriedRequests: 0,
      dispatches: [
        {
          municipalityId,
          requestId: appealDeliveryId,
          idempotencyKey: `appeals-delivery:${appealDeliveryId}`,
        },
      ],
    })
    const engine = new InngestTestEngine({ function: reconciliation })

    const output = await engine.execute({
      steps: [
        {
          id: 'request-appeals-notification-deliveries-1',
          handler: () => ({ ids: ['delivery-event-id'] }),
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.result).toMatchObject({
      deliveredNotifications: 1,
      inspectedIntents: 1,
      requestedDeliveries: 1,
    })
    expect(output.ctx.step.run).toHaveBeenCalledWith(
      'materialize-appeals-notification-deliveries',
      expect.any(Function),
    )
    expect(output.ctx.step.sendEvent).toHaveBeenCalledWith(
      'request-appeals-notification-deliveries-1',
      [
        expect.objectContaining({
          id: `notification-delivery:${municipalityId}:appeals-delivery:${appealDeliveryId}`,
          name: jobEventNames.notificationDeliveryRequested,
          data: {
            municipalityId,
            requestId: appealDeliveryId,
            idempotencyKey: `appeals-delivery:${appealDeliveryId}`,
          },
        }),
      ],
    )
    const serializedEvents = JSON.stringify(
      output.ctx.step.sendEvent.mock.calls,
    )
    expect(serializedEvents).not.toContain('@')
    expect(serializedEvents).not.toContain('response')
    expect(serializedEvents).not.toContain('address')
  })

  it('delivers from opaque notification identifiers without event PII', async () => {
    const {
      functions: [, , , , , notificationDelivery],
      notificationOperations,
    } = createFunctionsUnderTest()
    const engine = new InngestTestEngine({ function: notificationDelivery })

    const output = await engine.execute({
      events: [
        {
          data: notificationEventData,
          id: `notification-delivery:${municipalityId}:notification:request-1`,
          name: jobEventNames.notificationDeliveryRequested,
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.result).toEqual({
      kind: 'delivered',
      attemptCount: 1,
      requestId: notificationRequestId,
      retryAt: null,
    })
    expect(notificationOperations.deliver).toHaveBeenCalledOnce()
    expect(notificationOperations.deliver).toHaveBeenCalledWith({
      municipalityId,
      requestId: notificationRequestId,
      now: expect.any(Date),
    })
    expect(output.ctx.step.run).toHaveBeenCalledWith(
      'deliver-notification-attempt-1',
      expect.any(Function),
    )
  })

  it('publishes opaque Survey delivery events before acknowledging the durable intent', async () => {
    const { functions, surveyNotificationOperations } =
      createFunctionsUnderTest()
    const reconciliation = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.surveyNotificationReconciliation,
    )
    if (!reconciliation) {
      throw new Error('Survey notification reconciliation was not registered.')
    }
    const intentId = '40000000-0000-4000-8000-000000000020'
    const target = { municipalityId, id: intentId, revision: 3 }
    surveyNotificationOperations.reconcileFleet.mockResolvedValue({
      municipalitiesInspected: 1,
      enabledMunicipalities: 1,
      disabledMunicipalities: 0,
      missingMunicipalities: 0,
      inspectedIntents: 1,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      terminalRequests: 0,
      dispatches: [
        {
          municipalityId,
          requestId: intentId,
          idempotencyKey: `survey-delivery:${intentId}`,
        },
      ],
      targets: [target],
    })
    const engine = new InngestTestEngine({ function: reconciliation })

    const output = await engine.execute({
      steps: [
        {
          id: 'request-survey-notification-deliveries-1',
          handler: () => ({ ids: ['delivery-event-id'] }),
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.result).toMatchObject({
      inspectedIntents: 1,
      requestedDeliveries: 1,
      acknowledgedIntents: 1,
    })
    expect(output.ctx.step.sendEvent).toHaveBeenCalledWith(
      'request-survey-notification-deliveries-1',
      [
        expect.objectContaining({
          id: `notification-delivery:${municipalityId}:survey-delivery:${intentId}`,
          name: jobEventNames.notificationDeliveryRequested,
          data: {
            municipalityId,
            requestId: intentId,
            idempotencyKey: `survey-delivery:${intentId}`,
          },
        }),
      ],
    )
    expect(surveyNotificationOperations.acknowledge).toHaveBeenCalledWith({
      targets: [target],
      processedAt: expect.any(Date),
    })
    expect(JSON.stringify(output.ctx.step.sendEvent.mock.calls)).not.toContain(
      '@',
    )
  })

  it('keeps Public Discussions intents pending when delivery event publication fails', async () => {
    const { functions, publicDiscussionsNotificationOperations } =
      createFunctionsUnderTest()
    const reconciliation = functions.find(
      (jobFunction) =>
        jobFunction.id() ===
        jobsFunctionIds.publicDiscussionsNotificationReconciliation,
    )
    if (!reconciliation) {
      throw new Error(
        'Public Discussions notification reconciliation was not registered.',
      )
    }
    const intentId = '40000000-0000-4000-8000-000000000021'
    publicDiscussionsNotificationOperations.reconcileFleet.mockResolvedValue({
      municipalitiesInspected: 1,
      enabledMunicipalities: 1,
      disabledMunicipalities: 0,
      missingMunicipalities: 0,
      inspectedIntents: 1,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      terminalRequests: 0,
      dispatches: [
        {
          municipalityId,
          requestId: intentId,
          idempotencyKey: `public-discussions-delivery:${intentId}`,
        },
      ],
      targets: [{ municipalityId, id: intentId, revision: 1 }],
    })
    const failure = new Error('Inngest event publication unavailable')
    const engine = new InngestTestEngine({
      function: reconciliation,
      transformCtx: (context) => {
        const mocked = mockCtx(context)
        mocked.step.sendEvent = vi.fn(async () => {
          throw failure
        }) as typeof mocked.step.sendEvent
        return mocked
      },
    })

    const output = await engine.execute()

    expect(output.result).toBeUndefined()
    expect(output.error).toMatchObject({ message: failure.message })
    expect(
      publicDiscussionsNotificationOperations.acknowledge,
    ).not.toHaveBeenCalled()
  })

  it('waits and retries shared notification delivery after a retryable failure', async () => {
    const { functions, notificationOperations } = createFunctionsUnderTest()
    const notificationDelivery = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.notificationDelivery,
    )
    if (!notificationDelivery) {
      throw new Error('Notification delivery was not registered.')
    }
    const retryAt = new Date('2026-08-01T09:05:00.000Z')
    notificationOperations.deliver
      .mockResolvedValueOnce({
        kind: 'retry-scheduled',
        attemptCount: 1,
        errorCode: 'transport-temporary',
        requestId: notificationRequestId,
        retryAt,
      })
      .mockResolvedValueOnce({
        kind: 'delivered',
        attemptCount: 2,
        requestId: notificationRequestId,
      })
    const engine = new InngestTestEngine({
      function: notificationDelivery,
      transformCtx: (context) => {
        const mocked = mockCtx(context)
        mocked.step.sleepUntil = vi.fn(
          async () => undefined,
        ) as typeof mocked.step.sleepUntil
        return mocked
      },
    })

    const output = await engine.execute({
      events: [
        {
          data: notificationEventData,
          id: `notification-delivery:${municipalityId}:notification:request-1`,
          name: jobEventNames.notificationDeliveryRequested,
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.result).toEqual({
      kind: 'delivered',
      attemptCount: 2,
      requestId: notificationRequestId,
      retryAt: null,
    })
    expect(notificationOperations.deliver).toHaveBeenCalledTimes(2)
    expect(output.ctx.step.sleepUntil).toHaveBeenCalledWith(
      'wait-for-notification-attempt-2',
      retryAt,
    )
  })

  it('runs one explicitly requested municipality Prozorro synchronization', async () => {
    const { functions, prozorroTendersOperations } = createFunctionsUnderTest()
    const synchronization = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.prozorroTendersSynchronization,
    )
    if (!synchronization) {
      throw new Error('Prozorro synchronization function was not registered.')
    }

    const output = await new InngestTestEngine({
      function: synchronization,
    }).execute({
      events: [
        {
          data: prozorroSyncEventData,
          id: 'prozorro-sync:manual:prozorro:001',
          name: jobEventNames.prozorroTendersSyncRequested,
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(
      prozorroTendersOperations.synchronizeMunicipality,
    ).toHaveBeenCalledWith({
      idempotencyKey: 'manual:prozorro:001',
      lookbackHours: 72,
      municipalityId,
    })
  })

  it('derives a deterministic opaque identity for periodic Prozorro fleet synchronization', async () => {
    const { functions, prozorroTendersOperations } = createFunctionsUnderTest()
    const synchronization = functions.find(
      (jobFunction) =>
        jobFunction.id() ===
        jobsFunctionIds.prozorroTendersPeriodicSynchronization,
    )
    if (!synchronization) {
      throw new Error(
        'Periodic Prozorro synchronization function was not registered.',
      )
    }
    const runId = 'prozorro-periodic-test-run'

    const output = await new InngestTestEngine({
      function: synchronization,
      transformCtx: (context) => ({ ...mockCtx(context), runId }),
    }).execute()
    const digest = createHash('sha256').update(runId).update('\0').digest('hex')

    expect(output.error).toBeUndefined()
    expect(prozorroTendersOperations.synchronizeFleet).toHaveBeenCalledWith({
      idempotencyKey: `scheduled:${digest.slice(0, 40)}`,
    })
  })

  it('records a completed upstream fleet run with a failed target as an error', async () => {
    const { functions, prozorroTendersOperations } = createFunctionsUnderTest()
    const synchronization = functions.find(
      (jobFunction) =>
        jobFunction.id() ===
        jobsFunctionIds.prozorroTendersPeriodicSynchronization,
    )
    if (!synchronization) {
      throw new Error(
        'Periodic Prozorro synchronization function was not registered.',
      )
    }
    prozorroTendersOperations.synchronizeFleet.mockResolvedValueOnce({
      fetchedDetails: 0,
      scannedReferences: 0,
      targets: [
        {
          kind: 'failed',
          municipalityId,
          failureCode: 'upstream-unavailable',
        },
      ],
    })

    const output = await new InngestTestEngine({
      function: synchronization,
      transformCtx: (context) => ({ ...mockCtx(context), runId: 'failed-run' }),
    }).execute()

    expect(output.error).toBeUndefined()
    expect(output.result).toMatchObject({
      targets: [{ kind: 'failed', municipalityId }],
    })
  })

  it('runs explicitly requested official-finance synchronization', async () => {
    const { functions, eDataSpendingOperations, openBudgetOperations } =
      createFunctionsUnderTest()
    const eDataSynchronization = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.eDataSpendingSynchronization,
    )
    const budgetSynchronization = functions.find(
      (jobFunction) =>
        jobFunction.id() === jobsFunctionIds.openBudgetSynchronization,
    )
    if (!eDataSynchronization || !budgetSynchronization) {
      throw new Error('Official-finance synchronization was not registered.')
    }

    const eDataOutput = await new InngestTestEngine({
      function: eDataSynchronization,
    }).execute({
      events: [
        {
          data: eDataSpendingSyncEventData,
          name: jobEventNames.eDataSpendingSyncRequested,
        },
      ],
    })
    const budgetOutput = await new InngestTestEngine({
      function: budgetSynchronization,
    }).execute({
      events: [
        {
          data: openBudgetSyncEventData,
          name: jobEventNames.openBudgetSyncRequested,
        },
      ],
    })

    expect(eDataOutput.error).toBeUndefined()
    expect(budgetOutput.error).toBeUndefined()
    expect(
      eDataSpendingOperations.synchronizeMunicipality,
    ).toHaveBeenCalledWith(eDataSpendingSyncEventData)
    expect(openBudgetOperations.synchronizeMunicipality).toHaveBeenCalledWith(
      openBudgetSyncEventData,
    )
  })

  it('surfaces projection operation failures for configured Inngest retries', async () => {
    const {
      functions: [staticPageProjection],
      operations,
    } = createFunctionsUnderTest()
    const failure = new Error('tenant database unavailable')
    operations.syncStaticPage.mockRejectedValue(failure)
    const engine = new InngestTestEngine({
      function: staticPageProjection,
    })

    const output = await engine.execute({
      events: [
        {
          data: projectionEventData,
          name: jobEventNames.staticPageSearchProjectionRequested,
        },
      ],
    })

    expect(output.result).toBeUndefined()
    expect(output.error).toMatchObject({
      message: failure.message,
      name: 'Error',
    })
    expect(operations.syncStaticPage).toHaveBeenCalledOnce()
  })

  it('surfaces rebuild operation failures for configured Inngest retries', async () => {
    const {
      functions: [, staticPagesRebuild],
      operations,
    } = createFunctionsUnderTest()
    const failure = new Error('Meilisearch unavailable')
    operations.rebuildStaticPages.mockRejectedValue(failure)
    const engine = new InngestTestEngine({
      function: staticPagesRebuild,
    })

    const output = await engine.execute({
      events: [
        {
          data: rebuildEventData,
          name: jobEventNames.staticPagesSearchRebuildRequested,
        },
      ],
    })

    expect(output.result).toBeUndefined()
    expect(output.error).toMatchObject({
      message: failure.message,
      name: 'Error',
    })
    expect(operations.rebuildStaticPages).toHaveBeenCalledOnce()
  })
})
