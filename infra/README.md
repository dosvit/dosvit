# Local infrastructure

`infra/compose.yaml` keeps PostgreSQL as the default service and puts every
other service behind an explicit profile. All published ports bind to
`127.0.0.1`; nothing is exposed on the LAN.

The checked-in credentials are intentionally recognizable local-development
defaults. Never reuse them in a shared or production environment.

Validate every Compose profile plus the Dockerfile, Kubernetes base, and
deterministic fictional fleet overlay without starting services or building
images:

```sh
bun run deployment:validate
```

Validate an operator-owned release overlay after composing the base, generated
fleet, and environment patches:

```sh
bun run deployment:validate:release -- /absolute/or/repository-relative/overlay
```

This second command renders the supplied directory with `kubectl kustomize`
and fails if the final manifests retain placeholder values, use mutable or
non-digest DOSVIT application images, omit required application ConfigMap
values, leave an application secret environment variable without a named
Secret key, or lack explicit ingress hosts/TLS Secret references. External
Secrets remain provider-owned; the repository can validate their references,
but not whether a cluster-side controller has materialized them. Run the
focused validator suite with `bun run deployment:test`.

Validate only the repository-owned container policy without building images,
contacting a registry, or requiring registry credentials:

```sh
bun run deployment:validate:supply-chain
```

The policy test covers all four production targets, digest-pinned bases and
tools, source-SHA tags and OCI metadata, non-publishing Buildx inputs,
validated source-epoch embedding/artifact normalization, CycloneDX SBOM
generation, the all-fix-state High/Critical Grype gate without suppressions,
and redacted Gitleaks scanning from the exact reviewed base commit with no path
exclusions. CI runs this validator through `deployment:validate` before its real
four-image build-and-scan matrix.

Production fleet generation and its DNS/TLS/Logto gates are documented in
[`docs/operators/production-deployment-runbook.md`](../docs/operators/production-deployment-runbook.md).

## Authenticated Compose release

The checked-in base stack is intentionally the **unauthenticated developer
mode**: `bun run stack:up` builds authentication out of both Nuxt applications
and publishes its ports only on `127.0.0.1`. It must not be combined directly
with public routing.

There are two authenticated shapes, and they are alternatives:

```sh
bun run compose:validate
bun run stack:up:routed                  # preview: self-bootstrapped identity, Traefik
bun run stack:up:authenticated           # production-like: external identity, loopback ports
bun run stack:up:authenticated:routed    # production-like, Traefik
```

### Routed preview

`stack:up:routed` layers `infra/compose.identity.local.yaml`,
`infra/compose.preview.yaml` and `infra/compose.traefik.yaml` on the base
stack. It keeps the local database runtime and the fictional fleet, and adds
Logto on `id.${DEPLOYMENT_HOST}`, both Nuxt hosts built with authentication,
Admin Web behind oauth2-proxy on `admin.${DEPLOYMENT_HOST}`, and the local
identity graph provisioning against all of it. It starts from an empty volume
and needs nothing typed into a Console: the command first runs
`bun run stack:env`, which derives every origin and callback URL from
`DEPLOYMENT_HOST` and generates the Logto client identifiers, secrets and
fictional account passwords into ignored `infra/.env`; then
`identity-logto-clients-local` writes those clients and the system
organization into Logto's database before Logto starts, which is what lets the
API be told the system organization and admin application up front. Rerunning
converges (`"outcome":"unchanged"`); rotating a value with
`bun run stack:env -- --rotate` rewrites the affected client.

Sign in to `admin.${DEPLOYMENT_HOST}` as `dosvit_test_hromada_admin` with the
`DOSVIT_TEST_HROMADA_ADMIN_PASSWORD` from `infra/.env`. The preview is
internet-facing, so those passwords are generated, never the repository
defaults, and `DEPLOYMENT_SCHEME` must stay `https`: Public Web refuses a
plain-HTTP origin in production mode. Stop it with `bun run stack:down:routed`
and follow it with `bun run stack:logs:routed`.

### Production-like authenticated release

