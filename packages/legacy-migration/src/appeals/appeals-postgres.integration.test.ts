import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { fictionalAppealsFixtures } from '../../fixtures/appeals/fictional-fixtures'
import { createFictionalAppealsObjectTransfer } from '../../fixtures/appeals/fictional-object-transfer'
import { MigrationOperationalError } from '../migration-error'
import { createDeterministicTargetId } from '../migration-identity'
import { syncPlatformLegacyRedirects } from '../platform-legacy-redirects'
import { parseAppealsTransformDecisionsJson } from './appeals-decisions'
import {
  type AppealsApplyRuntime,
  createAppealsManifest,
  runAppealsMigration,
} from './appeals-migration'
import { parseAppealsSourceExportJson } from './appeals-source'
import {
  assertAppealsTenantIdentity,
  createPostgresAppealsInspector,
  createPostgresAppealsTarget,
} from './postgres-appeals-target'

const fixture = fictionalAppealsFixtures.find(
  ({ version }) => version === '0.1.1-beta.24',
)
if (!fixture) throw new Error('Missing fictional Appeals beta.24 fixture')

const source = parseAppealsSourceExportJson(fixture.rawExport)
const decisions = parseAppealsTransformDecisionsJson(fixture.rawDecisions)
const manifest = createAppealsManifest({
  municipalityId: source.source.manifest.municipalityId,
  municipalityKey: 'fictional-appeals-postgres',
  sourceDatabase: source.source.manifest.sourceDatabase,
  sourceVersion: source.source.manifest.sourceVersion,
  exportChecksum: source.rawChecksum,
  batchSize: 3,
})
const auditEventId = createDeterministicTargetId(manifest, {
  entityType: 'appeals-migration-audit',
  legacyId: 'completed',
})

const activeFixture = fictionalAppealsFixtures.find(
  ({ version }) => version === '0.1.1-beta.20',
)
if (!activeFixture) throw new Error('Missing fictional Appeals beta.20 fixture')
const activeSource = parseAppealsSourceExportJson(activeFixture.rawExport)
const activeDecisions = parseAppealsTransformDecisionsJson(
  activeFixture.rawDecisions,
)
const activeManifest = createAppealsManifest({
  municipalityId: activeSource.source.manifest.municipalityId,
  municipalityKey: 'fictional-appeals-postgres-active',
  sourceDatabase: activeSource.source.manifest.sourceDatabase,
  sourceVersion: activeSource.source.manifest.sourceVersion,
  exportChecksum: activeSource.rawChecksum,
  batchSize: 50,
})

