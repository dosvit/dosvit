import { type Meter, metrics } from '@opentelemetry/api'
import { z } from 'zod'

import { type JobsFunctionId, jobsFunctionIds } from './function-ids'

type UpstreamSyncSystem = 'e-data-spending' | 'open-budget' | 'prozorro'

type UpstreamSyncScope = 'fleet' | 'municipality'

export type JobsOperationalMetrics = {
  readonly recordFunctionFailure: (
    functionId: string,
    completedAt: Date,
  ) => void
  readonly recordFunctionSuccess: (
    functionId: string,
    output: unknown,
    completedAt: Date,
  ) => void
}

type SearchMonitor = {
  readonly featureKey: string
  readonly functionId: JobsFunctionId
}

type UpstreamFunction = {
  readonly functionId: JobsFunctionId
  readonly scope: UpstreamSyncScope
  readonly system: UpstreamSyncSystem
}

const searchMonitors = [
  {
    featureKey: 'appeals',
    functionId: jobsFunctionIds.appealsPeriodicRebuild,
  },
  {
    featureKey: 'petitions',
    functionId: jobsFunctionIds.petitionsPeriodicRebuild,
  },
  {
    featureKey: 'jobs',
    functionId: jobsFunctionIds.jobsPeriodicRebuild,
  },
  {
    featureKey: 'invest-projects',
    functionId: jobsFunctionIds.investmentProjectsPeriodicRebuild,
  },
  {
    featureKey: 'survey',
    functionId: jobsFunctionIds.surveyPeriodicRebuild,
  },
  {
    featureKey: 'enterprises-registry',
    functionId: jobsFunctionIds.enterprisesRegistryPeriodicRebuild,
  },
  {
    featureKey: 'public-discussions',
    functionId: jobsFunctionIds.publicDiscussionsPeriodicRebuild,
  },
  {
    featureKey: 'broadcasts',
    functionId: jobsFunctionIds.broadcastsPeriodicRebuild,
  },
  {
    featureKey: 'calendar',
    functionId: jobsFunctionIds.calendarPeriodicRebuild,
  },
  {
    featureKey: 'documents',
    functionId: jobsFunctionIds.documentsPeriodicRebuild,
  },
  {
    featureKey: 'services',
    functionId: jobsFunctionIds.servicesPeriodicRebuild,
  },
  {
    featureKey: 'news',
    functionId: jobsFunctionIds.newsPeriodicRebuild,
  },
  {
    featureKey: 'static-pages',
    functionId: jobsFunctionIds.staticPagesPeriodicRebuild,
  },
] as const satisfies readonly SearchMonitor[]

const upstreamFunctions = [
  {
    functionId: jobsFunctionIds.prozorroTendersSynchronization,
    scope: 'municipality',
    system: 'prozorro',
  },
  {
    functionId: jobsFunctionIds.prozorroTendersPeriodicSynchronization,
    scope: 'fleet',
    system: 'prozorro',
  },
  {
    functionId: jobsFunctionIds.eDataSpendingSynchronization,
    scope: 'municipality',
    system: 'e-data-spending',
  },
  {
    functionId: jobsFunctionIds.eDataSpendingPeriodicSynchronization,
    scope: 'fleet',
    system: 'e-data-spending',
  },
  {
    functionId: jobsFunctionIds.openBudgetSynchronization,
    scope: 'municipality',
    system: 'open-budget',
  },
  {
    functionId: jobsFunctionIds.openBudgetPeriodicSynchronization,
    scope: 'fleet',
    system: 'open-budget',
  },
] as const satisfies readonly UpstreamFunction[]

const upstreamOutputSchema = z
  .object({
    targets: z.array(z.object({ kind: z.string() }).passthrough()),
  })
  .passthrough()

const notificationQueueOutputSchema = z
  .object({
    municipalityCount: z.number().int().nonnegative(),
    readyCount: z.number().int().nonnegative(),
    oldestReadyAt: z.iso.datetime({ offset: true }).nullable(),
    observedAt: z.iso.datetime({ offset: true }),
  })
  .strict()

const unixSeconds = (value: Date, name: string): number => {
  const seconds = value.getTime() / 1_000
  if (!Number.isFinite(seconds) || seconds < 0) {
    throw new TypeError(`${name} must be a valid date.`)
  }
  return seconds
}

/**
 * Emits only code-owned provider and feature dimensions. Municipality IDs,
 * recipient data, record IDs, and index document content never become labels.
 */
