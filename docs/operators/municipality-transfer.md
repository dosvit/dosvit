# Transfer one municipality from legacy DOSVIT

`migration:municipality:export` reads the legacy sources selected for one
municipality and writes a new mode-`0600` tar. The tar contains the feature
records, checksummed attachment bytes, and a manifest that maps each storage
coordinate to its archived file. Attachments are stored under
`features/<feature>/attachments/<original-filename>` when the legacy record
provides a name.
The exporter uses the object key's filename as a fallback and adds a suffix
before the extension when names collide.

Open `features/<feature>/data.json` for the exported business records. The
`records` object groups them by legacy model name. Named relations include
nested translations, galleries, and files. Shared or recursive records use
references such as `{"type":"Unit","id":"unit-2"}`, which resolve to the
record with that ID in `records.Unit`. An attachment is embedded on its
owning record. Its `path` is relative to `data.json`, and `archivePath` is
relative to the archive root. Scalar lists, such as a unit's websites, are
JSON arrays in their legacy order.

Documents expose the type label as `type.title`, the session as `sessionRel`,
and the convocation as `convocationRel`. When the legacy database stores
session and convocation values directly on a document, the exporter builds
the dictionary entries from those values and preserves the original fields.

For example, a Community Structure record in `records.Unit` can look like
this in `features/community-structure/data.json`.

```json
{
  "id": "unit-1",
  "slug": "council",
  "translations": [
    { "id": "translation-1", "lang": "uk", "title": "Рада" }
  ],
  "photo": {
    "id": "file-1",
    "filename": "Рішення ради.jpg",
    "path": "attachments/Рішення ради.jpg",
    "archivePath": "features/community-structure/attachments/Рішення ради.jpg"
  },
  "managedBy": { "type": "Unit", "id": "unit-2" }
}
```

`migration:municipality:import` checks the archive and runs the rewrite's
feature importers in dependency order. It previews named features by default.
Apply uses an already provisioned and schema-current tenant database and
uploads the archived attachment bytes to the rewrite's object storage.
The import host needs no legacy MySQL or storage access.
The importer can also read older archives that named files by checksum.

## Import a municipality TAR from the Nuxt admin

Run the tenant schema migration through the normal fleet migration process
(`0052_municipality_import_records`). The API needs the target tenant database,
its configured object store and a writable, disk-backed temporary directory.
For a maximum-size archive allow 66 GiB of free scratch space per concurrent
import. Keep successive requests for one upload on the same API replica.
The base Kubernetes deployment has one replica. Permit 8 MiB request bodies
through the admin proxy and streaming responses on `/rpc/municipality-import`.

1. Sign in to the destination municipality as an administrator with
   `municipality-features:manage`.
2. Open **Імпорт даних** in the administration menu and choose the original
   `.tar` file. Leave it packed. No source credentials are needed.
3. Check the municipality name, confirm replacement and click
   **Імпортувати дані**. Keep this tab open until the report appears.

The browser sends sequential slices of up to 8 MiB. The API writes each part
to disk before acknowledging it. The maximum archive size is 32 GiB, with
512 MiB per member. A session is bound to its administrator and municipality.
Incomplete uploads expire after ten minutes of inactivity. The API checks the
manifest, paths, member sizes, hashes and municipality alias. It deletes the
TAR after verification and removes the temporary directory on success or
failure. Proxies must stream the final response without buffering. The API sends progress and five-second heartbeats. An interrupted final response can leave the import running. Check
the audit log for `archive.replace` before retrying.

Only use an export from a trusted source. Replacement can remove current
content, links, job applications and survey responses. Back up the destination
first. Replacing public discussions removes existing consultations, acts and
comments. Replacing community units or enterprises marks the affected appeal
and petition assignments as historical. Check them after the import.
Database changes are transactional. File uploads use deterministic
keys, so a repeat import reuses matching objects. Old unreferenced stored
objects are not purged by this operation.

The admin importer reads `data.json` in batches. It keeps the latest source
records for included modules in the tenant's `municipality_import_records`
table, including references to stored attachments. The report counts source
records, including dictionaries and translations. It lists unavailable
attachments, omitted applications and partially restored modules.
`unlinkedDocumentFiles` counts distinct stored files from document Attachment
records that have no matching document attachment after import. Inspect their
source `document` references before attempting a repair.
Appeals, petitions and public discussions restore supported dictionaries
and petition help. The economic profile restores general and description
fields. De-identified submissions, votes, comments, unresolved relationships
and other fields without a matching target remain in the source records.
Core metadata is preserved there as well. The import does not provision a
tenant, change domains, enable modules, or create users.

