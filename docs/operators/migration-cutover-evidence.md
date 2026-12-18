# Migration cutover evidence operator

## Purpose

`operator:migration:cutover-evidence` advances one municipality/feature (or
municipality `core-shell`) cutover through the sequence allowed by its reviewed
cutover plan. It records references and checksums for evidence produced by the
real backup, migration, routing, smoke, and observation procedures. It does not
run those procedures and cannot manufacture their proof.

The inputs are:

- one absolute path to a strict `cutover-plan.json`;
- one pre-existing owner-only mode-`0700`, direct (not symlinked) evidence
  directory dedicated to that plan;
- for record mode, one absolute path to a strict step manifest and the
  mode-`0400`/`0600` Ed25519 private key for that step's owner role.

Keep the plan, step manifests, and evidence directory in the access-controlled
migration workspace. The CLI output contains aliases, progress counts,
rollback mode, and evidence-chain checksums, but never municipality UUIDs,
source records, database coordinates, evidence references, actors, or raw
errors.

Set the plan's `migrationManifestChecksum` from the final migration dry-run
summary's `result.scope.manifestChecksum`. For Core and retained features this
is the effective manifest after importer-owned `executionIdentity` has been
derived; hashing the raw source-manifest JSON is not equivalent. The final
apply summary must report the same checksum before recording
`final-migration-reconciled`.

The plan also binds three distinct Ed25519 public keys in
`ownerSigningKeys.execution`, `.approval`, and `.rollback`. Each item contains
the canonical SPKI DER bytes in base64 and their SHA-256 `keyId`. Private keys
remain in the approved secret boundary and are never placed in the plan or
journal.

## Inspect before acting

```sh
bun run operator:migration:cutover-evidence -- \
  --plan-path /absolute/reviewed/test-hromada/static-pages/cutover-plan.json \
  --evidence-directory /absolute/reviewed/test-hromada/static-pages/evidence
```

Inspection returns `planChecksum`, `nextRequiredAction`, progress counts, and
the current rollback mode. A new journal reports `backup-restored` next and
`discard-target-copy`. After traffic switches but before target writes open it
reports `switch-back-before-target-writes`. Once target writes open it reports
`reverse-reconciliation-required`; the operator never calls that state a
simple rollback.

## Record only reviewed evidence

Create a separate strict JSON manifest for the reported next action. For
example, the first step has this shape (placeholder checksums are not valid
operational evidence):

```json
{
  "version": 1,
  "planChecksum": "<64-lowercase-hex-from-inspection>",
  "municipalityKey": "test-hromada",
  "featureKey": "static-pages",
  "step": "backup-restored",
  "evidenceRef": "backup/restore-report-2026-08-02",
  "recordedAt": "2026-08-02T08:00:00.000Z",
  "recordedBy": "migration-team",
  "facts": {
    "backupArtifactChecksum": "<64-lowercase-hex>",
    "restoreVerification": "passed"
  }
}
```

Then record it:

```sh
bun run operator:migration:cutover-evidence -- \
  --plan-path /absolute/reviewed/test-hromada/static-pages/cutover-plan.json \
  --evidence-directory /absolute/reviewed/test-hromada/static-pages/evidence \
  --record-manifest-path /absolute/reviewed/test-hromada/static-pages/backup-restored.json \
  --signing-key-path /absolute/secret/cutover/execution-owner.private.pem
```

The submitted `recordedAt` must not be ahead of the host's trusted clock. The
operator replaces it with the system recording time before signing and
publishing the entry; a supplied future observation therefore cannot satisfy
the observation window. Timestamps must never move backwards, and
`observation-completed` is rejected until the trusted clock has actually
passed the plan's required interval after `target-writes-opened`.
The rehearsal approval, target-write opening, and observation completion must
be recorded by the plan's approval owner; the execution owner records all
other forward steps. The matching owner private key authenticates that role;
`recordedBy` is attribution, not sufficient authentication by itself.

Each step requires facts with literal successful outcomes and a checksum of
the underlying restricted report:

| Step | Required checked fact |
|---|---|
| `backup-restored` | backup artifact checksum and passed restore verification |
| `rehearsal-approved` | rehearsal report checksum and approved decision |
| `bulk-copy-reconciled` | matched report (only for the reviewed delta strategy) |
| `active-processes-drained` | the plan's exact process kinds and zero remaining processes |
| `dual-write-consistency-passed` | matched report (only for the reviewed dual-write strategy) |
| `maintenance-announced` | announcement checksum and audience confirmation |
| `source-writes-frozen` | write-block verification checksum and confirmed block |
| `final-migration-reconciled` | the plan's exact `migrationManifestChecksum`, migration-result checksum, and matched reconciliation report |
| `traffic-switched` | routing evidence checksum and passed route verification |
| `smoke-passed` | smoke-report checksum and unique, passed surface checks |
| `target-writes-opened` | write-verification checksum and confirmed target writes |
| `observation-completed` | observation-report checksum and decision to retain the target |

The strict schemas in
`packages/legacy-migration/src/migration-cutover-evidence-schema.ts` are the
authoritative field reference.

## Immutable journal behavior

The operator validates the entire existing chain before every inspection or
record. It rejects malformed files, checksum changes, gaps, skipped or extra
steps, a changed plan/scope, a final migration manifest checksum different from
the plan, wrong owners, strategy contradictions, duplicate smoke surfaces,
backwards timestamps, a final freeze longer than the plan's bound, and
observation shorter than the plan's read-only window.

Each stored entry wraps the checksum-chained fact with an Ed25519 signature
from the plan-bound owner key. Reads use one no-follow file handle and require
the current user's mode-`0600`, single-link inode. New entries are serialized
to a synced temporary inode and published through an exclusive hard link as
`0001.cutover-evidence.json`,
`0002.cutover-evidence.json`, and so on, with mode `0600`. Existing entries are
never replaced. Replaying the exact same step manifest is an idempotent
`already-recorded` success; changing any field of an already-recorded step is a
contradiction. Concurrent writers can therefore produce only one immutable
sequence entry.

After every step, publish the returned latest evidence checksum to the
approved external append-only/WORM evidence system. Local signatures prevent
forgery, but no local directory can by itself prove that a valid suffix was
not truncated by its owning account. The external anchor is mandatory
production evidence.

Do not edit or delete a journal to correct an operator mistake. Stop the
cutover, review its actual state and rollback mode, then issue a new reviewed
plan and empty evidence directory under the migration incident procedure.

## Deliberate boundary

This journal proves that reviewed evidence was presented in the required
order and that its explicit timing/facts satisfy the cutover plan. It does not
open or close maintenance windows, freeze legacy writes, invoke an importer,
switch DNS/routes, execute smoke tests, verify the contents behind a supplied
report checksum, or perform reverse reconciliation. Those remain separate
operator procedures and real production gates.
