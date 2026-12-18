# Production deployment baseline

## Scope

This baseline packages and deploys the DOSVIT runtime and authentication
boundary:

- `dosvit-api` — the private application API, with an optional restricted
  integration ingress exposing only `/rpc`;
- `dosvit-jobs` — the Inngest Connect worker, with only an internal health
  Service;
- `dosvit-public-web` — the public Nuxt host with Logto authentication enabled;
- `dosvit-oauth2-proxy` — the only public upstream for administration;
- `dosvit-admin-web` — the private authenticated Nuxt upstream;
- `dosvit-logto` — the pinned self-hosted identity provider and public OIDC
  endpoint;
- `dosvit-tenant-fleet-migration` — a suspended, promotion-controlled Job for
  forward tenant migrations; and
- `dosvit-identity-provision` — a suspended promotion gate that performs
  identity dry-run, apply, and unchanged verification.

The base intentionally uses one replica for each Deployment. It is a deployable
shape, not an availability claim. A production overlay must set capacity,
pod-disruption, topology, autoscaling, ingress-controller, and network-policy
decisions after load and failure testing.

The manifests now operate Logto and oauth2-proxy, but they do **not** provision
the PostgreSQL server/database, persistent-volume class, or backup system that
Logto depends on. They also do not operate S3/Versity, Imagor, Meilisearch,
Photon, Inngest, SMTP, or the Victoria/OTel stack, and they do not establish
backups, point-in-time recovery, failover, or disaster recovery for any
stateful dependency. The Logto Deployment's `DB_URL` points at externally
operated PostgreSQL through `dosvit-logto-secrets`.

## Trust boundaries

```mermaid
flowchart TD
  public["Public browsers"] --> publicIngress["Public ingress"]
  identityUser["Identity browser traffic"] --> identityIngress["Identity ingress"]
  admin["Staff browsers"] --> adminIngress["Admin ingress"]
  integration["Approved integrations"] --> apiIngress["Restricted API ingress (/rpc only)"]
  publicIngress --> publicWeb["Public Nuxt"]
  identityIngress --> logto["Logto public endpoint"]
  adminIngress --> proxy["oauth2-proxy"]
  proxy --> adminWeb["Private Admin Nuxt"]
  publicWeb --> api["DOSVIT API"]
  adminWeb --> api
  apiIngress --> api
  api --> databases["Platform DB + municipality DB fleet"]
  logto --> logtoDb["External Logto PostgreSQL"]
  jobs["DOSVIT jobs"] --> databases
  jobs --> inngest["Inngest Connect"]
```

The admin Ingress targets `dosvit-oauth2-proxy`; no Ingress targets
`dosvit-admin-web`. NetworkPolicy admits Admin Web traffic only from
OAuth2 Proxy and admits identity-provision traffic only to the internal Logto
Service, plus the separately configured DNS/telemetry/database paths. The
labels, annotations, and NetworkPolicies document/enforce in-cluster
boundaries, but the production ingress controller, external network policy,
request limits, WAF/rate-limit rules, DNS, and TLS certificate automation remain
release gates.

Only signed Logto claims independently verified by the API authorize requests.
Proxy headers such as `X-Forwarded-User`, `X-Forwarded-Email`,
`X-Forwarded-Preferred-Username`, and `X-Forwarded-Groups` are
presentation-only; they never grant a role, select a municipality, or replace
the verified token subject.

## Build and static validation

The root Dockerfile has exactly four production targets: `api`, `jobs`,
`public-web`, and `admin-web`. Pull requests and `main` builds create all four
as `local/dosvit-<target>:sha-<full-source-sha>`, attach OCI source, revision,
creation-time, title, and version labels derived from the source commit, and
never authenticate to or push into a registry. Registry publication and
promotion by digest are separate, environment-owned release actions.

The same commit timestamp is passed as `SOURCE_DATE_EPOCH`, validated and
embedded in every image, applied to copied source and final application
artifacts, and inspected after each CI build. This bounds source/application
file timestamps to reviewed source history instead of the runner clock; it is a
real build input, not a claim that every upstream package layer is bit-for-bit
reproducible.

