type JsonRecord = Record<string, unknown>

const record = (value: unknown, label: string): JsonRecord => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`)
  }
  return value as JsonRecord
}

const array = (value: unknown, label: string): unknown[] => {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array.`)
  return value
}

const text = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${label} must be a non-empty string.`)
  }
  return value
}

const read = (relativePath: string): Promise<string> =>
  Bun.file(new URL(relativePath, import.meta.url)).text()

const rulesSource = await read('./vmalert/dosvit-alerts.yaml')
const rulesDocument = record(Bun.YAML.parse(rulesSource), 'vmalert rules')
const groups = array(rulesDocument.groups, 'vmalert groups').map(
  (group, index) => record(group, `vmalert group ${index}`),
)
const expectedGroups = new Set([
  'dosvit-api',
  'dosvit-web-hosts',
  'dosvit-jobs',
  'dosvit-upstreams',
  'dosvit-notifications',
  'dosvit-search',
  'dosvit-migrations',
  'dosvit-database-pools',
])
const alertNames = new Set<string>()
for (const group of groups) {
  expectedGroups.delete(text(group.name, 'vmalert group name'))
  for (const [index, rawRule] of array(
    group.rules,
    'vmalert rules',
  ).entries()) {
    const rule = record(rawRule, `vmalert rule ${index}`)
    alertNames.add(text(rule.alert, 'alert name'))
    text(rule.expr, 'alert expression')
    text(rule.for, 'alert hold duration')
    const annotations = record(rule.annotations, 'alert annotations')
    text(annotations.summary, 'alert summary')
    text(annotations.description, 'alert description')
    text(annotations.runbook, 'alert runbook')
  }
}
if (expectedGroups.size > 0) {
  throw new Error(
    `Missing vmalert groups: ${[...expectedGroups].sort().join(', ')}`,
  )
}
const requiredAlerts = new Set([
  'DosvitUpstreamSynchronizationFailure',
  'DosvitProzorroSynchronizationStale',
  'DosvitEDataSpendingSynchronizationStale',
  'DosvitOpenBudgetSynchronizationStale',
  'DosvitNotificationQueueObservationStale',
  'DosvitNotificationQueueBacklogHigh',
  'DosvitNotificationQueueOldestReadyTooOld',
  'DosvitSearchIndexRebuildStale',
])
for (const alertName of alertNames) requiredAlerts.delete(alertName)
if (requiredAlerts.size > 0) {
  throw new Error(
    `Missing operational alert rules: ${[...requiredAlerts].sort().join(', ')}`,
  )
}
for (const forbiddenLabel of [
  'request_id',
  'job_id',
  'municipality_id',
  'migration_run_id',
  'http_url',
  'recipient_email',
  'record_id',
]) {
  if (rulesSource.includes(forbiddenLabel)) {
    throw new Error(
      `Alert rules use forbidden high-cardinality label ${forbiddenLabel}.`,
    )
  }
}

const compose = record(
  Bun.YAML.parse(await read('./compose.yaml')),
  'Compose document',
)
const services = record(compose.services, 'Compose services')
const vmalert = record(services.vmalert, 'Compose vmalert service')
const vmalertCommand = array(vmalert.command, 'vmalert command').map(String)
for (const prefix of [
  '-datasource.url=',
  '-remoteRead.url=',
  '-remoteWrite.url=',
  '-rule=',
]) {
  if (!vmalertCommand.some((argument) => argument.startsWith(prefix))) {
    throw new Error(`vmalert command is missing ${prefix}`)
  }
}
if (vmalertCommand.some((argument) => argument.startsWith('-notifier.url='))) {
  throw new Error(
    'Local vmalert must not imply a configured notification route.',
  )
}
if (!vmalertCommand.includes('-notifier.blackhole')) {
  throw new Error('Local vmalert must explicitly discard alert notifications.')
}

const collector = record(
  Bun.YAML.parse(await read('./otel-collector.yaml')),
  'Collector configuration',
)
const pipelines = record(
  record(collector.service, 'Collector service').pipelines,
  'Collector pipelines',
)
for (const signal of ['metrics', 'logs', 'traces']) {
  record(pipelines[signal], `Collector ${signal} pipeline`)
}

for (const dashboardPath of [
  './grafana/dashboards/api-overview.json',
  './grafana/dashboards/runtime-operations.json',
]) {
  const dashboard = record(JSON.parse(await read(dashboardPath)), dashboardPath)
  text(dashboard.uid, `${dashboardPath} uid`)
  if (array(dashboard.panels, `${dashboardPath} panels`).length < 2) {
    throw new Error(`${dashboardPath} must contain operational panels.`)
  }
}

const runtimeDashboardSource = await read(
  './grafana/dashboards/runtime-operations.json',
)
for (const operationalPanelMetric of [
  'dosvit_jobs_upstream_sync_',
  'dosvit_notification_queue_ready_backlog',
  'dosvit_notification_queue_oldest_ready_seconds',
  'dosvit_notification_queue_observed_seconds',
  'dosvit_notification_queue_monitor_started_seconds',
  'dosvit_jobs_search_index_',
]) {
  if (!runtimeDashboardSource.includes(operationalPanelMetric)) {
    throw new Error(
      `Runtime operations dashboard does not consume ${operationalPanelMetric}.`,
    )
  }
}

const coverageFiles = [
  '../apps/api/src/telemetry.ts',
  '../apps/public-web/server/plugins/observability.ts',
  '../apps/admin-web/server/plugins/observability.ts',
  '../apps/jobs/src/observability-middleware.ts',
  '../packages/database/src/migration-observability.ts',
  '../packages/observability/src/runtime.ts',
]
for (const coverageFile of coverageFiles) {
  if (!(await Bun.file(new URL(coverageFile, import.meta.url)).exists())) {
    throw new Error(`Missing runtime observability coverage: ${coverageFile}`)
  }
}

const applicationProofFiles = [
  './verify-application-observability.ts',
  '../apps/jobs/src/emit-observability-proof.ts',
  '../packages/database/src/emit-migration-observability-proof.ts',
]
for (const proofFile of applicationProofFiles) {
  if (!(await Bun.file(new URL(proofFile, import.meta.url)).exists())) {
    throw new Error(
      `Missing live application observability proof: ${proofFile}`,
    )
  }
}
const ciSource = await read('../.github/workflows/ci.yml')
if (!ciSource.includes('bun run observability:verify:applications')) {
  throw new Error(
    'CI does not execute the live application observability proof.',
  )
}

const operationalMetricSources = [
  '../apps/jobs/src/operational-metrics.ts',
  '../apps/jobs/src/notification-queue-operations.ts',
]
let operationalMetricSourceText = ''
for (const metricSource of operationalMetricSources) {
  const metricFile = Bun.file(new URL(metricSource, import.meta.url))
  if (!(await metricFile.exists())) {
    throw new Error(`Missing operational metric source: ${metricSource}`)
  }
  operationalMetricSourceText += await metricFile.text()
}
for (const instrumentName of [
  'dosvit.jobs.upstream_sync.executions',
  'dosvit.notification.queue.ready_backlog',
  'dosvit.notification.queue.monitor_started',
  'dosvit.notification.queue.observed',
  'dosvit.notification.queue.oldest_ready',
  'dosvit.jobs.search_index.last_rebuild_success',
]) {
  if (!operationalMetricSourceText.includes(instrumentName)) {
    throw new Error(`Operational metric sources do not emit ${instrumentName}.`)
  }
}

for (const metricName of [
  'dosvit_jobs_upstream_sync_executions_total',
  'dosvit_jobs_upstream_sync_last_success_seconds',
  'dosvit_jobs_upstream_sync_monitor_started_seconds',
  'dosvit_notification_queue_ready_backlog',
  'dosvit_notification_queue_monitor_started_seconds',
  'dosvit_notification_queue_observed_seconds',
  'dosvit_notification_queue_oldest_ready_seconds',
  'dosvit_jobs_search_index_last_rebuild_success_seconds',
  'dosvit_jobs_search_index_monitor_started_seconds',
]) {
  if (!rulesSource.includes(metricName)) {
    throw new Error(`Alert rules do not consume ${metricName}.`)
  }
}

console.info(
  JSON.stringify({
    event: 'observability.configuration.validated',
    alertGroups: groups.length,
    alerts: alertNames.size,
    applicationProofBoundaries: 4,
    dashboards: 2,
    runtimeBoundaries: coverageFiles.length,
    operationalMetricSources: operationalMetricSources.length,
  }),
)