export const createJobsOperationalMetrics = (options?: {
  readonly meter?: Meter
  readonly serviceVersion?: string
  readonly startedAt?: Date
}): JobsOperationalMetrics => {
  const meter =
    options?.meter ??
    metrics.getMeter(
      'dosvit.jobs.operational',
      options?.serviceVersion ?? 'unknown',
    )
  const startedAt = unixSeconds(options?.startedAt ?? new Date(), 'startedAt')
  const upstreamMonitorStarted = meter.createGauge(
    'dosvit.jobs.upstream_sync.monitor_started',
    {
      description:
        'Unix timestamp when this worker began monitoring an upstream sync.',
      unit: 's',
    },
  )
  const upstreamLastSuccess = meter.createGauge(
    'dosvit.jobs.upstream_sync.last_success',
    {
      description:
        'Unix timestamp of the latest complete successful upstream fleet sync.',
      unit: 's',
    },
  )
  const upstreamExecutions = meter.createCounter(
    'dosvit.jobs.upstream_sync.executions',
    {
      description:
        'Completed upstream synchronization operations, including partial target failures.',
    },
  )
  const searchMonitorStarted = meter.createGauge(
    'dosvit.jobs.search_index.monitor_started',
    {
      description:
        'Unix timestamp when this worker began monitoring a search index.',
      unit: 's',
    },
  )
  const searchLastSuccess = meter.createGauge(
    'dosvit.jobs.search_index.last_rebuild_success',
    {
      description:
        'Unix timestamp of the latest successful periodic search-index rebuild.',
      unit: 's',
    },
  )
  const notificationQueueBacklog = meter.createGauge(
    'dosvit.notification.queue.ready_backlog',
    {
      description:
        'Notification requests ready for delivery or blocked by an expired lease.',
    },
  )
  const notificationQueueMonitorStarted = meter.createGauge(
    'dosvit.notification.queue.monitor_started',
    {
      description:
        'Unix timestamp when this worker began monitoring the notification queue.',
      unit: 's',
    },
  )
  const notificationQueueOldestReady = meter.createGauge(
    'dosvit.notification.queue.oldest_ready',
    {
      description:
        'Unix timestamp when the oldest queued request became ready.',
      unit: 's',
    },
  )
  const notificationQueueObserved = meter.createGauge(
    'dosvit.notification.queue.observed',
    {
      description: 'Unix timestamp of the latest complete fleet queue scan.',
      unit: 's',
    },
  )

  for (const system of [
    'e-data-spending',
    'open-budget',
    'prozorro',
  ] as const) {
    const attributes = { 'upstream.system': system }
    upstreamMonitorStarted.record(startedAt, attributes)
  }
  for (const monitor of searchMonitors) {
    searchMonitorStarted.record(startedAt, {
      'dosvit.feature.key': monitor.featureKey,
    })
  }
  notificationQueueMonitorStarted.record(startedAt)

  const recordUpstreamOutcome = (input: {
    readonly system: UpstreamSyncSystem
    readonly scope: UpstreamSyncScope
    readonly outcome: 'ok' | 'error'
  }): void => {
    upstreamExecutions.add(1, {
      'upstream.system': input.system,
      'sync.scope': input.scope,
      'operation.outcome': input.outcome,
    })
  }

  const recordUpstreamSync = (input: {
    readonly system: UpstreamSyncSystem
    readonly scope: UpstreamSyncScope
    readonly outcome: 'ok' | 'error'
    readonly completedAt: Date
  }): void => {
    recordUpstreamOutcome(input)
    if (input.scope !== 'fleet') return
    const attributes = { 'upstream.system': input.system }
    if (input.outcome !== 'ok') return
    upstreamLastSuccess.record(
      unixSeconds(input.completedAt, 'upstream sync completedAt'),
      attributes,
    )
  }

  const recordNotificationQueue = (
    output: z.output<typeof notificationQueueOutputSchema>,
  ): void => {
    const observedAtSeconds = unixSeconds(
      new Date(output.observedAt),
      'queue observedAt',
    )
    notificationQueueBacklog.record(output.readyCount)
    notificationQueueObserved.record(observedAtSeconds)
    if (output.oldestReadyAt === null) return
    const oldestReadyAt = unixSeconds(
      new Date(output.oldestReadyAt),
      'queue oldestReadyAt',
    )
    // A future value indicates an instrumentation contract bug. Ignore it so
    // observability can never turn a successful queue scan into a failed job.
    if (oldestReadyAt > observedAtSeconds) return
    notificationQueueOldestReady.record(oldestReadyAt)
  }

  return {
    recordFunctionFailure(functionId) {
      const upstream = upstreamFunctions.find(
        (candidate) => candidate.functionId === functionId,
      )
      if (!upstream) return
      recordUpstreamOutcome({ ...upstream, outcome: 'error' })
    },

    recordFunctionSuccess(functionId, output, completedAt) {
      const search = searchMonitors.find(
        (candidate) => candidate.functionId === functionId,
      )
      if (search) {
        searchLastSuccess.record(
          unixSeconds(completedAt, 'search rebuild completedAt'),
          { 'dosvit.feature.key': search.featureKey },
        )
        return
      }

      const upstream = upstreamFunctions.find(
        (candidate) => candidate.functionId === functionId,
      )
      if (upstream) {
        const parsed = upstreamOutputSchema.safeParse(output)
        if (!parsed.success) return
        recordUpstreamSync({
          ...upstream,
          outcome: parsed.data.targets.some(({ kind }) => kind === 'failed')
            ? 'error'
            : 'ok',
          completedAt,
        })
        return
      }

      if (functionId !== jobsFunctionIds.notificationQueueObservation) return
      const queue = notificationQueueOutputSchema.safeParse(output)
      if (queue.success) recordNotificationQueue(queue.data)
    },
  }
}
