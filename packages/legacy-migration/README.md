# Legacy migration framework

For the municipality tar export and native feature import commands, see the
[municipality transfer runbook](../../docs/operators/municipality-transfer.md).

This package runs one explicit feature import for one municipality. It is
separate from Drizzle schema migrations: schema migrations make every tenant
database structurally current, while this runner moves legacy records into
that schema.

Each production importer supplies five narrow boundaries:

1. a version-controlled municipality/feature manifest with an immutable export
   checksum and explicit legacy source version;
2. a read-only, stable-order extractor;
3. a feature-owned transformer;
4. a target boundary that durably stages each transformed page, then promotes
   all live records, legacy identity mappings, audit evidence, reconciliation,
   and the completed checkpoint in one PostgreSQL transaction;
5. a feature-owned reconciler that blocks completion when required comparisons
   do not match.

The framework derives target UUIDs from municipality, feature, source database,
source version, entity type, and legacy ID. The namespace is permanent.
Municipality IDs or raw legacy IDs alone are not assumed to be globally unique.

## Safety contract

- Apply mode resumes from the last atomic staging checkpoint. Running and ready
  checkpoints do not expose partial live feature rows.
- Final promotion is committed only after reconciliation matches. A mismatch
  rolls the candidate projection back and leaves the ready stage rerunnable.
- A completed run is a reconciliation-only no-op when repeated.
- Dry-run mode reads and transforms the complete immutable export but never
  reads or writes a target checkpoint and never invokes the loader.
- A manifest checksum mismatch blocks resume. An incomplete `running` or
  `ready` attempt may be cleared only through the guarded staging operator. A
  completed checkpoint is immutable: changed or final source data must be
  imported into a fresh municipality database and isolated object namespace,
  then admitted through the reviewed blue/green cutover boundary.
- Core checkpoints additionally bind canonical reviewed-exception and effective
  plan checksums. Changing a reviewed decision cannot reuse a completed run.
- Diagnostics contain scope, phase, counts, checksums, and safe error codes.
  Extracted records and secrets do not belong in diagnostic details.

## Incomplete staging inspection and reset

The staging operator is read-only by default and accepts one absolute strict
retained-feature manifest plus one explicit tenant PostgreSQL URL. It acquires
the same municipality/feature advisory lock as the migration runner and checks
`dosvit_tenant_identity` before reporting anything. It never emits the database
URL, manifest path, checkpoint cursor, staged identities, or staged JSON.

```sh
DOSVIT_MIGRATION_STAGING_TENANT_DATABASE_URL='<from-secret-store>' \
bun run operator:migration:staging -- \
  --manifest-path /absolute/reviewed/links.migration.json
```

Reset is available only for a `running` or `ready` checkpoint. Copy the exact
revision and checkpoint manifest checksum from the reviewed inspection, then
provide the dynamic confirmation shown below. The operation rechecks tenant
identity, advisory lock, status, revision, and prior checksum in one
transaction before deleting only the staged rows and checkpoint. A completed
checkpoint is never reset.

```sh
DOSVIT_MIGRATION_STAGING_TENANT_DATABASE_URL='<from-secret-store>' \
bun run operator:migration:staging -- \
  --manifest-path /absolute/reviewed/links.migration.json \
  --reset \
  --expected-revision 3 \
  --prior-manifest-checksum '<64-lowercase-hex-from-inspection>' \
  --confirm 'RESET:test-veselka:links:3'
```

See [the staging operator runbook](../../docs/operators/migration-staging.md)
for evidence handling, consistency fields, and refusal cases.

## Cutover evidence journal

The cutover evidence operator turns a reviewed municipality/feature or
municipality `core-shell` cutover plan into one immutable evidence sequence.
Inspection reports the next required action and current rollback mode. Record
mode accepts one strict, checksummed step manifest plus the matching owner
private key and atomically publishes a mode-`0600`, Ed25519-signed journal
entry without overwriting existing proof. The plan binds distinct
execution/approval/rollback public keys, the directory must be owner-only mode
`0700`, and production must externally anchor every latest digest. Exact replay is
idempotent; changed replay, skipped steps, plan/scope drift, wrong owners,
failed reconciliation/smokes, overlong freeze, and short observation fail
closed.

```sh
bun run operator:migration:cutover-evidence -- \
  --plan-path /absolute/reviewed/cutover-plan.json \
  --evidence-directory /absolute/reviewed/evidence
```

Add `--record-manifest-path /absolute/reviewed/next-step.json` only after the
underlying operation has produced real reviewed evidence, together with
`--signing-key-path /absolute/secret/owner.private.pem`. The trusted recording
clock replaces the submitted timestamp and cannot be advanced to complete the
observation interval early. The command records that proof; it does not run
backups, migrations, routing changes, smokes, or rollback. See the
[cutover evidence operator runbook](../../docs/operators/migration-cutover-evidence.md).

