# Database and object-storage recovery

## Scope

The platform has destructive-target-guarded local restore drills for the
platform database, one municipality database, and the complete local S3
bucket. It also has an isolated PostgreSQL capacity fixture that checks actual
query plans. These are executable recovery primitives and schema/index
evidence; they are not a substitute for production retention, encryption,
capacity, or disaster-recovery ownership.

The [production deployment baseline](./production-deployment-runbook.md)
packages only the stateless DOSVIT workloads and migration-first Job. It does
not provision PostgreSQL, object storage, Logto, search, jobs infrastructure,
or Victoria, so the production backup and restore gates below remain external.

## Executable local evidence

### PostgreSQL restore

```sh
bun run db:test:backup-restore
```

The command accepts only the default loopback platform database and a
registered `dosvit_test_*` municipality database bearing the exact marker for
the private UUIDv4 in `DOSVIT_LOCAL_INSTALLATION_ID`. Each source is dumped in
PostgreSQL custom format and restored into a previously absent, invocation
UUID-derived `dosvit_test_restore_[tp]_<uuid>` database. Creation immediately
adds an installation-and-invocation marker; cleanup rereads that exact marker
before dropping the scratch database. A pre-existing target or changed/missing
marker is never deleted.

The comparison covers every `public` and `drizzle` table and materialized view,
deterministic row-content hashes/counts, Drizzle history, visible column order,
types/nullability/default/generated/identity attributes, constraints, indexes,
views, routines, triggers, enum/domain types, object owners, normalized ACL
semantics/default privileges, and sequence settings/state/ownership. It rejects
a source that is not at the checked-in migration-journal tail. The normal
runtime role then performs insert, update, and delete probes inside a rolled
back transaction; the proof rereads the data and recomputes the complete
fingerprint to establish both permissions and zero persistent mutation. No
production host, arbitrary database name, or configured live database can be
a scratch target.

The checked-in schema now contains eight platform migrations (`0000`–`0007`)
and 52 tenant migrations (`0000`–`0051`), including durable migration staging.
The current 2026-08-02 archive proof covers both checked-in tails:

| Source | Migration tail | Tables | Rows | Archive bytes | SHA-256 |
| --- | ---: | ---: | ---: | ---: | --- |
| Fictional municipality (`dosvit_test_hromada`) | 52/52 | 193 | 673 | 791,950 | `50870ba783caba3c139f46b20d21b3dc445acfc098e92b3892ab83cf9a4ffb0c` |
| Platform including Core inventory | 8/8 | 18 | 8,016 | 345,877 | `a1fdf67c7ada07e6390d16a6810b44a72baf3e2c873c39bfc35737eb29f4cd07` |

Archive sizes and hashes naturally change with fixture data; the command emits
the current SHA-256 and counts as machine-readable JSON on every run.

### Municipality database move and rollback

```sh
bun run db:test:relocation
```

The relocation proof uses a second PostgreSQL 17 Compose cluster rather than a
scratch database on the source server. It provisions an ephemeral fictional
municipality, revokes and terminates its runtime connections as the explicit
write freeze, creates constrained destination roles, copies the complete
database, and requires equal logical fingerprints across all 193 tables and
the full 52-migration history. New destination credentials are rejected by the
source cluster, old source credentials are rejected by the destination, and
the destination runtime role cannot connect to its administrative database.

Only after those checks does the platform transaction lock the current route,
require its exact `updated_at` revision and `ready` state, checksum all freeze,
backup, and fingerprint evidence, switch the cluster key, and append the
attributed audit event. An exact request replay returns `unchanged`; stale or
contradictory requests return `conflict`. The test resolves the municipality
through the ordinary bounded database router, reads its exact tenant identity,
then freezes the destination and runs the same guarded operation in `rollback`
mode. A rollback must bind the exact preceding move evidence digest and supply
a new reverse-copy freeze, backup, and equal-fingerprint verification whose
timestamps are all strictly later than the active route revision. Reused move
evidence, unbound evidence, and stale route revisions fail closed; an exact
successful rollback replay is idempotent. The source is preserved until this
reverse switch succeeds.

