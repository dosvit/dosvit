# DOSVIT jobs

The single statically registered Inngest worker for cross-cutting durable work.
It uses an outbound Connect connection, exposes liveness/readiness endpoints,
and keeps every event scoped by the stable municipality UUID.

The search functions reconcile Static Pages and News projections. Per-record
work re-reads PostgreSQL, rechecks feature enablement before writing, and
deletes stale documents. Feature-specific fleet rebuilds read municipalities
sequentially and publish one atomic Meilisearch replacement. Incremental writes
establish the live index and settings before their first document write.

Every direct mutation of one feature index uses that feature's
environment-scoped Inngest concurrency key with a limit of one. This serializes
incremental updates, enablement-driven rebuilds, manual rebuilds, and the
deterministic daily reconciliation so an index swap cannot lose or resurrect a
concurrent change. Event and function idempotency identities include the
municipality UUID.

An operator can request a replayable fleet rebuild through
`bun run jobs:search:rebuild -- --municipality-id <uuid>`. Optional
`--generation` and `--idempotency-key` values make a rehearsal deterministic.
The corresponding News command is
`bun run jobs:search:rebuild:news -- --municipality-id <uuid>`.

Prozorro Tenders uses the anonymous official API 2.5 feed. One serialized fleet
function runs every 15 minutes, scans the national feed once for the union of
active Community Structure and Enterprise Registry EDRPOUs, fetches each
matching detail once, and routes the result into the enabled municipality
databases. A successful incremental run uses the previous successful import
time with a ten-minute overlap; a municipality without a prior run starts with
a 48-hour lookback. Existing migrated rows are not retired merely because an
incremental window did not contain them.

An operator can request one replayable municipality sync, optionally overriding
the lookback window:

```sh
bun run jobs:prozorro:sync -- \
  --municipality-id 00000000-0000-4000-8000-000000000001 \
  --lookback-hours 72 \
  --idempotency-key rehearsal-2026-08-01
```

The command and worker recheck feature enablement. The worker also bounds page
count, page size, detail concurrency, attempts, request time, and response size;
the defaults and override names are documented in the root `.env.example`.
`DOSVIT_PROZORRO_API_BASE_URL` must be credential-free HTTPS. No legacy
marketplace or OpenProcurement credential is used.

E-data Spending and Open Budget also use isolated official-source adapters.
E-data runs every six hours for every enabled municipality, projects active
Community Structure and Enterprise Registry EDRPOUs inside the selected tenant
database, and imports transactions and contracts separately. Transaction
requests use a bounded rolling 31-day window; provider absence is never treated
as a deletion. Each admin action queues only the municipality UUID, source kind,
and an opaque idempotency key.

Open Budget runs once daily for enabled municipalities configured in official
mode with a ten-digit budget code. The code is loaded from the municipality
database by the worker and never crosses the Inngest event boundary. The HTTPS
adapter validates the current official periods, income, and expenditure
responses before atomically replacing the retained projection. Both modules
recheck feature enablement immediately before tenant writes; their admin pages
also expose typed manual queue actions.

The worker also registers one shared notification-delivery function. Features
own statically compiled typed templates and create immutable requests in the
municipality database. Events carry only municipality/request UUIDs and an
idempotency key. The worker rechecks feature enablement, leases one request,
records append-only attempts, and uses bounded retries with a stable
`Message-ID`. Recipient addresses and rendered bodies are never event or log
fields.

A serialized five-minute repair function bridges Petitions' durable outbox to
that shared queue. It runs only for municipalities where Petitions is enabled
and resolves only explicit recipients with a municipality-local member profile
and actor email. Null/unresolved intents are retained; no staff recipient is
guessed. Request and idempotency identity derive from the outbox UUID. Requests
are committed before opaque delivery events are published, so a failed publish
is repaired by the Inngest retry or the next scan without creating another
request.

A second serialized five-minute function completes Jobs' retained application
and stale-vacancy workflows. It schedules due reminders from published
vacancies without reading application snapshots or resume metadata, then
materializes the transactional Jobs outbox into the shared queue. Recipient
selection is deterministic and narrow: the first valid email on the vacancy's
explicit contact organization, falling back to its owner organization. No
municipality-wide manager/admin audience is inferred from the local actor
projection. Both messages contain only the public vacancy title and its public
detail path; candidate data remains behind the separately hosted admin app.
Delivery events contain only municipality, request, and
idempotency identifiers. A later scan maps shared delivered or terminal failed,
cancelled, or suppressed outcomes back to the durable reminder row.

Survey and Public Discussions lifecycle reconciliation resolves recipients from
the current Logto organization directory, never from a stale role copy in the
tenant database. Non-suspended `member`, `manager`, and `admin` identities form
the opened/all-active audience; `manager` and `admin` identities form the
moderator audience. The worker refreshes each selected identity's tenant actor
projection, then writes actor-addressed feature intents with deterministic
source keys. Survey finish and Public Discussion close combine moderators with
observed participants and deduplicate actor IDs. If Logto Management API access
is missing or fails, the lifecycle scan fails and its CAS work remains pending.
Recipient addresses and roles still never enter Inngest events or logs.
The server-only worker therefore needs `DOSVIT_LOGTO_ENDPOINT`,
`DOSVIT_LOGTO_API_RESOURCE`, `DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID`, and
`DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET` in deployments that enable either
feature.

Local/test runs default to the bounded capture transport. Any other deployment
fails startup unless `DOSVIT_NOTIFICATION_TRANSPORT=smtp` and the SMTP sender
configuration is present. A local operator can request an existing delivery
without putting recipient data on the command line:

```sh
bun run jobs:notification:deliver -- \
  --municipality-id 00000000-0000-4000-8000-000000000001 \
  --request-id 00000000-0000-4000-8000-000000000002
```