## Checked-in apply adapters

Normal apply mode does not execute an operator-authored TypeScript runtime.
When a retained importer receives its municipality PostgreSQL URL, the package
constructs its loader, checkpoint store, target inspector, reference checks,
route inventory, audit writer, and reconciliation boundary from checked-in
code. Importers that verify Core assignment, feature enablement, routing, or
territorial references also use `DOSVIT_PLATFORM_DATABASE_URL`.

Legacy Core application-version and assignment IDs remain bound by the strict
source envelope, source checksum, manifest, and execution identity. The
simplified platform projection rechecks every represented value: municipality,
enabled state, admin-navigation/favourite state, timestamps, routing, and
geography. It intentionally does not recreate the removed application-store
model merely to persist old version IDs.

An absolute `DOSVIT_*_RUNTIME_MODULE_PATH`, assignment-verifier path, or
territorial-validator path is still accepted by the relevant CLI as an
explicit test/operator override. None is required. Object transfer likewise
defaults to the checked-in S3-compatible adapter; its module path is only an
override for fixtures or a deliberately different storage boundary.

## Legacy MySQL source collector

The package owns one read-only MySQL collector boundary for all 23 retained
features and every exact source version accepted by their importers. It does
not accept operator SQL or a runtime collector module. Each registry entry
points to the tagged legacy `database/mysql` SDL and the existing strict source
envelope parser.

Catalog evidence and approval are intentionally different artifacts:

- `catalog` mode encrypts a
  `dosvit-legacy-mysql-catalog-candidate/v1` inspection. It records UTC/session
  metadata, tables, columns, indexes, foreign keys, the checked-in descriptor
  checksum, and a canonical catalog checksum. It is evidence to review, never
  an approval.
- A human-reviewed
  `dosvit-legacy-mysql-catalog-review/v1` manifest separately binds the exact
  feature, tag, source database, descriptor checksum, and catalog checksum. It
  must classify every observed table and explicitly approve candidate relation
  orientations. Unknown tables, missing classifications, changed metadata,
  changed queries, or relation drift stop collection before a data query.
- `candidate` mode requires that review manifest. Query results are streamed
  in stable order with SQL `LIMIT`, per-query/total row limits, per-row/total
  byte limits, and canonical checksums. Binary values are rejected. The
  generated JSON is passed through the feature's existing source parser before
  a new mode-`0600` authenticated-encryption envelope is atomically published.
  There is no production plaintext-output switch.

Five exact source versions in three feature families have executable
projections:

- Budget Simulator `0.0.2-beta.4` reads its single relation-free `Iframe`
  table.
- Links `2.1.0-beta.2` and `2.1.0-beta.3` use distinct checked-in column plans.
  Their strict source fingerprint requires the independently reviewed catalog
  to confirm `A -> Link.id` and `B -> LinkTranslation.id` before any
  business-row query runs.
- Static Pages `2.1.0-beta.9` and `2.1.0-beta.10` use the identical tagged SDL
  tree, ten explicitly reviewed raw relation tables, and a separately
  checksummed object-coordinate inventory. The collector does not fetch object
  bytes.

The remaining 20 feature families (33 exact source versions) are deliberately
`catalog-only`. They collect reviewable physical metadata but never query
business rows until a checked-in projection and assembler can satisfy the
existing strict source envelope without inventing Core assignment, physical
schema, object, inline-asset, or decision evidence. Repository SDL is logical
evidence; it is not represented as a production physical claim.

