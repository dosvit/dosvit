# Observability runbook

## Scope and current evidence

The repository has one vendor-neutral Node observability boundary in
`@dosvit/observability`. When `DOSVIT_OTEL_ENABLED=true`, each process starts an
OpenTelemetry SDK and exports OTLP/HTTP metrics, structured logs, and traces to
the Collector. When export is disabled or the Collector becomes unavailable,
application work continues and the same bounded operational events remain on
stdout. Invalid telemetry configuration still fails at process startup so a
misspelled production endpoint cannot be silently ignored.

Coverage is intentionally stated at the level actually proved today:

| Runtime boundary | Repository coverage | Current proof |
| --- | --- | --- |
| Bun API | Server spans, W3C parent extraction, request counters/duration, structured logs, active request/municipality correlation, privacy-bounded platform readiness/routing and tenant-database sessions, Meilisearch, Photon, bounded object-storage operations, and privacy-bounded Logto membership operations | Unit/type checks plus `observability:verify:api` live export proof |
| Public Nuxt host | Nitro request span/metrics/log, request-ID response header, request-ID and traceparent forwarding to the API | Nuxt type check, shared instrumentation tests, and `observability:verify:applications` live local request/log/counter/server-span proof |
| Administration Nuxt host | Same server and proxy boundary as the public host | Nuxt type check, shared instrumentation tests, and the same live local proof against an isolated administration host |
| Inngest jobs worker | Inngest extended traces, active job correlation, final success/failure counter/log, platform fleet-list/tenant-database sessions, Meilisearch, E-data, Prozorro, and Open Budget HTTP spans; bounded object-storage and Logto membership outcomes; SMTP send outcomes; provider-specific fleet sync outcome/freshness, notification queue depth/age, and periodic search rebuild freshness | Middleware/unit tests, worker type check, and `observability:verify:applications` live local proof through the production middleware callbacks inside a correlated proof span: a non-final retry emits no terminal outcome while the final attempt exports one correlated failure log/counter |
| Tenant fleet migration CLI | Fleet and per-municipality migration spans/counters/logs with best-effort hooks | Unit/type checks, existing fleet SQL proof, and `observability:verify:applications` live local run/migration-correlated log/counter plus fleet-span export proof through the production observer |
| Local Victoria stack | Collector routing, all three Victoria stores, Grafana data sources/dashboards, and fifteen alert rules loaded by vmalert | Static configuration validation and repeatable three-signal live probe |

The static validator currently requires all six runtime boundaries above, the
four checked-in application proof boundaries, eight vmalert groups containing
fifteen alert rules, the two jobs-owned operational
metric sources, and two Grafana dashboards.

The jobs liveness endpoint remains process-only. Its readiness endpoint fails
closed unless Inngest Connect is currently active **and** a fresh platform
PostgreSQL check succeeds; dependency rejection or loss returns `503` while
liveness remains `200`.

Database runtime observations use fixed code-owned names and only bounded
municipality correlation. They never include SQL, hostnames, physical database
names, credentials, or query values. The bounded tenant-pool runtime now emits
lifecycle, saturation, cache-utilization, lease, connection, idle, and waiting-
request metrics without municipality, database, host, query, or credential
labels; the checked-in saturation rule and this runbook consume that boundary.
ADR 0013 deliberately excludes ordinary SQL text, normalized fingerprints,
statement classes, query values, and automatic production plans. Low-level
query investigation uses explicit operator/database evidence; it is not a
missing application signal. The shared boundary still does not provide
generic Logto management/identity-client spans beyond the operational
membership port, server visibility into browser/CDN Imagor delivery, or
instrumentation for every provider. Logto membership telemetry contains only
one of seven code-owned operation names and never organization, user,
invitation, or email values. Object storage is observed at its bounded public
adapter operations because Bun's S3 internals do not expose a safe query-level
hook; operation telemetry never includes keys. Add remaining signals at their
owning adapter boundary only; do not log raw
SQL, object keys, URLs, headers, request bodies, recipient data, or provider
payloads.

