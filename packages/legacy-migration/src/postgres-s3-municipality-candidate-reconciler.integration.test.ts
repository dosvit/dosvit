import { createHash, randomUUID } from 'node:crypto'
import {
  databaseContentFingerprintPolicy,
  fingerprintDatabaseRelationContent,
  fingerprintDatabaseSchema,
  municipalityTenantSchemaFingerprintPolicy,
} from '@dosvit/database/database-content-fingerprint'
import { provisionMunicipalityDatabaseRoles } from '@dosvit/database/database-role-provisioner'
import { deriveDatabaseSchemaExpectationFromAppliedMigrations } from '@dosvit/database/database-schema-expectation'
import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { checksumExpectedMunicipalityCandidateImportRoleSeal } from '@dosvit/database/municipality-candidate-import-role-model'
import { Client, escapeIdentifier, escapeLiteral } from 'pg'
import { describe, expect, it } from 'vitest'
import {
  checksumMunicipalityFreshTargetBundle,
  municipalityMigrationCatalogChecksum,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'
import { createMunicipalityCandidateObjectConditionalS3Client } from './municipality-candidate-object-conditional-s3'
import {
  createPostgresMunicipalityCandidateObjectResetGuard,
  type MunicipalityCandidateObjectResetGuard,
} from './municipality-candidate-object-reset'
import { createMunicipalityFeatureImportResult } from './municipality-feature-import-receipt'
import {
  createPostgresMunicipalityFreshTargetAttemptLease,
  type MunicipalityFreshTargetAttemptLeaseInput,
} from './municipality-fresh-target-attempt-lease'
import {
  checksumMunicipalityTenantMigrationPlan,
  type MunicipalityTenantMigration,
} from './postgres-municipality-blue-green-admission'
import {
  createPostgresS3MunicipalityCandidateReconciler,
  type PostgresS3MunicipalityCandidateReconciler,
} from './postgres-s3-municipality-candidate-reconciler'
import type { LegacyS3ListPage } from './s3-object-transfer'
import { createBunLegacyS3BucketClient } from './s3-object-transfer/s3-bucket-client'

const checksum = (value: string): string =>
  createHash('sha256').update(value).digest('hex')
const sha256 = (value: Uint8Array): string =>
  createHash('sha256').update(value).digest('hex')
const timestamp = '2026-08-02T00:00:00.000Z'

const local = loadLocalDatabaseConfig()
const adminConfig = {
  connectionString: buildDatabaseUrl(local, local.admin),
  connectionTimeoutMillis: 5_000,
}
const s3Connection = {
  endpoint: process.env.DOSVIT_S3_ENDPOINT ?? 'http://127.0.0.1:7070',
  accessKeyId: process.env.DOSVIT_S3_ACCESS_KEY ?? 'dosvit-local-access-key',
  secretAccessKey:
    process.env.DOSVIT_S3_SECRET_KEY ??
    'dosvit-local-secret-key-not-for-production',
  region: process.env.DOSVIT_S3_REGION ?? 'us-east-1',
  bucket: process.env.DOSVIT_S3_BUCKET ?? 'dosvit-local-images',
  operationTimeoutMs: 5_000,
} as const

const platformSchema = `
  create table municipalities (
    id uuid primary key,
    key text not null,
    logto_organization_id text
  );
  create table tenant_databases (
    municipality_id uuid not null,
    cluster_key text not null,
    database_name text not null,
    database_owner text not null,
    database_role text not null,
    status text not null,
    updated_at timestamptz not null
  );
  create table municipality_features (
    municipality_id uuid not null,
    feature_key text not null,
    enabled boolean not null,
    revision integer not null
  );
  create table municipality_legacy_routes (
    id uuid primary key,
    municipality_id uuid not null,
    feature_key text not null,
    from_path text not null,
    to_path text not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
  );
  create table legacy_migration_checkpoints (
    scope_id text primary key,
    manifest_checksum text not null,
    revision integer not null,
    status text not null,
    cursor text,
    extracted_record_count integer not null,
    loaded_record_count integer not null,
    source_checksum text not null,
    target_checksum text not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
  );
  create table platform_audit_events (
    id uuid primary key,
    municipality_id uuid not null,
    action text not null,
    details jsonb not null,
    occurred_at timestamptz not null
  );
`

const candidateSchema = `
  create schema drizzle;
  create table drizzle.__drizzle_migrations (
    id serial primary key,
    hash text not null,
    created_at bigint not null
  );
  create table dosvit_tenant_identity (
    municipality_id uuid primary key,
    database_name text not null
  );
  create table legacy_migration_checkpoints (
    scope_id text primary key,
    manifest_checksum text not null,
    revision integer not null,
    status text not null,
    cursor text,
    extracted_record_count integer not null,
    loaded_record_count integer not null,
    source_checksum text not null,
    target_checksum text not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
  );
  create table legacy_migration_staged_records (scope_id text not null);
  create table legacy_identity_mappings (
    mapping_key text primary key,
    scope_id text not null,
    target_id uuid not null,
    entity_type text not null,
    legacy_id text not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
  );
  create table legacy_actor_source_mappings (
    mapping_key text primary key,
    scope_id text not null,
    source_key text not null,
    target_actor_id uuid not null,
    manifest_checksum text not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
  );
  create table audit_events (
    id uuid primary key,
    municipality_id uuid not null,
    feature_key text not null,
    action text not null,
    actor_type text not null,
    actor_id uuid,
    actor_subject text,
    actor_organization_id text,
    actor_display_name text,
    system_actor text,
    request_id text,
    target_type text,
    target_id text,
    details jsonb not null,
    occurred_at timestamptz not null,
    recorded_at timestamptz not null
  );
  create table links_external_links (
    id uuid primary key,
    label text not null,
    url text not null
  );
`

const cleanReferenceRelations = [
  { schema: 'public', name: 'audit_events' },
  { schema: 'public', name: 'dosvit_tenant_identity' },
  { schema: 'public', name: 'legacy_actor_source_mappings' },
  { schema: 'public', name: 'legacy_identity_mappings' },
  { schema: 'public', name: 'legacy_migration_checkpoints' },
  { schema: 'public', name: 'legacy_migration_staged_records' },
] as const

type Fixture = {
  readonly bundle: ReturnType<typeof parseMunicipalityFreshTargetBundle>
  readonly bundleChecksum: string
  readonly imports: readonly ReturnType<
    typeof createMunicipalityFeatureImportResult
  >[]
  readonly leaseInput: MunicipalityFreshTargetAttemptLeaseInput
  readonly reconciler: PostgresS3MunicipalityCandidateReconciler
  readonly platform: Client
  readonly candidate: Client
  readonly objects: ReturnType<
    typeof createMunicipalityCandidateObjectConditionalS3Client
  >
  readonly resetGuard: MunicipalityCandidateObjectResetGuard
}

const insertCheckpoint = async (
  client: Client,
  input: {
    readonly scopeId: string
    readonly manifestChecksum: string
    readonly evidenceKey: string
  },
): Promise<void> => {
  await client.query({
    text: `
      insert into legacy_migration_checkpoints (
        scope_id, manifest_checksum, revision, status, cursor,
        extracted_record_count, loaded_record_count, source_checksum,
        target_checksum, created_at, updated_at
      ) values ($1, $2, 1, 'completed', null, 1, 1, $3, $4, $5, $5)
    `,
    values: [
      input.scopeId,
      input.manifestChecksum,
      checksum(`${input.evidenceKey}-source`),
      checksum(`${input.evidenceKey}-target`),
      timestamp,
    ],
  })
}

const withFixture = async (
  enabled: boolean,
  run: (fixture: Fixture) => Promise<void>,
): Promise<void> => {
  const suffix = randomUUID().replaceAll('-', '').slice(0, 10)
  const platformDatabase = `bgp_${suffix}`
  const candidateDatabase = `bgc_${suffix}`
  const referenceDatabase = `bgr_${suffix}`
  const candidateDatabaseOwner = `bgco_${suffix}`
  const candidatePreviewRole = `bgcp_${suffix}`
  const candidateWritableRole = `bgcw_${suffix}`
  const candidateImportRole = `bgci_${suffix}`
  const municipalityId = randomUUID()
  const createdDatabases = [
    platformDatabase,
    candidateDatabase,
    referenceDatabase,
  ]
  const createdRoles = [
    candidateImportRole,
    candidatePreviewRole,
    candidateWritableRole,
    candidateDatabaseOwner,
  ]
  let publicConnectDatabases: readonly string[] = []
  const admin = new Client(adminConfig)
  const platformConfig = {
    connectionString: buildDatabaseUrl(local, {
      ...local.admin,
      database: platformDatabase,
    }),
    connectionTimeoutMillis: 5_000,
  }
  const candidateConfig = {
    connectionString: buildDatabaseUrl(local, {
      ...local.admin,
      database: candidateDatabase,
    }),
    connectionTimeoutMillis: 5_000,
  }
  const referenceConfig = {
    connectionString: buildDatabaseUrl(local, {
      ...local.admin,
      database: referenceDatabase,
    }),
    connectionTimeoutMillis: 5_000,
  }
  const platform = new Client(platformConfig)
  const candidate = new Client(candidateConfig)
  const reference = new Client(referenceConfig)
  const baseObjects = createBunLegacyS3BucketClient(s3Connection)
  const objects = createMunicipalityCandidateObjectConditionalS3Client(
    s3Connection,
    { baseClient: baseObjects },
  )
  await admin.connect()
  try {
    const publicConnections = await admin.query<{
      readonly databaseName: string
    }>(`
      select database.datname as "databaseName"
      from pg_database database
      cross join lateral aclexplode(
        coalesce(database.datacl, acldefault('d', database.datdba))
      ) privilege
      where database.datallowconn and not database.datistemplate
        and privilege.grantee = 0
        and privilege.privilege_type = 'CONNECT'
      order by database.datname
    `)
    publicConnectDatabases = publicConnections.rows.map(
      ({ databaseName }) => databaseName,
    )
    for (const database of publicConnectDatabases) {
      await admin.query(
        `revoke connect on database ${escapeIdentifier(database)} from public`,
      )
    }
    await admin.query(
      `create role ${escapeIdentifier(candidateDatabaseOwner)} with nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls`,
    )
    await admin.query(
      `create role ${escapeIdentifier(candidateWritableRole)} with login password ${escapeLiteral(`Initial-Writable-${suffix}-Secret-2026!`)} noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls`,
    )
    for (const database of createdDatabases) {
      await admin.query(
        database === candidateDatabase || database === referenceDatabase
          ? `create database ${escapeIdentifier(database)} with owner ${escapeIdentifier(candidateDatabaseOwner)}`
          : `create database ${escapeIdentifier(database)}`,
      )
      await admin.query(
        `revoke connect on database ${escapeIdentifier(database)} from public`,
      )
    }
    await Promise.all([
      platform.connect(),
      candidate.connect(),
      reference.connect(),
    ])
    await Promise.all([
      platform.query(platformSchema),
      candidate.query(candidateSchema),
      reference.query(candidateSchema),
    ])

    const tenantMigrationPlan: readonly MunicipalityTenantMigration[] = [
      {
        id: '0000_fixture',
        timestamp: 1_754_000_000_000,
        checksum: checksum('fixture-tenant-migration'),
      },
    ]
    await reference.query({
      text: `insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)`,
      values: [
        tenantMigrationPlan[0]?.checksum,
        tenantMigrationPlan[0]?.timestamp,
      ],
    })
    const expectedCandidateSchema =
      await deriveDatabaseSchemaExpectationFromAppliedMigrations(
        reference,
        tenantMigrationPlan,
        municipalityTenantSchemaFingerprintPolicy,
        {
          candidateDatabaseName: candidateDatabase,
          requiredEmptyRelations: cleanReferenceRelations,
        },
      )
    // The clean reference must model the candidate owner's schema inventory,
    // but the owner is bound to exactly one database before provisioning.
    await reference.query('alter schema public owner to current_user')
    await admin.query(
      `alter database ${escapeIdentifier(referenceDatabase)} owner to ${escapeIdentifier(local.admin.owner)}`,
    )
    const roleProvisioning = await provisionMunicipalityDatabaseRoles({
      candidateAdmin: candidateConfig,
      expectedDatabaseName: candidateDatabase,
      expectedDatabaseOwner: candidateDatabaseOwner,
      previewRole: candidatePreviewRole,
      writableRole: candidateWritableRole,
      importRole: candidateImportRole,
      credentialSink: {
        stage: () => ({
          receipt: `${candidateDatabase}:role-credentials:staged`,
        }),
        activate: () => undefined,
        abort: () => undefined,
      },
    })
    const importRoleEvidence = roleProvisioning.importRolePrivilegeEvidence
    if (!importRoleEvidence) {
      throw new Error('Candidate import role was not provisioned')
    }
    const coreManifest = checksum('core-manifest')
    const identityManifest = checksum('identity-manifest')
    const linksManifest = checksum('links-manifest')
    const bundle = parseMunicipalityFreshTargetBundle({
      kind: 'dosvit-municipality-fresh-target/v1',
      municipalityId,
      municipalityKey: `fixture-${suffix}`,
      logtoOrganizationId: `org_${suffix}`,
      catalogVersion: 1,
      catalogChecksum: municipalityMigrationCatalogChecksum,
      currentRoute: {
        clusterKey: 'local-primary',
        databaseName: `source_${suffix}`,
        databaseOwner: `source_${suffix}_owner`,
        databaseRole: `source_${suffix}_app`,
        updatedAt: timestamp,
      },
      candidateRoute: {
        clusterKey: 'local-primary',
        databaseName: candidateDatabase,
        databaseOwner: candidateDatabaseOwner,
        databaseRole: candidatePreviewRole,
      },
      candidateWritableRole,
      candidateRolePrivilegeChecksum:
        roleProvisioning.privilegeEvidence.fingerprintChecksum,
      candidateImportRole,
      candidateImportRolePrivilegeChecksum:
        importRoleEvidence.fingerprintChecksum,
      candidateImportRoleSealChecksum:
        checksumExpectedMunicipalityCandidateImportRoleSeal({
          databaseName: candidateDatabase,
          databaseOwner: candidateDatabaseOwner,
          importRole: candidateImportRole,
        }),
      runtimeFleetAuthorityChecksum: checksum('runtime-fleet-authorities'),
      candidateSchema: expectedCandidateSchema,
      tenantMigrationPlan: {
        checksum: checksumMunicipalityTenantMigrationPlan(tenantMigrationPlan),
        migrationCount: tenantMigrationPlan.length,
        tailMigrationId: tenantMigrationPlan[0]?.id,
      },
      core: {
        manifestChecksum: coreManifest,
        reconciliationChecksum: checksum('core-reconciliation'),
        completionEvidenceChecksum: checksum('core-completion'),
      },
      identity: {
        manifestChecksum: identityManifest,
        reconciliationChecksum: checksum('identity-reconciliation'),
        completionEvidenceChecksum: checksum('identity-completion'),
      },
      municipalityAuthority: {
        featureKey: 'core-shell',
        manifestChecksum: coreManifest,
        cutoverPlanChecksum: checksum('core-cutover'),
        writeOpenApprovalKey: {
          keyId: checksum('core-key'),
          publicKeySpkiBase64: 'ZmFrZQ==',
        },
      },
      identityAuthority: {
        featureKey: 'identity',
        manifestChecksum: checksum('identity-manifest'),
        cutoverPlanChecksum: checksum('identity-cutover'),
        writeOpenApprovalKey: {
          keyId: checksum('identity-key'),
          publicKeySpkiBase64: 'ZmFrZQ==',
        },
      },
      featureAssignments: enabled
        ? [{ featureKey: 'links', enabled: true, revision: 1 }]
        : [],
      featureManifests: enabled
        ? [
            {
              featureKey: 'links',
              manifestChecksum: linksManifest,
              cutoverPlanChecksum: checksum('links-cutover'),
              writeOpenApprovalKey: {
                keyId: checksum('links-key'),
                publicKeySpkiBase64: 'ZmFrZQ==',
              },
            },
          ]
        : [],
      allowedBaselineRows: [{ table: 'dosvit_tenant_identity', rowCount: 1 }],
      objectNamespace: {
        kind: 'empty-production-prefix',
        bucket: s3Connection.bucket,
        prefix: `originals/${municipalityId}/`,
      },
      cutover: { strategy: 'short-write-freeze', maximumFreezeMinutes: 30 },
    })
    const bundleChecksum = checksumMunicipalityFreshTargetBundle(bundle)

    await platform.query({
      text: 'insert into municipalities values ($1, $2, $3)',
      values: [
        municipalityId,
        bundle.municipalityKey,
        bundle.logtoOrganizationId,
      ],
    })
    await platform.query({
      text: `insert into tenant_databases values ($1, $2, $3, $4, $5, 'ready', $6)`,
      values: [
        municipalityId,
        bundle.currentRoute.clusterKey,
        bundle.currentRoute.databaseName,
        bundle.currentRoute.databaseOwner,
        bundle.currentRoute.databaseRole,
        timestamp,
      ],
    })
    if (enabled) {
      await platform.query({
        text: `insert into municipality_features values ($1, 'links', true, 1)`,
        values: [municipalityId],
      })
      await platform.query({
        text: `insert into municipality_legacy_routes values (
          $2, $1, 'links', '/legacy-links', '/links', $3, $3
        )`,
        values: [municipalityId, randomUUID(), timestamp],
      })
    }
    await insertCheckpoint(platform, {
      scopeId: `${municipalityId}/core-shell`,
      manifestChecksum: coreManifest,
      evidenceKey: 'core',
    })

    await candidate.query({
      text: `insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)`,
      values: [
        tenantMigrationPlan[0]?.checksum,
        tenantMigrationPlan[0]?.timestamp,
      ],
    })
    await candidate.query({
      text: 'insert into dosvit_tenant_identity values ($1, $2)',
      values: [municipalityId, candidateDatabase],
    })
    await insertCheckpoint(candidate, {
      scopeId: `${municipalityId}/identity`,
      manifestChecksum: identityManifest,
      evidenceKey: 'identity',
    })
    await candidate.query({
      text: `insert into legacy_actor_source_mappings values (
        'identity:fixture', $1, 'subject:fixture', $2, $3, $4, $4
      )`,
      values: [
        `${municipalityId}/identity`,
        randomUUID(),
        identityManifest,
        timestamp,
      ],
    })
    await candidate.query({
      text: `insert into audit_events values (
        $1, $2, 'identity', 'identity.legacy-import.completed', 'system',
        null, null, null, null, 'legacy-migration', null, null, null,
        '{}'::jsonb, $3, $3
      )`,
      values: [randomUUID(), municipalityId, timestamp],
    })

    const imports: ReturnType<typeof createMunicipalityFeatureImportResult>[] =
      []
    if (enabled) {
      const evidence = {
        extractedRecordCount: 1,
        loadedRecordCount: 1,
        sourceChecksum: checksum('links-source'),
        targetChecksum: checksum('links-target'),
      }
      await insertCheckpoint(candidate, {
        scopeId: `${municipalityId}/links`,
        manifestChecksum: linksManifest,
        evidenceKey: 'links',
      })
      const linkId = randomUUID()
      await candidate.query({
        text: `insert into links_external_links values ($1, 'Council', 'https://example.test')`,
        values: [linkId],
      })
      await candidate.query({
        text: `insert into legacy_identity_mappings values (
          'links:fixture', $2, $1, 'link', 'legacy-link', $3, $3
        )`,
        values: [linkId, `${municipalityId}/links`, timestamp],
      })
      await candidate.query({
        text: `insert into audit_events values (
          $1, $2, 'links', 'links.legacy-import.completed', 'system',
          null, null, null, null, 'legacy-migration', null, 'link', $3,
          '{}'::jsonb, $4, $4
        )`,
        values: [randomUUID(), municipalityId, linkId, timestamp],
      })
      imports.push(
        createMunicipalityFeatureImportResult({
          invocation: { featureKey: 'links', manifestChecksum: linksManifest },
          evidence,
        }),
      )
      await baseObjects.put(
        `${bundle.objectNamespace.prefix}links/logo.bin`,
        new TextEncoder().encode('fixture-object'),
        'application/octet-stream',
      )
    }

    const attemptLease =
      createPostgresMunicipalityFreshTargetAttemptLease(platformConfig)
    const leaseInput = {
      municipalityId,
      bundleChecksum,
      candidateDatabaseName: candidateDatabase,
    }
    const reconciler = createPostgresS3MunicipalityCandidateReconciler({
      platform: platformConfig,
      candidate: candidateConfig,
      attemptLease,
      tenantMigrationPlan,
      objects: {
        client: objects,
        maximumBytes: 1_024 * 1_024,
        maximumObjectBytes: 1_024 * 1_024,
        maximumObjects: 100,
      },
      postgres: { maximumBytes: 16 * 1_024 * 1_024, maximumRows: 10_000 },
    })
    const resetGuard =
      createPostgresMunicipalityCandidateObjectResetGuard(platformConfig)
    await attemptLease.withImportAttempt(leaseInput, async () =>
      run({
        bundle,
        bundleChecksum,
        imports,
        leaseInput,
        reconciler,
        platform,
        candidate,
        objects,
        resetGuard,
      }),
    )
  } finally {
    const prefix = `originals/${municipalityId}/`
    let cursor: string | null = null
    do {
      const page: LegacyS3ListPage = await baseObjects
        .listPage(prefix, cursor)
        .catch(() => ({ items: [], nextCursor: null }))
      for (const item of page.items) {
        const body = await baseObjects.read(item.objectKey, 1_024 * 1_024)
        if (body) {
          await objects.deleteIfUnchanged({
            objectKey: item.objectKey,
            byteSize: body.byteLength,
            sha256: sha256(body),
          })
        }
      }
      cursor = page.nextCursor
    } while (cursor !== null)
    await Promise.all([
      platform.end().catch(() => undefined),
      candidate.end().catch(() => undefined),
      reference.end().catch(() => undefined),
    ])
    for (const database of [...createdDatabases].reverse()) {
      await admin.query({
        text: `
          select pg_terminate_backend(pid) from pg_stat_activity
          where datname = $1 and pid <> pg_backend_pid()
        `,
        values: [database],
      })
      await admin.query(`drop database if exists ${escapeIdentifier(database)}`)
    }
    for (const role of createdRoles) {
      await admin.query(`drop role if exists ${escapeIdentifier(role)}`)
    }
    const remainingPublicConnectDatabases = await admin.query<{
      readonly databaseName: string
    }>({
      text: `
        select datname as "databaseName" from pg_database
        where datname = any($1::text[])
      `,
      values: [[...publicConnectDatabases]],
    })
    for (const { databaseName } of remainingPublicConnectDatabases.rows) {
      await admin.query(
        `grant connect on database ${escapeIdentifier(databaseName)} to public`,
      )
    }
    await admin.end()
  }
}

const sourceInput = (fixture: Fixture) => ({
  bundle: fixture.bundle,
  bundleChecksum: fixture.bundleChecksum,
  imports: fixture.imports,
  importRoleExpectation: { kind: 'open' as const },
})

describe('real PostgreSQL + Versity municipality candidate reconciliation', () => {
  it('binds enabled-feature evidence and replays identically after preview activation', async () => {
    await withFixture(true, async (fixture) => {
      const source = await fixture.reconciler.reconcile(sourceInput(fixture))
      expect(source).toMatchObject({
        verdict: 'matched',
        featureManifests: [
          {
            featureKey: 'links',
            manifestChecksum:
              fixture.bundle.featureManifests[0]?.manifestChecksum,
          },
        ],
      })
      const routeUpdatedAt = '2026-08-02T00:01:00.000Z'
      await fixture.platform.query({
        text: `
          update tenant_databases set cluster_key = $2, database_name = $3,
            database_owner = $4, database_role = $5, updated_at = $6
          where municipality_id = $1
        `,
        values: [
          fixture.bundle.municipalityId,
          fixture.bundle.candidateRoute.clusterKey,
          fixture.bundle.candidateRoute.databaseName,
          fixture.bundle.candidateRoute.databaseOwner,
          fixture.bundle.candidateRoute.databaseRole,
          routeUpdatedAt,
        ],
      })
      const active = await fixture.reconciler.reconcile({
        ...sourceInput(fixture),
        routeExpectation: { kind: 'active-preview', routeUpdatedAt },
      })
      expect(active).toEqual(source)
    })
  })

  it('reconciles an identity-only municipality without invoking a feature importer', async () => {
    await withFixture(false, async (fixture) => {
      await expect(
        fixture.reconciler.reconcile(sourceInput(fixture)),
      ).resolves.toMatchObject({ verdict: 'matched', featureManifests: [] })
    })
  })

  it('binds executable DDL and rejects unapproved schemas, relations, and extensions', async () => {
    await withFixture(true, async (fixture) => {
      const input = sourceInput(fixture)
      const baseline = await fixture.reconciler.reconcile(input)

      await expect(
        deriveDatabaseSchemaExpectationFromAppliedMigrations(
          fixture.candidate,
          [],
          municipalityTenantSchemaFingerprintPolicy,
          {
            candidateDatabaseName: fixture.bundle.candidateRoute.databaseName,
            requiredEmptyRelations: cleanReferenceRelations,
          },
        ),
      ).rejects.toThrow('separately migrated reference database')

      await fixture.candidate.query(
        'create temporary table fingerprint_page_probe (value text not null)',
      )
      await fixture.candidate.query(
        `insert into fingerprint_page_probe select 'duplicate' from generate_series(1, 130)`,
      )
      await expect(
        fingerprintDatabaseRelationContent({
          algorithm: 'sha256',
          client: fixture.candidate,
          maximumBytes: 100_000,
          maximumPageRows: 7,
          maximumRowBytes: 1_000,
          maximumRows: 200,
          relation: 'fingerprint_page_probe',
          schema: 'pg_temp',
        }),
      ).resolves.toMatchObject({ rowCount: 130 })
      await fixture.candidate.query('drop table fingerprint_page_probe')

      await expect(
        fingerprintDatabaseSchema(fixture.candidate, {
          ...databaseContentFingerprintPolicy,
          limits: {
            ...databaseContentFingerprintPolicy.limits,
            maximumSchemas: 1,
          },
        }),
      ).rejects.toThrow('schema inventory exceeded')

      await fixture.candidate.query(
        `select nextval('drizzle.__drizzle_migrations_id_seq')`,
      )
      const sequenceDrift = await fixture.reconciler.reconcile(input)
      expect(sequenceDrift.databaseChecksum).not.toBe(baseline.databaseChecksum)
      await fixture.candidate.query(
        `select setval('drizzle.__drizzle_migrations_id_seq', 1, true)`,
      )

      await fixture.candidate.query(`
        alter table links_external_links
          add column schema_probe text default 'fixture',
          add constraint links_external_links_schema_probe_check
            check (schema_probe is null or length(schema_probe) > 0);
        create index links_external_links_schema_probe_index
          on links_external_links (schema_probe);
      `)
      await expect(fixture.reconciler.reconcile(input)).rejects.toThrow(
        /schemaObjects component differs|Candidate import role does not preserve the reviewed executor boundary/u,
      )
      await fixture.candidate.query(
        'alter table links_external_links drop column schema_probe',
      )

      await fixture.candidate.query(`
        create function dosvit_fixture_schema_probe()
        returns trigger language plpgsql as $$
        begin
          return new;
        end
        $$;
        create trigger links_external_links_schema_probe_trigger
          before update on links_external_links
          for each row execute function dosvit_fixture_schema_probe();
      `)
      await expect(fixture.reconciler.reconcile(input)).rejects.toThrow(
        /schemaObjects component differs|Candidate import role does not preserve the reviewed executor boundary/u,
      )
      await fixture.candidate.query(`
        create or replace function dosvit_fixture_schema_probe()
        returns trigger language plpgsql as $$
        begin
          perform 1;
          return new;
        end
        $$;
      `)
      await expect(fixture.reconciler.reconcile(input)).rejects.toThrow(
        /schemaObjects component differs|Candidate import role does not preserve the reviewed executor boundary/u,
      )
      await fixture.candidate.query(`
        drop trigger links_external_links_schema_probe_trigger
          on links_external_links;
        drop function dosvit_fixture_schema_probe();
      `)

      await fixture.candidate.query(`
        create type dosvit_fixture_schema_enum as enum ('one', 'two');
        create domain dosvit_fixture_schema_domain as text
          check (length(value) > 0);
      `)
      await expect(fixture.reconciler.reconcile(input)).rejects.toThrow(
        'schemaObjects component differs',
      )
      await fixture.candidate.query(`
        drop domain dosvit_fixture_schema_domain;
        drop type dosvit_fixture_schema_enum;
      `)

      await fixture.candidate.query(
        'grant select on links_external_links to public',
      )
      const normalizedRuntimeGrant = await fixture.reconciler.reconcile(input)
      expect(normalizedRuntimeGrant.databaseChecksum).toBe(
        baseline.databaseChecksum,
      )
      await fixture.candidate.query(
        'revoke select on links_external_links from public',
      )

      await fixture.candidate.query(`
        alter default privileges in schema public
          grant select on tables to public;
      `)
      await expect(fixture.reconciler.reconcile(input)).rejects.toThrow(
        'Candidate import role does not preserve the reviewed executor boundary',
      )
      await fixture.candidate.query(`
        alter default privileges in schema public
          revoke select on tables from public
      `)

      await fixture.candidate.query('create schema unexpected_cutover_schema')
      await expect(fixture.reconciler.reconcile(input)).rejects.toThrow(
        /unexpected non-system schema|Candidate import role does not preserve the reviewed executor boundary/u,
      )
      await fixture.candidate.query('drop schema unexpected_cutover_schema')

      await fixture.candidate.query(
        'create table unexpected_cutover_relation (id integer primary key)',
      )
      await expect(fixture.reconciler.reconcile(input)).rejects.toThrow(
        /unexpected non-system relation|Candidate import role does not preserve the reviewed executor boundary/u,
      )
      await fixture.candidate.query('drop table unexpected_cutover_relation')

      await fixture.candidate.query('create extension pgcrypto')
      await expect(fixture.reconciler.reconcile(input)).rejects.toThrow(
        /unexpected extension|Candidate import role does not preserve the reviewed executor boundary/u,
      )

      await fixture.candidate.query('drop table links_external_links')
      await expect(fixture.reconciler.reconcile(input)).rejects.toThrow(
        /relations inventory differs|Candidate import role does not preserve the reviewed executor boundary/u,
      )
    })
  })

  it('streams mapping and audit evidence across bounded keyset pages', async () => {
    await withFixture(true, async (fixture) => {
      const input = sourceInput(fixture)
      const baseline = await fixture.reconciler.reconcile(input)
      await fixture.candidate.query({
        text: `
          insert into legacy_identity_mappings (
            mapping_key, scope_id, target_id, entity_type, legacy_id,
            created_at, updated_at
          )
          select 'links:bulk:' || lpad(item::text, 4, '0'), $1,
            md5('mapping-' || item::text)::uuid, 'link', item::text, $2, $2
          from generate_series(1, 130) item
        `,
        values: [`${fixture.bundle.municipalityId}/links`, timestamp],
      })
      await fixture.candidate.query({
        text: `
          insert into audit_events (
            id, municipality_id, feature_key, action, actor_type,
            system_actor, details, occurred_at, recorded_at
          )
          select md5('audit-' || item::text)::uuid, $1, 'links',
            'links.legacy-import.observed', 'system', 'legacy-migration',
            jsonb_build_object('item', item), $2, $2
          from generate_series(1, 130) item
        `,
        values: [fixture.bundle.municipalityId, timestamp],
      })

      const paged = await fixture.reconciler.reconcile(input)
      expect(paged.verdict).toBe('matched')
      expect(paged.databaseChecksum).not.toBe(baseline.databaseChecksum)
    })
  })

  it('holds the platform route lock through reset work and blocks activation overlap', async () => {
    await withFixture(false, async (fixture) => {
      let enteredReset!: () => void
      let finishReset!: () => void
      const entered = new Promise<void>((resolve) => {
        enteredReset = resolve
      })
      const finish = new Promise<void>((resolve) => {
        finishReset = resolve
      })
      const guarded = fixture.resetGuard.withVerifiedReset(
        {
          bundle: fixture.bundle,
          bundleChecksum: fixture.bundleChecksum,
          authorization: { kind: 'unrouted-never-activated' },
        },
        async (proof) => {
          enteredReset()
          await finish
          return proof
        },
      )
      await entered
      await fixture.platform.query("set statement_timeout = '150ms'")
      try {
        await expect(
          fixture.platform.query({
            text: `update tenant_databases set updated_at = updated_at where municipality_id = $1`,
            values: [fixture.bundle.municipalityId],
          }),
        ).rejects.toMatchObject({ code: '57014' })
      } finally {
        finishReset()
        await guarded
        await fixture.platform.query('set statement_timeout = 0')
      }
    })
  })

  it('detects late route, object, checkpoint, audit, mapping, identity, and tail drift', async () => {
    await withFixture(true, async (fixture) => {
      const baseline = await fixture.reconciler.reconcile(sourceInput(fixture))
      const municipalityId = fixture.bundle.municipalityId

      await fixture.platform.query({
        text: `insert into tenant_databases values ($1, $2, 'other', 'other', $3, 'ready', $4)`,
        values: [
          randomUUID(),
          fixture.bundle.candidateRoute.clusterKey,
          fixture.bundle.candidateWritableRole,
          timestamp,
        ],
      })
      await expect(
        fixture.reconciler.reconcile(sourceInput(fixture)),
      ).rejects.toThrow('route does not match')
      await fixture.platform.query(
        "delete from tenant_databases where database_name = 'other'",
      )

      const driftKey = `${fixture.bundle.objectNamespace.prefix}late.bin`
      const driftBody = new TextEncoder().encode('late-object')
      const base = createBunLegacyS3BucketClient(s3Connection)
      await base.put(driftKey, driftBody, 'application/octet-stream')
      const objectDrift = await fixture.reconciler.reconcile(
        sourceInput(fixture),
      )
      expect(objectDrift.objectNamespaceChecksum).not.toBe(
        baseline.objectNamespaceChecksum,
      )
      await fixture.objects.deleteIfUnchanged({
        objectKey: driftKey,
        byteSize: driftBody.byteLength,
        sha256: sha256(driftBody),
      })

      await insertCheckpoint(fixture.candidate, {
        scopeId: `${municipalityId}/extra`,
        manifestChecksum: checksum('extra'),
        evidenceKey: 'extra',
      })
      await expect(
        fixture.reconciler.reconcile(sourceInput(fixture)),
      ).rejects.toThrow('checkpoint')
      await fixture.candidate.query(
        "delete from legacy_migration_checkpoints where scope_id like '%/extra'",
      )

      const extraAuditId = randomUUID()
      await fixture.candidate.query({
        text: `
          insert into audit_events values (
            $1, $2, 'links', 'links.legacy-import.completed', 'system',
            null, null, null, null, 'migration', null, null, null,
            '{}'::jsonb, $3, $3
          )
        `,
        values: [extraAuditId, municipalityId, timestamp],
      })
      await expect(
        fixture.reconciler.reconcile(sourceInput(fixture)),
      ).rejects.toThrow('completion audit')
      await fixture.candidate.query({
        text: 'delete from audit_events where id = $1',
        values: [extraAuditId],
      })

      await fixture.candidate.query({
        text: `
          insert into legacy_identity_mappings values (
            'links:late', $1, $2, 'link', 'late', $3, $3
          )
        `,
        values: [`${municipalityId}/links`, randomUUID(), timestamp],
      })
      const mappingDrift = await fixture.reconciler.reconcile(
        sourceInput(fixture),
      )
      expect(mappingDrift.databaseChecksum).not.toBe(baseline.databaseChecksum)
      await fixture.candidate.query(
        "delete from legacy_identity_mappings where mapping_key = 'links:late'",
      )

      await fixture.candidate.query({
        text: 'update dosvit_tenant_identity set municipality_id = $1',
        values: [randomUUID()],
      })
      await expect(
        fixture.reconciler.reconcile(sourceInput(fixture)),
      ).rejects.toThrow('not the admitted candidate')
      await fixture.candidate.query({
        text: 'update dosvit_tenant_identity set municipality_id = $1',
        values: [municipalityId],
      })

      await fixture.candidate.query(
        "update drizzle.__drizzle_migrations set hash = repeat('f', 64)",
      )
      await expect(
        fixture.reconciler.reconcile(sourceInput(fixture)),
      ).rejects.toThrow('migration plan or tail drifted')
    })
  })
})