`stack:up:authenticated` and `stack:up:authenticated:routed` add
`infra/compose.authenticated.yaml` instead. That overlay expects operator-managed environment values. Keep
all credentials in ignored `infra/.env`, the deployment platform's secret
store, or file mounts; do not add them to Compose. Required groups are:

- platform and tenant fleet: `DOSVIT_PLATFORM_DATABASE_URL` and the host path
  `DOSVIT_TENANT_DATABASE_CREDENTIALS_FILE`;
- Logto database: `DOSVIT_POSTGRES_ADMIN_PASSWORD`, optional non-secret
  `DOSVIT_POSTGRES_ADMIN_DATABASE`/`DOSVIT_POSTGRES_ADMIN_USER`,
  `DOSVIT_LOGTO_DATABASE_PASSWORD`, and optional non-secret
  `DOSVIT_LOGTO_DATABASE`/`DOSVIT_LOGTO_DATABASE_USER`;
- Logto reconciliation: `DOSVIT_LOGTO_API_RESOURCE`, optional
  `DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE`,
  `DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID`,
  `DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET`,
  `DOSVIT_LOGTO_PUBLIC_APPLICATION_ID`,
  `DOSVIT_LOGTO_ADMIN_APPLICATION_ID`,
  `DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS`,
  `DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS`,
  `DOSVIT_LOGTO_ADMIN_REDIRECT_URIS`,
  `DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS`,
  `DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID`,
  `DOSVIT_IDENTITY_MUNICIPALITY_IDS`, and the audited
  `DOSVIT_PROVISION_OPERATOR_ID`, `DOSVIT_PROVISION_OPERATOR_SUBJECT`,
  `DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID`, and optional display name;
- Public Nuxt: `DOSVIT_PUBLIC_PUBLIC_ORIGIN`,
  `DOSVIT_PUBLIC_LOGTO_APP_SECRET`, and
  `DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY`; and
- oauth2-proxy: `DOSVIT_LOGTO_ADMIN_APPLICATION_SECRET`,
  `DOSVIT_OAUTH2_PROXY_COOKIE_SECRET`, `DOSVIT_ADMIN_PUBLIC_ORIGIN`, and
  `DOSVIT_ADMIN_WHITELIST_DOMAINS`.

The application IDs/secrets, Management client, and system organization ID are
externally managed first-bootstrap inputs. Detailed creation, reconciliation,
rotation, backup, and rollback procedures are in
[`docs/operators/logto-operations.md`](../docs/operators/logto-operations.md).

`DOSVIT_LOGTO_ENDPOINT` is the public identity origin and defaults to
`https://id.dosvit.preview.dev.terion.pro`. Set it explicitly for a local
identity domain. `DOSVIT_IDENTITY_HOST` controls the corresponding Traefik host
rule independently, which lets a local TLS origin be used without changing the
preview default.

Compose enforces this release order with successful-completion and health
dependencies:

1. bootstrap the dedicated Logto PostgreSQL role/database;
2. apply platform migrations;
3. run the pinned Logto database seed/migration and revoke its temporary
   `CREATEROLE` privilege;
4. wait for Logto OIDC discovery readiness;
5. run identity reconciliation dry-run, apply, and a second apply that must
   report `unchanged`;
6. run the production tenant fleet migration;
7. start the API and both Nuxt workloads, then oauth2-proxy.

The routed admin hostname terminates only at oauth2-proxy. `admin-web` has no
published host port, no Traefik labels, and no membership in the public Traefik
network. oauth2-proxy strips browser-supplied `Authorization` and managed
`X-Forwarded-*` identity headers before setting its verified ID-token bearer
header and presentation-only user headers. Admin Nuxt forwards only that bearer
assertion to `dosvit-api`, which independently verifies it.

Human system-organization membership remains manual. Use
[`docs/operators/system-operator-roster.md`](../docs/operators/system-operator-roster.md)
for assignment and emergency revocation, and
[`docs/operators/authentication-troubleshooting.md`](../docs/operators/authentication-troubleshooting.md)
for 401/403, cross-municipality, stale-session, logout, and safe-log diagnosis.
Profile headers supplied by oauth2-proxy are presentation-only; the API
authorizes only independently verified signed claims.

Stop with the same topology used to start it:

