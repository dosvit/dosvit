import { readFileSync } from 'node:fs'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { MigrationOperationalError } from '../migration-error'
import { parseMigrationManifest } from '../migration-manifest'
import {
  parseParticipationBudgetSourceExportJson,
  runParticipationBudgetMigration,
} from './participation-budget-migration'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/participation-budget/${name}`, import.meta.url),
    'utf8',
  )

const activeSource = parseParticipationBudgetSourceExportJson(
  readFixture('fictional-active-beta3.export.json'),
)
const activeManifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-active-beta3.migration.json')),
)
const inactiveSource = parseParticipationBudgetSourceExportJson(
  readFixture('fictional-inactive-beta3.export.json'),
)
const inactiveManifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-inactive-beta3.migration.json')),
)
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-participation-budget-migration-test',
  connectionTimeoutMillis: 5_000,
})

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table participation_budget_settings (
      key varchar(16) primary key,
      provider_base_url varchar(2048),
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table participation_budget_snapshots (
      key varchar(16) primary key,
      provider_base_url varchar(2048) not null,
      session_starts_at timestamptz,
      projects_count integer not null,
      budget numeric(24, 2) not null,
      captured_at timestamptz not null
    );
    create temporary table participation_budget_stages (
      snapshot_key varchar(16) not null references participation_budget_snapshots(key) on delete cascade,
      key text not null,
      ends_at timestamptz not null,
      sort_order integer not null,
      primary key (snapshot_key, key)
    );
    create temporary table participation_budget_projects (
      id uuid primary key,
      snapshot_key varchar(16) not null references participation_budget_snapshots(key) on delete cascade,
      code varchar(100) not null,
      name varchar(500) not null,
      created_at timestamptz not null,
      category_name varchar(200),
      category_color varchar(7),
      status text not null,
      author_display_name varchar(300),
      budget numeric(24, 2) not null,
      external_url varchar(2048) not null,
      sort_order integer not null
    );
    create temporary table participation_budget_legacy_imports (
      id uuid primary key,
      scope_id text not null unique,
      source_version varchar(120) not null,
      source_commit varchar(40) not null,
      schema_fingerprint varchar(64) not null,
      assignment_state varchar(16) not null,
      link_history_coverage varchar(16) not null,
      provider_snapshot_coverage varchar(16) not null,
      provider_state jsonb not null,
      source_captured_at timestamptz not null,
      records_checksum varchar(64) not null,
      imported_at timestamptz not null
    );
    create temporary table participation_budget_legacy_records (
      id uuid primary key,
      import_id uuid not null references participation_budget_legacy_imports(id) on delete cascade,
      parent_id uuid,
      record_type varchar(32) not null,
      legacy_id text not null,
      position integer not null,
      payload jsonb not null,
      recorded_at timestamptz not null,
      unique (import_id, record_type, legacy_id)
    );
    create temporary table legacy_identity_mappings (
      mapping_key text primary key,
      scope_id text not null,
      target_id uuid not null,
      entity_type varchar(80) not null,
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
    truncate table participation_budget_projects,
      participation_budget_stages, participation_budget_snapshots,
      participation_budget_settings, participation_budget_legacy_records,
      participation_budget_legacy_imports, legacy_identity_mappings,
      audit_events, legacy_migration_staged_records,
      legacy_migration_checkpoints, dosvit_tenant_identity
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
  await resetTarget(activeManifest.municipalityId)
})

describe('PostgreSQL-backed Participation Budget migration', () => {
  it('resumes after a committed bundle, reconciles exact history, and becomes a no-op', async () => {
    let injectFailure = true
    const run = () =>
      runParticipationBudgetMigration({
        mode: 'apply',
        source: activeSource,
        manifest: activeManifest,
        client,
        targetOptions: {
          afterCommit: () => {
            if (!injectFailure) return
            injectFailure = false
            throw new MigrationOperationalError(
              'INJECTED_AFTER_COMMIT',
              'Fictional connection loss after committed Participation Budget bundle',
            )
          },
        },
      })

    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
      },
    })
    expect(
      await client.query(`select
        (select count(*)::int from participation_budget_legacy_records) as records,
        (select count(*)::int from legacy_identity_mappings) as mappings,
        (select count(*)::int from participation_budget_projects) as projects,
        (select count(*)::int from audit_events) as audits`),
    ).toMatchObject({
      rows: [{ records: 0, mappings: 0, projects: 0, audits: 0 }],
    })
    expect(
      await client.query(
        `select payload->>'status' as status,
                (payload->>'votes')::int as votes
         from participation_budget_legacy_records
         where record_type = 'provider-project'
           and legacy_id like '%PB-104'`,
      ),
    ).toMatchObject({
      rows: [],
    })

    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'completed',
        load: { inserted: 1, updated: 0, unchanged: 0 },
        reconciliation: { verdict: 'matched' },
      },
    })
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'completed',
        load: { inserted: 0, updated: 0, unchanged: 0 },
        reconciliation: { verdict: 'matched' },
      },
    })
  })

  it('transfers disabled-but-retained settings, last-good snapshot, and evidence', async () => {
    await resetTarget(inactiveManifest.municipalityId)
    const output = await runParticipationBudgetMigration({
      mode: 'apply',
      source: inactiveSource,
      manifest: inactiveManifest,
      client,
    })

    expect(output.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(
      await client.query(`select
        (select provider_base_url from participation_budget_settings where key = 'default') as origin,
        (select assignment_state from participation_budget_legacy_imports) as assignment,
        (select provider_state->>'status' from participation_budget_legacy_imports) as provider_status,
        (select count(*)::int from participation_budget_projects) as projects`),
    ).toMatchObject({
      rows: [
        {
          origin: 'https://participation-archive.example.test/',
          assignment: 'inactive',
          provider_status: 'unavailable',
          projects: 1,
        },
      ],
    })
  })

  it('fails closed on stale current, history, mapping, or audit state', async () => {
    const run = () =>
      runParticipationBudgetMigration({
        mode: 'apply',
        source: activeSource,
        manifest: activeManifest,
        client,
      })
    const drifts = [
      `update participation_budget_settings set revision = 99`,
      `update participation_budget_snapshots set projects_count = projects_count + 1`,
      `update participation_budget_legacy_imports set assignment_state = 'inactive'`,
      `update participation_budget_legacy_records
       set payload = jsonb_set(payload, '{votes}', '999'::jsonb)
       where record_type = 'provider-project'
         and legacy_id like '%PB-104'`,
      `update legacy_identity_mappings
       set entity_type = 'participation-budget-stale'
       where scope_id like '%/participation-budget'
         and entity_type = 'participation-budget-provider-project'`,
      `insert into audit_events
         (id, municipality_id, actor_type, actor_id, actor_subject,
          actor_organization_id, actor_display_name, system_actor,
          request_id, feature_key, action, target_type, target_id,
          details, occurred_at, recorded_at)
       select '00000000-0000-4000-8000-000000000099', municipality_id,
          actor_type, actor_id, actor_subject, actor_organization_id,
          actor_display_name, system_actor, 'stale-extra-audit', feature_key,
          action, target_type, target_id, details, occurred_at, recorded_at
       from audit_events limit 1`,
    ] as const

    for (const drift of drifts) {
      await resetTarget(activeManifest.municipalityId)
      await expect(run()).resolves.toMatchObject({
        result: { status: 'completed' },
      })
      await client.query(drift)
      await expect(run()).resolves.toMatchObject({
        result: {
          status: 'failed',
          failure: { code: 'RECONCILIATION_MISMATCH' },
          reconciliation: { verdict: 'mismatched' },
        },
      })
    }
  })

  it('refuses a non-empty target before creating a checkpoint', async () => {
    await client.query(
      `insert into participation_budget_settings
         (key, provider_base_url, revision, created_at, updated_at)
       values ('default', null, 1, now(), now())`,
    )

    await expect(
      runParticipationBudgetMigration({
        mode: 'apply',
        source: activeSource,
        manifest: activeManifest,
        client,
      }),
    ).rejects.toMatchObject({ code: 'PARTICIPATION_BUDGET_TARGET_NOT_EMPTY' })
    expect(
      await client.query(
        'select count(*)::int as count from legacy_migration_checkpoints',
      ),
    ).toMatchObject({ rows: [{ count: 0 }] })
  })
})