The Bun Alpine base is pinned by version and digest, and the audited OpenSSL
package revisions are explicit in the Dockerfile. API and jobs install only
their filtered production dependency closures and remove Bun's package cache.
The two Nuxt build stages explicitly select Nitro's `bun` preset, copy only
that generated artifact into their runtime stages, and execute it with the
existing Bun runtime. They do not add Alpine Node.js and its unused SQLite
closure. All four containers run as the unprivileged UID/GID 1000 user required
by the Kubernetes security context.

For each successfully built image, CI uses pinned Syft `v1.50.0` to produce a
CycloneDX JSON SBOM, then pinned Grype `v0.116.1` to fail on every **High or
Critical** vulnerability, including findings without an available fix.
Medium/Low findings remain visible in the report but do not block this bounded
gate. No VEX or ignore document is currently wired into CI. The static validator
rejects implicit suppression; a future exception must be an explicit reviewed
VEX statement with an owner, justification, and expiry before the workflow and
validator are changed together. The SBOM, vulnerability report, and immutable
image metadata are retained as per-target CI artifacts.

The Nuxt build stages use invalid build-only Logto values so the authentication
module is compiled into a promotable image. The production ConfigMap and Secret
must override every Logto endpoint, application identifier, application secret,
cookie key, and API resource. A single-host deployment may pin its public
origin; the shared fleet overlay instead clears that value and supplies exact
Ingress/Logto allowlists. A pod that still contains an `*.build.invalid` value
is not eligible for traffic.

Run the checked-in baseline check before publishing an overlay:

```sh
bun run deployment:validate
```

That command validates every Compose profile without starting containers,
checks the four Dockerfile targets, container supply-chain policy, and hardened
Kubernetes base, generates the fictional fleet overlay twice, and renders it
through Kustomize. CI first runs that validator and then performs the four real
image builds, SBOM generations, and vulnerability gates without publishing.
Run only the local, registry-free supply-chain policy check with:

```sh
bun run deployment:validate:supply-chain
```

A separate CI job uses the exact reviewed base commit as its historical
baseline and scans every commit through the tested source SHA with a
digest-pinned Gitleaks `v8.30.1` image. A direct `main` push uses the prior main
SHA; a pull request uses its base SHA; an unavailable/zero baseline fails over
to all reachable history. This catches a secret introduced and later deleted
within the same change. There are no path exclusions, so new commits under the
root `legacy/` migration-evidence tree are scanned exactly like rewrite code
without re-reporting credentials that exist only before the reviewed baseline.
Only a fully redacted SARIF report is uploaded. Any temporary
`.gitleaksignore` entry must be an exact finding fingerprint with an owner,
expiry date, and rationale; broad path, rule, commit, or regular-expression
exceptions are forbidden. Historical credentials must still be independently
revoked or rotated, and the legacy tree must be removed after cutover.

The checked-in base deliberately contains `registry.example.invalid`,
`*.example.invalid`, `replace-me`, and `sha-replace-me`. The baseline validator
accepts those fail-closed placeholders. Once the generated fleet overlay and
environment-owned patches have been composed, validate the exact release
directory separately:

```sh
bun run deployment:validate:release -- infra/k8s/overlays/<release>
```

The release command renders the operator-supplied directory with
`kubectl kustomize`. It rejects reserved example domains and replacement
tokens anywhere in the rendered resources; requires all five DOSVIT workload
images (including the fleet migration Job) to use `@sha256:<digest>`; validates
the required application configuration, explicit UUID migration cohort,
Logto resource/host-map JSON, ingress hosts, and TLS Secret references; and
requires every application secret environment variable to resolve through a
named Secret key. If a rendered `Secret` is present, empty and recognizably
placeholder values are also rejected without printing the value. The command
cannot prove that an external-secret controller has materialized a referenced
Secret or that an endpoint is reachable; those remain cluster acceptance
checks. Run `bun run deployment:test` for the focused base/release validator
suite.

## Starting an authenticated Kubernetes release

The base is fail-closed: it contains invalid domains/IDs, suspended migration
and identity Jobs, and non-production DOSVIT image references. Never apply it
directly. Generate and compose an operator-owned release overlay, then render
and validate the exact artifact:

