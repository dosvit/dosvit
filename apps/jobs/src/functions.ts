import { createHash } from 'node:crypto'

import {
  createAppealsSearchRebuildRequestedEvent,
  createBroadcastsSearchRebuildRequestedEvent,
  createCalendarSearchRebuildRequestedEvent,
  createDocumentsSearchRebuildRequestedEvent,
  createEnterprisesRegistrySearchRebuildRequestedEvent,
  createInvestmentProjectsSearchRebuildRequestedEvent,
  createJobsSearchRebuildRequestedEvent,
  createNewsSearchRebuildRequestedEvent,
  createNotificationDeliveryRequestedEvent,
  createPetitionsSearchProjectionRequestedEvent,
  createPetitionsSearchRebuildRequestedEvent,
  createPublicDiscussionsSearchProjectionRequestedEvent,
  createPublicDiscussionsSearchRebuildRequestedEvent,
  createServicesSearchRebuildRequestedEvent,
  createStaticPagesSearchRebuildRequestedEvent,
  createSurveySearchProjectionRequestedEvent,
  createSurveySearchRebuildRequestedEvent,
} from '@dosvit/job-events'
import type { Inngest } from 'inngest'
import type { AppealsNotificationOperations } from './appeal-notification-operations'
import type { AppealsSearchOperations } from './appeals-operations'
import type { BroadcastsSearchOperations } from './broadcasts-operations'
import type { CalendarSearchOperations } from './calendar-operations'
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
  documentsBulkRequestedEvent,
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
import { jobsFunctionIds } from './function-ids'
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

export { jobsFunctionIds } from './function-ids'

export const staticPagesSearchMutationConcurrency = {
  key: '"dosvit-static-pages-search-mutation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const newsSearchMutationConcurrency = {
  key: '"dosvit-news-search-mutation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const calendarSearchMutationConcurrency = {
  key: '"dosvit-calendar-search-mutation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const documentsSearchMutationConcurrency = {
  key: '"dosvit-documents-search-mutation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const servicesSearchMutationConcurrency = {
  key: '"dosvit-services-search-mutation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const broadcastsSearchMutationConcurrency = {
  key: '"dosvit-broadcasts-search-mutation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const appealsSearchMutationConcurrency = {
  key: '"dosvit-appeals-search-mutation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const appealsNotificationReconciliationConcurrency = {
  key: '"dosvit-appeals-notification-delivery-v1"',
  limit: 1,
  scope: 'env',
} as const

export const petitionsSearchMutationConcurrency = {
  key: '"dosvit-petitions-search-mutation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const jobsFeatureSearchMutationConcurrency = {
  key: '"dosvit-jobs-feature-search-mutation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const investmentProjectsSearchMutationConcurrency = {
  key: '"dosvit-investment-projects-search-mutation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const surveySearchMutationConcurrency = {
  key: '"dosvit-survey-search-mutation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const enterprisesRegistrySearchMutationConcurrency = {
  key: '"dosvit-enterprises-registry-search-mutation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const publicDiscussionsSearchMutationConcurrency = {
  key: '"dosvit-public-discussions-search-mutation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const petitionNotificationReconciliationConcurrency = {
  key: '"dosvit-petitions-notification-outbox-v1"',
  limit: 1,
  scope: 'env',
} as const

export const petitionDeadlineReconciliationConcurrency = {
  key: '"dosvit-petitions-deadline-reconciliation-v1"',
  limit: 1,
  scope: 'env',
} as const

export const jobsNotificationReconciliationConcurrency = {
  key: '"dosvit-jobs-notification-outbox-v1"',
  limit: 1,
  scope: 'env',
} as const

export const surveyNotificationReconciliationConcurrency = {
  key: '"dosvit-survey-notification-outbox-v1"',
  limit: 1,
  scope: 'env',
} as const

export const publicDiscussionsNotificationReconciliationConcurrency = {
  key: '"dosvit-public-discussions-notification-outbox-v1"',
  limit: 1,
  scope: 'env',
} as const

export const prozorroTendersSynchronizationConcurrency = {
  key: '"dosvit-prozorro-tenders-synchronization-v1"',
  limit: 1,
  scope: 'env',
} as const

export const privateExportCleanupConcurrency = {
  key: '"dosvit-private-export-cleanup-v1"',
  limit: 1,
  scope: 'env',
} as const

export const eDataSpendingSynchronizationConcurrency = {
  key: '"dosvit-e-data-spending-synchronization-v1"',
  limit: 1,
  scope: 'env',
} as const

export const openBudgetSynchronizationConcurrency = {
  key: '"dosvit-open-budget-synchronization-v1"',
  limit: 1,
  scope: 'env',
} as const

const notificationEventBatchSize = 100
const lifecycleProjectionEventBatchSize = 100

const municipalityScopedIdempotency =
  'event.data.municipalityId + ":" + event.data.idempotencyKey'

const digestIdentity = (...parts: readonly string[]): string => {
  const hash = createHash('sha256')
  for (const part of parts) {
    hash.update(part)
    hash.update('\0')
  }
  return hash.digest('hex')
}

const featureChangeRebuildIdentity = (
  municipalityId: string,
  idempotencyKey: string,
): {
  readonly generation: string
  readonly idempotencyKey: string
} => {
  const digest = digestIdentity(municipalityId, idempotencyKey)
  return {
    generation: `fc_${digest.slice(0, 20)}`,
    idempotencyKey: `feature:${digest.slice(0, 40)}`,
  }
}

const periodicRebuildGeneration = (runId: string): string =>
  `periodic_${digestIdentity(runId).slice(0, 20)}`

const lifecycleProjectionIdempotencyKey = (target: {
  readonly recordId: string
  readonly boundary: string
  readonly dueAt: string
  readonly revision: number
}): string =>
  `lifecycle:${target.recordId}:${target.boundary}:${new Date(target.dueAt).getTime()}:${target.revision}`