```sh
bun run stack:down:routed
bun run stack:down:authenticated
bun run stack:down:authenticated:routed
```

## Optional profiles

| Profile | Services | Host endpoints |
| --- | --- | --- |
| `database-relocation` | Isolated second PostgreSQL 17 cluster used only by the guarded municipality move proof | PostgreSQL `127.0.0.1:54330` (override with `DOSVIT_RELOCATION_POSTGRES_PORT`) |
| `identity` | Logto (plus PostgreSQL) | Core `http://127.0.0.1:3301`, console `http://127.0.0.1:3302` |
| `storage` | Versity | S3 API `http://127.0.0.1:7070` |
| `images` | Versity and Imagor | S3 API `http://127.0.0.1:7070`, image API `http://127.0.0.1:8000` |
| `jobs` | Inngest dev server | UI/API `http://127.0.0.1:8288`, Connect `127.0.0.1:8289` |
| `mail` | Mailpit | SMTP `127.0.0.1:1026`, UI/API `http://127.0.0.1:8025` |
| `search` | Meilisearch | API `http://127.0.0.1:7700` |
| `geocoding` | Photon plus a one-shot Ukraine-index bootstrap | API `http://127.0.0.1:2322`, metrics `http://127.0.0.1:2322/metrics` |
| `observability` | OpenTelemetry Collector, VictoriaMetrics, VictoriaLogs, VictoriaTraces, vmalert, and Grafana | OTLP HTTP `http://127.0.0.1:4318`, metrics `http://127.0.0.1:8428`, logs `http://127.0.0.1:9428`, traces `http://127.0.0.1:10428`, alerts `http://127.0.0.1:8880`, Grafana `http://127.0.0.1:3002` |

Start one capability at a time:

```sh
bun run identity:bootstrap
docker compose -f infra/compose.yaml --profile storage up -d --wait versity
docker compose -f infra/compose.yaml --profile images up -d --wait imagor
docker compose -f infra/compose.yaml --profile jobs up -d --wait inngest
bun run notifications:up
docker compose -f infra/compose.yaml --profile search up -d --wait meilisearch
bun run geocoding:up
bun run observability:up
```

Run `bun run db:test:relocation` to start the isolated second PostgreSQL
service and execute the full ephemeral lifecycle: provision a fictional
municipality, revoke its source runtime access as a write freeze, dump/restore
under unchanged database/owner/runtime-role names, compare exact logical and
migration fingerprints, prove cross-cluster credential denial, atomically
switch the platform route, exercise the real bounded router, replay as a no-op,
and perform a guarded reverse switch. The source database remains intact until
rollback succeeds; both ephemeral copies and platform records are removed by
the test cleanup.

Selecting `imagor` also starts its healthy Versity dependency. Inngest runs
with HTTP discovery disabled because the DOSVIT worker registers its static
function list over an outbound Connect session.

### Identity bootstrap and convergence