```sh
export RELEASE_DIR=infra/k8s/overlays/production-fleet
export RENDERED_RELEASE=/tmp/dosvit-production-release.yaml
bun run deployment:validate:release -- "$RELEASE_DIR"
kubectl kustomize "$RELEASE_DIR" > "$RENDERED_RELEASE"
kubectl apply --dry-run=server -f "$RENDERED_RELEASE"
```

The release controller must split that one reviewed render into ordered
artifacts; applying all Deployments and Ingresses at once bypasses the promotion
gates. Preserve this order:

1. Materialize external Secrets and TLS Secrets. Provision the Logto database,
   role, backups, and restore evidence outside Kubernetes.
2. Apply Namespace, ConfigMaps, Services, NetworkPolicies, and the
   `dosvit-logto` Deployment while identity/admin/public ingress remains closed.
   Wait for the rollout and discovery readiness:

   ```sh
   kubectl -n dosvit rollout status deployment/dosvit-logto
   kubectl -n dosvit port-forward service/dosvit-logto 3301:3301
   curl --fail --silent --show-error \
     http://127.0.0.1:3301/oidc/.well-known/openid-configuration >/dev/null
   ```

3. Run the environment-owned platform migration with the same reviewed release
   image and retain its result. Kubernetes has no checked-in platform-migration
   Job; do not substitute the tenant fleet Job.
4. Create a release-specific copy of `dosvit-identity-provision`, patch
   `spec.suspend` to `false`, apply it, and wait for success. Its command runs
   dry-run, apply, and a second apply, then refuses completion unless the last
   result contains `"outcome":"unchanged"`:

   ```sh
   export IDENTITY_JOB=dosvit-identity-provision-20260822
   kubectl -n dosvit wait --for=condition=complete \
     "job/$IDENTITY_JOB" --timeout=1800s
   kubectl -n dosvit logs "job/$IDENTITY_JOB"
   ```

5. Review the manual system-operator roster and require no
   `ROLE_PLACEMENT_DRIFT`. Follow
   [System operator roster](./system-operator-roster.md).
6. Create and run the release-specific `dosvit-tenant-fleet-migration` Job for
   the exact `DOSVIT_MIGRATION_MUNICIPALITY_IDS` cohort. Wait for `Complete` and
   verify every selected tenant reports `current`.
7. Deploy the API first and wait for `deployment/dosvit-api`. Exercise both
   public access-token and admin ID-token verification without public ingress.
8. Deploy `dosvit-public-web`, private `dosvit-admin-web`, and
   `dosvit-oauth2-proxy`; wait for all three rollouts. Confirm NetworkPolicy and
   Service reachability, and confirm no Ingress backend names
   `dosvit-admin-web`.
9. Apply/cut over public, admin, and Logto Ingresses only after discovery,
   callback, logout, 401/403, cross-municipality, and spoofed-header tests pass.

A failure in any gate stops promotion. Do not delete or recreate identity data
to retry; correct configuration or reviewed drift and rerun the pinned job.

## Fleet DNS, TLS, and Logto policy

Do not hand-copy 88 municipality domains into Ingress and Logto. The fleet
generator accepts either a reviewed JSON inventory shaped like
`infra/k8s/fleet.example.json` or the ready, non-test rows in the platform
registry. It validates unique municipality IDs/keys, exactly one primary
public hostname, globally disjoint public/admin/API hostnames, HTTPS-only exact
Logto origins, and Kubernetes-safe TLS Secret names.

Generate from a reviewed inventory:

```sh
bun run deployment:generate:fleet -- \
  --input deploy/production-fleet.json \
  --output infra/k8s/overlays/production-fleet
```

Or take public hostnames directly from the production platform registry and
derive each admin hostname as `<municipality-key>.<admin-domain-suffix>`:

```sh
DOSVIT_PLATFORM_DATABASE_URL='postgresql://...?sslmode=verify-full' \
  bun run deployment:generate:fleet -- \
  --platform-registry \
  --admin-domain-suffix admin.dosvit.example \
  --api-hostname api.dosvit.example \
  --output infra/k8s/overlays/production-fleet
```

The database mode requires a verified-TLS production URL and reads only ready,
non-test municipalities and all their registered public aliases. It never
writes the platform registry. Review the generated `fleet-manifest.json`, then
commit the owned overlay directory. A later pipeline can use the same command
with `--check` to reject missing, changed, or unmanaged generated files.