export const createScheduledLifecycleFunctions = (input: {
  readonly client: Inngest
  readonly publicDiscussionsLifecycleOperations: PublicDiscussionsLifecycleOperations
  readonly surveyLifecycleOperations: SurveyLifecycleOperations
}) => {
  const surveyLifecycleReconciliation = input.client.createFunction(
    {
      id: jobsFunctionIds.surveyLifecycleReconciliation,
      name: 'Reconcile due Survey lifecycle side effects',
      triggers: [{ cron: '* * * * *' }],
      retries: 5,
      concurrency: surveySearchMutationConcurrency,
      timeouts: { start: '5m', finish: '20m' },
    },
    async ({ step }) => {
      const reconciliation = await step.run(
        'scan-due-survey-lifecycle-intents',
        () =>
          input.surveyLifecycleOperations.reconcileFleet({ now: new Date() }),
      )

      for (
        let offset = 0;
        offset < reconciliation.targets.length;
        offset += lifecycleProjectionEventBatchSize
      ) {
        const batch = reconciliation.targets
          .slice(offset, offset + lifecycleProjectionEventBatchSize)
          .map((target) => {
            const event = createSurveySearchProjectionRequestedEvent({
              municipalityId: target.municipalityId,
              recordId: target.recordId,
              idempotencyKey: lifecycleProjectionIdempotencyKey(target),
            })
            return {
              ...surveySearchProjectionRequestedEvent.create(event.data),
              id: event.id,
            }
          })
        await step.sendEvent(
          `request-survey-lifecycle-search-projections-${offset / lifecycleProjectionEventBatchSize + 1}`,
          batch,
        )
      }

      // The intent stays pending until every deterministic event is accepted.
      // A retry replays the same event IDs; CAS prevents acknowledging a
      // concurrently replaced boundary with a newer intent revision.
      const acknowledgement = await step.run(
        'acknowledge-survey-lifecycle-intents',
        () =>
          input.surveyLifecycleOperations.acknowledge({
            targets: reconciliation.targets,
            processedAt: new Date(),
          }),
      )
      const { targets, ...summary } = reconciliation
      return {
        ...summary,
        ...acknowledgement,
        requestedSearchProjections: targets.length,
      }
    },
  )

  const publicDiscussionsLifecycleReconciliation = input.client.createFunction(
    {
      id: jobsFunctionIds.publicDiscussionsLifecycleReconciliation,
      name: 'Reconcile due Public Discussions lifecycle side effects',
      triggers: [{ cron: '* * * * *' }],
      retries: 5,
      concurrency: publicDiscussionsSearchMutationConcurrency,
      timeouts: { start: '5m', finish: '20m' },
    },
    async ({ step }) => {
      const reconciliation = await step.run(
        'scan-due-public-discussions-lifecycle-intents',
        () =>
          input.publicDiscussionsLifecycleOperations.reconcileFleet({
            now: new Date(),
          }),
      )

      for (
        let offset = 0;
        offset < reconciliation.targets.length;
        offset += lifecycleProjectionEventBatchSize
      ) {
        const batch = reconciliation.targets
          .slice(offset, offset + lifecycleProjectionEventBatchSize)
          .map((target) => {
            const event = createPublicDiscussionsSearchProjectionRequestedEvent(
              {
                municipalityId: target.municipalityId,
                kind: target.kind,
                recordId: target.recordId,
                idempotencyKey: lifecycleProjectionIdempotencyKey(target),
              },
            )
            return {
              ...publicDiscussionsSearchProjectionRequestedEvent.create(
                event.data,
              ),
              id: event.id,
            }
          })
        await step.sendEvent(
          `request-public-discussions-lifecycle-search-projections-${offset / lifecycleProjectionEventBatchSize + 1}`,
          batch,
        )
      }

      const acknowledgement = await step.run(
        'acknowledge-public-discussions-lifecycle-intents',
        () =>
          input.publicDiscussionsLifecycleOperations.acknowledge({
            targets: reconciliation.targets,
            processedAt: new Date(),
          }),
      )
      const { targets, ...summary } = reconciliation
      return {
        ...summary,
        ...acknowledgement,
        requestedSearchProjections: targets.length,
      }
    },
  )

  return {
    publicDiscussionsLifecycleReconciliation,
    surveyLifecycleReconciliation,
  } as const
}

