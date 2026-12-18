import { createHash } from 'node:crypto'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createFictionalEnterprisesRegistryFixture } from '../fixtures/enterprises-registry/fictional-enterprises-registry-fixtures'
import { MigrationOperationalError } from '../migration-error'
import { runEnterprisesRegistryMigration } from './enterprises-registry-migration'

const fixture = createFictionalEnterprisesRegistryFixture()
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-enterprises-registry-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const targetBytes = new Map<string, Uint8Array>()
const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const objectTransfer = {
  reader: {
    read: async (source: { readonly objectKey: string }) =>
      fixture.objectBytes.get(source.objectKey)?.slice() ?? null,
  },
  copier: {
    inspect: async (target: { readonly objectKey: string }) => {
      const bytes = targetBytes.get(target.objectKey)
      return bytes
        ? { byteSize: bytes.byteLength, sha256: sha256(bytes) }
        : null
    },
    copy: async (target: { readonly objectKey: string }, bytes: Uint8Array) => {
      targetBytes.set(target.objectKey, bytes.slice())
    },
    remove: async (target: { readonly objectKey: string }) => {
      targetBytes.delete(target.objectKey)
    },
  },
}

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table documents (
      id uuid primary key
    );
    create temporary table enterprise_sectors (
      id uuid primary key,
      title text not null unique,
      color text,
      is_active boolean not null,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table enterprise_ownership_types (
      id uuid primary key,
      title text not null unique,
      is_active boolean not null,
      sort_order integer not null,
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
      sha256 text not null,
      state text not null,
      created_at timestamptz not null,
      ready_at timestamptz,
      retired_at timestamptz,
      deleted_at timestamptz
    );
    create temporary table enterprises (
      id uuid primary key,
      slug text not null unique,
      status text not null,
      sector_id uuid not null references enterprise_sectors(id),
      ownership_type_id uuid not null references enterprise_ownership_types(id),
      property_type text not null,
      edrpou text,
      employee_count integer,
      title text not null,
      manager_name text,
      description text,
      phones jsonb not null,
      emails jsonb not null,
      website text,
      territorial_unit_id uuid not null,
      address_locality text not null,
      address_street text not null,
      address_building text not null,
      address_postcode text,
      latitude double precision not null,
      longitude double precision not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      published_at timestamptz,
      archived_at timestamptz
    );
    create temporary table enterprise_schedule_entries (
      id uuid primary key,
      enterprise_id uuid not null references enterprises(id),
      label text not null,
      working_hours text not null,
      break_hours text,
      sort_order integer not null
    );
    create temporary table enterprise_offerings (
      id uuid primary key,
      enterprise_id uuid not null references enterprises(id),
      kind text not null,
      status text not null,
      title text not null,
      description text,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table enterprise_assets (
      id uuid primary key,
      enterprise_id uuid not null references enterprises(id),
      object_id uuid not null references stored_objects(id),
      role text not null,
      caption text,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table enterprise_document_links (
      id uuid primary key,
      enterprise_id uuid not null references enterprises(id),
      document_id uuid not null,
      sort_order integer not null,
      created_at timestamptz not null,
      unique (enterprise_id, document_id)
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
    truncate table enterprise_assets, enterprise_document_links,
      enterprise_schedule_entries, enterprise_offerings, enterprises,
      stored_objects, enterprise_sectors, enterprise_ownership_types,
      audit_events, legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints,
      documents, dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [fixture.ids.municipalityId],
  })
  await client.query({
    text: 'insert into documents (id) values ($1)',
    values: [fixture.ids.documentId],
  })
  targetBytes.clear()
}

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

const run = (afterCommit?: () => Promise<void> | void) =>
  runEnterprisesRegistryMigration({
    mode: 'apply',
    source: fixture.source,
    decisions: fixture.decisions,
    manifest: fixture.manifest,
    client,
    assignmentVerifier: async () => {},
    territorialUnitValidator: { findMissing: async () => [] },
    objectTransfer,
    ...(afterCommit ? { targetOptions: { afterCommit } } : {}),
  })

describe('PostgreSQL-backed Enterprises Registry migration', () => {
  it('resumes after a committed batch, reconciles exact graph and bytes, then becomes a no-op', async () => {
    let injectFailure = true
    const failed = await run(() => {
      if (!injectFailure) return
      injectFailure = false
      throw new MigrationOperationalError(
        'INJECTED_AFTER_COMMIT',
        'Fictional connection loss after committed registry batch',
      )
    })
    expect(failed.result).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
    })
    expect(
      await client.query(
        'select count(*)::int as count from enterprise_sectors',
      ),
    ).toMatchObject({ rows: [{ count: 0 }] })
    expect(
      await client.query('select count(*)::int as count from enterprises'),
    ).toMatchObject({ rows: [{ count: 0 }] })
    expect(targetBytes.size).toBe(3)

    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.result.evidence.loadedRecordCount).toBe(16)
    expect(
      await client.query(
        `select slug, status, employee_count, published_at is not null as published
         from enterprises order by slug`,
      ),
    ).toMatchObject({
      rows: [
        {
          slug: 'neaktyvne-vyhadane-pidpryiemstvo',
          status: 'inactive',
          employee_count: 3,
          published: false,
        },
        {
          slug: 'vyhadane-pidpryiemstvo',
          status: 'active',
          employee_count: 17,
          published: true,
        },
      ],
    })
    expect(
      await client.query(
        `select role, count(*)::int as count from enterprise_assets
         group by role order by role`,
      ),
    ).toMatchObject({
      rows: [
        { role: 'attachment', count: 1 },
        { role: 'gallery', count: 1 },
        { role: 'main-image', count: 1 },
      ],
    })
    expect(
      await client.query(
        'select count(*)::int as count from enterprise_document_links',
      ),
    ).toMatchObject({ rows: [{ count: 1 }] })
    expect(
      await client.query(
        'select count(*)::int as count from legacy_identity_mappings',
      ),
    ).toMatchObject({ rows: [{ count: 16 }] })
    expect(
      await client.query(
        `select action, details ->> 'sourceVersion' as source_version
         from audit_events`,
      ),
    ).toMatchObject({
      rows: [
        {
          action: 'enterprises-registry.legacy-import.completed',
          source_version: '1.2.1-beta.11',
        },
      ],
    })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(repeated.objectTransfer).toMatchObject({
      copied: 0,
      unchanged: 3,
    })
  })

  it('detects target value drift after a completed checkpoint', async () => {
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(
      `update enterprises set title = 'Стороння зміна'
       where slug = 'vyhadane-pidpryiemstvo'`,
    )

    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })
})
