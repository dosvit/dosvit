import { createHash } from 'node:crypto'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { MigrationOperationalError } from '../migration-error'
import {
  createEconomicProfileManifest,
  runEconomicProfileMigration,
} from './economic-profile-migration'
import type {
  EconomicProfileObjectStat,
  EconomicProfileObjectTransfer,
} from './economic-profile-object-transfer'
import {
  fictionalEconomicProfileBeta5AssetBytes,
  verifiedFictionalEconomicProfileBeta5Source,
} from './economic-profile-test-fixture'

const fixture = verifiedFictionalEconomicProfileBeta5Source
const manifest = createEconomicProfileManifest({
  municipalityId: fixture.source.manifest.municipalityId,
  municipalityKey: 'test-hromada',
  sourceDatabase: fixture.source.manifest.sourceDatabase,
  sourceVersion: '0.1.0-beta.5',
  exportChecksum: fixture.rawChecksum,
  batchSize: 5,
})
const territorialUnitId =
  fixture.source.territorialUnitMappings[0]?.targetId ??
  '10000000-0000-4000-8000-000000000001'
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-economic-profile-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const createMemoryObjectTransfer = (): EconomicProfileObjectTransfer => {
  const objects = new Map<string, Uint8Array>()
  return {
    reader: {
      read: async ({ objectKey }) =>
        fictionalEconomicProfileBeta5AssetBytes.get(objectKey) ?? null,
    },
    copier: {
      inspect: async ({
        objectId,
      }): Promise<EconomicProfileObjectStat | null> => {
        const bytes = objects.get(objectId)
        return bytes
          ? { byteSize: bytes.byteLength, sha256: sha256(bytes) }
          : null
      },
      copy: async ({ objectId }, bytes) => {
        objects.set(objectId, new Uint8Array(bytes))
      },
      remove: async ({ objectId }) => {
        objects.delete(objectId)
      },
    },
  }
}

let objectTransfer = createMemoryObjectTransfer()

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table community_structure_units (
      id uuid primary key
    );
    create temporary table economic_profile_sections (
      key text primary key,
      payload_version smallint not null,
      payload jsonb not null,
      is_visible boolean not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table stored_objects (
      id uuid primary key,
      municipality_id uuid not null references dosvit_tenant_identity(municipality_id),
      owner_feature text not null,
      object_key text not null unique,
      original_name text not null,
      media_type text not null,
      size_bytes bigint not null,
      sha256 varchar(64) not null,
      state text not null,
      created_at timestamptz not null,
      ready_at timestamptz,
      retired_at timestamptz,
      deleted_at timestamptz
    );
    create temporary table economic_profile_assets (
      id uuid primary key,
      section_key text not null references economic_profile_sections(key),
      item_key text not null,
      role text not null,
      position integer not null,
      stored_object_id uuid not null references stored_objects(id),
      alt text,
      caption text,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (section_key, item_key, role, position)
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
      municipality_id uuid not null references dosvit_tenant_identity(municipality_id),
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
  `)
}

const resetTarget = async (): Promise<void> => {
  await client.query(`
    truncate table economic_profile_assets, economic_profile_sections,
      stored_objects, community_structure_units, audit_events,
      legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints,
      dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [fixture.source.manifest.municipalityId],
  })
  await client.query({
    text: 'insert into community_structure_units (id) values ($1)',
    values: [territorialUnitId],
  })
  objectTransfer = createMemoryObjectTransfer()
}

const run = (afterCommit?: (() => Promise<void> | void) | undefined) =>
  runEconomicProfileMigration({
    mode: 'apply',
    source: fixture,
    manifest,
    client,
    objectTransfer,
    ...(afterCommit ? { targetOptions: { afterCommit } } : {}),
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

describe('PostgreSQL-backed Economic Profile beta.5 migration', () => {
  it('resumes after a committed batch, reconciles exactly, and repeats as a no-op', async () => {
    let fail = true
    const first = await run(() => {
      if (!fail) return
      fail = false
      throw new MigrationOperationalError(
        'INJECTED_AFTER_COMMIT',
        'Fictional connection loss after a committed Economic Profile batch',
      )
    })
    expect(first.result).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
    })
    await expect(
      client.query(`
        select
          (select count(*)::int from stored_objects) as objects,
          (select count(*)::int from economic_profile_sections) as sections,
          (select count(*)::int from legacy_identity_mappings) as mappings
      `),
    ).resolves.toMatchObject({
      rows: [{ objects: 0, sections: 0, mappings: 0 }],
    })

    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.result.evidence.loadedRecordCount).toBe(26)
    await expect(
      client.query(`
        select
          (select count(*)::int from economic_profile_sections) as sections,
          (select count(*)::int from stored_objects) as objects,
          (select count(*)::int from economic_profile_assets) as assets,
          (select count(*)::int from legacy_identity_mappings) as mappings,
          (select count(*)::int from audit_events) as audits
      `),
    ).resolves.toMatchObject({
      rows: [{ sections: 12, objects: 7, assets: 7, mappings: 26, audits: 1 }],
    })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    await expect(
      client.query('select count(*)::int as count from audit_events'),
    ).resolves.toMatchObject({ rows: [{ count: 1 }] })
  })

  it('detects target payload drift after completion', async () => {
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(`
      update economic_profile_sections
      set payload = jsonb_set(payload, '{foundationYear}', '999'::jsonb)
      where key = 'general'
    `)
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })

  it('detects a missing completion audit after completion', async () => {
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query('delete from audit_events')
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })

  it('rejects a missing reviewed territorial-unit target before object or row writes', async () => {
    await client.query('truncate table community_structure_units')
    await expect(run()).rejects.toMatchObject({
      code: 'ECONOMIC_PROFILE_TERRITORIAL_TARGET_MISSING',
    })
    await expect(
      client.query('select count(*)::int as count from stored_objects'),
    ).resolves.toMatchObject({ rows: [{ count: 0 }] })
  })

  it('refuses to overwrite an existing fresh-target profile', async () => {
    await client.query(`
      insert into economic_profile_sections
        (key, payload_version, payload, is_visible, revision, created_at, updated_at)
      values ('general', 1, '{"kind":"general"}'::jsonb, false, 1, now(), now())
    `)
    await expect(run()).rejects.toMatchObject({
      code: 'ECONOMIC_PROFILE_TARGET_NOT_EMPTY',
    })
    await expect(
      client.query('select count(*)::int as count from stored_objects'),
    ).resolves.toMatchObject({ rows: [{ count: 0 }] })
  })
})