Jobs-owned operational metrics deliberately use only code-owned
`upstream.system`, `sync.scope`, and `dosvit.feature.key` dimensions. Queue
metrics aggregate the complete ready municipality fleet and never label a
municipality, request, recipient, template payload, or database. A request is
counted as ready only when its pending availability has arrived or its
processing lease has expired; future scheduled delivery does not inflate the
backlog. Upstream fleet freshness advances only when every returned target is
non-failed, so a function that completes with one failed municipality cannot
hide partial provider failure.

## Local startup and validation

Set `DOSVIT_OTEL_ENABLED=true` for each application process that should export
and use the local Collector endpoint:

```sh
bun run observability:validate
./infra/validate-compose.sh
bun run observability:up
bun run observability:verify
bun run observability:verify:applications
```

`observability:verify` sends unique OTLP metric, log, and trace probes through
the Collector, queries the three stores, checks Grafana, and requires vmalert
to load all checked-in groups. `observability:verify:applications` starts
isolated public and administration Nuxt development hosts on loopback, sends
unique W3C requests, drives the real jobs final-attempt and tenant-migration
observer adapters in separate service processes, and queries Victoria for
their bounded signals. The jobs adapter runs inside a bounded proof span so the
final failure log, metric, and trace correlation are all asserted; Inngest's
extended trace integration remains separately covered by worker/middleware
tests. The command intentionally performs neither a real job side effect nor
migration SQL; those behaviors retain their separate integration proofs. With
the API running under the same environment, also run:

```sh
bun run observability:verify:api
```

Local endpoints are:

- Grafana: `http://127.0.0.1:3002`;
- vmalert rule state: `http://127.0.0.1:8880/api/v1/rules`;
- VictoriaMetrics: `http://127.0.0.1:8428`;
- VictoriaLogs: `http://127.0.0.1:9428`;
- VictoriaTraces: `http://127.0.0.1:10428/select/jaeger`.

The local profile retains data for 30 days by default. That value is a
development convenience, not an accepted production retention policy.

## Signal and correlation conventions

Resource fields are limited to `service.name`, `service.version`, and
`deployment.environment.name`. Stable operation dimensions are:

- `operation.kind`: `api`, `database`, `external`, `job`, `migration`, or
  `nuxt`;
- `operation.name`: a bounded code-owned identifier such as
  `meilisearch.request`, `database.platform.resolve-host`,
  `database.tenant.session`, `job.documents-search-rebuild-v1`, or
  `tenant.migration.apply`;
- `operation.outcome`: `ok` or `error`;
- bounded HTTP method, canonical route, and status code.

Correlation is placed in logs and spans with these exact fields:

- `request.id`;
- `job.id`;
- `dosvit.municipality.id` and `dosvit.municipality.key`;
- `dosvit.feature.key` when the event contract supplies it;
- `dosvit.migration.run.id` and `dosvit.migration.id`;
- OpenTelemetry `trace_id` and `span_id`.

Request, job, municipality UUID, migration-run, and migration identifiers are
not labels on the shared operation metrics. Correlation values pass strict
identifier allowlists before export. Exception messages, query strings,
authorization/cookie headers, raw URLs, SQL statements, and citizen content
are never telemetry attributes. Error metrics/logs contain only a bounded
error class name.

## Dashboards and first queries

Grafana provisions `DOSVIT API overview` and `DOSVIT runtime operations`.
Start an investigation with the alert's `operation_name`, `service_name`, or
bounded `http_route`; then move to logs using a request/job/migration-run ID
and finally open the correlated trace. Municipality identifiers are useful for
diagnosis but must not be copied into alert labels or long-lived dashboard
variables.

Useful VictoriaMetrics expressions include:

```promql
sum by (operation_kind, operation_outcome) (
  rate(dosvit_operation_executions_total[10m])
)

sum by (operation_name) (
  increase(dosvit_operation_executions_total{
    operation_kind="job", operation_outcome="error"
  }[1h])
)

time() - (
  max by (upstream_system) (
    last_over_time(dosvit_jobs_upstream_sync_last_success_seconds[7d])
  )
  or on(upstream_system)
  max by (upstream_system) (dosvit_jobs_upstream_sync_monitor_started_seconds)
)

max(dosvit_notification_queue_ready_backlog)

time() - (
  max(last_over_time(dosvit_notification_queue_observed_seconds[7d]))
  or on()
  max(dosvit_notification_queue_monitor_started_seconds)
)

time() - (
  max by (dosvit_feature_key) (
    last_over_time(dosvit_jobs_search_index_last_rebuild_success_seconds[7d])
  )
  or on(dosvit_feature_key)
  max by (dosvit_feature_key) (dosvit_jobs_search_index_monitor_started_seconds)
)
```