export const createJobsFunctions = (input: {
  readonly appealsNotificationOperations: AppealsNotificationOperations
  readonly appealsOperations: AppealsSearchOperations
  readonly client: Inngest
  readonly broadcastsOperations: BroadcastsSearchOperations
  readonly calendarOperations: CalendarSearchOperations
  readonly documentsBulkOperations: DocumentsBulkOperations
  readonly documentsOperations: DocumentsSearchOperations
  readonly eDataSpendingOperations: EDataSpendingSyncOperations
  readonly enterprisesRegistryOperations: EnterprisesRegistrySearchOperations
  readonly investmentProjectsOperations: InvestmentProjectsSearchOperations
  readonly jobsFeatureOperations: JobsFeatureSearchOperations
  readonly jobsNotificationOperations: JobsNotificationOperations
  readonly newsOperations: NewsSearchOperations
  readonly notificationQueueOperations: NotificationQueueOperations
  readonly operations: StaticPagesSearchOperations
  readonly notificationOperations: NotificationDeliveryOperations
  readonly openBudgetOperations: OpenBudgetSyncOperations
  readonly petitionDeadlineOperations: PetitionDeadlineOperations
  readonly petitionNotificationOperations: PetitionNotificationOperations
  readonly petitionsOperations: PetitionsSearchOperations
  readonly privateExportOperations: PrivateExportOperations
  readonly publicDiscussionsLifecycleOperations: PublicDiscussionsLifecycleOperations
  readonly publicDiscussionsNotificationOperations: PublicDiscussionsNotificationOperations
  readonly publicDiscussionsOperations: PublicDiscussionsSearchOperations
  readonly prozorroTendersOperations: ProzorroTendersSyncOperations
  readonly servicesOperations: ServicesSearchOperations
  readonly surveyLifecycleOperations: SurveyLifecycleOperations
  readonly surveyNotificationOperations: SurveyNotificationOperations
  readonly surveyOperations: SurveySearchOperations
}) => {
  const {
    publicDiscussionsLifecycleReconciliation,
    surveyLifecycleReconciliation,
  } = createScheduledLifecycleFunctions(input)
  const appealsRecordProjection = input.client.createFunction(
    {
      id: jobsFunctionIds.appealsRecordProjection,
      name: 'Project one public Appeal into public search',
      triggers: [appealsSearchProjectionRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: [
        appealsSearchMutationConcurrency,
        { limit: 1, key: 'event.data.municipalityId' },
      ],
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "appeals" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) =>
      step.run('reconcile-appeals-search-projection', () =>
        input.appealsOperations.syncAppeal({
          municipalityId: event.data.municipalityId,
          recordId: event.data.recordId,
        }),
      ),
  )

  const appealsRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.appealsRebuild,
      name: 'Atomically rebuild the Appeals public search index',
      triggers: [appealsSearchRebuildRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 3,
      concurrency: appealsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ event, step }) =>
      step.run('rebuild-appeals-search-index', () =>
        input.appealsOperations.rebuildAppeals({
          generation: event.data.generation,
        }),
      ),
  )

  const appealsFeatureChange = input.client.createFunction(
    {
      id: jobsFunctionIds.appealsFeatureChange,
      name: 'Reconcile Appeals search after feature enablement changes',
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "appeals"',
        },
      ],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: { limit: 1, key: 'event.data.municipalityId' },
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) => {
      const identity = featureChangeRebuildIdentity(
        event.data.municipalityId,
        event.data.idempotencyKey,
      )
      const rebuild = createAppealsSearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: identity.generation,
        idempotencyKey: identity.idempotencyKey,
      })
      await step.sendEvent('request-appeals-search-rebuild', {
        ...appealsSearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return {
        enabled: event.data.enabled,
        municipalityId: event.data.municipalityId,
        rebuildEventId: rebuild.id,
      }
    },
  )

  const appealsPeriodicRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.appealsPeriodicRebuild,
      name: 'Periodically reconcile the complete Appeals search index',
      triggers: [{ cron: '47 3 * * *' }],
      retries: 3,
      concurrency: appealsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ runId, step }) =>
      step.run('periodically-rebuild-appeals-search-index', () =>
        input.appealsOperations.rebuildAppeals({
          generation: periodicRebuildGeneration(runId),
        }),
      ),
  )

  const petitionsRecordProjection = input.client.createFunction(
    {
      id: jobsFunctionIds.petitionsRecordProjection,
      name: 'Project one public Petition into public search',
      triggers: [petitionsSearchProjectionRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: [
        petitionsSearchMutationConcurrency,
        { limit: 1, key: 'event.data.municipalityId' },
      ],
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "petitions" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) =>
      step.run('reconcile-petitions-search-projection', () =>
        input.petitionsOperations.syncPetition({
          municipalityId: event.data.municipalityId,
          recordId: event.data.recordId,
        }),
      ),
  )

  const petitionsRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.petitionsRebuild,
      name: 'Atomically rebuild the Petitions public search index',
      triggers: [petitionsSearchRebuildRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 3,
      concurrency: petitionsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ event, step }) =>
      step.run('rebuild-petitions-search-index', () =>
        input.petitionsOperations.rebuildPetitions({
          generation: event.data.generation,
        }),
      ),
  )

  const petitionsFeatureChange = input.client.createFunction(
    {
      id: jobsFunctionIds.petitionsFeatureChange,
      name: 'Reconcile Petitions search after feature enablement changes',
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "petitions"',
        },
      ],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: { limit: 1, key: 'event.data.municipalityId' },
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) => {
      const identity = featureChangeRebuildIdentity(
        event.data.municipalityId,
        event.data.idempotencyKey,
      )
      const rebuild = createPetitionsSearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: identity.generation,
        idempotencyKey: identity.idempotencyKey,
      })
      await step.sendEvent('request-petitions-search-rebuild', {
        ...petitionsSearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return {
        enabled: event.data.enabled,
        municipalityId: event.data.municipalityId,
        rebuildEventId: rebuild.id,
      }
    },
  )

  const petitionsPeriodicRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.petitionsPeriodicRebuild,
      name: 'Periodically reconcile the complete Petitions search index',
      triggers: [{ cron: '57 3 * * *' }],
      retries: 3,
      concurrency: petitionsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ runId, step }) =>
      step.run('periodically-rebuild-petitions-search-index', () =>
        input.petitionsOperations.rebuildPetitions({
          generation: periodicRebuildGeneration(runId),
        }),
      ),
  )

  const jobsVacancyProjection = input.client.createFunction(
    {
      id: jobsFunctionIds.jobsVacancyProjection,
      name: 'Project one public Jobs vacancy into public search',
      triggers: [jobsSearchProjectionRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: [
        jobsFeatureSearchMutationConcurrency,
        { limit: 1, key: 'event.data.municipalityId' },
      ],
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "jobs" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) =>
      step.run('reconcile-jobs-vacancy-search-projection', () =>
        input.jobsFeatureOperations.syncVacancy({
          municipalityId: event.data.municipalityId,
          recordId: event.data.recordId,
        }),
      ),
  )

  const jobsRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.jobsRebuild,
      name: 'Atomically rebuild the Jobs public search index',
      triggers: [jobsSearchRebuildRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 3,
      concurrency: jobsFeatureSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ event, step }) =>
      step.run('rebuild-jobs-search-index', () =>
        input.jobsFeatureOperations.rebuildJobs({
          generation: event.data.generation,
        }),
      ),
  )

  const jobsFeatureChange = input.client.createFunction(
    {
      id: jobsFunctionIds.jobsFeatureChange,
      name: 'Reconcile Jobs search after feature enablement changes',
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "jobs"',
        },
      ],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: { limit: 1, key: 'event.data.municipalityId' },
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) => {
      const identity = featureChangeRebuildIdentity(
        event.data.municipalityId,
        event.data.idempotencyKey,
      )
      const rebuild = createJobsSearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: identity.generation,
        idempotencyKey: identity.idempotencyKey,
      })
      await step.sendEvent('request-jobs-search-rebuild', {
        ...jobsSearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return {
        enabled: event.data.enabled,
        municipalityId: event.data.municipalityId,
        rebuildEventId: rebuild.id,
      }
    },
  )

  const jobsPeriodicRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.jobsPeriodicRebuild,
      name: 'Periodically reconcile the complete Jobs search index',
      triggers: [{ cron: '7 4 * * *' }],
      retries: 3,
      concurrency: jobsFeatureSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ runId, step }) =>
      step.run('periodically-rebuild-jobs-search-index', () =>
        input.jobsFeatureOperations.rebuildJobs({
          generation: periodicRebuildGeneration(runId),
        }),
      ),
  )

  const investmentProjectsProjectProjection = input.client.createFunction(
    {
      id: jobsFunctionIds.investmentProjectsProjectProjection,
      name: 'Project one public Investment Project into public search',
      triggers: [investmentProjectsSearchProjectionRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: [
        investmentProjectsSearchMutationConcurrency,
        { limit: 1, key: 'event.data.municipalityId' },
      ],
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "invest-projects" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) =>
      step.run('reconcile-investment-project-search-projection', () =>
        input.investmentProjectsOperations.syncProject({
          municipalityId: event.data.municipalityId,
          recordId: event.data.recordId,
        }),
      ),
  )

  const investmentProjectsRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.investmentProjectsRebuild,
      name: 'Atomically rebuild the Investment Projects public search index',
      triggers: [investmentProjectsSearchRebuildRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 3,
      concurrency: investmentProjectsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ event, step }) =>
      step.run('rebuild-investment-projects-search-index', () =>
        input.investmentProjectsOperations.rebuildInvestmentProjects({
          generation: event.data.generation,
        }),
      ),
  )

  const investmentProjectsFeatureChange = input.client.createFunction(
    {
      id: jobsFunctionIds.investmentProjectsFeatureChange,
      name: 'Reconcile Investment Projects search after feature enablement changes',
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "invest-projects"',
        },
      ],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: { limit: 1, key: 'event.data.municipalityId' },
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) => {
      const identity = featureChangeRebuildIdentity(
        event.data.municipalityId,
        event.data.idempotencyKey,
      )
      const rebuild = createInvestmentProjectsSearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: identity.generation,
        idempotencyKey: identity.idempotencyKey,
      })
      await step.sendEvent('request-investment-projects-search-rebuild', {
        ...investmentProjectsSearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return {
        enabled: event.data.enabled,
        municipalityId: event.data.municipalityId,
        rebuildEventId: rebuild.id,
      }
    },
  )

  const investmentProjectsPeriodicRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.investmentProjectsPeriodicRebuild,
      name: 'Periodically reconcile the complete Investment Projects search index',
      triggers: [{ cron: '17 4 * * *' }],
      retries: 3,
      concurrency: investmentProjectsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ runId, step }) =>
      step.run('periodically-rebuild-investment-projects-search-index', () =>
        input.investmentProjectsOperations.rebuildInvestmentProjects({
          generation: periodicRebuildGeneration(runId),
        }),
      ),
  )

  const surveyRecordProjection = input.client.createFunction(
    {
      id: jobsFunctionIds.surveyRecordProjection,
      name: 'Project one public Survey into public search',
      triggers: [surveySearchProjectionRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: [
        surveySearchMutationConcurrency,
        { limit: 1, key: 'event.data.municipalityId' },
      ],
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "survey" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) =>
      step.run('reconcile-survey-search-projection', () =>
        input.surveyOperations.syncSurvey({
          municipalityId: event.data.municipalityId,
          recordId: event.data.recordId,
        }),
      ),
  )

  const surveyRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.surveyRebuild,
      name: 'Atomically rebuild the Survey public search index',
      triggers: [surveySearchRebuildRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 3,
      concurrency: surveySearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ event, step }) =>
      step.run('rebuild-survey-search-index', () =>
        input.surveyOperations.rebuildSurvey({
          generation: event.data.generation,
        }),
      ),
  )

  const surveyFeatureChange = input.client.createFunction(
    {
      id: jobsFunctionIds.surveyFeatureChange,
      name: 'Reconcile Survey search after feature enablement changes',
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "survey"',
        },
      ],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: { limit: 1, key: 'event.data.municipalityId' },
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) => {
      const identity = featureChangeRebuildIdentity(
        event.data.municipalityId,
        event.data.idempotencyKey,
      )
      const rebuild = createSurveySearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: identity.generation,
        idempotencyKey: identity.idempotencyKey,
      })
      await step.sendEvent('request-survey-search-rebuild', {
        ...surveySearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return {
        enabled: event.data.enabled,
        municipalityId: event.data.municipalityId,
        rebuildEventId: rebuild.id,
      }
    },
  )

  const surveyPeriodicRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.surveyPeriodicRebuild,
      name: 'Periodically reconcile the complete Survey search index',
      triggers: [{ cron: '27 4 * * *' }],
      retries: 3,
      concurrency: surveySearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ runId, step }) =>
      step.run('periodically-rebuild-survey-search-index', () =>
        input.surveyOperations.rebuildSurvey({
          generation: periodicRebuildGeneration(runId),
        }),
      ),
  )

  const enterprisesRegistryEnterpriseProjection = input.client.createFunction(
    {
      id: jobsFunctionIds.enterprisesRegistryEnterpriseProjection,
      name: 'Project one public Enterprise into public search',
      triggers: [enterprisesRegistrySearchProjectionRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: [
        enterprisesRegistrySearchMutationConcurrency,
        { limit: 1, key: 'event.data.municipalityId' },
      ],
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "enterprises-registry" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) =>
      step.run('reconcile-enterprises-registry-search-projection', () =>
        input.enterprisesRegistryOperations.syncEnterprise({
          municipalityId: event.data.municipalityId,
          recordId: event.data.recordId,
        }),
      ),
  )

  const enterprisesRegistryRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.enterprisesRegistryRebuild,
      name: 'Atomically rebuild the Enterprises Registry public search index',
      triggers: [enterprisesRegistrySearchRebuildRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 3,
      concurrency: enterprisesRegistrySearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ event, step }) =>
      step.run('rebuild-enterprises-registry-search-index', () =>
        input.enterprisesRegistryOperations.rebuildEnterprisesRegistry({
          generation: event.data.generation,
        }),
      ),
  )

  const enterprisesRegistryFeatureChange = input.client.createFunction(
    {
      id: jobsFunctionIds.enterprisesRegistryFeatureChange,
      name: 'Reconcile Enterprises Registry search after feature enablement changes',
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "enterprises-registry"',
        },
      ],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: { limit: 1, key: 'event.data.municipalityId' },
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) => {
      const identity = featureChangeRebuildIdentity(
        event.data.municipalityId,
        event.data.idempotencyKey,
      )
      const rebuild = createEnterprisesRegistrySearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: identity.generation,
        idempotencyKey: identity.idempotencyKey,
      })
      await step.sendEvent('request-enterprises-registry-search-rebuild', {
        ...enterprisesRegistrySearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return {
        enabled: event.data.enabled,
        municipalityId: event.data.municipalityId,
        rebuildEventId: rebuild.id,
      }
    },
  )

  const enterprisesRegistryPeriodicRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.enterprisesRegistryPeriodicRebuild,
      name: 'Periodically reconcile the complete Enterprises Registry search index',
      triggers: [{ cron: '37 4 * * *' }],
      retries: 3,
      concurrency: enterprisesRegistrySearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ runId, step }) =>
      step.run('periodically-rebuild-enterprises-registry-search-index', () =>
        input.enterprisesRegistryOperations.rebuildEnterprisesRegistry({
          generation: periodicRebuildGeneration(runId),
        }),
      ),
  )

  const publicDiscussionsRecordProjection = input.client.createFunction(
    {
      id: jobsFunctionIds.publicDiscussionsRecordProjection,
      name: 'Project one public Discussion record into public search',
      triggers: [publicDiscussionsSearchProjectionRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: [
        publicDiscussionsSearchMutationConcurrency,
        { limit: 1, key: 'event.data.municipalityId' },
      ],
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "public-discussions" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) =>
      step.run('reconcile-public-discussions-search-projection', () =>
        input.publicDiscussionsOperations.syncPublicDiscussionRecord({
          municipalityId: event.data.municipalityId,
          kind: event.data.kind,
          recordId: event.data.recordId,
        }),
      ),
  )

  const publicDiscussionsRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.publicDiscussionsRebuild,
      name: 'Atomically rebuild the Public Discussions search index',
      triggers: [publicDiscussionsSearchRebuildRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 3,
      concurrency: publicDiscussionsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ event, step }) =>
      step.run('rebuild-public-discussions-search-index', () =>
        input.publicDiscussionsOperations.rebuildPublicDiscussions({
          generation: event.data.generation,
        }),
      ),
  )

  const publicDiscussionsFeatureChange = input.client.createFunction(
    {
      id: jobsFunctionIds.publicDiscussionsFeatureChange,
      name: 'Reconcile Public Discussions search after feature enablement changes',
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "public-discussions"',
        },
      ],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: { limit: 1, key: 'event.data.municipalityId' },
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) => {
      const identity = featureChangeRebuildIdentity(
        event.data.municipalityId,
        event.data.idempotencyKey,
      )
      const rebuild = createPublicDiscussionsSearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: identity.generation,
        idempotencyKey: identity.idempotencyKey,
      })
      await step.sendEvent('request-public-discussions-search-rebuild', {
        ...publicDiscussionsSearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return {
        enabled: event.data.enabled,
        municipalityId: event.data.municipalityId,
        rebuildEventId: rebuild.id,
      }
    },
  )

  const publicDiscussionsPeriodicRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.publicDiscussionsPeriodicRebuild,
      name: 'Periodically reconcile the complete Public Discussions search index',
      triggers: [{ cron: '47 4 * * *' }],
      retries: 3,
      concurrency: publicDiscussionsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ runId, step }) =>
      step.run('periodically-rebuild-public-discussions-search-index', () =>
        input.publicDiscussionsOperations.rebuildPublicDiscussions({
          generation: periodicRebuildGeneration(runId),
        }),
      ),
  )

  const broadcastsVideoProjection = input.client.createFunction(
    {
      id: jobsFunctionIds.broadcastsVideoProjection,
      name: 'Project one Broadcast into public search',
      triggers: [broadcastsSearchProjectionRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: [
        broadcastsSearchMutationConcurrency,
        { limit: 1, key: 'event.data.municipalityId' },
      ],
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "broadcasts" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) =>
      step.run('reconcile-broadcasts-search-projection', () =>
        input.broadcastsOperations.syncBroadcast({
          municipalityId: event.data.municipalityId,
          recordId: event.data.recordId,
        }),
      ),
  )

  const broadcastsRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.broadcastsRebuild,
      name: 'Atomically rebuild the Broadcasts search index',
      triggers: [broadcastsSearchRebuildRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 3,
      concurrency: broadcastsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ event, step }) =>
      step.run('rebuild-broadcasts-search-index', () =>
        input.broadcastsOperations.rebuildBroadcasts({
          generation: event.data.generation,
        }),
      ),
  )

  const broadcastsFeatureChange = input.client.createFunction(
    {
      id: jobsFunctionIds.broadcastsFeatureChange,
      name: 'Reconcile Broadcasts search after feature enablement changes',
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "broadcasts"',
        },
      ],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: { limit: 1, key: 'event.data.municipalityId' },
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) => {
      const identity = featureChangeRebuildIdentity(
        event.data.municipalityId,
        event.data.idempotencyKey,
      )
      const rebuild = createBroadcastsSearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: identity.generation,
        idempotencyKey: identity.idempotencyKey,
      })
      await step.sendEvent('request-broadcasts-search-rebuild', {
        ...broadcastsSearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return {
        enabled: event.data.enabled,
        municipalityId: event.data.municipalityId,
        rebuildEventId: rebuild.id,
      }
    },
  )

  const broadcastsPeriodicRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.broadcastsPeriodicRebuild,
      name: 'Periodically reconcile the complete Broadcasts search index',
      triggers: [{ cron: '37 3 * * *' }],
      retries: 3,
      concurrency: broadcastsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ runId, step }) =>
      step.run('periodically-rebuild-broadcasts-search-index', () =>
        input.broadcastsOperations.rebuildBroadcasts({
          generation: periodicRebuildGeneration(runId),
        }),
      ),
  )

  const newsArticleProjection = input.client.createFunction(
    {
      id: jobsFunctionIds.newsArticleProjection,
      name: 'Project one News article into public search',
      triggers: [newsSearchProjectionRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: [
        newsSearchMutationConcurrency,
        { limit: 1, key: 'event.data.municipalityId' },
      ],
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "news" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) =>
      step.run('reconcile-news-search-projection', () =>
        input.newsOperations.syncNewsArticle({
          municipalityId: event.data.municipalityId,
          recordId: event.data.recordId,
        }),
      ),
  )

  const newsRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.newsRebuild,
      name: 'Atomically rebuild the News search index',
      triggers: [newsSearchRebuildRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 3,
      concurrency: newsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ event, step }) =>
      step.run('rebuild-news-search-index', () =>
        input.newsOperations.rebuildNews({ generation: event.data.generation }),
      ),
  )

  const newsFeatureChange = input.client.createFunction(
    {
      id: jobsFunctionIds.newsFeatureChange,
      name: 'Reconcile News search after feature enablement changes',
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "news"',
        },
      ],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: { limit: 1, key: 'event.data.municipalityId' },
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) => {
      const identity = featureChangeRebuildIdentity(
        event.data.municipalityId,
        event.data.idempotencyKey,
      )
      const rebuild = createNewsSearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: identity.generation,
        idempotencyKey: identity.idempotencyKey,
      })
      await step.sendEvent('request-news-search-rebuild', {
        ...newsSearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return {
        enabled: event.data.enabled,
        municipalityId: event.data.municipalityId,
        rebuildEventId: rebuild.id,
      }
    },
  )

  const newsPeriodicRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.newsPeriodicRebuild,
      name: 'Periodically reconcile the complete News search index',
      triggers: [{ cron: '37 2 * * *' }],
      retries: 3,
      concurrency: newsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ runId, step }) =>
      step.run('periodically-rebuild-news-search-index', () =>
        input.newsOperations.rebuildNews({
          generation: periodicRebuildGeneration(runId),
        }),
      ),
  )

  const calendarEventProjection = input.client.createFunction(
    {
      id: jobsFunctionIds.calendarEventProjection,
      name: 'Project one Calendar event into public search',
      triggers: [calendarSearchProjectionRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: [
        calendarSearchMutationConcurrency,
        { limit: 1, key: 'event.data.municipalityId' },
      ],
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "calendar" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) =>
      step.run('reconcile-calendar-search-projection', () =>
        input.calendarOperations.syncCalendarEvent({
          municipalityId: event.data.municipalityId,
          recordId: event.data.recordId,
        }),
      ),
  )

  const calendarRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.calendarRebuild,
      name: 'Atomically rebuild the Calendar search index',
      triggers: [calendarSearchRebuildRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 3,
      concurrency: calendarSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ event, step }) =>
      step.run('rebuild-calendar-search-index', () =>
        input.calendarOperations.rebuildCalendar({
          generation: event.data.generation,
        }),
      ),
  )

  const calendarFeatureChange = input.client.createFunction(
    {
      id: jobsFunctionIds.calendarFeatureChange,
      name: 'Reconcile Calendar search after feature enablement changes',
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "calendar"',
        },
      ],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: { limit: 1, key: 'event.data.municipalityId' },
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) => {
      const identity = featureChangeRebuildIdentity(
        event.data.municipalityId,
        event.data.idempotencyKey,
      )
      const rebuild = createCalendarSearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: identity.generation,
        idempotencyKey: identity.idempotencyKey,
      })
      await step.sendEvent('request-calendar-search-rebuild', {
        ...calendarSearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return {
        enabled: event.data.enabled,
        municipalityId: event.data.municipalityId,
        rebuildEventId: rebuild.id,
      }
    },
  )

  const calendarPeriodicRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.calendarPeriodicRebuild,
      name: 'Periodically reconcile the complete Calendar search index',
      triggers: [{ cron: '57 2 * * *' }],
      retries: 3,
      concurrency: calendarSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ runId, step }) =>
      step.run('periodically-rebuild-calendar-search-index', () =>
        input.calendarOperations.rebuildCalendar({
          generation: periodicRebuildGeneration(runId),
        }),
      ),
  )

  const documentsDocumentProjection = input.client.createFunction(
    {
      id: jobsFunctionIds.documentsDocumentProjection,
      name: 'Project one Document into public search',
      triggers: [documentsSearchProjectionRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: [
        documentsSearchMutationConcurrency,
        { limit: 1, key: 'event.data.municipalityId' },
      ],
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "documents" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) =>
      step.run('reconcile-documents-search-projection', () =>
        input.documentsOperations.syncDocument({
          municipalityId: event.data.municipalityId,
          recordId: event.data.recordId,
        }),
      ),
  )

  const documentsRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.documentsRebuild,
      name: 'Atomically rebuild the Documents search index',
      triggers: [documentsSearchRebuildRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 3,
      concurrency: documentsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ event, step }) =>
      step.run('rebuild-documents-search-index', () =>
        input.documentsOperations.rebuildDocuments({
          generation: event.data.generation,
        }),
      ),
  )

  const documentsFeatureChange = input.client.createFunction(
    {
      id: jobsFunctionIds.documentsFeatureChange,
      name: 'Reconcile Documents search after feature enablement changes',
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "documents"',
        },
      ],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: { limit: 1, key: 'event.data.municipalityId' },
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) => {
      const identity = featureChangeRebuildIdentity(
        event.data.municipalityId,
        event.data.idempotencyKey,
      )
      const rebuild = createDocumentsSearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: identity.generation,
        idempotencyKey: identity.idempotencyKey,
      })
      await step.sendEvent('request-documents-search-rebuild', {
        ...documentsSearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return {
        enabled: event.data.enabled,
        municipalityId: event.data.municipalityId,
        rebuildEventId: rebuild.id,
      }
    },
  )

  const documentsPeriodicRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.documentsPeriodicRebuild,
      name: 'Periodically reconcile the complete Documents search index',
      triggers: [{ cron: '7 3 * * *' }],
      retries: 3,
      concurrency: documentsSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ runId, step }) =>
      step.run('periodically-rebuild-documents-search-index', () =>
        input.documentsOperations.rebuildDocuments({
          generation: periodicRebuildGeneration(runId),
        }),
      ),
  )

  const documentsBulk = input.client.createFunction(
    {
      id: jobsFunctionIds.documentsBulk,
      name: 'Create Documents from one durable bulk run',
      triggers: [documentsBulkRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: { limit: 1, key: 'event.data.municipalityId' },
      timeouts: { start: '5m', finish: '30m' },
    },
    async ({ event, step }) => {
      const result = await step.run('process-documents-bulk-run', () =>
        input.documentsBulkOperations.processBulk({
          municipalityId: event.data.municipalityId,
          runId: event.data.runId,
        }),
      )
      if (result.kind !== 'saved') {
        return result
      }
      const digest = digestIdentity(
        event.data.municipalityId,
        event.data.runId,
        event.data.idempotencyKey,
      )
      const rebuild = createDocumentsSearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: `bulk_${digest.slice(0, 20)}`,
        idempotencyKey: `bulk:${digest.slice(0, 40)}`,
      })
      await step.sendEvent('request-documents-bulk-search-rebuild', {
        ...documentsSearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return { ...result, rebuildEventId: rebuild.id }
    },
  )

  const servicesItemProjection = input.client.createFunction(
    {
      id: jobsFunctionIds.servicesItemProjection,
      name: 'Project one Citizen Service into public search',
      triggers: [servicesSearchProjectionRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: [
        servicesSearchMutationConcurrency,
        { limit: 1, key: 'event.data.municipalityId' },
      ],
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "services" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) =>
      step.run('reconcile-services-search-projection', () =>
        input.servicesOperations.syncService({
          municipalityId: event.data.municipalityId,
          recordId: event.data.recordId,
        }),
      ),
  )

  const servicesRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.servicesRebuild,
      name: 'Atomically rebuild the Services search index',
      triggers: [servicesSearchRebuildRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 3,
      concurrency: servicesSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ event, step }) =>
      step.run('rebuild-services-search-index', () =>
        input.servicesOperations.rebuildServices({
          generation: event.data.generation,
        }),
      ),
  )

  const servicesFeatureChange = input.client.createFunction(
    {
      id: jobsFunctionIds.servicesFeatureChange,
      name: 'Reconcile Services search after feature enablement changes',
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "services"',
        },
      ],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: { limit: 1, key: 'event.data.municipalityId' },
      timeouts: { start: '5m', finish: '10m' },
    },
    async ({ event, step }) => {
      const identity = featureChangeRebuildIdentity(
        event.data.municipalityId,
        event.data.idempotencyKey,
      )
      const rebuild = createServicesSearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: identity.generation,
        idempotencyKey: identity.idempotencyKey,
      })
      await step.sendEvent('request-services-search-rebuild', {
        ...servicesSearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return {
        enabled: event.data.enabled,
        municipalityId: event.data.municipalityId,
        rebuildEventId: rebuild.id,
      }
    },
  )

  const servicesPeriodicRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.servicesPeriodicRebuild,
      name: 'Periodically reconcile the complete Services search index',
      triggers: [{ cron: '27 3 * * *' }],
      retries: 3,
      concurrency: servicesSearchMutationConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ runId, step }) =>
      step.run('periodically-rebuild-services-search-index', () =>
        input.servicesOperations.rebuildServices({
          generation: periodicRebuildGeneration(runId),
        }),
      ),
  )

  const staticPageProjection = input.client.createFunction(
    {
      id: jobsFunctionIds.staticPageProjection,
      name: 'Project one Static Page into public search',
      triggers: [staticPageSearchProjectionRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: [
        staticPagesSearchMutationConcurrency,
        {
          limit: 1,
          key: 'event.data.municipalityId',
        },
      ],
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "static-pages" && async.data.enabled == false',
        },
      ],
      timeouts: {
        start: '5m',
        finish: '10m',
      },
    },
    async ({ event, step }) =>
      step.run('reconcile-static-page-search-projection', () =>
        input.operations.syncStaticPage({
          municipalityId: event.data.municipalityId,
          recordId: event.data.recordId,
        }),
      ),
  )

  const staticPagesRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.staticPagesRebuild,
      name: 'Atomically rebuild the Static Pages search index',
      triggers: [staticPagesSearchRebuildRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 3,
      concurrency: staticPagesSearchMutationConcurrency,
      timeouts: {
        start: '15m',
        finish: '45m',
      },
    },
    async ({ event, step }) =>
      step.run('rebuild-static-pages-search-index', () =>
        input.operations.rebuildStaticPages({
          generation: event.data.generation,
        }),
      ),
  )

  const staticPagesFeatureChange = input.client.createFunction(
    {
      id: jobsFunctionIds.staticPagesFeatureChange,
      name: 'Reconcile Static Pages search after feature enablement changes',
      triggers: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.featureKey == "static-pages"',
        },
      ],
      idempotency: municipalityScopedIdempotency,
      retries: 5,
      concurrency: {
        limit: 1,
        key: 'event.data.municipalityId',
      },
      timeouts: {
        start: '5m',
        finish: '10m',
      },
    },
    async ({ event, step }) => {
      const rebuildIdentity = featureChangeRebuildIdentity(
        event.data.municipalityId,
        event.data.idempotencyKey,
      )
      const rebuild = createStaticPagesSearchRebuildRequestedEvent({
        municipalityId: event.data.municipalityId,
        generation: rebuildIdentity.generation,
        idempotencyKey: rebuildIdentity.idempotencyKey,
      })
      await step.sendEvent('request-static-pages-search-rebuild', {
        ...staticPagesSearchRebuildRequestedEvent.create(rebuild.data),
        id: rebuild.id,
      })
      return {
        enabled: event.data.enabled,
        municipalityId: event.data.municipalityId,
        rebuildEventId: rebuild.id,
      }
    },
  )

  const staticPagesPeriodicRebuild = input.client.createFunction(
    {
      id: jobsFunctionIds.staticPagesPeriodicRebuild,
      name: 'Periodically reconcile the complete Static Pages search index',
      triggers: [{ cron: '17 2 * * *' }],
      retries: 3,
      concurrency: staticPagesSearchMutationConcurrency,
      timeouts: {
        start: '15m',
        finish: '45m',
      },
    },
    async ({ runId, step }) =>
      step.run('periodically-rebuild-static-pages-search-index', () =>
        input.operations.rebuildStaticPages({
          generation: periodicRebuildGeneration(runId),
        }),
      ),
  )

  const petitionNotificationReconciliation = input.client.createFunction(
    {
      id: jobsFunctionIds.petitionNotificationReconciliation,
      name: 'Reconcile Petitions notification outboxes',
      triggers: [{ cron: '*/5 * * * *' }],
      retries: 3,
      concurrency: petitionNotificationReconciliationConcurrency,
      timeouts: {
        start: '10m',
        finish: '20m',
      },
    },
    async ({ step }) => {
      const reconciliation = await step.run(
        'materialize-petitions-notification-outboxes',
        () =>
          input.petitionNotificationOperations.reconcileFleet({
            now: new Date(),
          }),
      )

      for (
        let offset = 0;
        offset < reconciliation.dispatches.length;
        offset += notificationEventBatchSize
      ) {
        const batch = reconciliation.dispatches
          .slice(offset, offset + notificationEventBatchSize)
          .map((dispatch) => {
            const event = createNotificationDeliveryRequestedEvent(dispatch)
            return {
              ...notificationDeliveryRequestedEvent.create(event.data),
              id: event.id,
            }
          })
        await step.sendEvent(
          `request-petitions-notification-deliveries-${offset / notificationEventBatchSize + 1}`,
          batch,
        )
      }

      const { dispatches, ...summary } = reconciliation
      return {
        ...summary,
        requestedDeliveries: dispatches.length,
      }
    },
  )

  const petitionDeadlineReconciliation = input.client.createFunction(
    {
      id: jobsFunctionIds.petitionDeadlineReconciliation,
      name: 'Complete Petitions whose signature deadlines have passed',
      triggers: [{ cron: '*/5 * * * *' }],
      retries: 3,
      concurrency: petitionDeadlineReconciliationConcurrency,
      timeouts: {
        start: '10m',
        finish: '20m',
      },
    },
    async ({ step }) => {
      const reconciliation = await step.run(
        'reconcile-petitions-deadlines',
        () =>
          input.petitionDeadlineOperations.reconcileFleet({ now: new Date() }),
      )

      for (
        let offset = 0;
        offset < reconciliation.targets.length;
        offset += notificationEventBatchSize
      ) {
        const batch = reconciliation.targets
          .slice(offset, offset + notificationEventBatchSize)
          .map((target) => {
            const event = createPetitionsSearchProjectionRequestedEvent({
              municipalityId: target.municipalityId,
              recordId: target.petitionId,
              idempotencyKey: `deadline:${target.intentId}`,
            })
            return {
              ...petitionsSearchProjectionRequestedEvent.create(event.data),
              id: event.id,
            }
          })
        await step.sendEvent(
          `request-petitions-deadline-search-projections-${offset / notificationEventBatchSize + 1}`,
          batch,
        )
      }

      // Keep the durable intent pending until every deterministic projection
      // event is accepted. A failed send therefore remains visible to retries.
      const markedIntents = await step.run(
        'mark-petitions-deadlines-processed',
        () =>
          input.petitionDeadlineOperations.markProcessed({
            targets: reconciliation.targets,
            processedAt: new Date(),
          }),
      )
      const { targets, ...summary } = reconciliation
      return {
        ...summary,
        requestedSearchProjections: targets.length,
        markedIntents,
      }
    },
  )

  const jobsNotificationReconciliation = input.client.createFunction(
    {
      id: jobsFunctionIds.jobsNotificationReconciliation,
      name: 'Schedule and reconcile Jobs notifications',
      triggers: [{ cron: '*/5 * * * *' }],
      retries: 3,
      concurrency: jobsNotificationReconciliationConcurrency,
      timeouts: {
        start: '10m',
        finish: '20m',
      },
    },
    async ({ step }) => {
      const reconciliation = await step.run(
        'schedule-and-materialize-jobs-notification-outboxes',
        () =>
          input.jobsNotificationOperations.reconcileFleet({
            now: new Date(),
          }),
      )

      for (
        let offset = 0;
        offset < reconciliation.dispatches.length;
        offset += notificationEventBatchSize
      ) {
        const batch = reconciliation.dispatches
          .slice(offset, offset + notificationEventBatchSize)
          .map((dispatch) => {
            const event = createNotificationDeliveryRequestedEvent(dispatch)
            return {
              ...notificationDeliveryRequestedEvent.create(event.data),
              id: event.id,
            }
          })
        await step.sendEvent(
          `request-jobs-notification-deliveries-${offset / notificationEventBatchSize + 1}`,
          batch,
        )
      }

      const { dispatches, ...summary } = reconciliation
      return {
        ...summary,
        requestedDeliveries: dispatches.length,
      }
    },
  )

  const appealsNotificationReconciliation = input.client.createFunction(
    {
      id: jobsFunctionIds.appealsNotificationReconciliation,
      name: 'Reconcile Appeals notification deliveries',
      triggers: [{ cron: '*/5 * * * *' }],
      retries: 3,
      concurrency: appealsNotificationReconciliationConcurrency,
      timeouts: {
        start: '10m',
        finish: '20m',
      },
    },
    async ({ step }) => {
      const reconciliation = await step.run(
        'materialize-appeals-notification-deliveries',
        () =>
          input.appealsNotificationOperations.reconcileFleet({
            now: new Date(),
          }),
      )

      for (
        let offset = 0;
        offset < reconciliation.dispatches.length;
        offset += notificationEventBatchSize
      ) {
        const batch = reconciliation.dispatches
          .slice(offset, offset + notificationEventBatchSize)
          .map((dispatch) => {
            const event = createNotificationDeliveryRequestedEvent(dispatch)
            return {
              ...notificationDeliveryRequestedEvent.create(event.data),
              id: event.id,
            }
          })
        await step.sendEvent(
          `request-appeals-notification-deliveries-${offset / notificationEventBatchSize + 1}`,
          batch,
        )
      }

      const { dispatches, ...summary } = reconciliation
      return {
        ...summary,
        requestedDeliveries: dispatches.length,
      }
    },
  )

  const surveyNotificationReconciliation = input.client.createFunction(
    {
      id: jobsFunctionIds.surveyNotificationReconciliation,
      name: 'Reconcile Survey notification outboxes',
      triggers: [{ cron: '*/5 * * * *' }],
      retries: 3,
      concurrency: surveyNotificationReconciliationConcurrency,
      timeouts: { start: '10m', finish: '20m' },
    },
    async ({ step }) => {
      const reconciliation = await step.run(
        'materialize-survey-notification-outboxes',
        () =>
          input.surveyNotificationOperations.reconcileFleet({
            now: new Date(),
          }),
      )

      for (
        let offset = 0;
        offset < reconciliation.dispatches.length;
        offset += notificationEventBatchSize
      ) {
        const batch = reconciliation.dispatches
          .slice(offset, offset + notificationEventBatchSize)
          .map((dispatch) => {
            const event = createNotificationDeliveryRequestedEvent(dispatch)
            return {
              ...notificationDeliveryRequestedEvent.create(event.data),
              id: event.id,
            }
          })
        await step.sendEvent(
          `request-survey-notification-deliveries-${offset / notificationEventBatchSize + 1}`,
          batch,
        )
      }

      // Delivery requests are durable before event publication. Only consume
      // the feature intent after every opaque dispatch was accepted.
      const acknowledgement = await step.run(
        'acknowledge-survey-notification-outboxes',
        () =>
          input.surveyNotificationOperations.acknowledge({
            targets: reconciliation.targets,
            processedAt: new Date(),
          }),
      )
      const { dispatches, targets, ...summary } = reconciliation
      return {
        ...summary,
        ...acknowledgement,
        requestedDeliveries: dispatches.length,
      }
    },
  )

  const publicDiscussionsNotificationReconciliation =
    input.client.createFunction(
      {
        id: jobsFunctionIds.publicDiscussionsNotificationReconciliation,
        name: 'Reconcile Public Discussions notification outboxes',
        triggers: [{ cron: '*/5 * * * *' }],
        retries: 3,
        concurrency: publicDiscussionsNotificationReconciliationConcurrency,
        timeouts: { start: '10m', finish: '20m' },
      },
      async ({ step }) => {
        const reconciliation = await step.run(
          'materialize-public-discussions-notification-outboxes',
          () =>
            input.publicDiscussionsNotificationOperations.reconcileFleet({
              now: new Date(),
            }),
        )

        for (
          let offset = 0;
          offset < reconciliation.dispatches.length;
          offset += notificationEventBatchSize
        ) {
          const batch = reconciliation.dispatches
            .slice(offset, offset + notificationEventBatchSize)
            .map((dispatch) => {
              const event = createNotificationDeliveryRequestedEvent(dispatch)
              return {
                ...notificationDeliveryRequestedEvent.create(event.data),
                id: event.id,
              }
            })
          await step.sendEvent(
            `request-public-discussions-notification-deliveries-${offset / notificationEventBatchSize + 1}`,
            batch,
          )
        }

        const acknowledgement = await step.run(
          'acknowledge-public-discussions-notification-outboxes',
          () =>
            input.publicDiscussionsNotificationOperations.acknowledge({
              targets: reconciliation.targets,
              processedAt: new Date(),
            }),
        )
        const { dispatches, targets, ...summary } = reconciliation
        return {
          ...summary,
          ...acknowledgement,
          requestedDeliveries: dispatches.length,
        }
      },
    )

  const notificationDelivery = input.client.createFunction(
    {
      id: jobsFunctionIds.notificationDelivery,
      name: 'Deliver one municipality notification',
      triggers: [notificationDeliveryRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 2,
      concurrency: {
        limit: 4,
        key: 'event.data.municipalityId',
      },
      timeouts: {
        start: '5m',
        finish: '2d',
      },
    },
    async ({ event, step }) => {
      for (let attempt = 1; attempt <= 6; attempt += 1) {
        const result = await step.run(
          `deliver-notification-attempt-${attempt}`,
          async () => {
            const delivered = await input.notificationOperations.deliver({
              municipalityId: event.data.municipalityId,
              requestId: event.data.requestId,
              now: new Date(),
            })
            return {
              ...delivered,
              retryAt:
                'retryAt' in delivered && delivered.retryAt
                  ? delivered.retryAt.toISOString()
                  : null,
            }
          },
        )
        if (
          (result.kind !== 'retry-scheduled' && result.kind !== 'busy') ||
          !result.retryAt
        ) {
          return result
        }
        await step.sleepUntil(
          `wait-for-notification-attempt-${attempt + 1}`,
          new Date(result.retryAt),
        )
      }
      return {
        kind: 'permanently-failed',
        requestId: event.data.requestId,
        errorCode: 'worker-attempt-limit-reached',
        retryAt: null,
      }
    },
  )

  const notificationQueueObservation = input.client.createFunction(
    {
      id: jobsFunctionIds.notificationQueueObservation,
      name: 'Observe the ready notification delivery queue',
      triggers: [{ cron: '*/5 * * * *' }],
      retries: 2,
      concurrency: {
        key: '"dosvit-notification-queue-observation-v1"',
        limit: 1,
        scope: 'env',
      },
      timeouts: { start: '10m', finish: '20m' },
    },
    async ({ step }) => {
      const snapshot = await step.run(
        'inspect-notification-delivery-queue',
        () =>
          input.notificationQueueOperations.inspectFleet({ now: new Date() }),
      )
      return snapshot
    },
  )

  const privateExportCleanup = input.client.createFunction(
    {
      id: jobsFunctionIds.privateExportCleanup,
      name: 'Delete expired private municipality exports',
      triggers: [{ cron: '13 4 * * *' }],
      retries: 3,
      concurrency: privateExportCleanupConcurrency,
      timeouts: { start: '15m', finish: '45m' },
    },
    async ({ step }) =>
      step.run('cleanup-private-municipality-exports', () =>
        input.privateExportOperations.cleanupFleet({ now: new Date() }),
      ),
  )

  const prozorroTendersSynchronization = input.client.createFunction(
    {
      id: jobsFunctionIds.prozorroTendersSynchronization,
      name: 'Synchronize one municipality from the official Prozorro feed',
      triggers: [prozorroTendersSyncRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 2,
      concurrency: prozorroTendersSynchronizationConcurrency,
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "prozorro-tenders" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '15m', finish: '2h' },
    },
    async ({ event, step }) =>
      step.run('synchronize-municipality-prozorro-tenders', () =>
        input.prozorroTendersOperations.synchronizeMunicipality({
          municipalityId: event.data.municipalityId,
          idempotencyKey: event.data.idempotencyKey,
          ...(event.data.lookbackHours === undefined
            ? {}
            : { lookbackHours: event.data.lookbackHours }),
        }),
      ),
  )

  const prozorroTendersPeriodicSynchronization = input.client.createFunction(
    {
      id: jobsFunctionIds.prozorroTendersPeriodicSynchronization,
      name: 'Incrementally synchronize the Prozorro municipality fleet',
      triggers: [{ cron: '*/15 * * * *' }],
      retries: 2,
      concurrency: prozorroTendersSynchronizationConcurrency,
      timeouts: { start: '15m', finish: '2h' },
    },
    async ({ runId, step }) =>
      step.run('synchronize-prozorro-tenders-fleet', () =>
        input.prozorroTendersOperations.synchronizeFleet({
          idempotencyKey: `scheduled:${digestIdentity(runId).slice(0, 40)}`,
        }),
      ),
  )

  const eDataSpendingSynchronization = input.client.createFunction(
    {
      id: jobsFunctionIds.eDataSpendingSynchronization,
      name: 'Synchronize one municipality from the official Spending feed',
      triggers: [eDataSpendingSyncRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 2,
      concurrency: eDataSpendingSynchronizationConcurrency,
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "e-data-spending" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '15m', finish: '2h' },
    },
    async ({ event, step }) =>
      step.run('synchronize-municipality-e-data-spending', () =>
        input.eDataSpendingOperations.synchronizeMunicipality({
          municipalityId: event.data.municipalityId,
          sourceKind: event.data.sourceKind,
          idempotencyKey: event.data.idempotencyKey,
        }),
      ),
  )

  const eDataSpendingPeriodicSynchronization = input.client.createFunction(
    {
      id: jobsFunctionIds.eDataSpendingPeriodicSynchronization,
      name: 'Synchronize the official Spending municipality fleet',
      triggers: [{ cron: '17 */6 * * *' }],
      retries: 2,
      concurrency: eDataSpendingSynchronizationConcurrency,
      timeouts: { start: '15m', finish: '3h' },
    },
    async ({ runId, step }) =>
      step.run('synchronize-e-data-spending-fleet', () =>
        input.eDataSpendingOperations.synchronizeFleet({
          idempotencyKey: `scheduled:${digestIdentity(runId).slice(0, 40)}`,
        }),
      ),
  )

  const openBudgetSynchronization = input.client.createFunction(
    {
      id: jobsFunctionIds.openBudgetSynchronization,
      name: 'Synchronize one municipality from official Open Budget data',
      triggers: [openBudgetSyncRequestedEvent],
      idempotency: municipalityScopedIdempotency,
      retries: 2,
      concurrency: openBudgetSynchronizationConcurrency,
      cancelOn: [
        {
          event: municipalityFeatureChangedEvent,
          if: 'event.data.municipalityId == async.data.municipalityId && async.data.featureKey == "open-budget" && async.data.enabled == false',
        },
      ],
      timeouts: { start: '15m', finish: '1h' },
    },
    async ({ event, step }) =>
      step.run('synchronize-municipality-open-budget', () =>
        input.openBudgetOperations.synchronizeMunicipality({
          municipalityId: event.data.municipalityId,
          idempotencyKey: event.data.idempotencyKey,
        }),
      ),
  )

  const openBudgetPeriodicSynchronization = input.client.createFunction(
    {
      id: jobsFunctionIds.openBudgetPeriodicSynchronization,
      name: 'Synchronize the official Open Budget municipality fleet',
      triggers: [{ cron: '41 4 * * *' }],
      retries: 2,
      concurrency: openBudgetSynchronizationConcurrency,
      timeouts: { start: '15m', finish: '2h' },
    },
    async ({ runId, step }) =>
      step.run('synchronize-open-budget-fleet', () =>
        input.openBudgetOperations.synchronizeFleet({
          idempotencyKey: `scheduled:${digestIdentity(runId).slice(0, 40)}`,
        }),
      ),
  )

  return [
    staticPageProjection,
    staticPagesRebuild,
    staticPagesFeatureChange,
    staticPagesPeriodicRebuild,
    petitionNotificationReconciliation,
    notificationDelivery,
    newsArticleProjection,
    newsRebuild,
    newsFeatureChange,
    newsPeriodicRebuild,
    calendarEventProjection,
    calendarRebuild,
    calendarFeatureChange,
    calendarPeriodicRebuild,
    documentsDocumentProjection,
    documentsRebuild,
    documentsFeatureChange,
    documentsPeriodicRebuild,
    documentsBulk,
    servicesItemProjection,
    servicesRebuild,
    servicesFeatureChange,
    servicesPeriodicRebuild,
    broadcastsVideoProjection,
    broadcastsRebuild,
    broadcastsFeatureChange,
    broadcastsPeriodicRebuild,
    appealsRecordProjection,
    appealsRebuild,
    appealsFeatureChange,
    appealsPeriodicRebuild,
    petitionsRecordProjection,
    petitionsRebuild,
    petitionsFeatureChange,
    petitionsPeriodicRebuild,
    jobsVacancyProjection,
    jobsRebuild,
    jobsFeatureChange,
    jobsPeriodicRebuild,
    investmentProjectsProjectProjection,
    investmentProjectsRebuild,
    investmentProjectsFeatureChange,
    investmentProjectsPeriodicRebuild,
    surveyRecordProjection,
    surveyRebuild,
    surveyFeatureChange,
    surveyPeriodicRebuild,
    surveyLifecycleReconciliation,
    enterprisesRegistryEnterpriseProjection,
    enterprisesRegistryRebuild,
    enterprisesRegistryFeatureChange,
    enterprisesRegistryPeriodicRebuild,
    publicDiscussionsRecordProjection,
    publicDiscussionsRebuild,
    publicDiscussionsFeatureChange,
    publicDiscussionsPeriodicRebuild,
    publicDiscussionsLifecycleReconciliation,
    prozorroTendersSynchronization,
    prozorroTendersPeriodicSynchronization,
    eDataSpendingSynchronization,
    eDataSpendingPeriodicSynchronization,
    openBudgetSynchronization,
    openBudgetPeriodicSynchronization,
    privateExportCleanup,
    jobsNotificationReconciliation,
    petitionDeadlineReconciliation,
    appealsNotificationReconciliation,
    surveyNotificationReconciliation,
    publicDiscussionsNotificationReconciliation,
    notificationQueueObservation,
  ] as const
}
