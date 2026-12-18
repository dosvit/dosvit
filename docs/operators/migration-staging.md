# Migration staging inspection and reset

## Purpose

Municipality imports now persist transformed pages in
`legacy_migration_staged_records` and mark the final extracted checkpoint
`ready`. Live feature rows change only during the final transaction-wide
promotion and matching reconciliation. This command inspects that temporary
state and, when an operator deliberately abandons an incomplete attempt,
removes only its staging rows and checkpoint.

It is not a rollback for a completed import and does not delete live feature
rows, identity mappings, audit events, or copied objects.

## Read-only inspection

Supply the exact reviewed retained-feature manifest by absolute path. Supply
the tenant URL through the dedicated environment variable so credentials are
not accepted as command arguments.

```sh
export DOSVIT_MIGRATION_STAGING_TENANT_DATABASE_URL='<from-secret-store>'
bun run operator:migration:staging -- \
  --manifest-path /absolute/reviewed/municipality-feature.migration.json
```

Inspection is the default; there is no `--inspect` or fleet-wide mode. The
command starts a PostgreSQL read-only transaction, acquires the same
municipality/feature advisory lock as import staging and promotion, and
requires exactly one `dosvit_tenant_identity.municipality_id` equal to the
manifest municipality ID.

The JSON result contains only municipality alias, feature key, status,
revision, counts, manifest checksums, cursor presence, ordinal consistency,
and staging consistency. It never contains the tenant URL or database name,
manifest path, UUID, cursor value, mapping key, legacy/target identity, staged
JSON, or raw PostgreSQL error. Preserve the inspection JSON with the migration
rehearsal evidence; do not substitute an ad-hoc SQL query.

Interpret the consistency fields before considering reset:

- `manifestMatches` compares the reviewed manifest with the checkpoint.
- `ordinalSequenceValid` requires staged ordinals to be exactly `0..count-1`.
- `stagingConsistent` additionally requires staged count to equal loaded count,
  `ready`/`completed` to have no cursor, and `completed` to have no staged rows.

## Guarded reset

Reset is justified only when a `running` or `ready` attempt is deliberately
abandoned—for example, its immutable source or reviewed transform input must
be replaced. Stop retrying the importer, capture the read-only inspection, and
review the exact checkpoint revision and prior manifest checksum.

```sh
export DOSVIT_MIGRATION_STAGING_TENANT_DATABASE_URL='<from-secret-store>'
bun run operator:migration:staging -- \
  --manifest-path /absolute/reviewed/municipality-feature.migration.json \
  --reset \
  --expected-revision 3 \
  --prior-manifest-checksum '<64-lowercase-hex-from-inspection>' \
  --confirm 'RESET:<municipality-key>:<feature-key>:3'
```

The confirmation is dynamic and exact. For municipality `test-veselka`,
feature `links`, revision `3`, it is `RESET:test-veselka:links:3`. Quoting a
different revision, case, municipality, or feature fails before database
mutation.

Inside one transaction the command:

1. takes the scope advisory lock;
2. rechecks tenant identity;
3. locks the checkpoint row;
4. requires status `running` or `ready`;
5. compares the exact expected revision and prior manifest checksum;
6. deletes the scope's staged rows and checkpoint; and
7. commits both deletions together.

Any failed guard or database error rolls the transaction back. A missing,
changed, unsupported, or `completed` checkpoint is never deleted. Run the
default inspection again after success and retain its `absent` result before
starting a new rehearsal.

## Refusal and escalation

- `completed`: reconcile or plan an explicit compensating migration; this tool
  cannot reset it.
- tenant identity mismatch: stop and correct the selected database URL.
- revision or checksum conflict: discard the command, inspect again, and
  review the newer evidence.
- inconsistent staging: retain the inspection and associated importer logs;
  reset only after the migration owner confirms the incomplete attempt is no
  longer needed.
- unknown/Core/identity manifest: use the bounded operator workflow for that
  migration family; this command accepts retained municipality features only.

Failures are code-only JSON on stderr with a nonzero exit. Database errors and
credentials are intentionally not serialized.