## Export by municipality alias

From the new DOSVIT checkout, run the exporter with the legacy alias:

```sh
bun run migration:municipality:export test-hromada
```

This writes `test-hromada.tar` in the current directory. The exporter reads
Core for the municipality and its active and inactive application assignments,
then locates their databases. It derives the destination UUID using the
existing Core migration identity. Set up the legacy connections once using
the credentials below.

If the export stops with an error or you press Ctrl-C, it keeps a private
working directory alongside the intended tar. Rerun the same command to reuse completed features,
captured snapshots, and downloaded attachments. An interrupted download
restarts at the affected attachment. Saved downloads use their original
filenames under `features/<feature>/attachments/`, with suffixes for
collisions. The exporter removes the working directory after publishing the tar.

The exporter checks both legacy database naming conventions. If both names
exist for an assignment, set `DOSVIT_MYSQL_DATABASE_LAYOUT` to `app` for
`app-<alias>-<app>-<version-slug>` or `prisma1` for
`<alias>-<app>-<version-slug>@production`, according to the serving deployment.

For Budget Simulator and Links versions with a matching physical schema, the
archive also includes an import-ready envelope at
`features/<feature>/source.json`. The Links collector uses catalog foreign
keys to determine relation orientation. For other features, the exporter uses
the checked-in Prisma column and relation maps to build the object data.
The projections exclude account records and private citizen text, addresses,
and files. The command-line importer requires a native source envelope for each
feature it applies. The admin importer accepts the object data directly.

## Advanced export with an explicit plan

Create a private JSON file with the target municipality UUID, its legacy Core
alias, and one entry per authoritative source. Use exact database names and
serving versions. Legacy provisioning has used both
`app-<alias>-<legacy-module>-<version-slug>` and
`<alias>-<legacy-module>-<version-slug>@production`. Confirm the database and
storage bucket for each assignment against deployment configuration. Paths
inside the plan are relative to the plan directory unless absolute.

Choose at least one source per feature.

| Source | Data captured | What the import command needs |
| --- | --- | --- |
| `native.kind: "collector"` | A live MySQL export through the existing version-specific collector | The generated native envelope is included in the tar |
| `native.kind: "prepared"` | A reviewed, redacted feature envelope supplied as JSON | The supplied envelope and any required `decisionsPath` |
| `snapshot` | Business objects assembled from reviewed MySQL columns and joins | A native envelope must be prepared from those records before they can populate the app |