## Alert response

The checked-in vmalert process evaluates and persists alert state in the local
VictoriaMetrics instance. Its notifier is explicitly a black hole: there is no
notifier URL, Alertmanager, contact point, page route, or ticket integration.
An alert visible in vmalert or Grafana does not notify anyone. Production
deployment must replace that local setting and test real routing.

### API server errors

1. Group failures by bounded `http_route` and status.
2. Find a representative `request.id` in VictoriaLogs and open its trace.
3. Check tenant database readiness and downstream adapter spans.
4. Roll back the application release when failures began with a deployment;
   do not change tenant routing based on telemetry alone.

### API latency

1. Identify the affected bounded route and compare request volume.
2. Inspect slow traces for database or external-client children.
3. Check Victoria backend health before assuming missing children are fast.
4. Apply a capacity or query fix only after the owning bottleneck is proven.

### Nuxt server errors

1. Split by `service_name` to distinguish public and administration hosts.
2. Use the response `x-request-id` to join host and API logs.
3. Confirm whether the host generated the 5xx or the proxied API returned it.

### Job final failures

1. Read `operation_name` to identify the Inngest function.
2. Use `job.id` to inspect the run and its final attempt in Inngest and logs.
3. Check municipality/feature correlation and external adapter outcomes.
4. Replay only after confirming the function's idempotency boundary.

### Upstream adapter errors

1. Identify the allowlisted adapter from `operation_name`.
2. Compare error rate, latency, and HTTP status without inspecting raw URLs.
3. Confirm provider availability and configured timeout/rate limits.
4. Preserve the feature's documented degraded behavior; do not bypass response
   validation or TLS checks.

### Official data sync failures and staleness

1. Read `upstream_system` and `sync_scope`. The dedicated outcome counter
   treats a returned failed municipality target as an error even when the
   Inngest function itself completed; thrown final failures also increment it.
2. Open the matching Inngest run and compare the bounded target summary with
   external adapter outcomes. Use tenant import-run records to identify the
   municipality; municipality IDs are intentionally absent from alert labels.
3. For staleness, inspect the scheduled run's bounded target summary. An empty
   configured fleet is still a successful reconciliation and advances the
   timestamp. The allowances are 3 hours for 15-minute Prozorro sync, 10 hours
   for six-hour E-data Spending sync, and 30 hours for daily Open Budget sync.
   Rules retain the latest success over seven days so a worker restart does not
   erase stale evidence; worker start time is only a first-deployment fallback
   when no success exists.
4. Retry only the existing idempotent synchronization boundary. Do not mark an
   import successful, alter its ledger, or bypass provider validation to clear
   telemetry.

### Notification queue backlog and age

1. Confirm that the five-minute `notification-queue-observation-v1` job is
   succeeding. Its scan leases one municipality database at a time and reports
   only fleet aggregates. The observation-stale alert fires after the scan has
   not completed for 30 minutes (plus a 10-minute hold); treat backlog and age
   values as stale until a complete scan succeeds.
2. Compare `dosvit_notification_queue_ready_backlog` with
   `time() - dosvit_notification_queue_oldest_ready_seconds`. Future scheduled
   requests are excluded; the oldest timestamp is either due availability or
   an expired processing lease.
3. Use the notification administration surface to split pending and expired-
   lease records by bounded state/feature. Do not place recipient addresses or
   payloads in incident notes or telemetry queries.
4. Check SMTP outcomes, Inngest connectivity, suppressions, and tenant database
   health before retrying. Reuse the request's existing idempotency boundary;
   an SMTP-accepted message with an uncommitted receipt remains ambiguous.

### Search index freshness

1. Read `dosvit_feature_key` to identify the stale periodic index rebuild. The
   monitor covers the thirteen code-owned Meilisearch feature indexes and uses
   a 36-hour allowance for their staggered daily schedules.
   The rule also retains success for seven days across worker restarts and uses
   monitor start only when that feature has no prior success sample.
