import { readFileSync } from 'node:fs'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createFictionalPetitionsObjectTransfer } from '../../fixtures/petitions/fictional-object-transfer'
import { MigrationOperationalError } from '../migration-error'
import { createDeterministicTargetId } from '../migration-identity'
import { parseMigrationManifest } from '../migration-manifest'
import {
  type PlatformLegacyRedirectPlan,
  syncPlatformLegacyRedirects,
} from '../platform-legacy-redirects'
import { buildPetitionsPlan } from './build-petitions-plan'
import { parsePetitionsTransformDecisionsJson } from './petitions-decisions'
import {
  type PetitionsApplyRuntime,
  runPetitionsMigration,
} from './petitions-migration'
import type { PetitionsPlan } from './petitions-model'
import type { PetitionsObjectTransfer } from './petitions-object-transfer'
import { parsePetitionsSourceExportJson } from './petitions-source'
import {
  assertPetitionsTenantIdentity,
  createPostgresPetitionsInspector,
  createPostgresPetitionsTarget,
} from './postgres-petitions-target'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/petitions/${name}`, import.meta.url),
    'utf8',
  )

const beta9 = parsePetitionsSourceExportJson(
  readFixture('fictional-beta9.export.json'),
)
const beta9Decisions = parsePetitionsTransformDecisionsJson(
  readFixture('fictional-beta9.decisions.json'),
)
const beta9Manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta9.migration.json')),
)
const beta11 = parsePetitionsSourceExportJson(
  readFixture('fictional-beta11.export.json'),
)
const beta11Decisions = parsePetitionsTransformDecisionsJson(
  readFixture('fictional-beta11.decisions.json'),
)
const beta11Manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta11.migration.json')),
)

const planFor = (
  source: typeof beta9,
  decisions: typeof beta9Decisions,
  manifest: typeof beta9Manifest,
): PetitionsPlan =>
  buildPetitionsPlan(source, decisions, (identity) =>
    createDeterministicTargetId(manifest, identity),
  )

const beta9Plan = planFor(beta9, beta9Decisions, beta9Manifest)
const beta11Plan = planFor(beta11, beta11Decisions, beta11Manifest)

const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-petitions-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const writePlatformLegacyRedirects = (
  redirects: readonly PlatformLegacyRedirectPlan[],
) => syncPlatformLegacyRedirects(client, redirects)

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table tenant_actors (
      id uuid primary key,
      municipality_id uuid not null
    );
    create temporary table community_structure_units (id uuid primary key);
    create temporary table enterprises (id uuid primary key);
    create temporary table news_articles (id uuid primary key);
    create temporary table documents (id uuid primary key);
    create temporary table petition_settings (
      singleton boolean primary key,
      required_signature_count integer not null,
      signature_duration_days integer not null,
      profile_requirements_json jsonb not null,
      consent_content_json jsonb not null,
      consent_content_html text not null,
      consent_version text not null,
      consent_effective_at timestamptz not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table petition_settings_news (
      settings_singleton boolean not null,
      news_article_id uuid not null,
      position integer not null,
      primary key (settings_singleton, news_article_id)
    );
    create temporary table petition_settings_documents (
      settings_singleton boolean not null,
      document_id uuid not null,
      position integer not null,
      primary key (settings_singleton, document_id)
    );
    create temporary table petition_state (
      singleton boolean primary key,
      number_sequence integer not null
    );
    create temporary table petition_help (
      singleton boolean primary key,
      content_json jsonb not null,
      content_html text not null,
      version text not null,
      effective_at timestamptz not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table petition_categories (
      id uuid primary key,
      code text not null,
      label text not null,
      color text not null,
      is_active boolean not null,
      position integer not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table petition_reception_points (
      id uuid primary key,
      name text not null,
      address_json jsonb not null,
      is_active boolean not null,
      position integer not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table petition_reception_schedules (
      id uuid primary key,
      reception_point_id uuid not null,
      display_days text not null,
      display_time text not null,
      normalized_day text,
      starts_at text,
      ends_at text,
      position integer not null
    );
    create temporary table petition_reception_contacts (
      id uuid primary key,
      reception_point_id uuid not null,
      kind text not null,
      value text not null,
      position integer not null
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
    create temporary table petitions (
      id uuid primary key,
      number integer not null,
      source text not null,
      lifecycle text not null,
      category_id uuid not null,
      title text not null,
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
      responsible_kind text,
      responsible_reference_id uuid,
      responsible_community_unit_id uuid,
      responsible_enterprise_id uuid,
      responsible_title text,
      responsible_public_path text,
      responsible_is_historical boolean,
      required_signature_count integer not null,
      signature_duration_days integer not null,
      published_at timestamptz,
      signature_deadline_at timestamptz,
      answered_at timestamptz,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table petition_legacy_provenance (
      petition_id uuid primary key,
      legacy_number integer,
      legacy_number_backup integer
    );
    create temporary table petition_files (
      id uuid primary key,
      petition_id uuid not null,
      object_id uuid not null,
      role text not null,
      title text,
      position integer not null,
      original_name text not null,
      media_type text not null,
      byte_size integer not null
    );
    create temporary table petition_votes (
      petition_id uuid not null,
      actor_id uuid not null,
      actor_snapshot jsonb not null,
      signed_at timestamptz not null,
      consent_version text,
      imported boolean not null,
      primary key (petition_id, actor_id)
    );
    create temporary table petition_lifecycle_events (
      id uuid primary key,
      petition_id uuid not null,
      position integer not null,
      from_lifecycle text,
      to_lifecycle text not null,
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

const resetTarget = async (
  municipalityId: string,
  plan: PetitionsPlan,
): Promise<void> => {
  await client.query(`truncate table petition_lifecycle_events,
    petition_votes, petition_files, petition_legacy_provenance, petitions,
    stored_objects, petition_reception_contacts,
    petition_reception_schedules, petition_reception_points,
    petition_categories, petition_help, petition_state,
    petition_settings_news, petition_settings_documents, petition_settings,
    audit_events, legacy_identity_mappings, legacy_migration_staged_records,
    legacy_migration_checkpoints,
    tenant_actors, community_structure_units, enterprises, news_articles,
    documents, dosvit_tenant_identity,
    municipality_legacy_routes, municipality_features, municipalities`)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [municipalityId],
  })
  await client.query({
    text: 'insert into municipalities (id) values ($1)',
    values: [municipalityId],
  })
  await client.query({
    text: `insert into municipality_features (municipality_id, feature_key)
           values ($1, 'petitions')`,
    values: [municipalityId],
  })
  const actorIds = new Set<string>()
  const communityUnitIds = new Set<string>()
  const enterpriseIds = new Set<string>()
  const newsIds = new Set<string>()
  const documentIds = new Set<string>()
  for (const { value } of plan.records) {
    if (value.kind === 'settings') {
      for (const id of value.relatedNewsIds) newsIds.add(id)
      for (const id of value.relatedDocumentIds) documentIds.add(id)
    }
    if (value.kind === 'petition') {
      actorIds.add(value.author.actorId)
      actorIds.add(value.submittedBy.actorId)
      if (value.responsible && !value.responsible.isHistorical) {
        const target =
          value.responsible.kind === 'community-structure-unit'
            ? communityUnitIds
            : enterpriseIds
        target.add(value.responsible.referenceId)
      }
    }
    if (value.kind === 'vote' || value.kind === 'lifecycle-event') {
      actorIds.add(value.actor.actorId)
    }
  }
  for (const id of actorIds) {
    await client.query({
      text: 'insert into tenant_actors (id, municipality_id) values ($1,$2)',
      values: [id, municipalityId],
    })
  }
  for (const [table, ids] of [
    ['community_structure_units', communityUnitIds],
    ['enterprises', enterpriseIds],
    ['news_articles', newsIds],
    ['documents', documentIds],
  ] as const) {
    for (const id of ids) {
      await client.query({
        text: `insert into ${table} (id) values ($1)`,
        values: [id],
      })
    }
  }
}

const runtime = (
  plan: PetitionsPlan,
  capturedAt: string,
  objectTransfer: PetitionsObjectTransfer,
  manifest: typeof beta9Manifest,
  afterCommit?: () => Promise<void> | void,
): PetitionsApplyRuntime => {
  const auditEventId = createDeterministicTargetId(manifest, {
    entityType: 'petitions-migration-audit',
    legacyId: 'completed',
  })
  return {
    assertMunicipality: ({ municipalityId: targetMunicipalityId }) =>
      assertPetitionsTenantIdentity(client, targetMunicipalityId),
    target: createPostgresPetitionsTarget(client, {
      auditEventId,
      auditOccurredAt: capturedAt,
      featureEnabled: plan.featureEnabled,
      publicRoutes: plan.routes,
      records: plan.records,
      verifyStoredObject: async ({ targetId, value }) => {
        const object = plan.objects.find(
          ({ target }) => target.objectId === targetId,
        )
        if (!object) return false
        const stat = await objectTransfer.copier.inspect(object.target)
        return (
          stat?.byteSize === value.sizeBytes && stat.sha256 === value.sha256
        )
      },
      ...(afterCommit ? { afterCommit } : {}),
    }),
    inspector: createPostgresPetitionsInspector(client, {
      records: plan.records,
      auditEventId,
    }),
    platformLegacyRedirectWriter: writePlatformLegacyRedirects,
  }
}

beforeAll(async () => {
  await client.connect()
  await createTemporaryTarget()
})

afterAll(async () => {
  await client.end()
})

beforeEach(async () => {
  await client.query('truncate table dosvit_tenant_identity')
})

describe('PostgreSQL-backed Petitions migration', () => {
  it('resumes after a committed batch, reconciles exact provenance, and becomes a no-op', async () => {
    await resetTarget(beta9Manifest.municipalityId, beta9Plan)
    const objects = createFictionalPetitionsObjectTransfer()
    let injectFailure = true
    const first = await runPetitionsMigration({
      mode: 'apply',
      source: beta9,
      decisions: beta9Decisions,
      manifest: beta9Manifest,
      runtime: runtime(
        beta9Plan,
        beta9.source.manifest.capturedAt,
        objects.transfer,
        beta9Manifest,
        () => {
          if (!injectFailure) return
          injectFailure = false
          throw new MigrationOperationalError(
            'INJECTED_AFTER_COMMIT',
            'Fictional connection loss after committed Petitions batch',
          )
        },
      ),
      objectTransfer: objects.transfer,
    })
    expect(first.result).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
    })

    const resumed = await runPetitionsMigration({
      mode: 'apply',
      source: beta9,
      decisions: beta9Decisions,
      manifest: beta9Manifest,
      runtime: runtime(
        beta9Plan,
        beta9.source.manifest.capturedAt,
        objects.transfer,
        beta9Manifest,
      ),
      objectTransfer: objects.transfer,
    })
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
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
          feature_key: 'petitions',
          from_path: resumed.plan.legacyRedirects[0]?.fromPath,
          to_path: resumed.plan.legacyRedirects[0]?.toPath,
        },
      ],
    })
    expect(
      await client.query(
        'select legacy_number, legacy_number_backup from petition_legacy_provenance',
      ),
    ).toMatchObject({ rows: [{ legacy_number: 9, legacy_number_backup: 9 }] })

    const repeated = await runPetitionsMigration({
      mode: 'apply',
      source: beta9,
      decisions: beta9Decisions,
      manifest: beta9Manifest,
      runtime: runtime(
        beta9Plan,
        beta9.source.manifest.capturedAt,
        objects.transfer,
        beta9Manifest,
      ),
      objectTransfer: objects.transfer,
    })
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

  it('uses the bundled client adapter for the vote/history graph and detects provenance drift', async () => {
    await resetTarget(beta11Manifest.municipalityId, beta11Plan)
    const objects = createFictionalPetitionsObjectTransfer()
    const completed = await runPetitionsMigration({
      mode: 'apply',
      source: beta11,
      decisions: beta11Decisions,
      manifest: beta11Manifest,
      client,
      platformLegacyRedirectWriter: writePlatformLegacyRedirects,
      objectTransfer: objects.transfer,
    })
    expect(completed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(
      await client.query(`select
        (select count(*)::int from petition_votes) as votes,
        (select count(*)::int from petition_lifecycle_events) as events,
        (select count(*)::int from stored_objects
          where owner_feature = 'petitions') as objects`),
    ).toMatchObject({ rows: [{ votes: 1, events: 4, objects: 1 }] })

    await client.query(
      'update petition_legacy_provenance set legacy_number_backup = 111',
    )
    await expect(
      runPetitionsMigration({
        mode: 'apply',
        source: beta11,
        decisions: beta11Decisions,
        manifest: beta11Manifest,
        client,
        platformLegacyRedirectWriter: writePlatformLegacyRedirects,
        objectTransfer: objects.transfer,
      }),
    ).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })

  it('fails closed on a missing reviewed actor before reading objects or mutating the feature', async () => {
    await resetTarget(beta9Manifest.municipalityId, beta9Plan)
    await client.query(
      'delete from tenant_actors where id = (select id from tenant_actors limit 1)',
    )
    const objects = createFictionalPetitionsObjectTransfer()
    let reads = 0
    const transfer: PetitionsObjectTransfer = {
      reader: {
        read: async (source) => {
          reads += 1
          return objects.transfer.reader.read(source)
        },
      },
      copier: objects.transfer.copier,
    }
    await expect(
      runPetitionsMigration({
        mode: 'apply',
        source: beta9,
        decisions: beta9Decisions,
        manifest: beta9Manifest,
        client,
        platformLegacyRedirectWriter: writePlatformLegacyRedirects,
        objectTransfer: transfer,
      }),
    ).rejects.toMatchObject({ code: 'PETITIONS_TARGET_REFERENCE_MISMATCH' })
    expect(reads).toBe(0)
    expect(
      await client.query('select count(*)::int as count from petitions'),
    ).toMatchObject({ rows: [{ count: 0 }] })
  })

  it('rejects the wrong municipality before object access or feature mutation', async () => {
    await resetTarget(beta9Manifest.municipalityId, beta9Plan)
    await client.query('truncate table dosvit_tenant_identity')
    await client.query(
      `insert into dosvit_tenant_identity (municipality_id)
       values ('99000000-0000-4000-8000-000000000099')`,
    )
    const objects = createFictionalPetitionsObjectTransfer()
    let reads = 0
    const transfer: PetitionsObjectTransfer = {
      reader: {
        read: async (source) => {
          reads += 1
          return objects.transfer.reader.read(source)
        },
      },
      copier: objects.transfer.copier,
    }
    await expect(
      runPetitionsMigration({
        mode: 'apply',
        source: beta9,
        decisions: beta9Decisions,
        manifest: beta9Manifest,
        client,
        platformLegacyRedirectWriter: writePlatformLegacyRedirects,
        objectTransfer: transfer,
      }),
    ).rejects.toMatchObject({
      code: 'PETITIONS_MUNICIPALITY_IDENTITY_MISMATCH',
    })
    expect(reads).toBe(0)
  })
})