const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-appeals-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table appeal_settings (
      singleton boolean primary key,
      profile_requirements_json jsonb not null,
      rules_content_json jsonb not null,
      rules_content_html text not null,
      rules_version text not null,
      rules_effective_at timestamptz not null,
      terms_content_json jsonb not null,
      terms_content_html text not null,
      terms_version text not null,
      terms_effective_at timestamptz not null,
      reminder_after_hours integer,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table appeal_settings_documents (
      settings_singleton boolean not null,
      document_id uuid not null,
      position integer not null,
      primary key (settings_singleton, document_id)
    );
    create temporary table appeal_state (
      singleton boolean primary key,
      number_sequence integer not null,
      workflow_revision integer not null
    );
    create temporary table appeal_topics (
      id uuid primary key,
      code text not null,
      label text not null,
      color text,
      is_active boolean not null,
      position integer not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table appeal_statuses (
      id uuid primary key,
      code text not null,
      label text not null,
      color text not null,
      behavior text not null,
      is_public boolean not null,
      is_initial boolean not null,
      is_terminal boolean not null,
      is_active boolean not null,
      position integer not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table appeal_status_transitions (
      id uuid primary key,
      from_status_id uuid not null,
      to_status_id uuid not null,
      requires_response boolean not null,
      requires_responsible boolean not null,
      is_active boolean not null,
      revision integer not null
    );
    create temporary table stored_objects (
      id uuid primary key,
      municipality_id uuid not null,
      owner_feature text not null,
      object_key text not null,
      original_name text not null,
      media_type text not null,
      size_bytes bigint not null,
      sha256 text not null,
      state text not null,
      created_at timestamptz not null,
      ready_at timestamptz
    );
    create temporary table appeals (
      id uuid primary key,
      number text not null,
      source text not null,
      type text not null,
      is_public boolean not null,
      topic_id uuid not null,
      status_id uuid not null,
      author_actor_id uuid not null,
      author_display_name text not null,
      author_email text,
      author_phone text,
      submitted_by_actor_id uuid not null,
      submitted_by_display_name text not null,
      submitted_by_email text,
      submitted_by_phone text,
      body_json jsonb not null,
      body_html text not null,
      body_text text not null,
      response_json jsonb,
      response_html text,
      response_text text,
      address_json jsonb,
      responsible_kind text,
      responsible_reference_id uuid,
      responsible_community_unit_id uuid,
      responsible_enterprise_id uuid,
      responsible_title text,
      responsible_public_path text,
      responsible_is_historical boolean,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table appeal_files (
      id uuid primary key,
      appeal_id uuid not null,
      object_id uuid not null,
      role text not null,
      title text,
      position integer not null,
      original_name text not null,
      media_type text not null,
      byte_size integer not null
    );
    create temporary table appeal_status_events (
      id uuid primary key,
      appeal_id uuid not null,
      position integer not null,
      from_status_snapshot jsonb,
      to_status_snapshot jsonb not null,
      actor_snapshot jsonb not null,
      reason text,
      imported boolean not null,
      created_at timestamptz not null
    );
    create temporary table legacy_identity_mappings (
      mapping_key text primary key,
      scope_id text not null,
      target_id uuid not null,
      entity_type text not null,
      legacy_id text not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (scope_id, target_id)
    );
    create temporary table legacy_migration_checkpoints (
      scope_id text primary key,
      manifest_checksum varchar(64) not null,
      revision integer not null,
      status varchar(20) not null,
      cursor text,
      extracted_record_count integer not null,
      loaded_record_count integer not null,
      source_checksum varchar(64) not null,
      target_checksum varchar(64) not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table legacy_migration_staged_records (
      scope_id text not null references legacy_migration_checkpoints(scope_id)
        on delete cascade,
      ordinal integer not null,
      mapping_key text primary key,
      target_id uuid not null,
      entity_type varchar(80) not null,
      legacy_id text not null,
      value jsonb not null,
      created_at timestamptz not null,
      unique (scope_id, ordinal)
    );
    create temporary table audit_events (
      id uuid primary key,
      municipality_id uuid not null,
      actor_type text not null,
      actor_id uuid,
      actor_subject text,
      actor_organization_id text,
      actor_display_name text,
      system_actor text,
      request_id text,
      feature_key text not null,
      action text not null,
      target_type text,
      target_id text,
      details jsonb not null,
      occurred_at timestamptz not null,
      recorded_at timestamptz not null
    );
    create temporary table municipalities (id uuid primary key);
    create temporary table municipality_features (
      municipality_id uuid not null,
      feature_key text not null,
      primary key (municipality_id, feature_key)
    );
    create temporary table municipality_legacy_routes (
      id uuid primary key,
      municipality_id uuid not null,
      feature_key text not null,
      from_path text not null,
      to_path text not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (municipality_id, from_path)
    );
  `)
}

const resetPlatformRouteTarget = async (
  municipalityId: string,
): Promise<void> => {
  await client.query(
    'truncate municipality_legacy_routes, municipality_features, municipalities',
  )
  await client.query({
    text: 'insert into municipalities (id) values ($1)',
    values: [municipalityId],
  })
  await client.query({
    text: `insert into municipality_features (municipality_id, feature_key)
           values ($1, 'appeals')`,
    values: [municipalityId],
  })
}

const resetTarget = async (): Promise<void> => {
  await client.query(`
    truncate table appeal_status_events, appeal_files, appeals,
      stored_objects, appeal_status_transitions, appeal_statuses,
      appeal_topics, appeal_state, appeal_settings_documents,
      appeal_settings, audit_events, legacy_identity_mappings,
      legacy_migration_staged_records, legacy_migration_checkpoints,
      dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [manifest.municipalityId],
  })
  await resetPlatformRouteTarget(manifest.municipalityId)
}

const runtime = (
  afterCommit?: () => Promise<void> | void,
): AppealsApplyRuntime => ({
  assertMunicipality: ({ municipalityId }) =>
    assertAppealsTenantIdentity(client, municipalityId),
  target: createPostgresAppealsTarget(client, {
    auditEventId,
    auditOccurredAt: source.source.manifest.capturedAt,
    featureEnabled: false,
    publicRoutes: [],
    verifyStoredObject: async () => false,
    ...(afterCommit ? { afterCommit } : {}),
  }),
  inspector: createPostgresAppealsInspector(client, {
    readFeatureEnabled: async () => false,
    readPublicRoutes: async () => [],
  }),
  platformLegacyRedirectWriter: (redirects) =>
    syncPlatformLegacyRedirects(client, redirects),
})

const run = (migrationRuntime = runtime()) =>
  runAppealsMigration({
    mode: 'apply',
    source,
    decisions,
    manifest,
    runtime: migrationRuntime,
  })

beforeAll(async () => {
  await client.connect()
  await createTemporaryTarget()
})

afterAll(async () => {
  await client.end()
})

beforeEach(async () => {
  await resetTarget()
})

describe('PostgreSQL-backed Appeals migration', () => {
  it('resumes after a committed batch, reconciles exact rows, and becomes a no-op', async () => {
    let injectFailure = true
    const first = await run(
      runtime(() => {
        if (!injectFailure) return
        injectFailure = false
        throw new MigrationOperationalError(
          'INJECTED_AFTER_COMMIT',
          'Fictional connection loss after committed Appeals batch',
        )
      }),
    )
    expect(first.result).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
    })
    expect(
      await client.query('select count(*)::int as count from appeal_topics'),
    ).toMatchObject({ rows: [{ count: 0 }] })

    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.result.evidence.loadedRecordCount).toBe(6)
    expect(resumed.legacyRedirects).toEqual({
      inserted: 1,
      updated: 0,
      unchanged: 0,
    })
    expect(
      await client.query(
        'select feature_key, from_path, to_path from municipality_legacy_routes',
      ),
    ).toMatchObject({
      rows: [
        {
          feature_key: 'appeals',
          from_path: resumed.plan.legacyRedirects[0]?.fromPath,
          to_path: resumed.plan.legacyRedirects[0]?.toPath,
        },
      ],
    })
    expect(
      await client.query(
        'select number, is_public from appeals order by number',
      ),
    ).toMatchObject({
      rows: [{ number: 'FICT-24-0001', is_public: false }],
    })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(repeated.legacyRedirects).toEqual({
      inserted: 0,
      updated: 0,
      unchanged: 1,
    })
  })

  it('detects mapped target drift after completion', async () => {
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(
      `update appeals set body_text = 'stale target value'
       where id = (select id from appeals limit 1)`,
    )
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })

  it('persists and reconciles the complete active graph after verified object copies', async () => {
    await client.query('truncate table dosvit_tenant_identity')
    await client.query({
      text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
      values: [activeManifest.municipalityId],
    })
    await resetPlatformRouteTarget(activeManifest.municipalityId)
    const objects = createFictionalAppealsObjectTransfer()
    const preview = await runAppealsMigration({
      mode: 'dry-run',
      source: activeSource,
      decisions: activeDecisions,
      manifest: activeManifest,
      objectTransfer: objects.transfer,
    })
    const activeAuditEventId = createDeterministicTargetId(activeManifest, {
      entityType: 'appeals-migration-audit',
      legacyId: 'completed',
    })
    const activeRuntime: AppealsApplyRuntime = {
      assertMunicipality: ({ municipalityId }) =>
        assertAppealsTenantIdentity(client, municipalityId),
      target: createPostgresAppealsTarget(client, {
        auditEventId: activeAuditEventId,
        auditOccurredAt: activeSource.source.manifest.capturedAt,
        featureEnabled: preview.plan.featureEnabled,
        publicRoutes: preview.plan.publicRoutes,
        verifyStoredObject: async ({ targetId, value }) => {
          const object = preview.plan.objects.find(
            ({ target }) => target.objectId === targetId,
          )
          if (!object) return false
          const stat = await objects.transfer.copier.inspect(object.target)
          return (
            stat?.byteSize === value.sizeBytes && stat.sha256 === value.sha256
          )
        },
      }),
      inspector: createPostgresAppealsInspector(client, {
        readFeatureEnabled: async () => preview.plan.featureEnabled,
        readPublicRoutes: async () => preview.plan.publicRoutes,
      }),
      platformLegacyRedirectWriter: (redirects) =>
        syncPlatformLegacyRedirects(client, redirects),
    }
    const result = await runAppealsMigration({
      mode: 'apply',
      source: activeSource,
      decisions: activeDecisions,
      manifest: activeManifest,
      runtime: activeRuntime,
      objectTransfer: objects.transfer,
    })
    expect(result.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(result.plan.counts).toMatchObject({
      settings: 1,
      state: 1,
      appeal: 1,
      'stored-object': 3,
      file: 3,
      'status-event': 2,
    })
    expect(
      await client.query(
        `select count(*)::int as count from stored_objects
         where owner_feature = 'appeals'`,
      ),
    ).toMatchObject({ rows: [{ count: 3 }] })
  })

  it('rejects the wrong tenant identity before any feature mutation', async () => {
    await client.query('truncate table dosvit_tenant_identity')
    await client.query(
      `insert into dosvit_tenant_identity (municipality_id)
       values ('99000000-0000-4000-8000-000000000099')`,
    )
    await expect(run()).rejects.toMatchObject({
      code: 'APPEALS_MUNICIPALITY_IDENTITY_MISMATCH',
    })
    expect(
      await client.query('select count(*)::int as count from appeals'),
    ).toMatchObject({ rows: [{ count: 0 }] })
  })
})