The output provides:

- exact public, admin, and restricted `/rpc` API Ingress rules;
- one default TLS Secret name per municipality/surface (or reviewed explicit
  names from JSON), avoiding a single fleet-sized SAN certificate;
- a privacy-safe DNS/TLS inventory and an exact
  `logto-redirect-policy.json` for both Traditional Web applications and
  Account Center origins;
- one admin-host to primary-public-host map, so the shared admin deployment
  resolves the same platform municipality as its public host;
- matching API-resource configuration for API, jobs, public web, and admin
  web; and
- empty fixed Logto redirect/account-center origins on both Nuxt hosts, which
  makes the official Logto module derive the exact incoming allowlisted HTTPS
  origin at request time.

The generated overlay is deliberately composable, not a complete production
overlay. A release overlay must still replace images, versions, service
endpoints, Logto application IDs, cluster settings, issuer annotations,
Ingress class, capacity, and migration cohort. Apply the generated Logto JSON
through a reviewed Logto Management workflow before enabling DNS. The edge
must reject unknown Host/forwarded-host values; DNS records, certificate
issuance, and issuer/provider acceptance remain external gates.

## PostgreSQL municipality-role baseline

Establish the cluster access baseline as a separate, reviewed PostgreSQL
bootstrap before provisioning any blue/green municipality roles. Revoke
`PUBLIC CONNECT` from every non-template database, including `postgres`, the
platform database, Logto, every source/active municipality database, and every
fresh target. Re-grant `CONNECT` only to each database's named operational and
runtime roles. The per-municipality role provisioner deliberately does not
rewrite unrelated database ACLs; it fails closed when any other non-template
database still grants `PUBLIC CONNECT`.

This inspection must return no rows before provisioning:

```sql
select distinct database.datname
from pg_database database
cross join lateral aclexplode(
  coalesce(database.datacl, acldefault('d', database.datdba))
) privilege
where database.datallowconn
  and not database.datistemplate
  and privilege.grantee = 0
  and privilege.privilege_type = 'CONNECT';
```

Treat templates as an explicit cluster policy, not an accidental exception:
keep `template0` connection-disabled; either connection-disable `template1` or
revoke its `PUBLIC CONNECT` and restrict it through PostgreSQL/HBA controls.
Templates contain no municipality data and are excluded from the
municipality-role cross-database checksum, while platform, source, and other
municipality databases are not.

Provisioning binds three distinct roles to one exact database: a `NOLOGIN`
owner, finite-lived preview login, and finite-lived writable login. Its
credential adapter must durably stage the two distinct secrets, return a
secret-free receipt, activate that receipt only after PostgreSQL commits, and
abort it on rollback or commit failure. A post-commit activation failure is a
recovery state: retain the staged receipt, activate it through the approved
secret provider, and do not regenerate credentials blindly. Never place a
plaintext secret or PostgreSQL SCRAM verifier in plans, evidence, logs, error
details, or checksums.

## Authentication configuration

Patch these non-secret values in the release overlay; the validator rejects the
base's invalid values:

| ConfigMap | Required authentication values |
| --- | --- |
| `dosvit-api-config` | `DOSVIT_LOGTO_ENDPOINT`, `DOSVIT_LOGTO_API_RESOURCE`, `DOSVIT_LOGTO_ADMIN_APPLICATION_ID`, `DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID` |
| `dosvit-public-web-config` | `DOSVIT_PUBLIC_AUTH_ENABLED=true`, `DOSVIT_LOGTO_ENDPOINT`, `DOSVIT_LOGTO_API_RESOURCE`, `DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID`, `DOSVIT_PUBLIC_PUBLIC_ORIGIN`, `DOSVIT_PUBLIC_LOGTO_APP_ID` |
| `dosvit-admin-web-config` | `DOSVIT_ADMIN_AUTH_ENABLED=true`, exact `NUXT_DOSVIT_ADMIN_HOST_MAP`; Admin Web has no Logto client secret |
| `dosvit-logto-config` | public `ENDPOINT`, private `ADMIN_ENDPOINT`, `PORT=3301`, `ADMIN_PORT=3302`, `TRUST_PROXY_HEADER=1`, database timeout, and signing-key grace policy |
| `dosvit-oauth2-proxy-config` | `OAUTH2_PROXY_CLIENT_ID`, issuer ending in `/oidc`, exact scopes, private `OAUTH2_PROXY_UPSTREAMS=http://dosvit-admin-web:3000`, secure cookie policy, refresh/expiry, and header stripping |
| `dosvit-identity-provision-config` | `DOSVIT_IDENTITY_MUNICIPALITY_IDS`, `DOSVIT_LOGTO_ENDPOINT`, `DOSVIT_LOGTO_API_RESOURCE`, `DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE`, `DOSVIT_LOGTO_PUBLIC_APPLICATION_ID`, `DOSVIT_LOGTO_ADMIN_APPLICATION_ID`, `DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS`, `DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS`, `DOSVIT_LOGTO_ADMIN_REDIRECT_URIS`, `DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS`, `DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID`, `DOSVIT_PROVISION_OPERATOR_ID`, `DOSVIT_PROVISION_OPERATOR_SUBJECT`, `DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID`, and `DOSVIT_PROVISION_OPERATOR_DISPLAY_NAME` |