The live collector can build native envelopes for Budget Simulator
`0.0.2-beta.4`, Links `2.1.0-beta.2` and `2.1.0-beta.3`, and Static Pages
`2.1.0-beta.9` and `2.1.0-beta.10`. It takes the same reviewed catalog
manifest and Core assignment evidence as the standalone collector. Static
Pages also takes a reviewed object-coordinate inventory. Use the collector
runbook to prepare those inputs.
[Collector and evidence commands](../../packages/legacy-migration/README.md#legacy-mysql-source-collector)

Prepared Budget Simulator, Links, and Static Pages envelopes also get a
`data.json` view. For other retained features, an explicit plan can supply a
prepared native envelope for import and a MySQL projection to generate the
object view. The feature's source parser and importer define its
required record structure, decision inputs, accepted versions, and target
references. Some actor-linked history needs a reviewed privacy-safe
representation to pass the existing importer.
[Feature migration guides](../../packages/legacy-migration/README.md)

This example covers a single Links source with a native collector. Adjust
the scope to the municipality's actual assignments.

```json
{
  "municipalityId": "00000000-0000-4000-8000-000000000001",
  "municipalityKey": "test-hromada",
  "features": [
    {
      "feature": "links",
      "database": "test-hromada-links-2-1-0-beta-3@production",
      "version": "2.1.0-beta.3",
      "native": {
        "kind": "collector",
        "assignmentPath": "links-core-assignment.json",
        "reviewPath": "links-catalog-review.json"
      }
    }
  ]
}
```

For a prepared export, set `native` to
`{"kind":"prepared","sourcePath":"links.export.json"}`. Put any required
feature decisions in the file named by that feature's `decisionsPath`.

A relational snapshot for an attachment table could contain this projection.
List every physical table once, either under `tables` or in
`excludedTables`. Include the non-personal business and join tables. Use a
stable unique ordering key such as an ID or both sides of a join table.
For a table that mixes public and private rows, set
`"includeIds":{"column":"id","values":["reviewed-public-id"]}` to read only
the reviewed rows. Filter the corresponding relation tables with the same IDs
where they reference that table.

```json
{
  "snapshot": {
    "tables": [
      {
        "table": "File",
        "columns": ["id", "path", "mimetype"],
        "orderBy": ["id"],
        "attachments": [
          {
            "ownerIdColumn": "id",
            "objectKeyColumn": "path",
            "storageArea": "public-documents"
          }
        ]
      }
    ],
    "excludedTables": ["_RelayId", "UsersUser"]
  }
}
```

If the Core database is available, add
`"core":{"database":"dosvit_core","mysqlEnvPrefix":"DOSVIT_CORE_MYSQL"}`
at the top level. The export then checks the plan against all current active
and inactive Core assignments and captures the municipality registry record,
selected navigation and theme settings, and territorial-unit rows. Core
metadata in the tar is reference material. Provision the rewrite municipality
and its feature assignments before import.
[Core migration](../../migrations/legacy/core/README.md)

## Legacy connection settings

Set these variables in the repository root `.env` or export them in your
shell. Run the export command from the repository root. Use a read-only
account for the selected databases and their schema metadata.

- `DOSVIT_MYSQL_HOST`, `DOSVIT_MYSQL_PORT` (defaults to 3306)
- `DOSVIT_MYSQL_USER`, `DOSVIT_MYSQL_PASSWORD`
- `DOSVIT_MYSQL_TLS_MODE=verify-identity` and, for a private CA,
  `DOSVIT_MYSQL_TLS_CA_PATH`. `disabled` is supported for a loopback
  connection or SSH forwarding.
- If `DOSVIT_MYSQL_HOST` is an IP address, set
  `DOSVIT_MYSQL_TLS_SERVER_NAME` to the DNS name on the MySQL certificate
  to use `verify-identity`. The exporter still connects to the supplied IP.

Use `DOSVIT_MYSQL_USER` and `DOSVIT_MYSQL_PASSWORD` for the Prisma feature
databases. When `coreapi` has a different login on the same server, also set
`DOSVIT_CORE_MYSQL_USER` and `DOSVIT_CORE_MYSQL_PASSWORD`. Core reuses the Prisma
host, port, SSH, and TLS settings in this setup.

If Core runs on a separate endpoint, set `DOSVIT_CORE_MYSQL_HOST` and its own
`DOSVIT_CORE_MYSQL_*` connection settings. The Core database name defaults to
`coreapi` and can be set with `DOSVIT_CORE_MYSQL_DATABASE`.

If MySQL returns `ER_ACCESS_DENIED_ERROR` (1045), verify the username and
password with the legacy database operator. For SSH forwarding, the MySQL
account must allow connections from the bastion's address.

If Core loads and feature database discovery finds no schemas, verify that
the `DOSVIT_MYSQL_*` connection reaches the server holding the feature
databases and has `SELECT` on the municipality's schemas. If the existing
account only reads Core, configure it under `DOSVIT_CORE_MYSQL_*` and use a
feature database reader under `DOSVIT_MYSQL_*`.

### SSH forwarding

To reach MySQL through a bastion, add these settings to the same credentials
environment. Keep `DOSVIT_MYSQL_HOST` and `DOSVIT_MYSQL_PORT` set to the actual
database endpoint as seen from the bastion.

```sh
export DOSVIT_MYSQL_HOST=legacy-mysql.internal
export DOSVIT_MYSQL_PORT=3306
export DOSVIT_MYSQL_SSH_HOST=legacy-bastion.example.org
export DOSVIT_MYSQL_SSH_USER=operator
export DOSVIT_MYSQL_SSH_PORT=22
export DOSVIT_MYSQL_SSH_IDENTITY_FILE=/absolute/path/to/ssh-key
```

Only `DOSVIT_MYSQL_SSH_HOST` is required to enable SSH. It can be a host alias
from `~/.ssh/config`. OpenSSH can use an agent or a key from its normal
configuration. The bastion's verified host key must be in your SSH known hosts.
The exporter opens and closes forwarding for each MySQL connection and the
export command still takes the municipality alias. For a separate Core
connection, use the matching `DOSVIT_CORE_MYSQL_SSH_*` settings.

Use `verify-identity` to keep MySQL TLS enabled through the tunnel. If the
legacy server has no MySQL TLS, explicitly set `DOSVIT_MYSQL_TLS_MODE=disabled`.
SSH encrypts that connection as far as the bastion. Attachment downloads use
a separate HTTPS connection.

### Legacy object storage

By default, the exporter downloads linked attachments from
`https://<municipality-alias>.dosvit.org.ua/storage/<legacy-app-name>/<object-key>`.
Public storage needs no credentials. For example, Community Structure uses
`/storage/cc-structure/`. If the public route cannot serve a selected file,
the export stops before publishing the tar. Use a local copy or signed S3 for
files that are unavailable through the public route.

Set `DOSVIT_TRANSFER_ALLOW_UNAVAILABLE_ATTACHMENTS=1` for a snapshot export
that should continue when public storage returns HTTP 403 or 404. The affected
records keep their attachment metadata and HTTP status with a null file path.
The archive manifest lists those attachments under `unavailableObjects`.

Public downloads stream to disk. The exporter retries interrupted transfers
and temporary HTTP failures. Each export attachment has a 512 MiB maximum
to match the archive entry limit. The download timeout defaults to two
minutes. You can set `DOSVIT_MIGRATION_S3_MAX_OBJECT_BYTES` to a lower limit
or `DOSVIT_MIGRATION_S3_OPERATION_TIMEOUT_MS` to adjust the timeout.

To use signed S3 downloads, set
`DOSVIT_MIGRATION_SOURCE_S3_ENDPOINT`, `DOSVIT_MIGRATION_SOURCE_S3_REGION`,
`DOSVIT_MIGRATION_SOURCE_S3_ACCESS_KEY`, and
`DOSVIT_MIGRATION_SOURCE_S3_SECRET_KEY`. Setting both keys selects S3. The
exporter derives each feature's bucket from the legacy runtime convention
`<municipality-alias>-<legacy-app-name>`.
For example, Community Structure for `test-hromada` uses `test-hromada-cc-structure`.
If the legacy deployment sets `S3_PREFIX`, pass the same value, including any
trailing hyphen, as `DOSVIT_MIGRATION_SOURCE_S3_BUCKET_PREFIX`.

For a custom bucket or a feature that reads from multiple buckets, supply
`DOSVIT_MIGRATION_SOURCE_S3_<FEATURE>_BUCKETS_JSON` as a map from storage areas
to actual bucket names. Use uppercase underscores in `<FEATURE>`.
`DOSVIT_MIGRATION_SOURCE_S3_BUCKETS_JSON` applies the same explicit map to
all features without a feature-specific map. The exporter fetches only the
coordinates referenced by the selected records. For an attachment already collected
outside S3, a feature can supply `localObjects` entries with exactly
`storageArea`, `objectKey`, and `path`.

Keep source credentials out of any explicit plan. Exclude accounts, credentials,
personal submissions and attachments containing personal data when reviewing
projections and prepared envelopes. The exporter rejects known structured
personal fields. Review free text, JSON values and document contents as part
of preparing the inputs. Use protected storage for the resulting tar and
working directory. The tar contains the actual data and file bytes.

For an explicit plan, pass `--plan /private/test-hromada/plan.json` and
`--output /private/test-hromada/transfer.tar` in place of the alias.

Each MySQL database is read in its own repeatable-read transaction. Use a
write freeze or a consistent restored source for the final transfer if the
features and their storage must represent the same cutover point.

## Preview and apply

```sh
bun run migration:municipality:import \
  --archive /private/test-hromada/transfer.tar --municipality test-hromada
```

By default this previews every archived feature. If one has only
`data.json`, it reports the feature that still needs a native
envelope. Repeat `--feature KEY` to explicitly select a subset.

To apply, set `DOSVIT_MIGRATION_TENANT_DATABASE_URL` for the destination.
Set `DOSVIT_PLATFORM_DATABASE_URL` for importers that verify Core assignments
or geography. For features that write attachments, set
`DOSVIT_MIGRATION_TARGET_S3_ENDPOINT`, `DOSVIT_MIGRATION_TARGET_S3_REGION`,
`DOSVIT_MIGRATION_TARGET_S3_ACCESS_KEY`,
`DOSVIT_MIGRATION_TARGET_S3_SECRET_KEY`, and
`DOSVIT_MIGRATION_TARGET_S3_BUCKET`.

```sh
bun run migration:municipality:import \
  --archive /private/test-hromada/transfer.tar \
  --municipality test-hromada --apply
```

Apply previews the selected features, verifies the target database identity,
and reconciles each feature as it commits. If a later feature fails, keep the
same archive and retry after fixing the target issue. Completed features
reconcile on retry. A changed snapshot needs a fresh target under the
existing migration checkpoint rules.
