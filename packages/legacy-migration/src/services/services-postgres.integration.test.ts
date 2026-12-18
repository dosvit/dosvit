import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { MigrationOperationalError } from '../migration-error'
import { parseMigrationManifest } from '../migration-manifest'
import { runServicesMigration } from './services-migration'
import type { ServicesPlannedObject } from './services-model'
import type { ServicesObjectTransfer } from './services-object-transfer'
import { parseServicesSourceExportJson } from './services-source'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/services/${name}`, import.meta.url),
    'utf8',
  )

const source = parseServicesSourceExportJson(
  readFixture('fictional-beta18.export.json'),
)
const manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta18.migration.json')),
)
const sourceBytes = new TextEncoder().encode('fictional services template\n')
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-services-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const targetCoordinate = (target: ServicesPlannedObject['target']): string =>
  `${target.municipalityId}\u001f${target.objectId}\u001f${target.objectKey}`

const createMemoryTransfer = () => {
  const targetObjects = new Map<string, Uint8Array>()
  const calls = { copies: 0, removals: 0 }
  const transfer: ServicesObjectTransfer = {
    reader: { read: async () => sourceBytes },
    copier: {
      inspect: async (target) => {
        const bytes = targetObjects.get(targetCoordinate(target))
        return bytes
          ? {
              byteSize: bytes.byteLength,
              sha256: createHash('sha256').update(bytes).digest('hex'),
            }
          : null
      },
      copy: async (target, bytes) => {
        calls.copies += 1
        targetObjects.set(targetCoordinate(target), Uint8Array.from(bytes))
      },
      remove: async (target) => {
        calls.removals += 1
        targetObjects.delete(targetCoordinate(target))
      },
    },
  }
  return { transfer, targetObjects, calls }
}

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table community_structure_units (id uuid primary key);
    create temporary table enterprises (id uuid primary key);
    create temporary table news_tags (id uuid primary key);
    create temporary table document_tags (id uuid primary key);
    create temporary table documents (id uuid primary key);
    create temporary table service_catalog_settings (
      key varchar(32) primary key,
      about_json jsonb not null,
      about_html text not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table service_catalog_sections (
      id uuid primary key,
      state text not null,
      slug varchar(300) unique not null,
      title varchar(300) not null,
      welcome_json jsonb not null,
      welcome_html text not null,
      icon_key integer,
      sort_order integer not null,
      parent_id uuid references service_catalog_sections(id),
      responsible_community_unit_id uuid references community_structure_units(id),
      responsible_enterprise_id uuid references enterprises(id),
      news_tag_id uuid references news_tags(id),
      document_tag_id uuid references document_tags(id),
      created_at timestamptz not null,
      updated_at timestamptz not null,
      archived_at timestamptz
    );
    create temporary table citizen_services (
      id uuid primary key,
      state text not null,
      kind text not null,
      section_id uuid not null references service_catalog_sections(id),
      slug varchar(300) unique,
      external_url varchar(2048),
      title varchar(150) not null,
      sort_order integer not null,
      body_json jsonb not null,
      body_html text not null,
      instructions_json jsonb not null,
      instructions_html text not null,
      service_term varchar(300),
      refusal_json jsonb not null,
      refusal_html text not null,
      result_text varchar(300),
      map_url varchar(2048),
      created_at timestamptz not null,
      updated_at timestamptz not null,
      archived_at timestamptz
    );
    create temporary table citizen_service_online_links (
      id uuid primary key,
      service_id uuid not null references citizen_services(id),
      title varchar(300) not null,
      url varchar(2048) not null,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table citizen_service_regulatory_links (
      id uuid primary key,
      service_id uuid not null references citizen_services(id),
      title varchar(300) not null,
      url varchar(2048) not null,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table citizen_service_rates (
      id uuid primary key,
      service_id uuid not null references citizen_services(id),
      title varchar(300) not null,
      unit varchar(100) not null,
      rate_text varchar(300) not null,
      note varchar(500),
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table stored_objects (
      id uuid primary key,
      municipality_id uuid not null references dosvit_tenant_identity(municipality_id),
      owner_feature varchar(80) not null,
      object_key text unique not null,
      original_name varchar(1024) not null,
      media_type varchar(255) not null,
      size_bytes bigint not null,
      sha256 varchar(64) not null,
      state text not null,
      created_at timestamptz not null,
      ready_at timestamptz,
      retired_at timestamptz,
      deleted_at timestamptz
    );
    create temporary table citizen_service_templates (
      id uuid primary key,
      service_id uuid not null references citizen_services(id),
      object_id uuid not null references stored_objects(id),
      title varchar(300),
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table citizen_service_provider_links (
      service_id uuid not null references citizen_services(id),
      enterprise_id uuid not null references enterprises(id),
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      primary key (service_id, enterprise_id)
    );
    create temporary table citizen_service_document_links (
      service_id uuid not null references citizen_services(id),
      document_id uuid not null references documents(id),
      purpose text not null,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      primary key (service_id, document_id, purpose)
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

const resetTarget = async (municipalityId: string): Promise<void> => {
  await client.query(`
    truncate table
      citizen_service_document_links,
      citizen_service_provider_links,
      citizen_service_templates,
      stored_objects,
      citizen_service_rates,
      citizen_service_regulatory_links,
      citizen_service_online_links,
      citizen_services,
      service_catalog_sections,
      service_catalog_settings,
      audit_events,
      legacy_identity_mappings,
      legacy_migration_staged_records,
      legacy_migration_checkpoints,
      community_structure_units,
      enterprises,
      news_tags,
      document_tags,
      documents,
      dosvit_tenant_identity
  `)
  await client.query({
    text: `insert into dosvit_tenant_identity (municipality_id) values ($1)`,
    values: [municipalityId],
  })
  await client.query(`
    insert into community_structure_units values ('21000000-0000-4000-8000-000000000003');
    insert into enterprises values ('30000000-0000-4000-8000-000000000011');
    insert into news_tags values ('51000000-0000-4000-8000-000000000050');
    insert into document_tags values ('61000000-0000-4000-8000-000000000032');
    insert into documents values
      ('61000000-0000-4000-8000-000000000101'),
      ('61000000-0000-4000-8000-000000000102');
  `)
}

beforeAll(async () => {
  await client.connect()
  await createTemporaryTarget()
})

afterAll(async () => {
  await client.end()
})

beforeEach(async () => {
  await resetTarget(manifest.municipalityId)
})

describe('PostgreSQL-backed Services migration', () => {
  it('atomically resumes, reconciles exact values, and becomes a no-op', async () => {
    const memory = createMemoryTransfer()
    let injectFailure = true
    const run = () =>
      runServicesMigration({
        mode: 'apply',
        source,
        manifest,
        client,
        objectTransfer: memory.transfer,
        targetOptions: {
          afterCommit: () => {
            if (injectFailure) {
              injectFailure = false
              throw new MigrationOperationalError(
                'INJECTED_AFTER_COMMIT',
                'Fictional connection loss after committed Services batch',
              )
            }
          },
        },
      })

    const failed = await run()
    expect(failed.result).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
    })
    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.result.evidence.loadedRecordCount).toBe(
      resumed.plan.records.length,
    )
    expect(
      await client.query(
        `select id from audit_events where feature_key = 'services'`,
      ),
    ).toMatchObject({
      rows: [expect.objectContaining({ id: expect.any(String) })],
    })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(memory.calls.copies).toBe(1)
    expect(memory.calls.removals).toBe(0)
  })

  it('detects stale values on a completed rerun', async () => {
    const memory = createMemoryTransfer()
    const run = () =>
      runServicesMigration({
        mode: 'apply',
        source,
        manifest,
        client,
        objectTransfer: memory.transfer,
      })
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(`
      update citizen_service_rates
      set rate_text = 'stale target value'
      where title = 'Основний тариф'
    `)
    const stale = await run()
    expect(stale.result).toMatchObject({
      status: 'failed',
      failure: {
        code: 'RECONCILIATION_MISMATCH',
        phase: 'reconciliation',
      },
    })
    expect(stale.result.reconciliation?.comparisons).toContainEqual(
      expect.objectContaining({
        name: 'target-services-rate-checksum',
        matches: false,
      }),
    )
  })

  it('detects an unexpected feature row through full-table reconciliation', async () => {
    const memory = createMemoryTransfer()
    const run = () =>
      runServicesMigration({
        mode: 'apply',
        source,
        manifest,
        client,
        objectTransfer: memory.transfer,
      })
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(`
      insert into service_catalog_sections
        (id, state, slug, title, welcome_json, welcome_html, icon_key,
         sort_order, parent_id, responsible_community_unit_id,
         responsible_enterprise_id, news_tag_id, document_tag_id,
         created_at, updated_at, archived_at)
      values
        ('00000000-0000-4000-8000-000000009999', 'draft', 'unexpected-row',
         'Unexpected row', '{"type":"doc","content":[]}', '', null, 0,
         null, null, null, null, null, now(), now(), null)
    `)
    const output = await run()
    expect(output.result).toMatchObject({
      status: 'failed',
      failure: {
        code: 'RECONCILIATION_MISMATCH',
        phase: 'reconciliation',
      },
    })
    expect(output.result.reconciliation?.comparisons).toContainEqual(
      expect.objectContaining({
        name: 'target-services-section-full-table-count',
        matches: false,
      }),
    )
  })

  it('rejects the wrong tenant without database or object writes', async () => {
    await resetTarget('00000000-0000-4000-8000-000000000999')
    const memory = createMemoryTransfer()
    await expect(
      runServicesMigration({
        mode: 'apply',
        source,
        manifest,
        client,
        objectTransfer: memory.transfer,
      }),
    ).rejects.toMatchObject({ code: 'TENANT_DATABASE_IDENTITY_MISMATCH' })
    expect(memory.calls.copies).toBe(0)
    expect(
      await client.query(
        `select count(*)::integer as count from citizen_services`,
      ),
    ).toMatchObject({ rows: [{ count: 0 }] })
  })

  it('rejects a missing owning-feature reference before object or target writes', async () => {
    await client.query(`delete from enterprises`)
    const memory = createMemoryTransfer()
    await expect(
      runServicesMigration({
        mode: 'apply',
        source,
        manifest,
        client,
        objectTransfer: memory.transfer,
      }),
    ).rejects.toMatchObject({ code: 'SERVICES_TARGET_REFERENCE_MISSING' })
    expect(memory.calls.copies).toBe(0)
    expect(
      await client.query(`
        select
          (select count(*)::integer from service_catalog_settings) as settings,
          (select count(*)::integer from service_catalog_sections) as sections,
          (select count(*)::integer from legacy_migration_checkpoints) as checkpoints
      `),
    ).toMatchObject({
      rows: [{ settings: 0, sections: 0, checkpoints: 0 }],
    })
  })
})