`DOSVIT_LOGTO_API_RESOURCE` and `DOSVIT_LOGTO_ADMIN_APPLICATION_ID` are the two
accepted API audiences and must differ. The generated fleet overlay supplies
the admin hostname map and exact public/admin redirect policy. Application IDs
and `DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID` are immutable, externally recorded
bootstrap inputs, not names for the provisioner to discover.

The product labels map to canonical role IDs as follows: User -> `member`,
Moderator -> `manager`, Admin -> `admin`; system-wide administrator ->
`platform-operator` in the configured system organization only. The canonical
IDs appear in signed claims and must not be renamed to their labels.

## Externally supplied Secrets

No Kubernetes `Secret` object is committed. An External Secrets operator,
sealed-secret workflow, or equivalent platform mechanism must create the
following objects before promotion.

| Secret | Required keys |
| --- | --- |
| `dosvit-api-secrets` | `DOSVIT_PLATFORM_DATABASE_URL`, `DOSVIT_S3_ACCESS_KEY`, `DOSVIT_S3_SECRET_KEY`, `DOSVIT_IMAGOR_SECRET`, `DOSVIT_MEILISEARCH_API_KEY`, `DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID`, `DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET`, `INNGEST_EVENT_KEY` |
| `dosvit-api-tenant-databases` | `tenant-databases.json` and any CA files referenced by it |
| `dosvit-jobs-secrets` | `DOSVIT_PLATFORM_DATABASE_URL`, `DOSVIT_S3_ACCESS_KEY`, `DOSVIT_S3_SECRET_KEY`, `DOSVIT_IMAGOR_SECRET`, `DOSVIT_MEILISEARCH_API_KEY`, `DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID`, `DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET`, `DOSVIT_SMTP_USERNAME`, `DOSVIT_SMTP_PASSWORD`, `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`; `INNGEST_SIGNING_KEY_FALLBACK` is optional during key rotation |
| `dosvit-jobs-tenant-databases` | `tenant-databases.json` and any CA files referenced by it |
| `dosvit-public-web-secrets` | `DOSVIT_PUBLIC_LOGTO_APP_SECRET`, `DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY` |
| `dosvit-logto-secrets` | `DB_URL` |
| `dosvit-oauth2-proxy-secrets` | `OAUTH2_PROXY_CLIENT_SECRET`, `OAUTH2_PROXY_COOKIE_SECRET` |
| `dosvit-identity-provision-secrets` | `DOSVIT_PLATFORM_DATABASE_URL`, `DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID`, `DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET` |
| `dosvit-fleet-migration-secrets` | `DOSVIT_PLATFORM_DATABASE_URL`, `DOSVIT_TENANT_ADMIN_DATABASE_URL` |
| Ingress TLS Secrets | Generated per-municipality public/admin names from `fleet-manifest.json`, generated API TLS name, and the release-owned identity TLS Secret replacing base `dosvit-logto-tls` |

Both PostgreSQL URLs must contain credentials and a safe database name, and
must set `sslmode=verify-full`. The migration credential must be allowed to
connect to every database in the selected cluster and `SET ROLE` to each
recorded database owner. Runtime credentials must not have that authority.