2. Open the matching `*-search-periodic-rebuild-v1` Inngest run and inspect its
   bounded Meilisearch and tenant-database child operations.
3. Confirm whether the feature is intentionally empty or disabled. A successful
   atomic rebuild of an empty compiled feature still advances freshness; a
   missing success therefore indicates the rebuild boundary did not complete.
4. Request the existing idempotent rebuild and verify the live-index swap. Do
   not edit Meilisearch task state or write directly to the live index.

### Ambiguous Logto membership mutations

1. Use the administration response/request trace to identify the client-held
   membership operation UUID; never use a new UUID to "try again" first.
2. Inspect `logto_membership_operations` by operation UUID and municipality.
   `pending` means the request may have been dispatched; it is not evidence of
   failure. Audit details contain only the operation UUID, outcome, and bounded
   failure code.
3. Retry the same operation UUID only to run the API reconciliation path.
   Role replacement, removal, revocation, and invitation creation can become
   `applied` only when current Logto state proves the requested outcome.
4. Never automatically retry an ambiguous `resend-invitation`. Logto provides
   no idempotency key or delivery result for that endpoint. Check provider and
   Logto delivery evidence under the approved production policy; until that
   policy defines authorized resolution, leave the row ambiguous.
5. Do not update journal rows or append a synthetic success audit by hand.
   Any future resolution command must record operator identity, evidence class,
   and an immutable resolution event in one reviewed transaction.

### Tenant migration failures

1. Stop starting additional migration runners; the fleet lock permits only one.
2. Locate `dosvit.migration.run.id`, municipality, and migration ID in logs.
3. Inspect the platform migration ledger and tenant migration history with the
   existing operator report before retrying.
4. Never edit an applied immutable migration. Repair with a reviewed forward
   migration or restore according to the recovery runbook.

### Tenant database pool saturation

1. Identify the affected `service.name` from the alert. Pool metrics never
   contain municipality, database, hostname, query, or credential labels.
2. Correlate the alert window with `database.tenant.session` errors and bounded
   HTTP/job operation outcomes. Do not raise cache or PostgreSQL connection
   limits before identifying long-held or unexpectedly concurrent work.
3. Check the cached, busy, lease, connection, idle-connection, and waiting
   request histograms for the same service. Repeated `open-failed` events point
   to routing/credential/network health rather than cache pressure.
4. If saturation persists, shed or serialize non-interactive jobs first. Any
   capacity change requires a load test that accounts for the number of service
   replicas, the per-tenant pool maximum, PgBouncer/cluster limits, and all
   concurrently active municipalities.
5. After mitigation, prove that requests recover and that no municipality was
   routed to another database. Record the evidence and the capacity assumption
   used for the change.

## Telemetry outage behavior

Collector/backend loss must not change API responses, job results, upstream
calls, or migration SQL outcomes. OTLP export is asynchronous; shared shutdown
suppresses exporter shutdown errors, and best-effort migration callbacks
cannot fail a migration. Continue using structured stdout during an outage.
After recovery, prove fresh telemetry with `observability:verify`; historical
signals dropped while buffers were unavailable are not reconstructed.

## Production acceptance still required

The Compose profile is a single-node local topology. It is not a production
HA, durability, access-control, or notification-routing design. Before any
municipality relies on these signals, Kubernetes/platform work must provide
and rehearse:

- authenticated ingestion/query access, TLS, and network policy;
- resource requests/limits, persistent volumes, backups, restore, retention,
  and capacity/load evidence for each Victoria component;
- redundant Collector and backend topology with documented failure behavior;
- vmalert replica/deduplication strategy and durable rule state;
- Alertmanager or equivalent contact routes, ownership, schedules, inhibition,
  escalation, and synthetic delivery tests;
- dashboards and thresholds reviewed against measured production baselines;
- equivalent live Nuxt, job failure/retry, migration, and upstream correlation
  probes executed against the production topology with retained evidence;
- production pool-capacity evidence plus remaining identity, edge-image, and
  provider instrumentation;
- production Victoria Kubernetes manifests/overlays, upgrade procedure, and
  rollback evidence. The checked-in stateless DOSVIT application baseline only
  exports OTLP to an externally operated endpoint.

Until those gates pass, repository alerts are locally evaluable engineering
defaults, not a claim that production paging or observability is complete.
