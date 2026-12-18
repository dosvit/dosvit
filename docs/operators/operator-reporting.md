# Targeted operator reporting

## Scope

The legacy statistics console is not being copied. The platform exposes three
small, read-only CLI reports over evidence the replacement already owns:

1. municipality and feature enablement inventory from the platform database;
2. municipality-database migration state, drift, and active ledger failures;
3. conservative legacy migration cohort readiness from the restricted Core
   inventory, explicit cohort assignments, and production source manifests.

These commands do not mutate the platform, tenant databases, migration
ledgers, manifests, or source exports. They are not a dashboard framework and
do not introduce a second administration application.

## Commands

### Fleet inventory

```sh
bun run operator:report:fleet
```

The command reads the platform registry and reports, per municipality alias:

- test/non-test classification, default feature, and tenant-database status;
- every explicit feature assignment and its enablement/navigation flags;
- fleet totals by database status and enabled/disabled assignment count.

It uses `DOSVIT_PLATFORM_DATABASE_URL` when supplied; otherwise it reuses the
local database configuration. A read or connection failure returns
`FLEET_INVENTORY_REPORT_FAILED` without printing the connection string.

### Tenant migration status

```sh
bun run operator:report:migrations
```

The command reuses the checksummed fleet inspector and current tenant
migration plan. It compares each registered, non-disabled local municipality
database with the immutable plan and joins only active `running`/`failed`
ledger metadata. It reports `empty`, `behind`, `current`, `diverged`, or
`unavailable`, the applied/expected counts, next migration ID, drift flag,
and attempt count. It deliberately omits physical database names and raw
errors.

By default only the repeatable fictional databases have known local
credentials. When `DOSVIT_LOCAL_TENANT_DATABASE_CREDENTIALS_FILE` names the
same strict absolute JSON document used by the local API runtime, the inspector
also admits exact registered `(cluster, database, runtime-role)` routes from
that document and still connects through the local administrative boundary.
The parser rejects malformed, duplicate, non-local-cluster, and relative-file
inputs; passwords are discarded before route matching and never appear in the
report. The current local proof reports Апостолівська and all three fictional
municipalities `current` at 52/52 with zero drift or active ledger failures.

The command exits nonzero when the active fleet is empty or any municipality
needs attention. It is local
until production tenant credentials can be resolved through the planned
secret boundary; pointing it at a production platform registry without the
matching per-database credential resolver is intentionally unsupported.

### Legacy cohort readiness

```sh
bun run operator:report:cohorts
```

By default this reads the checked-in privacy-safe Core readiness derivative,
pinned Core manifest, and version-controlled risk-based cohort assignment. The
ignored raw SQL is not required in a clean checkout or CI. Optional reviewed
overrides are:

- `DOSVIT_CORE_READINESS_INVENTORY_PATH` — a strict checked-in derivative,
  replacing `migrations/legacy/core/2026-07-30.readiness.json`;
- `DOSVIT_CORE_EXPORT_PATH` — explicitly opt into rebuilding readiness in
  memory from a restricted raw Core export instead of the derivative;
- `DOSVIT_CORE_EXCEPTIONS_PATH` — Core exception decisions used only with the
  explicit raw-export mode; omitting it intentionally exposes unresolved
  source decisions;
- `DOSVIT_MIGRATION_COHORTS_PATH` — a strict cohort assignment file, replacing
  `migrations/legacy/core/2026-07-30.cohorts.json`;
- `DOSVIT_LEGACY_MANIFEST_ROOT` — the root containing production
  `manifest.json`, `*-manifest.json`, or `*.manifest.json` source manifests.
- `DOSVIT_CUTOVER_PLAN_ROOT` — an optional separate root containing
  `cutover-plan.json` or `*.cutover-plan.json`; it defaults to the manifest
  root.

The cohort file is deliberately small:

```json
{
  "version": 1,
  "cohorts": [
    {
      "key": "pilot",
      "municipalityKeys": ["reviewed-municipality-alias"]
    }
  ]
}
```

Unknown municipalities, duplicate cohort keys, assignment to multiple
cohorts, duplicate municipality/feature manifests or cutover plans, and
unmatched inputs fail closed. A municipality is `ready` only when all six
directly verifiable conditions hold:

1. it belongs to exactly one cohort;
2. it has no unresolved Core source decision;
3. it has an explicit `core-shell` cutover plan for the municipality routing,
   platform record, and domain switch, including when it has zero features;
4. it has exactly one strict privacy-preserving `identity/1` source manifest
   and one matching short-write-freeze identity cutover plan, including when it
   has zero enabled features;
5. every enabled legacy feature assignment has an explicit production source
   manifest for that municipality;
6. every enabled assignment has a strict cutover plan with its active-write
   strategy, bounded freeze, responsible teams, observation window, and point
   of no return.

This is intentionally conservative. The four routing-only municipalities are
not mislabeled ready merely because they have no enabled feature. A feature that needs no content import
still requires an explicit reviewed source/disposition artifact before this
report can call the municipality ready. Readiness does not replace importer
reconciliation or the ordered execution evidence required by the cutover
plan. The complete contract is recorded in
[Migration cutover evidence](./migration-cutover-evidence.md).

## Privacy boundary

Successful reports contain only municipality aliases, feature keys, migration
IDs, status/count fields, cohort keys, and allowlisted Core issue codes. They
exclude:

- municipality names, domains, contacts, and branding;
- municipality/actor/Logto identifiers;
- physical database names, owners, roles, URLs, and credentials;
- source database names, legacy row IDs, checksums, record bodies, and files;
- raw PostgreSQL/importer error messages.

Unexpected command failures emit one stable error code and a generic message.
Detailed operational diagnosis must use access-controlled PostgreSQL and
service logs rather than broadening report output.

## Current evidence

The 2026-08-01 Core readiness report truthfully returns:

| Evidence | Current value |
|---|---:|
| Current municipalities | 88 |
| Assigned to cohorts | 88 |
| Ready | 0 |
| Blocked by unresolved Core decisions | 0 |
| Covered by production identity manifests/plans | 0 / 0 |
| Enabled feature assignments | 1,130 |
| Covered by production feature manifests | 0 |
| Covered by production cutover plans | 0 |

The report exits nonzero because production identity/feature manifests and
cutover plans are absent, not because Core decisions remain unresolved. The checked-in
assignment puts obvious internal clients first, then groups the remaining
fleet by enabled-feature count. The five municipalities whose source anomalies
needed explicit decisions remain in `05-source-exceptions` as a risk/audit
cohort even though the dated exception file now resolves every issue.
`01-pilot-candidates` is deliberately a candidate set: the cooperative pilot
still needs an owner and date before execution. Fictional importer fixtures are
intentionally not counted as production source manifests. Application
record/file exports, production manifests, municipality-level Core plans, and
feature cutover plans still have to be supplied as their migration waves
proceed.