The two tenant credential Secrets contain the runtime route inventory. Every
active platform `tenant_databases` route must have exactly one matching entry:

```json
{
  "version": 1,
  "databases": [
    {
      "clusterKey": "production-primary",
      "databaseName": "dosvit_example",
      "databaseRole": "dosvit_example",
      "host": "postgres.example.invalid",
      "port": 5432,
      "password": "supplied-by-the-secret-provider",
      "tls": {
        "rejectUnauthorized": true,
        "caFile": "/var/run/secrets/dosvit/provider-ca.pem"
      }
    }
  ]
}
```

`caFile` may be omitted when the provider certificate chains to the container's
trusted roots. The loader rejects unknown fields, duplicate routes, relative CA
paths, unverified TLS, and missing route credentials before serving tenant
traffic.

## External production gates

| Input | Gate before rollout |
| --- | --- |
| PostgreSQL | Platform database and one database per municipality exist; route metadata and credentials agree; TLS is verified; backups, PITR, restore drills, capacity, failover, and connection ceilings are signed off. |
| Logto | Self-hosted endpoint and OIDC discovery are reachable; municipality/system organizations and canonical roles are reconciled; externally managed Public Web and Admin Web/oauth2-proxy Traditional applications exist; the generated callback/logout/Account Center policy is applied exactly; the Management API clients used by API, jobs, and identity provisioning can perform their required reads/writes; Logto PostgreSQL, external configuration secrets, and signing-key continuity are backed up and restore-tested. |
| S3-compatible storage and Imagor | Bucket policy, lifecycle/retention, CORS, encryption, backups, signed image secret, public image hostname, and upload-size limits are approved. |
| Meilisearch | Endpoint/API key, index capacity, snapshot/restore, and the post-migration rebuild plan are verified. Search remains a degradable API read capability, but the jobs process requires its configuration at startup. |
| Photon | Imported geographic dataset, update procedure, capacity, and the configured per-municipality request budget are verified. |
| Inngest | Event and Connect endpoints, event/signing keys, retry policy, concurrency, and upstream availability are verified. Jobs readiness remains false until Connect is active and a fresh platform-database probe succeeds. |
| SMTP | Sender domain, TLS verification, authentication if required, reputation, suppression/bounce handling, and retry monitoring are verified. Capture transport is rejected in production. |
| Victoria/OTel | A reachable OTLP HTTP endpoint, retention, alert routing, dashboards, and log/trace/metric capacity are provided by the observability platform. This baseline only exports telemetry. |
| Kubernetes edge | Ingress class, DNS, certificates, public/admin/API policies, request limits, egress rules, NetworkPolicies, and load-balancer health behavior are tested. |

## Migration-first promotion

### One-municipality fresh-target activation

Use the repository-owned activation operator for each reviewed municipality
bundle. It is deliberately not a fleet loop and it stops with preview traffic
active and target writes closed. Write opening is a separate approval boundary.

Prepare an owner-only (`0700`) receipt directory and one strict operator-config
JSON artifact. The config contains only absolute artifact/workspace/key paths,
bounded execution limits, the exact ordered Core/feature workspaces, and paths
to the pinned runtime-fleet authority and completion-bound preview-attestation
artifacts; it must not contain passwords or key bytes. The immutable operator-request
artifact binds the municipality/bundle, stable operation and activation
request IDs, activation timestamp and actor, candidate PostgreSQL
`host:port`/cluster, and S3 origin/bucket. The bundle separately binds the
migration-derived candidate-schema expectation. Generate that expectation from
a clean reference database migrated by the reviewed tenant migration plan,
never from the candidate being admitted.

Supply credentials only through the process environment:

- `DOSVIT_BLUE_GREEN_PLATFORM_DATABASE_URL`;
- `DOSVIT_BLUE_GREEN_CANDIDATE_ADMIN_DATABASE_URL` for catalog, role, and
  switch verification, plus the candidate-scoped
  `DOSVIT_BLUE_GREEN_CANDIDATE_IMPORT_DATABASE_URL` for feature children;
