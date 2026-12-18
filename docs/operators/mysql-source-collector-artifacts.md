# Encrypted MySQL source collector artifacts

The legacy MySQL collector never writes a plaintext catalog or source
candidate. Both modes publish one strict
`dosvit-legacy-mysql-encrypted-artifact/v1` JSON envelope. Its embedded
`dosvit-legacy-mysql-deletion-schedule/v1` record is the artifact's retention
manifest, so a schedule cannot be orphaned from its ciphertext.

## Security contract

- Content is encrypted with AES-256-GCM, a fresh random 96-bit nonce, and a
  128-bit authentication tag.
- The cleartext metadata checksum is authenticated as GCM associated data.
  An attacker cannot change the feature, version, plaintext evidence, key ID,
  or deletion schedule and still pass key-backed authentication.
- SHA-256 checksums cover the metadata, ciphertext, and small envelope
  evidence. These support corruption checks and exact purge confirmation; they
  are not substitutes for GCM authentication.
- The key path must be absolute. The final path component must open without
  following a symlink, name a regular file of exactly 32 raw bytes, and grant
  no group or world permissions. It must be owned by the current account and
  have one filesystem link. Mode `0400` or `0600` is acceptable.
- The output path must be absolute, absent, and inside an existing direct,
  owner-only mode-`0700` directory. An adjacent mode-`0600` temporary file receives only ciphertext,
  is synced, is published with a no-clobber hard link, and is removed before
  the directory is synced. Existing output is never replaced.
- Logs contain only status, feature/version, bounded counts, artifact IDs, and
  checksums. They never contain source rows, plaintext, key bytes, key paths,
  MySQL credentials, or output paths.

The envelope deliberately leaves these operational fields visible: artifact
ID, feature/version, creation and deletion timestamps, plaintext byte count
and SHA-256, non-secret key ID, retention-policy ID, nonce, authentication tag,
and ciphertext checksums. Do not put personal information in key or policy
identifiers.

## Key boundary

For a local rehearsal, create a private raw key without printing it:

```sh
install -d -m 0700 /absolute/private/dosvit-migration
umask 077
openssl rand 32 > /absolute/private/dosvit-migration/collector.key
chmod 0600 /absolute/private/dosvit-migration/collector.key
```

Production keys must be created and owned by the approved secret-management
process and mounted as a 32-byte file. The repository does not generate,
escrow, rotate, copy, or destroy production keys. `DOSVIT_MYSQL_COLLECTOR_ENCRYPTION_KEY_ID`
is a non-secret rotation label; it is not key material.

## Collect

Set all ordinary collector variables documented in
[`packages/legacy-migration/README.md`](../../packages/legacy-migration/README.md),
plus the four mandatory protection decisions:

```sh
DOSVIT_MYSQL_COLLECTOR_ENCRYPTION_KEY_PATH=/absolute/private/dosvit-migration/collector.key \
DOSVIT_MYSQL_COLLECTOR_ENCRYPTION_KEY_ID=migration-export-key-2026-08 \
DOSVIT_MYSQL_COLLECTOR_RETENTION_POLICY_ID=approved-rehearsal-30-days \
DOSVIT_MYSQL_COLLECTOR_DELETE_AFTER=2026-09-01T00:00:00.000Z \
DOSVIT_MYSQL_COLLECTOR_OUTPUT_PATH=/absolute/private/dosvit-migration/source-candidate.enc.json \
bun run migration:source:collect
```

The deletion timestamp must be an offset-qualified ISO timestamp later than
artifact creation. The collector preflights the key, output directory, and
no-overwrite condition before it opens MySQL, then rechecks them at publish.
There is no environment variable that restores the former plaintext writer.
The final serialized encrypted JSON has one shared 768 MiB writer/reader cap.
The accepted plaintext bound reserves space for base64 expansion and envelope
metadata, so the collector cannot publish an artifact its authenticator or
purger will later reject as oversized.

Consumers can use `decryptStoredCollectorArtifactContent` from
`@dosvit/legacy-migration/mysql-source-collector` to authenticate and decrypt
inside a trusted process. No decrypt-to-disk CLI is provided. A review or
import workflow must keep the returned content in memory or in an explicitly
approved ephemeral-memory boundary; it must not silently recreate a durable
plaintext export.

## Retention inspection and purge

Purge always authenticates the complete artifact with the supplied key before
trusting its deletion schedule. It handles one explicit local file and is a
dry-run unless `--apply` is present.

```sh
DOSVIT_MYSQL_COLLECTOR_ENCRYPTION_KEY_PATH=/absolute/private/dosvit-migration/collector.key \
bun run migration:source:purge -- \
  --artifact-path /absolute/private/dosvit-migration/source-candidate.enc.json
```

The report says `retained` or `eligible` and prints a dynamic confirmation
bound to the authenticated artifact UUID and ciphertext checksum. After the
approved deletion time, copy that exact value into a second invocation:

```sh
DOSVIT_MYSQL_COLLECTOR_ENCRYPTION_KEY_PATH=/absolute/private/dosvit-migration/collector.key \
bun run migration:source:purge -- \
  --artifact-path /absolute/private/dosvit-migration/source-candidate.enc.json \
  --apply \
  --confirm 'PURGE:<artifact-uuid>:<ciphertext-sha256>'
```

Apply refuses an early schedule, a wrong key, modified metadata/ciphertext, a
changed path identity, a loose/symlinked/multiply-linked file, or a mismatched
confirmation. It atomically renames the exact path to an unpredictable private
quarantine name, opens without following links, rechecks the same inode and
serialized checksum, unlinks it while that verified handle remains open,
requires the link count to reach zero, and syncs the directory. Record the
command's safe JSON result in the municipality's controlled cutover evidence
store.

## Limits and operator obligations

- AES-GCM protects the artifact at rest, not the live MySQL connection, process
  memory, terminal, screenshots, swap, crash dumps, or a compromised collector
  host. The implementation clears mutable key/plaintext buffers on normal
  paths, but JavaScript strings and runtime/library copies cannot be reliably
  zeroed.
- The key file and artifact directory must be on a trusted local filesystem.
  Final path components are checked against symlinks; ancestor mount and
  directory ownership and hard-link support are deployment responsibilities.
- This boundary protects the collector's generated catalog/source artifact.
  Operator-supplied Core assignment evidence, catalog reviews, object
  inventories, and certificate files keep their own handling classifications;
  this command does not encrypt or delete those inputs.
- A hard process or host crash can leave an adjacent partial `.tmp` name. It
  contains only envelope/ciphertext bytes, never the plaintext export, but the
  directory owner must inventory and disposition it with the same care as the
  intended artifact.
- A crash during an applied purge can leave authenticated ciphertext under an
  adjacent `.purge-*` quarantine name. Treat it as retained encrypted data;
  authenticate and disposition it through the incident procedure instead of
  deleting it by wildcard.
- `unlink` is logical deletion, not guaranteed physical erasure on snapshots,
  copy-on-write filesystems, replicas, backups, or recovered media. Operators
  must apply the same approved schedule to every backup or copy and record that
  evidence separately.
- The purge command is intentionally single-artifact and local-filesystem
  scoped. It is not a recursive sweeper, object-storage lifecycle controller,
  legal-hold system, or production retention-policy authority.
- Anyone holding the raw key can decrypt matching artifacts. Enforce
  least-privilege access, rotation, audit, recovery, and eventual key
  destruction outside this repository.