The current local run copied a 770,048-byte archive in 2,571 ms and produced an
identical 52-migration/193-table/65-row logical fingerprint
(`5936ccb56133e7626d316cb5bd776df57d5699fa135e7e65897d7c3f8da242da`).
A deliberately conservative sequential extrapolation across all 88 current
municipalities is 226,248 ms (about 3 minutes 46 seconds). This is executable
lower-bound tooling evidence from a small fictional database, not production
capacity evidence; production-sized rehearsal and an approved maintenance
window remain required.

### PostgreSQL query plans

```sh
bun run db:test:query-plans
```

The command first requires the tenant database to be at the complete checked-in
migration tail (currently 52 entries through `0051`). Under the municipality
database owner it creates a temporary
table from the current `documents` definition with all constraints and
indexes, loads 100,000 unmistakably fictional records, runs `ANALYZE`, and
executes `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` for:

- the published catalogue ordered by publication date and UUID;
- a published type-filtered list ordered by UUID.

The verifier parses the JSON plan, rejects a sequential scan, and requires the
copied `(state, publication_date, id)` and `(state, type_id, id)` indexes in the
respective plans. Both recorded plans are `Limit -> Index Scan`. The fixture is
transaction-scoped and rolls back; measured milliseconds are reported for
diagnosis but are not treated as a portable latency SLA. The 100,000-row value
is a conservative per-municipality capacity fixture, not a claim about
production traffic or record counts.

### S3-compatible object restore

```sh
bun run storage:test:backup-restore
```

The command accepts only a loopback endpoint and a `dosvit-local-*` source
bucket bearing the exact marker for the private UUIDv4 in
`DOSVIT_LOCAL_INSTALLATION_ID`. It derives a previously absent scratch bucket
from a fresh invocation UUID, creates it, and immediately writes an exact
installation-and-invocation marker. It lists the entire source bucket,
downloads every application object through the same presigned path used by the
application, records key, byte length, media type, and SHA-256, restores all
objects, and compares a second complete manifest. Cleanup rereads the scratch
marker before deleting any object or the bucket. A pre-existing bucket or a
changed/missing marker is left untouched and fails the command.

The last recorded canonical fixture run reconciled 161 objects and 24,284,106 bytes, with
manifest SHA-256
`530c41d86a9b7942076aa3305e844defd362bbc328a7f13f2ecb12ba869114e6`.
The local proof is intentionally bounded to 10,000 objects and 512 MiB so it
cannot be mistaken for a production bulk-copy utility. It includes generated
Imagor variants because it verifies the complete local bucket; production
policy may exclude reproducible variants while retaining every original.

### Combined municipality database and object recovery

```sh
bun run recovery:test:combined
```

This command first proves the complete S3-compatible restore, then restores
the fictional municipality database and reconciles every restored
`stored_objects` row against the restored object manifest. `ready` and
`retired` rows require an exact object key, media type, byte count, and SHA-256;
`pending` and `deleted` rows require the object to be absent; and any
municipality original without metadata fails the drill. The current canonical
run reconciled 65 metadata rows: 61 materialized originals and four correctly
absent lifecycle rows, against the 161-object full-bucket manifest. It also
reconfirmed 52 migrations, 193 database tables, and 673 rows before both
scratch targets were removed.

The first joined run intentionally failed on stale fictional originals. The
repeatable object seeder now removes bounded unexpected keys only inside the
three unmistakable fictional municipality prefixes, in addition to purging
their generated variants; a second seed removed zero originals and converged.

## Production backup contract

Before the first pilot, the Kubernetes/platform owner must record and test all
of the following. RPO and RTO values are deployment decisions and are not
guessed in this repository.

### PostgreSQL

1. Enable encrypted, monitored cluster backups with WAL archiving/PITR through
   the selected PostgreSQL operator or managed platform.