- `DOSVIT_BLUE_GREEN_API_PREVIEW_DATABASE_URL` and
  `DOSVIT_BLUE_GREEN_JOBS_PREVIEW_DATABASE_URL`, each resolving the exact
  bundle-pinned candidate preview role from the same credential inventory used
  by that live runtime fleet;
- `DOSVIT_BLUE_GREEN_S3_ENDPOINT`, `DOSVIT_BLUE_GREEN_S3_ACCESS_KEY`,
  `DOSVIT_BLUE_GREEN_S3_SECRET_KEY`, `DOSVIT_BLUE_GREEN_S3_REGION`, and
  `DOSVIT_BLUE_GREEN_S3_BUCKET`, plus distinct prefix-scoped
  `DOSVIT_BLUE_GREEN_IMPORT_S3_ACCESS_KEY` and
  `DOSVIT_BLUE_GREEN_IMPORT_S3_SECRET_KEY` credentials;
- the feature-specific environment names explicitly allowlisted by the config;
  and
- `DOSVIT_BLUE_GREEN_OPERATOR_CONFIG_PATH`.

Remote PostgreSQL URLs must use `sslmode=verify-full`. The platform and
candidate admin URLs must name their exact request-bound admin roles and
physical authorities. The candidate import URL must name the distinct,
short-lived, candidate-only import role on the same reviewed database and
authority. Admin/import roles are distinct from the `NOLOGIN` database owner
and both runtime roles. The operator injects only the candidate-scoped import
URL into feature processes; a feature workspace cannot override it or the
prefix-scoped target-S3 credential. Remote S3 must use HTTPS and match the
request's exact origin and bundle bucket.

The runtime-readiness config pins exactly one API and one jobs Ed25519 public
authority and a maximum attestation age between one second and one hour. The
bundle pins the canonical authority-set checksum. Preview attestations are
created only after the completion receipt exists: each signature binds that
completion checksum and timestamp, the exact preview route key, deployed
credential revision, ready instance set, and desired/ready counts. If the
first apply run finishes imports before these artifacts are available, it
fails closed with the immutable completion receipt. Roll out the preview-only
credentials, obtain both fresh signed attestations, then replay the same
request and confirmation; imports are not repeated.

First run the non-mutating inspection:

```sh
DOSVIT_BLUE_GREEN_OPERATOR_MODE=inspect \
  bun run operator:migration:blue-green
```

Review and retain its checksummed inspection artifact and exact `confirmation`
value. Apply only with that complete value:

```sh
DOSVIT_BLUE_GREEN_OPERATOR_MODE=apply \
DOSVIT_BLUE_GREEN_OPERATOR_CONFIRMATION='ACTIVATE_MUNICIPALITY_…' \
  bun run operator:migration:blue-green
```

Apply reacquires one municipality-wide PostgreSQL advisory lease, repeats the
fresh candidate and authenticated Core/identity admission under that lease,
then creates an immutable lease-admission receipt before the first import. It
runs enabled features in catalog order, performs final PostgreSQL/S3/platform
reconciliation, and passes the same locked PostgreSQL session to the atomic
route switch. Immediately before the first switch it verifies the fresh signed
API/jobs rollout attestations and directly connects through both preview
credentials to prove tenant identity, read access, and denial of INSERT,
UPDATE, and DELETE. Its create-only `0600` receipts are `inspection.json`,
`lease-admission.json`, `completion.json`, and `activation.json`. A crash or
process restart resumes from those exact artifacts: partially completed
feature imports replay idempotently, a committed completion is not regenerated,
and a committed route is inspected/reconciled rather than switched twice.

The command emits only path-free checksummed evidence. Any refusal prints one
generic message; inspect the protected receipts, cutover journals, and bounded
telemetry instead of enabling verbose credential-bearing errors. Candidate
object reset remains a distinct, exactly confirmed destructive command and
cannot run while this municipality lease is held.

Do not update application Secrets or open target writes merely because this
command succeeded. Retain preview-only API/jobs readiness, smoke evidence, the
separately signed write-open approval, and the post-write rollback policy as
the next gate.

Platform and tenant schema migrations are forward-only. Do not roll out
application pods and then discover whether the release can migrate or reconcile
identity.

1. Build and scan all four application images from one source revision. Push
   immutable digests.
2. Confirm platform, tenant, and Logto database backups, then complete restore
   drills against the release candidate.