The engine uses one connection, sets the session to UTC, selects
`REPEATABLE READ` and `READ ONLY`, and starts a consistent snapshot before
catalog or record reads. It reads the catalog again before rollback and rejects
drift. TLS mode is mandatory. `verify-identity` enables certificate-chain and
hostname verification with TLS 1.2 or newer. Use `disabled` for loopback or
SSH forwarding. The collector accepts the same `DOSVIT_MYSQL_SSH_*` settings
as the municipality exporter. Errors expose fixed messages and codes.
[SSH forwarding settings](../../docs/operators/municipality-transfer.md#ssh-forwarding)

Every catalog and candidate artifact is encrypted with AES-256-GCM and a fresh
96-bit nonce. The raw 32-byte key is read only from an absolute, private,
non-symlink key file supplied by the operator; production key creation,
distribution, rotation, escrow, and destruction remain outside this
repository. Cleartext envelope metadata is SHA-256 checksummed and bound as
GCM associated data. It includes the feature/version, content size/checksum,
non-secret key ID, and an explicit authenticated deletion schedule. The
ciphertext and complete envelope evidence are separately checksummed for
operator verification. See
[the encrypted collector artifact runbook](../../docs/operators/mysql-source-collector-artifacts.md)
for the threat boundary, purge procedure, and limitations.

First capture a catalog candidate from a restored source database and a
least-privilege read-only account:

```sh
DOSVIT_MYSQL_COLLECTOR_MODE=catalog \
DOSVIT_MYSQL_FEATURE_KEY=budget-simulator \
DOSVIT_MYSQL_SOURCE_VERSION=0.0.2-beta.4 \
DOSVIT_MYSQL_HOST=restored-mysql.internal \
DOSVIT_MYSQL_PORT=3306 \
DOSVIT_MYSQL_USER=dosvit_collector \
DOSVIT_MYSQL_PASSWORD='<from-secret-store>' \
DOSVIT_MYSQL_DATABASE=municipality_budget \
DOSVIT_MYSQL_TLS_MODE=verify-identity \
DOSVIT_MYSQL_TLS_CA_PATH=/absolute/path/mysql-ca.pem \
DOSVIT_MYSQL_COLLECTOR_ENCRYPTION_KEY_PATH=/absolute/secret/collector.key \
DOSVIT_MYSQL_COLLECTOR_ENCRYPTION_KEY_ID=migration-export-key-2026-08 \
DOSVIT_MYSQL_COLLECTOR_RETENTION_POLICY_ID=approved-rehearsal-30-days \
DOSVIT_MYSQL_COLLECTOR_DELETE_AFTER=2026-09-01T00:00:00.000Z \
DOSVIT_MYSQL_COLLECTOR_OUTPUT_PATH=/absolute/path/catalog-candidate.enc.json \
bun run migration:source:collect
```

After independent review, create a separate strict approval manifest. Copying
or renaming the candidate is not approval. A minimal no-relation review has
this shape; checksums must come from the exact candidate and every observed
table must appear once:

```json
{
  "format": "dosvit-legacy-mysql-catalog-review/v1",
  "decision": "approved-for-candidate-export",
  "featureKey": "budget-simulator",
  "sourceVersion": "0.0.2-beta.4",
  "sourceDatabase": "municipality_budget",
  "descriptorChecksum": "<64 lowercase hex characters>",
  "catalogChecksum": "<64 lowercase hex characters>",
  "reviewedAt": "2026-08-01T10:00:00.000Z",
  "reviewedBy": "migration-review-record-id",
  "tables": [
    { "tableName": "Iframe", "disposition": "source" }
  ],
  "relationOrientations": []
}
```

Before candidate collection, generate the assignment sidecar from the same
pinned, allowlisted Core export and checked-in readiness derivative. The
restored physical database name is a separately reviewed input because Core
does not contain a trustworthy physical-database coordinate; the generator
binds it into the evidence checksum. It never materializes Core module or
installation signing keys. The output path must not exist and is created with
mode `0600`:

```sh
DOSVIT_CORE_EXPORT_PATH=migrations/legacy/core/module_municipality.sql \
DOSVIT_CORE_MANIFEST_PATH=migrations/legacy/core/2026-07-30.manifest.json \
DOSVIT_CORE_READINESS_INVENTORY_PATH=migrations/legacy/core/2026-07-30.readiness.json \
DOSVIT_CORE_ASSIGNMENT_MUNICIPALITY_KEY=municipality-alias \
DOSVIT_CORE_ASSIGNMENT_FEATURE_KEY=budget-simulator \
DOSVIT_CORE_ASSIGNMENT_SOURCE_DATABASE=municipality_budget \
DOSVIT_CORE_ASSIGNMENT_EVIDENCE_OUTPUT_PATH=/absolute/path/core-assignment.json \
bun --filter @dosvit/legacy-migration core-assignment-evidence:generate
```

The `dosvit-core-assignment-evidence/v1` sidecar contains only the municipality
UUID/alias, feature key, active state, exact version, restored database scope,
numeric Core assignment/application-registration IDs, the pinned Core export
checksum, the readiness checksum, and its own canonical checksum. Candidate
collection rejects stale checksums, duplicate or contradictory authoritative
rows, municipality/feature/version/database mismatches, and transition-only
`fallback`/`suspended`/`installing` rows before opening MySQL.

Then rerun with `DOSVIT_MYSQL_COLLECTOR_MODE=candidate` and add:

```sh
DOSVIT_MYSQL_MUNICIPALITY_ID=018f7f4d-e5f8-7c7c-9f47-aec4f6aab001 \
DOSVIT_MYSQL_MUNICIPALITY_KEY=municipality-alias \
DOSVIT_MYSQL_CORE_ASSIGNMENT_EVIDENCE_PATH=/absolute/path/core-assignment.json \
DOSVIT_MYSQL_CATALOG_REVIEW_PATH=/absolute/path/catalog-review.json \
DOSVIT_MYSQL_COLLECTOR_OUTPUT_PATH=/absolute/path/source-candidate.enc.json \
bun run migration:source:collect
```

Object-bearing descriptors use the exported strict coordinate contract:
owner kind/ID/field, storage kind, container, object key, and optional version,
size, ETag, SHA-256, and media type. The collector may inventory those
coordinates; it never fetches or embeds private object bytes. Byte verification
and copying remain the separate S3 object-transfer boundary. A required
inventory is municipality-, feature-, version-, and database-bound. Its
canonical `objectsChecksum` must also be copied into the catalog review as
`approvedObjectInventoryChecksum`, and candidate collection adds:

```sh
DOSVIT_MYSQL_OBJECT_INVENTORY_PATH=/absolute/path/object-coordinates.json \
bun run migration:source:collect
```

The checked-in `test-hromada` fixture is entirely fictional. The PostgreSQL
integration test uses temporary tables and injects a connection-loss error
after a committed staging page. It proves that live rows remain unchanged,
resume does not re-extract committed staging, and final promotion writes each
record exactly once.

## Core platform shell

The Core shell adapter is the one aggregate exception to municipality-scoped
feature imports because regions, districts, domains, and the client registry
come from one fleet-wide export. It still runs through this package's manifest,
deterministic-identity, checkpoint, diagnostic, and reconciliation machinery.

Its restricted mysqldump reader materializes only reviewed columns. Signing
keys and contact/person fields are skipped at scan time. See
`migrations/legacy/core/README.md` for the pinned manifest, dry-run command,
reviewed exception schema, value-level target reconciliation, and guarded apply
command.

## Static Pages

The first municipality feature importer supports only the characterized
`2.1.0-beta.9` and `2.1.0-beta.10` serving versions. It consumes a strict,
checksummed full-snapshot JSON export, maps exact Ukrainian content and
allow-listed TinyMCE HTML, and commits into the municipality database with
tenant-local mappings/checkpoints. Stable page updates preserve changed slugs
as conflict-checked canonical redirects. See
`migrations/legacy/static-pages/README.md` for the source evidence checklist,
guarded commands, full-snapshot-only rationale, and fail-closed file behavior.

## Services

The Services importer apply-supports only the authoritative
`0.0.1-beta.18` serving version. Every older checked-in tag has an explicit
fail-closed disposition; no version range selects an adapter. The strict full
snapshot covers the complete catalog, hierarchy, rich content, owned records,
cross-feature mirror resolution, and checksummed template objects. See
`migrations/legacy/services/README.md` for the schema fingerprint, mapping
rules, fictional dry-run, guarded apply, and exact reconciliation proof.

## Investment Projects

The Investment Projects importer accepts only the exact authoritative
`2.1.2-beta.5` and `2.1.2-beta.7` versions. Their separate adapters bind the
same reviewed 16-table Prisma-1 physical fingerprint; unknown versions, schema
or table drift, and abandoned `___`/`____` v1 residue fail closed. The strict
full snapshot covers dictionaries, Projects/translations, singular and plural
Addresses, Tag joins, Galleries, Documents, reviewed territorial mappings, and
checksummed Files. It preserves the Core assignment as audit/reconciliation
evidence without changing platform feature enablement. See
`migrations/legacy/invest-projects/README.md` for mapping rules, fictional
beta.5/beta.7 commands, object handling, exact reconciliation, and the inputs
still required from each real municipality rehearsal.

## Open Budget

The Open Budget importer apply-supports only the authoritative
`1.1.0-beta.6` source. All 46 nested-repository tags have exact dispositions;
the 14 database-tree families are never collapsed by semver inference. The
strict full snapshot covers Settings, translations, classifiers, groups,
entries, reports, documents, exact textual plan/fact values, reviewed external
references, and checksummed Settings attachments. It preserves the Core
assignment as evidence without changing platform feature enablement. See
`migrations/legacy/open-budget/README.md` for the fingerprint, exact-money and
attachment rules, fictional command, guarded apply, reconciliation proof, and
real-source gates.

## E-data Spending

The E-data Spending importer apply-supports only the authoritative
`0.0.3-beta.7` source selected by all 47 current Core assignments. All 27
repository tags belong to one of three explicit database-tree families; the
byte-identical beta.6 fallback remains unsupported because beta.7 changed
hidden-contractor identity behavior. The strict full snapshot covers the About
relation graph, transactions, contracts, contractors, exact textual amounts,
offset-qualified timestamps, and reviewed Community Structure/Enterprise owner
and contractor-identifier decisions. It never calls Spending or synthesizes a
record URL.

The checked-in beta.7 fixture is wholly fictional. Dry-run is the default:

```sh
DOSVIT_E_DATA_SPENDING_EXPORT_PATH="$PWD/packages/legacy-migration/fixtures/e-data-spending/fictional-beta7.export.json" \
DOSVIT_E_DATA_SPENDING_MANIFEST_PATH="$PWD/packages/legacy-migration/fixtures/e-data-spending/fictional-beta7.migration.json" \
bun --filter @dosvit/legacy-migration e-data-spending
```

Real apply additionally requires the municipality database URL, exact
`DOSVIT_E_DATA_SPENDING_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_E_DATA_SPENDING`,
an independently verified beta.7 physical catalog, a complete repeatable-read
snapshot, reviewed owner/contractor decisions, and a restored-database
rehearsal. Target rows, owner associations, exact currency sums, mappings,
checkpoint, and completion audit must reconcile before cutover.

## Prozorro Tenders

The Prozorro Tenders importer apply-supports only the authoritative
`1.0.3-beta.2` and `1.0.3-beta.3` assignments. All 30 repository tags are
named across five database-tree families; older known tags and unknown
versions fail closed. Although the two serving tags share one MySQL datamodel,
the export must still bind its exact tag commit, Core assignment, datamodel
tree/blobs, complete physical catalog, source counts, and record checksum.

The full snapshot covers `Settings`, `TenderEntry`, and the otherwise unused
`Updater` row. Float columns must be exported as canonical decimal text and
DateTime values must include an offset. Owner pairs require reviewed
map-or-EDRPOU-only decisions, Settings and its Documents tag require an exact
selection/resolution, and public tender links require a separately reviewed
credential-free HTTPS template. No live upstream is called and no legacy
credential belongs in an export, decision file, environment example, log, or
test fixture.

The deterministic fictional beta.2/beta.3 fixtures exercise enabled and
disabled-retained assignments, both owner families, an explicit EDRPOU-only
owner, exact money, nullable periods, and the untrusted Updater evidence.
Target apply uses the municipality database identity, owner/tag preflight,
atomic rows/mappings/checkpoint writes, and a completion audit. PostgreSQL
tests prove committed-batch resume, exact reconciliation, completed replay as
a no-op, and stale target detection. A real apply additionally requires an
independently collected repeatable-read snapshot, reviewed physical database
fingerprint and mapping decisions, verified Core assignment, restored-database
rehearsal, and the canonical tender-link policy. Live ingestion stays disabled
until the upstream discovery/detail/authentication/rate-limit contract is
separately verified.

## Documents

The Documents importer apply-supports only the authoritative
`0.1.1-beta.26` assignment selected by all 75 current Core assignments. It
names all 83 repository tags and their 24 database-tree families explicitly;
known predecessor and post-production tags, unknown versions, schema drift,
table drift, and abandoned `___`/`____` migration residue fail closed.

The strict full snapshot covers dictionaries and Ukrainian translations,
scalar and relational governance values, responsible-unit mirrors, documents,
tag/keyword/related edges, main and ordered attachment files, archives,
recursive directories, and direct/directory archive files. Reviewed decisions
are exact and checksummed. Source object bytes are size/SHA/MIME verified before
target access; apply copies them before ready metadata and then reconciles the
target objects again.

The checked-in beta.26 export, manifest, and optional object-transfer module
are wholly fictional. Dry-run is the default:

```sh
DOSVIT_DOCUMENTS_EXPORT_PATH="$PWD/packages/legacy-migration/fixtures/documents/fictional-beta26.export.json" \
DOSVIT_DOCUMENTS_MANIFEST_PATH="$PWD/packages/legacy-migration/fixtures/documents/fictional-beta26.migration.json" \
DOSVIT_DOCUMENTS_OBJECT_TRANSFER_MODULE_PATH="$PWD/packages/legacy-migration/fixtures/documents/fictional-object-transfer.ts" \
bun --filter @dosvit/legacy-migration documents
```

Real apply additionally requires the municipality database URL, exact
`DOSVIT_DOCUMENTS_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_DOCUMENTS`, a real
S3-compatible object store, `DOSVIT_PLATFORM_DATABASE_URL`, independently
verified beta.26 physical MySQL catalog and join orientation, complete
repeatable-read records/object snapshot, reviewed responsible-unit and
normalization decisions, restored-database rehearsal, and route/search/cutover
acceptance. The repository fixture and PostgreSQL tests are not evidence of a
real-source rehearsal.

## Economic Profile

The Economic Profile importer apply-supports only the authoritative
`0.1.0-beta.5` graph. It pins the serving commit/root/datamodel trees and the
complete reviewed Prisma 1 model, relation, scalar-list, enum, and root
inventory. Unknown sections, schema/table-envelope drift, inconsistent shared
roots, unclassified files, incomplete territorial mappings, and any
`___`/`____` residue fail closed.

The schema-first transform preserves every connected beta.5 field—including
hidden content and zero/null/absent distinctions—in the existing 12 version 1
section payloads. Stable collection and asset IDs, checked source and target
object bytes, transactional PostgreSQL mappings/checkpoints, exact namespace
counts, and completion audit reconciliation make reruns deterministic. The
wholly fictional beta.5 fixture and focused unit/PostgreSQL tests are not
evidence of a real municipality rehearsal. See
`migrations/legacy/economic-profile/README.md` for the collector evidence,
object-transfer contract, guarded command, and production gates.

## Participation Budget

The Participation Budget importer apply-supports only the authoritative
`0.0.3-beta.3` release. It pins the exact serving commit, datamodel blob,
`Link(id, slug)` schema, complete business-table inventory, immutable export
bytes, record counts/checksum, Core assignment, and provider-observation state.
All 19 known version claims have explicit dispositions; unknown or non-serving
families fail closed.

Beta.3 persisted neither sessions nor last-good provider responses, and its
best-effort action logging cannot prove complete settings history. The v2
source contract therefore records Link history only as unavailable/partial and
provider captures only as none/sampled. Exact retained evidence—including raw
votes, future statuses, and color tokens—is archived in feature-owned history
tables. Only a fully safe selected capture materializes into the bounded public
projection.

Apply writes one atomic settings/projection/evidence/mapping/checkpoint/audit
bundle to one verified municipality database. Focused and PostgreSQL tests
cover active and inactive fictional municipalities, strict source drift,
committed-failure resume, no-op replay, exact reconciliation, stale evidence,
and fresh-target refusal. See
`migrations/legacy/participation-budget/README.md` for collector rules,
fictional commands, guarded apply, and production gates.

## Enterprises Registry

The Enterprises Registry importer apply-supports only the exact current Core
serving release `1.2.1-beta.11`. All 58 nested-repository tags are recognized;
the 57 historical tags and unknown versions fail closed even when a historical
tag shares the final datamodel tree. The source binds Core assignment `1197`,
the tag commit/root tree, all 12 datamodel blobs, the complete model/relation
inventory, every entity/relation/scalar-list count, canonical record/object
checksums, and an empty anomaly/residue inventory. An `installing`-only Core
row is never promoted to an authoritative source by the importer.

The transform preserves sectors, municipality ownership types, fixed property
classification, enterprises, ordered scalar contacts, addresses, schedules,
products/services, main images, gallery items, attachments, and ordered
Documents links. Ukrainian translations must be unambiguous. Territorial and
Documents IDs require reviewed one-to-one mappings. Referenced objects require
verified size, SHA-256, sniffed media type, and image-decode evidence; bytes are
copied and read back before ready metadata is committed.

Apply additionally requires:

- an exact Core assignment verifier;
- a platform territorial-unit validator;
- the municipality PostgreSQL URL and target identity;
- a source/target object-transfer implementation when Files are referenced;
- `DOSVIT_ENTERPRISES_REGISTRY_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_ENTERPRISES_REGISTRY`.

The deterministic fixture is wholly fictional. Its PostgreSQL test proves
committed-batch resume, atomic target rows/mappings/checkpoints, exact scalar,
relationship, object-byte and audit reconciliation, completed replay as a
no-op, and stale-target detection. Repository and Core-export evidence does
not establish a production physical MySQL fingerprint: a real rehearsal must
first capture and review normalized `information_schema`, relation orientation,
repeatable-read records, and object-store inventory from the restored source.
See `migrations/legacy/enterprises-registry/README.md` for the complete source
evidence checklist, guarded commands, and exact reconciliation boundary.

## News

The News importer apply-supports only Core application version ID `1192` and
exact serving release `2.1.1-beta.9`. All 84 tags in the nested repository are
known; historical and unknown tags fail closed even when they share a familiar
datamodel tree. The strict full snapshot binds the serving commit/root/model
blobs, repository model inventory, independently reviewed physical database
fingerprint, complete row/relation/scalar-list graph, Core assignment, counts,
and separate record/object checksums.

The transform preserves categories, tags, articles, publication/editorial
state, covers, ordered galleries, and stable Documents relations. Every body
`<img>` must have matched checksummed bytes and is retained in place as a
managed-image Tiptap node backed by a News-owned stored object. Transitional
`documents_temp` IDs and mirrored Documents relations must agree, or an
article-specific checksummed exception must select only observed IDs; each
retained ID then maps to an existing stable Documents UUID.

Apply rechecks municipality identity, the exact Core assignment and feature
state, and all Documents targets. It writes records, mappings, and checkpoints
atomically, verifies object bytes before ready metadata, and reconciles exact
planned values, full News namespace counts, scoped mappings, object checksums,
public routes, feature state, and completion audit. Repository evidence is not
a production physical MySQL claim, and no checked-in test can substitute for a
real restored-source rehearsal. The wholly fictional active/inactive fixture
has focused unit and PostgreSQL proofs for deterministic managed media,
Documents decisions, committed-batch resume, completed replay, and stale-row
detection. See `migrations/legacy/news/README.md` for the evidence gate,
mapping/exception rules, object handling, proof commands, and restricted
rollout checklist.

The file-backed CLI is `bun run --filter @dosvit/legacy-migration news` and
defaults to dry run. Focused proofs are exposed as `test:news` and
`test:news:integration`; apply requires the exact one-municipality confirmation,
the tenant database URL, and the platform database URL.

## Calendar

The Calendar importer accepts only Core application version ID `1157` and
exact serving release `0.0.1-beta.20`. It binds the tagged Git/model identity,
23-table physical catalog, raw MySQL timezone evidence, Core assignment,
complete relation graph, per-table/record/object checksums, and separately
reviewed transform decisions. Beta.18 fallback, checked-in beta.21, every
other known tag, unknown versions, schema drift, relation drift, and abandoned
v1 residue fail closed.

The transform retains active/inactive Types, Tags, Events and every membership;
Community Structure/Enterprise organizers; territorial/address evidence;
News/Documents tags; cover, ordered gallery and attachment objects; and
body-positioned managed inline images. Apply verifies owning references,
copies and reads back bytes before ready metadata, commits rows/mappings/
checkpoints atomically, resumes after interruption, and reconciles exact
values, complete namespace counts, bytes, feature state, routes, and audit.

The deterministic `test-hromada` fixture is wholly fictional. Focused proofs
are `test:calendar` and `test:calendar:integration`; the CLI is
`bun run --filter @dosvit/legacy-migration calendar` and defaults to dry run.
Invalid legacy slugs remain an explicit apply blocker until Calendar has a
durable redirect table. See `migrations/legacy/calendar/README.md` for the
guarded apply contract and real-source evidence gate.

## Public Discussions

The Public Discussions importer accepts only Core application version ID
`1191` and serving release `0.1.1-beta.15`. It binds the tagged Git/datamodel
identity, exact 36-table physical catalog and Prisma relation orientation, raw
MySQL timezone evidence, Core assignment, full source graph, per-table and
object checksums, and separately reviewed transform decisions. Historical or
unknown versions, schema drift, unexpected tables, relation anomalies, and
abandoned migration residue fail closed.

The transform retains About, dictionaries, Acts, ordered Sections, Comments
and one-level replies, all three reaction targets, Consultations and addresses,
Community Structure/Enterprise authors and initiators, Documents, participant
tenant-actor/Logto mappings, related-Act evidence, safe legacy route aliases,
managed image occurrences, and managed legacy tables. Production participation
requires explicit legal/product approval. Cached counters must exactly match
source relations.

Apply verifies target identity, owning-feature mappings, actors, feature state,
routes, and exact object namespace; then loads dependency-safe batches with
atomic mappings/checkpoints and reconciles exact values, counts, bytes, routes,
and completion audit. The repeatable `test-hromada` fixture is wholly
fictional. Focused proofs are `test:public-discussions` and
`test:public-discussions:integration`; the CLI is
`bun run --filter @dosvit/legacy-migration public-discussions` and defaults to
dry run. See `migrations/legacy/public-discussions/README.md` for the evidence
gate and guarded apply contract.

## Survey

The Survey importer accepts only Core application version ID `1196` and exact
serving release `0.1.1-beta.18`. It binds the serving commit/trees/model blobs,
33-table logical and physical envelope, raw MySQL timezone evidence, exact
Core assignment, full entity/relation/scalar-list graph, source decisions, and
separate record/object checksums. Other versions, schema drift, relation
orientation drift, anomalies, and abandoned v1 residue fail closed.

The transform preserves About/categories, lifecycle and visibility, all three
Question types, Responses grouped into ownership-proven Submissions, Comments
and reactions, Documents, checked attachment bytes, reviewed actor and
demographic snapshots, and source evidence. Survey-level Likes block until a
lossless target model exists. Public legacy detail/results IDs resolve to the
canonical deterministic UUID and redirect; member/admin identifiers and
mutations stay UUID-only.

Apply verifies municipality, assignment, feature state, actors, Documents,
routes, and the whole Survey object namespace. It atomically commits rows,
mappings, and checkpoints and reconciles exact values/counts/bytes/routes and
completion audit. `test:survey` and `test:survey:integration` use wholly
fictional data and prove committed-batch resume, completed no-op replay, and
drift detection. The CLI is
`bun run --filter @dosvit/legacy-migration survey` and defaults to dry run.
See `migrations/legacy/survey/README.md` for the guarded apply contract and
real-source rollout gate.

## Landing

The Landing importer accepts only Core's exact serving releases
`0.3.3-beta.7` and `0.3.3-beta.8`. It binds their commits, trees, manifest and
datamodel blobs, the complete 14-entity/11-relation table envelope, Core
assignment/routing evidence, exact row graph, and checksummed object inventory.
Every historical or unknown release and every schema/table anomaly fails
closed.

The transform selects a reviewed Settings singleton, Ukrainian translations,
URLs and video ID; canonicalizes Tiles and Widget contributions; preserves
dormant placements; keeps Landing useful links separate from the Links
feature; and materializes the three frontend-bundled Partners with exact
checked-in bytes. Partner labels, relation-derived Gallery order, welcome-text
replacements, and optional-cover omissions are source-bound review decisions.
Reachable Attachments block v1.

Apply rechecks municipality identity, the exact Core assignment, compiled
feature/contribution registries, enablement/default state, and public routes.
It verifies and reads back object bytes, commits rows/mappings/checkpoints
atomically, resumes after interruption, and reconciles exact values, complete
Landing namespace counts, objects, platform state, and completion audit. It is
full-snapshot-only: there is no inferred delta or tombstone behavior.

The wholly fictional active beta.7 and inactive beta.8 fixtures have focused
proofs at `test:landing` and `test:landing:integration`. The CLI is
`bun run --filter @dosvit/legacy-migration landing`, defaults to dry run, and
requires the exact one-municipality confirmation in apply mode. See
`migrations/legacy/landing/README.md` for the guarded apply contract, source
evidence checklist, exact fingerprints, and rollout gate.

## Identity

Identity migration consumes a strict version-1 JSON envelope containing one
municipality, its Logto organization ID, the complete reviewed admin/citizen
inventory, explicit per-source decisions, and connector targets for any
fingerprinted provider identities. Passwords and raw provider subjects are not
accepted. Its manifest must use `featureKey: identity`, source system
`legacy-identity`, importer `identity/1`, the same municipality ID/key, and the
exact source version `identity-export/1`, plus the SHA-256 checksum of the exact
source-file bytes.

Dry run is the default and does not contact Logto or PostgreSQL:

```sh
DOSVIT_IDENTITY_EXPORT_PATH=/absolute/path/identity.export.json \
DOSVIT_IDENTITY_MANIFEST_PATH=/absolute/path/identity.migration.json \
bun run --filter @dosvit/legacy-migration identity-migration
```

Apply additionally requires
`DOSVIT_IDENTITY_MIGRATION_MODE=apply`, the exact confirmation
`DOSVIT_IDENTITY_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_IDENTITY`,
`DOSVIT_IDENTITY_TENANT_DATABASE_URL`, the server-side Logto Management API
configuration, `DOSVIT_IDENTITY_MIGRATION_INVITER_USER_ID`, and a minimum
32-character `DOSVIT_IDENTITY_MIGRATION_HMAC_KEY`. Existing accounts are used
only by reviewed Logto user ID. New accounts are reconciled through one-time
invitations; an email match never links an existing account. Provider links
remain blocked until Logto exposes the explicit link and its HMAC fingerprint
matches the reviewed source.

Tenant projection begins only after every actionable identity is ready. Actors,
profile presence, many-to-one legacy aliases, and the completed `identity/1`
checkpoint commit in one transaction and reconcile exactly. Repeating a
completed run is read-only; target drift or a changed manifest blocks it.

Identity is a municipality cutover prerequisite, not an enableable feature, so
it is intentionally absent from retained-feature counts and the migration
catalog. The Core cohort reporter now requires exactly one strict `identity/1`
manifest with source `legacy-identity` / `identity-export/1`, plus exactly one
matching `identity` cutover plan using `short-write-freeze`, for every current
municipality. This gate also applies to municipalities with zero enabled
features. Missing evidence produces explicit identity blocker codes;
duplicates, unknown municipalities, Core ID mismatches, stale identity
metadata, and unsupported strategies reject the report.

The readiness report exposes only aggregate identity coverage counts and
per-municipality booleans/blocker codes. It never copies identity-export paths,
checksums, accounts, email addresses, or Logto subjects. The public package
exports `identity-migration-source`, `identity-migration-executor`,
`identity-logto`, and `identity-postgres` for execution and verification.
