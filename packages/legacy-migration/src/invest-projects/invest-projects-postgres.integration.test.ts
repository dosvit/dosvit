import { readFileSync } from 'node:fs'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createFictionalInvestmentProjectsObjectTransfer } from '../../fixtures/invest-projects/fictional-object-transfer'
import { MigrationOperationalError } from '../migration-error'
import { parseMigrationManifest } from '../migration-manifest'
import { runInvestmentProjectsMigration } from './invest-projects-migration'
import { parseInvestmentProjectsSourceExportJson } from './invest-projects-source'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/invest-projects/${name}`, import.meta.url),
    'utf8',
  )

const source = parseInvestmentProjectsSourceExportJson(
  readFixture('fictional-beta7.export.json'),
)
const manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta7.migration.json')),
)
const beta5Source = parseInvestmentProjectsSourceExportJson(
  readFixture('fictional-beta5.export.json'),
)
const beta5Manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta5.migration.json')),
)
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-invest-projects-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table investment_project_categories (
      id uuid primary key,
      slug varchar(160) unique not null,
      name varchar(200) not null,
      color varchar(7),
      is_active boolean not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table investment_project_funding_sources (
      id uuid primary key,
      name varchar(200) not null,
      is_active boolean not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table investment_project_tags (
      id uuid primary key,
      name varchar(200) not null,
      revision integer not null,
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
    create temporary table investment_projects (
      id uuid primary key,
      slug varchar(160) unique not null,
      project_number varchar(20),
      title varchar(100) not null,
      introduction varchar(100),
      description_json jsonb not null,
      description_html text not null,
      key_steps_json jsonb,
      key_steps_html text,
      category_id uuid not null references investment_project_categories(id),
      funding_source_id uuid references investment_project_funding_sources(id),
      budget_amount bigint not null,
      profitability_percent integer not null,
      payback_months integer not null,
      author varchar(300),
      creation_on date,
      implementation_on date,
      completion_on date,
      lifecycle text not null,
      cover_object_id uuid references stored_objects(id),
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table investment_project_addresses (
      id uuid primary key,
      project_id uuid not null references investment_projects(id),
      position integer not null,
      postcode varchar(40),
      country varchar(200),
      country_code varchar(2),
      city varchar(300),
      territorial_unit_id uuid,
      region varchar(300),
      district varchar(300),
      street varchar(300),
      building varchar(80),
      apartment varchar(80),
      latitude double precision,
      longitude double precision,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (project_id, position)
    );
    create temporary table investment_project_project_tags (
      project_id uuid not null references investment_projects(id),
      tag_id uuid not null references investment_project_tags(id),
      primary key (project_id, tag_id)
    );
    create temporary table investment_project_gallery_items (
      id uuid primary key,
      project_id uuid not null references investment_projects(id),
      object_id uuid not null references stored_objects(id),
      caption varchar(500),
      position integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (project_id, position)
    );
    create temporary table investment_project_documents (
      id uuid primary key,
      project_id uuid not null references investment_projects(id),
      object_id uuid not null references stored_objects(id),
      title varchar(300) not null,
      position integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (project_id, position)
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
      investment_project_documents,
      investment_project_gallery_items,
      investment_project_project_tags,
      investment_project_addresses,
      investment_projects,
      stored_objects,
      investment_project_tags,
      investment_project_funding_sources,
      investment_project_categories,
      audit_events,
      legacy_identity_mappings,
      legacy_migration_staged_records,
      legacy_migration_checkpoints,
      dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [municipalityId],
  })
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

describe('PostgreSQL-backed Investment Projects migration', () => {
  it('resumes after a committed batch, reconciles exact state, and repeats as a no-op', async () => {
    const memory = createFictionalInvestmentProjectsObjectTransfer()
    let injectFailure = true
    const run = () =>
      runInvestmentProjectsMigration({
        mode: 'apply',
        source,
        manifest,
        client,
        objectTransfer: memory.transfer,
        territorialUnitValidator: { findMissing: async () => [] },
        targetOptions: {
          afterCommit: () => {
            if (injectFailure) {
              injectFailure = false
              throw new MigrationOperationalError(
                'INJECTED_AFTER_COMMIT',
                'Fictional connection loss after committed Investment Projects batch',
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
        "select details->>'featureEnabled' as enabled from audit_events where feature_key = 'invest-projects'",
      ),
    ).toMatchObject({ rows: [{ enabled: 'true' }] })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(memory.calls.copies).toBe(3)
    expect(memory.calls.removals).toBe(0)
  })

  it('detects stale target values and exact full-table residue on completed reruns', async () => {
    const memory = createFictionalInvestmentProjectsObjectTransfer()
    const run = () =>
      runInvestmentProjectsMigration({
        mode: 'apply',
        source,
        manifest,
        client,
        objectTransfer: memory.transfer,
        territorialUnitValidator: { findMissing: async () => [] },
      })
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(`
      update investment_projects
      set budget_amount = budget_amount + 1
      where slug = 'soniachna-testova-stantsiia'
    `)
    const stale = await run()
    expect(stale.result).toMatchObject({
      status: 'failed',
      failure: { code: 'RECONCILIATION_MISMATCH', phase: 'reconciliation' },
    })
    expect(stale.result.reconciliation?.comparisons).toContainEqual(
      expect.objectContaining({
        name: 'target-invest-projects-project-checksum',
        matches: false,
      }),
    )
  })

  it('carries disabled beta.5 data without changing its assignment state', async () => {
    await resetTarget(beta5Manifest.municipalityId)
    const memory = createFictionalInvestmentProjectsObjectTransfer()
    const output = await runInvestmentProjectsMigration({
      mode: 'apply',
      source: beta5Source,
      manifest: beta5Manifest,
      client,
      objectTransfer: memory.transfer,
      territorialUnitValidator: { findMissing: async () => [] },
    })
    expect(output.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(output.plan.featureEnabled).toBe(false)
    expect(
      await client.query(
        "select details->>'featureEnabled' as enabled from audit_events where feature_key = 'invest-projects'",
      ),
    ).toMatchObject({ rows: [{ enabled: 'false' }] })
    expect(
      await client.query(
        'select count(*)::integer as count from investment_projects',
      ),
    ).toMatchObject({ rows: [{ count: 1 }] })
  })

  it('rejects the wrong tenant before database or object mutation', async () => {
    await resetTarget('00000000-0000-4000-8000-000000000999')
    const memory = createFictionalInvestmentProjectsObjectTransfer()
    await expect(
      runInvestmentProjectsMigration({
        mode: 'apply',
        source,
        manifest,
        client,
        objectTransfer: memory.transfer,
        territorialUnitValidator: { findMissing: async () => [] },
      }),
    ).rejects.toMatchObject({ code: 'TENANT_DATABASE_IDENTITY_MISMATCH' })
    expect(memory.calls.copies).toBe(0)
    expect(
      await client.query(
        'select count(*)::integer as count from investment_projects',
      ),
    ).toMatchObject({ rows: [{ count: 0 }] })
  })
})