3. Generate and review the fleet overlay from the current platform registry,
   create the externally managed applications/system organization if this is
   the first bootstrap, and compose a release overlay that replaces every
   image, version, endpoint, application ID, cluster key, ingress-controller
   setting, and remaining fail-closed base value.
4. Start the pinned Logto Deployment without ingress cutover. Require its own
   database migration and OIDC discovery readiness.
5. Run and retain the environment-owned platform migration.
6. Run the release-specific identity Job. Retain sanitized dry-run and apply
   evidence and require the second apply to report `unchanged`.
7. Verify the manual system-operator roster and role placement. The provisioner
   reports drift but never mutates human membership.
8. Set `DOSVIT_MIGRATION_MUNICIPALITY_IDS` to the exact reviewed tenant cohort,
   run a release-specific fleet migration Job, wait for `Complete`, and require
   every selected tenant to report `current`.
9. Deploy the API and test both signed-token contracts.
10. Deploy Public Web, oauth2-proxy, and private Admin Web. Wait for all
    Deployment rollouts and confirm Admin Web is reachable only from the proxy.
11. Apply the exact Logto callback/logout policy, run public/admin login,
    logout, 401/403, cross-municipality, stale-session, and spoofed-profile-
    header checks, then cut over public/admin/identity ingress.
12. Exercise upload/image, search, geocoding, notification, and background-job
    smoke paths before advancing the next cohort.

Both checked-in Jobs remain suspended and contain invalid municipality values,
so applying the base cannot silently migrate or reconcile the entire fleet.
Release automation must render separate Logto, platform migration, identity,
tenant migration, workload, and ingress artifacts from one overlay to make the
ordering enforceable.

## Health, troubleshooting, and rollback semantics

- Logto startup/readiness checks OIDC discovery on port `3301`; liveness is a
  bounded TCP check. The public Console/admin port is not an application
  readiness dependency.
- oauth2-proxy startup/liveness uses `/ping`; readiness uses `/ready`. End-user
  login is a synthetic check, not a liveness probe.
- API liveness checks only the Bun HTTP process. API readiness checks the
  platform database.
- Jobs liveness checks its health server. Jobs readiness requires both an
  active Inngest Connect session and a fresh successful platform-database
  probe.
- Both Nuxt liveness routes check their own server process. Their readiness
  routes call the internal API readiness endpoint with a two-second timeout.
- These probes do not replace synthetic checks for Logto callbacks/logout,
  S3/Imagor, Meilisearch, Photon, SMTP, or event delivery.

Treat 401 as failed/missing authentication and 403 as valid authentication
without the required target-municipality/endpoint permission. A manager/admin
role in municipality A must receive 403 at municipality B. After role changes,
force a fresh oauth2-proxy login before diagnosis; the base refreshes proxy
cookies every `5m` and expires them at `8h`. For emergency global invalidation,
rotate `OAUTH2_PROXY_COOKIE_SECRET` and restart
`deployment/dosvit-oauth2-proxy`. See
[Authentication troubleshooting](./authentication-troubleshooting.md).

Logs may retain request IDs, stable failure codes, token contract, target
municipality UUID where allowed, and sanitized reconciliation outcomes. Never
log bearer tokens, cookies, client/cookie/database secrets, full token claims,
or raw Management API responses. Proxy profile headers are presentation-only;
only the API-verified signed token claims authorize.

If a fleet migration or identity Job fails, do not deploy the new workloads.
Repair the specific database, configuration, or reviewed human role placement;
review the migration journal and sanitized identity evidence; then create a new
release-specific Job. Do not edit migration history or delete Logto identity
objects to manufacture a clean run.

After a successful migration, an application-image rollback is permitted only
when the previous release tolerates the new schema and token contracts. There
is no automatic down-migration or identity rollback. Never delete Logto
organizations, applications, memberships, role assignments, signing state, or
platform bindings; never route admin ingress directly to Admin Web. If admin
authentication is unhealthy, disable admin ingress, retain private Logto,
oauth2-proxy, and Admin Web for diagnosis, correct the fault, and
forward-reconcile. Restore from a verified backup is the disaster path, not an
ordinary deployment rollback. Detailed backup/rotation rules are in
[Logto operations](./logto-operations.md).