2. Retain portable logical backups for the platform database and every active
   municipality database. A manifest identifies the environment, stable
   municipality alias, database role mapping, PostgreSQL version, capture
   time, migration tail, artifact bytes/SHA-256, encryption-key identifier,
   expiry, and restore evidence reference. It contains no credentials.
3. During migration cutover, freeze or drain writes before capturing the final
   platform registry and municipality backups. Separate PostgreSQL databases
   do not provide one atomic cross-database snapshot; the maintenance boundary
   and capture order are therefore part of the cohort evidence.
4. Alert on failed/late backups, failed WAL upload, retention-policy drift, and
   restore-verification failure. A successful upload alone is not a restore
   proof.

### Object storage

1. Enable provider-supported versioning and, where required, immutable
   retention/object lock. Replicate or back up to a failure domain separate
   from the serving bucket.
2. Preserve all `originals/` versions and their metadata. `variants/` are an
   Imagor cache and may be regenerated only when that exclusion is explicit in
   the recovery policy.
3. Produce a paginated inventory containing version ID where supported, key,
   size, media type, checksum, capture time, and retention state. Encrypt the
   inventory and object artifacts without storing keys in the repository.
4. Compare restored originals with tenant `stored_objects` rows by
   municipality, state, key, size, and SHA-256 before application traffic is
   allowed. Missing ready objects are blocking; extra unreferenced objects are
   reported for review rather than deleted automatically.

The local Versity POSIX named volume is development persistence, not a
production backup design.

## Incomplete migration staging recovery

Use the [migration staging operator](./migration-staging.md) when a
municipality feature import has a durable `running` or `ready` checkpoint that
must be inspected or deliberately abandoned. Inspection is read-only and
default. Reset requires the inspected revision, prior manifest checksum, and
exact `RESET:<municipality-key>:<feature-key>:<revision>` confirmation; tenant
identity and the shared scope advisory lock are rechecked in the atomic delete
transaction. The command never resets `completed` or removes live feature
rows, mappings, audit evidence, or object-storage bytes.

The focused PostgreSQL proof passes eight cases against temporary tables: it
covers municipality-identity mismatch, read-only inspection, `running` and
`ready` reset, stale revision/checksum refusal, missing/unsupported/completed
refusal, and rollback of both deletions when the transaction fails. This proves
the operator boundary without modifying a municipality fixture database.

## Isolated restore rehearsal

Run the rehearsal without production ingress, DNS, jobs, notification
delivery, search repair, or identity callbacks:

1. provision an isolated PostgreSQL cluster and isolated S3 bucket with new
   credentials;
2. restore the platform database, then the selected municipality databases at
   the captured migration tail;
3. restore originals and verify their inventory before allowing Imagor to
   regenerate variants;
4. resolve database roles/routes to the isolated endpoints and run fleet
   migration status without applying newer migrations;
5. run database/object fingerprints, stored-object reconciliation, API smoke
   tests, and representative rendered checks;
6. measure actual restore duration and record whether the agreed RPO/RTO was
   met;
7. destroy only the explicitly named rehearsal resources after evidence is
   retained according to policy.

Applying migrations belongs after a captured-version restore is verified. It
must not hide a bad backup by changing schema before source/restored
fingerprints are compared.

## Remaining external gates

The repository cannot complete these without production ownership and
credentials:

- choose the PostgreSQL operator/provider, backup destination, encryption,
  immutable retention, RPO/RTO, and alert routing;
- choose the production S3 implementation and versioning/replication policy;
- resolve production municipality credentials and rehearse a database move;
- restore a real municipality and its real objects in an isolated environment;
- deploy and accept the Kubernetes backup schedules and disaster procedure;
- define separate recovery policies for Logto, Meilisearch projections,
  Victoria telemetry, and other stateful dependencies.

Meilisearch and Imagor data are reproducible projections/caches; Logto and
notification state are not. Their different recovery classes must remain
explicit rather than being hidden behind one broad “volume backup” claim.