The root [`README.md`](../README.md#local-identity-provisioning) is the
authoritative quick start. A new Logto OSS volume has one unavoidable trust
bootstrap: run `bun run identity:bootstrap`, open `http://localhost:3302`,
create the first administrator, and create one machine-to-machine application
with the built-in `Logto Management API access` role. Put only its canonical
credential pair in ignored `infra/.env`:

```dotenv
DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID=...
DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET=...
```

Then run `bun run identity:provision`. The dedicated
`compose.identity.local.yaml` overlay supplies safe local defaults for every
other value and converges PostgreSQL, the migrated/seeded platform and tenant
fleet, the Logto database lifecycle, healthy OIDC discovery, identity apply,
verification, and a second apply that must report `outcome: "unchanged"`.
Missing Management credentials fail in a redacted preflight before Compose
starts reconciliation.

The local apply owns the DOSVIT API resource/scopes, organization template
scopes and roles, the DOSVIT system organization, fictional organizations and
platform bindings, fictional users/memberships, security policy, and Account
Center origins. Initial fictional passwords have deterministic local-only
defaults and are sent only when a user is created; optional overrides remain
available under `DOSVIT_TEST_HROMADA_ADMIN_PASSWORD` and
`DOSVIT_TEST_HROMADA_CITIZEN_PASSWORD`. A no-op rerun neither rotates passwords
nor advances municipality `updated_at` values.

The verifier and provisioner use supported Logto APIs only. They do not read or
write Logto internal tables, print credentials or subjects, or automate Public
Web/Admin Web application secrets. Follow or diagnose the complete graph with
`bun run identity:provision:logs`; rerun `bun run identity:provision` to repair
controlled drift.

The core and admin ports inside the Logto container intentionally match their
published `3301` and `3302` ports. Logto validates Management API tokens by
calling its configured public issuer, so advertising a host-only port while
listening on a different container port breaks the Admin Console.

Stop the optional services without deleting their data:

```sh
docker compose -f infra/compose.yaml stop imagor versity inngest mailpit meilisearch photon
```

`docker compose -f infra/compose.yaml down` also preserves named volumes.
Adding `--volumes` deletes PostgreSQL, object-storage, search, and Photon data.

## Local recovery proofs

Destructive local recovery proofs are disabled until the installation has one
private UUIDv4 in `DOSVIT_LOCAL_INSTALLATION_ID`. Generate it once, keep it in
the ignored `.env`, and rerun `bun run db:bootstrap` and
`bun run storage:bootstrap` to place the matching ownership markers. A changed
or missing source marker is a hard failure; do not rotate this value by merely
editing the environment.

After the fictional fleet is migrated and seeded, restore both the current
municipality and platform database into invocation-specific UUID scratch
databases. The proof compares table/materialized-view contents, migration
history, columns, constraints, indexes, sequences and state, views, routines,
triggers, enum/domain types, grants/default privileges, and object owners. It
then runs rolled-back insert/update/delete probes with the ordinary runtime
roles and confirms the fingerprint is unchanged:

```sh
bun run db:test:backup-restore
```

Exercise the current Documents indexes with a disposable 100,000-row capacity
fixture and parsed `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` plans:

```sh
bun run db:test:query-plans
```

After the images profile and seeded objects are ready, restore the complete
local bucket into an invocation-specific UUID scratch bucket and reconcile
every key, size, media type, and SHA-256:

```sh
bun run storage:test:backup-restore
```

Cross-reconcile the restored municipality metadata with the independently
restored originals and lifecycle absences:

```sh
bun run recovery:test:combined
```

The relocation command documented above supplies the separate two-cluster
move/routed-read/rollback proof. Rollback evidence must identify the preceding
move and contain a new freeze, backup, and equal-fingerprint verification, all
strictly later than the active route revision. All recovery commands reject
non-loopback, non-test, unmarked, pre-existing, or invocation-mismatched
destructive targets. They verify the unique scratch marker again immediately
before cleanup. Their capacity limits and the production backup/restore
contract are documented in
[`docs/operators/operations-recovery.md`](../docs/operators/operations-recovery.md).

## Local object and image storage

Versity uses:

- access key `dosvit-local-access-key`;
- secret key `dosvit-local-secret-key-not-for-production`;
- region `us-east-1`;
- named volume `dosvit-object-data`.

Imagor reads originals from the `originals/` prefix and writes transformed
results under `variants/` in the `dosvit-local-images` bucket. Its HTTP loader
is disabled, so it cannot fetch arbitrary remote URLs. URL signing is disabled
only for this loopback-only development profile.

Reconcile the local bucket after starting the `images` profile:

```sh
bun run storage:bootstrap
```

The command is repeatable and restricted to a loopback endpoint. Verify the
application adapter, private object access, and an actual Imagor transformation
with:

```sh
bun run storage:test:integration
```

## Search and jobs

Meilisearch persists data in the `dosvit-meilisearch` named volume. Its local
master key is `dosvit-local-search-master-key-not-for-production`, and
telemetry is disabled.

The application uses the same local value through the server-only
`DOSVIT_MEILISEARCH_API_KEY` setting. No search key is exposed through Nuxt
public runtime configuration. Start and verify the real adapter with:

```sh
bun run search:up
bun run search:test:integration
```

The integration check is deliberately restricted to a loopback endpoint. It
creates an isolated disposable index, proves municipality filtering and an
atomic rebuild, and removes the index when complete.

## Geocoding

The opt-in geocoding profile builds Photon from its official `1.2.1` release
JAR and verifies the release SHA-256 during the image build. A one-shot
bootstrap downloads the dated Ukraine JSON dump, verifies its published MD5,
imports Ukrainian and English names, and records the dataset identity in the
dedicated `dosvit-photon` volume. It exits immediately on later starts when the
same index is present.

Start and smoke-test the real local provider with:

```sh
bun run geocoding:test:corpus
bun run geocoding:up
bun run geocoding:test:integration
```

The first run downloads roughly 256 MB and performs an embedded OpenSearch
import, so it is materially slower than later starts and needs the configured
Java heap. The bootstrap never invokes Photon's destructive import against an
existing `photon_data` directory. A changed dataset ID or an unmarked index
fails closed; replacing the dedicated volume is a deliberate operator action.

The integration verifier is restricted to loopback. It checks the pinned
Photon version and corpus target, then runs required locality, urban-building,
village, renamed-street, and reverse cases across five Ukrainian regions. It
also reports legacy-name and synthetic no-result diagnostics without treating
them as provider guarantees. Every returned feature must remain inside the
Ukraine-only dataset.

This small deterministic corpus is not the product relevance gate: the
reviewed production-equivalent, multi-municipality query matrix in
[`docs/operators/geocoding-operations.md`](../docs/operators/geocoding-operations.md)
still runs before a production cohort enables geocoding.

The Inngest dev server is deliberately ephemeral and does not need event or
signing keys. Start the server and the single worker in separate terminals:

```sh
bun run jobs:up
bun run jobs:worker
```

The worker uses `INNGEST_DEV=1`, connects to
`ws://127.0.0.1:8289/v0/connect`, and exposes liveness at
`http://127.0.0.1:8091/health` plus connection-backed readiness at
`http://127.0.0.1:8091/ready`. It statically registers the Static Pages
projection, rebuild, and feature-change functions. Fleet rebuilds process
municipality databases sequentially before atomically replacing the shared
feature index.

Exercise that real Connect boundary without dispatching a job:

```sh
bun run db:up
bun run db:bootstrap
bun run jobs:up
bun run jobs:test:integration
```

The verifier starts one worker, requires both its liveness and
connection-backed readiness responses, and then stops the worker. It is
loopback-only and leaves the separately managed Inngest service running.

The same worker owns notification delivery. Features own typed templates and
immutable request creation; the worker owns the PostgreSQL lease/attempt state,
suppression check, retry timing, and SMTP/test transport. Local capture is
allowed only when `DOSVIT_DEPLOYMENT_ENVIRONMENT` is `local` or `test`.
Production must set `DOSVIT_NOTIFICATION_TRANSPORT=smtp` and inject SMTP
credentials outside the repository. Neither Inngest events nor operational
logs contain recipient addresses, template payloads, or rendered bodies.

Mailpit is an optional loopback-only SMTP sink for proving the real Nodemailer
adapter without sending mail outside the workstation. The verifier clears the
ephemeral Mailpit inbox before and after its run, sends one unmistakably
fictional message, and validates its recipient, stable Message-ID, subject,
plain text, HTML, and committed delivery state through Mailpit's API:

```sh
bun run notifications:up
bun run notifications:test:smtp
```

The verifier refuses non-loopback SMTP and Mailpit endpoints. Do not point this
destructive local-inbox check at a shared or production mail system.
Mailpit presents a generated STARTTLS certificate, so the local example sets
`DOSVIT_SMTP_TLS_REJECT_UNAUTHORIZED=false`; configuration validation permits
that exception only for a loopback SMTP host. Production keeps the default
certificate verification enabled.

After the worker is ready, request the initial/reconciliation rebuild with a
real platform municipality as the explicit initiator:

```sh
bun run jobs:search:rebuild -- \
  --municipality-id 00000000-0000-4000-8000-000000000001
```

## Observability

The optional observability profile accepts OTLP/HTTP or OTLP/gRPC at one
Collector and routes each signal to its dedicated Victoria backend:

- cumulative metrics to VictoriaMetrics;
- structured logs to VictoriaLogs;
- spans to VictoriaTraces.

Grafana is provisioned with the three data sources plus checked-in API and
runtime-operations dashboards. Metrics use Grafana's built-in Prometheus data source,
logs use the pinned `victoriametrics-logs-datasource` plugin, and traces use
VictoriaTraces' Jaeger-compatible endpoint. Local Grafana credentials default
to `admin` / `dosvit-local-observability`; override them in the ignored `.env`
and never reuse these values outside loopback development.

Start the profile and prove real Collector-to-backend routing for one unique
metric, log, and trace:

```sh
bun run observability:validate
bun run observability:up
bun run observability:verify
bun run observability:verify:applications
```

The verifier is repeatable, targets only `127.0.0.1`, waits for every service,
posts standard OTLP JSON to the Collector, and queries all three backends for
the unique probe identity. It also verifies Grafana health and that vmalert
loaded all checked-in rule groups. Enable application export separately with
`DOSVIT_OTEL_ENABLED=true`; when disabled, the API
retains structured stdout request logs and all OpenTelemetry APIs are no-ops.
The API exports bounded request method, route, status, municipality key, and
duration dimensions. Request IDs, identity subjects, trace IDs, and span IDs
are log fields, never metric labels; request bodies, authorization headers,
query strings, and exception messages are not exported.

With an API process running under `DOSVIT_OTEL_ENABLED=true`, prove the actual
Bun request boundary and its privacy allowlist as well:

```sh
bun run observability:verify:api
```

That check propagates one synthetic W3C trace, then requires its API counter,
correlated log, and server span to appear in the three stores. It fails if the
log exposes host identity, process ownership, command arguments, or executable
paths.

The application verifier starts isolated public and administration Nuxt hosts
on ports `3100` and `3101` by default, then requires each real Nitro request
hook to export its unique request ID and W3C trace through the Collector. It
also runs the production jobs observability middleware inside a correlated
proof span in separate retry-only and final-attempt cases, and runs the
production fleet-migration observer under a unique migration run. It fails if
the retry-only job produces a terminal record, expected logs/metrics/traces are
absent, or private error/database-route sentinels appear. Override the host
ports with `DOSVIT_PUBLIC_WEB_OBSERVABILITY_PORT` and
`DOSVIT_ADMIN_WEB_OBSERVABILITY_PORT`. This is repeatable local adapter/export
evidence, not a production Inngest, SQL-migration, or Victoria-HA rehearsal.

The local vmalert evaluates fifteen alerts in eight groups covering the API,
Nuxt hosts, final job failures, upstream freshness, notification queues, search
rebuild freshness, tenant migrations, and database-pool saturation. It writes
alert state back to VictoriaMetrics. Its notifier is explicitly a black hole,
so it sends no pages or tickets. Production routing, HA, durability, access
control, thresholds, and production execution of equivalent probes remain
explicit gates in the
[observability runbook](../docs/operators/observability-runbook.md).

The Collector converts delta metrics to cumulative temporality before writing
to VictoriaMetrics. The local default retention is 30 days. Production must
set retention, authentication/network policy, durable storage, backups,
resource sizing, and Grafana identity through the Kubernetes platform rather
than copying the development credentials.

## Configuration overrides

Set these in the shell (or in an uncommitted repository `.env`) before running
Compose:

| Variable | Default |
| --- | --- |
| `DOSVIT_LOGTO_PORT` | `3301` |
| `DOSVIT_LOGTO_ADMIN_PORT` | `3302` |
| `DOSVIT_LOGTO_ENDPOINT` | `http://localhost:3301` |
| `DOSVIT_LOGTO_ADMIN_ENDPOINT` | `http://localhost:3302` |
| `DOSVIT_S3_PORT` | `7070` |
| `DOSVIT_S3_ACCESS_KEY` | `dosvit-local-access-key` |
| `DOSVIT_S3_SECRET_KEY` | `dosvit-local-secret-key-not-for-production` |
| `DOSVIT_S3_REGION` | `us-east-1` |
| `DOSVIT_S3_BUCKET` | `dosvit-local-images` |
| `DOSVIT_IMAGOR_PORT` | `8000` |
| `DOSVIT_INNGEST_PORT` | `8288` |
| `DOSVIT_INNGEST_CONNECT_PORT` | `8289` |
| `DOSVIT_INNGEST_GATEWAY_URL` | `ws://127.0.0.1:8289/v0/connect` |
| `DOSVIT_JOBS_HEALTH_PORT` | `8091` |
| `DOSVIT_JOBS_MAX_CONCURRENCY` | `8` |
| `DOSVIT_NOTIFICATION_TRANSPORT` | `capture` (local/test only) |
| `DOSVIT_NOTIFICATION_MESSAGE_ID_DOMAIN` | `notifications.dosvit.local` |
| `DOSVIT_NOTIFICATION_PUBLIC_SCHEME` | `http` locally |
| `DOSVIT_NOTIFICATION_PUBLIC_PORT` | `3010` locally |
| `DOSVIT_SMTP_PORT` | `1026` in the local example; production-owned |
| `DOSVIT_SMTP_TLS_REJECT_UNAUTHORIZED` | `false` for loopback Mailpit; `true` by default and required elsewhere |
| `DOSVIT_MAILPIT_SMTP_PORT` | `1026` |
| `DOSVIT_MAILPIT_HTTP_PORT` | `8025` |
| `DOSVIT_MEILISEARCH_PORT` | `7700` |
| `DOSVIT_MEILISEARCH_MASTER_KEY` | `dosvit-local-search-master-key-not-for-production` |
| `DOSVIT_MEILISEARCH_URL` | `http://127.0.0.1:7700` |
| `DOSVIT_MEILISEARCH_API_KEY` | `dosvit-local-search-master-key-not-for-production` |
| `DOSVIT_OTEL_ENABLED` | `false` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | `http://127.0.0.1:4318` |
| `DOSVIT_OTEL_METRIC_EXPORT_INTERVAL_MS` | `5000` |
| `DOSVIT_PUBLIC_WEB_APP_VERSION` | `local-dev` |
| `DOSVIT_ADMIN_WEB_APP_VERSION` | `local-dev` |
| `DOSVIT_DATABASE_TOOL_VERSION` | `local-dev` |
| `DOSVIT_PUBLIC_WEB_OBSERVABILITY_PORT` | `3100` |
| `DOSVIT_ADMIN_WEB_OBSERVABILITY_PORT` | `3101` |
| `DOSVIT_OTEL_GRPC_PORT` | `4317` |
| `DOSVIT_OTEL_HTTP_PORT` | `4318` |
| `DOSVIT_OTEL_HEALTH_PORT` | `13133` |
| `DOSVIT_VICTORIAMETRICS_PORT` | `8428` |
| `DOSVIT_VICTORIALOGS_PORT` | `9428` |
| `DOSVIT_VICTORIATRACES_PORT` | `10428` |
| `DOSVIT_VMALERT_PORT` | `8880` |
| `DOSVIT_GRAFANA_PORT` | `3002` |
| `DOSVIT_OBSERVABILITY_RETENTION` | `30d` |

## Version pins and validation

Pinned, verified Docker image tags as of 2026-07-31:

- `postgres:17-alpine`;
- `svhd/logto:1.39.0`;
- `versity/versitygw:v1.4.1`;
- `shumc/imagor:1.9.2`;
- `inngest/inngest:v1.38.1`;
- `axllent/mailpit:v1.30.6`;
- `getmeili/meilisearch:v1.51.0`;
- `victoriametrics/victoria-metrics:v1.144.0`;
- `victoriametrics/victoria-logs:v1.52.0`;
- `victoriametrics/victoria-traces:v0.10.0`;
- `victoriametrics/vmalert:v1.144.0`;
- `otel/opentelemetry-collector-contrib:0.153.0`;
- `grafana/grafana:13.1.0` plus
  `victoriametrics-logs-datasource@0.29.0`.

Imagor `v1.9.3` and Inngest `v1.39.0` were newer source releases at review
time, but their matching Docker tags were not yet visible in the official
registries. The Compose file stays on the newest verified images rather than
guessing unpublished tags.

Validate every profile without starting or pulling containers:

```sh
./infra/validate-compose.sh
```
