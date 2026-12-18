import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createFictionalProzorroTendersFixture } from '../fixtures/prozorro-tenders/fictional-prozorro-tenders-fixtures'
import { MigrationOperationalError } from '../migration-error'
import { runProzorroTendersMigration } from './prozorro-tenders-migration'

const fixture = createFictionalProzorroTendersFixture('1.0.3-beta.2')
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-prozorro-tenders-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table document_tags (
      id uuid primary key
    );
    create temporary table community_structure_units (
      id uuid primary key,
      slug text not null,
      edrpou text,
      title text
    );
    create temporary table enterprises (
      id uuid primary key,
      slug text not null,
      edrpou text,
      title text not null
    );
    create temporary table prozorro_tender_settings (
      singleton boolean primary key,
      related_documents_tag_id uuid,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table prozorro_tender_import_runs (
      id uuid primary key,
      idempotency_key text not null unique,
      state text not null,
      started_at timestamptz not null,
      finished_at timestamptz,
      discovered integer not null,
      fetched integer not null,
      created integer not null,
      updated integer not null,
      unchanged integer not null,
      rejected integer not null,
      retired integer not null,
      failure_code text
    );
    create temporary table prozorro_tenders (
      id uuid primary key,
      source_id text not null unique,
      tender_id text not null unique,
      title text not null,
      description text,
      procuring_entity_edrpou text not null,
      status text not null,
      status_group text not null,
      procurement_method text not null,
      procurement_method_type text not null,
      number_of_bids integer,
      published_at timestamptz,
      source_modified_at timestamptz not null,
      enquiry_period_start_at timestamptz,
      enquiry_period_end_at timestamptz,
      tender_period_start_at timestamptz,
      tender_period_end_at timestamptz,
      value_amount numeric,
      value_currency text,
      value_added_tax_included boolean,
      external_url text not null,
      source_payload_sha256 text not null,
      last_seen_import_run_id uuid not null
        references prozorro_tender_import_runs(id),
      last_seen_at timestamptz not null,
      is_current boolean not null
    );
    create temporary table prozorro_tender_owners (
      tender_id uuid not null references prozorro_tenders(id) on delete cascade,
      kind text not null,
      owner_id uuid not null,
      edrpou text not null,
      title text not null,
      public_path text,
      primary key (tender_id, kind, owner_id)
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
      municipality_id uuid not null
        references dosvit_tenant_identity(municipality_id),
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
    truncate table prozorro_tender_owners, prozorro_tenders,
      prozorro_tender_import_runs, prozorro_tender_settings, audit_events,
      legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints,
      document_tags, community_structure_units, enterprises,
      dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [fixture.ids.municipality],
  })
  await client.query({
    text: 'insert into document_tags (id) values ($1)',
    values: [fixture.ids.documentsTag],
  })
  await client.query({
    text: `insert into community_structure_units
             (id, slug, edrpou, title) values ($1, $2, $3, $4)`,
    values: [
      fixture.ids.communityOwner,
      'fictional-procurement-701',
      '00000701',
      'Вигаданий відділ закупівель',
    ],
  })
  await client.query({
    text: `insert into enterprises
             (id, slug, edrpou, title) values ($1, $2, $3, $4)`,
    values: [
      fixture.ids.enterpriseOwner,
      'fictional-enterprise-701',
      '10000701',
      'Вигадане комунальне підприємство',
    ],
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
  await resetTarget()
})

const verifyAssignment = async (): Promise<void> => {}

describe('PostgreSQL-backed Prozorro Tenders migration', () => {
  it('resumes after a committed batch, reconciles exact values and audit, then becomes a no-op', async () => {
    let injectFailure = true
    const run = () =>
      runProzorroTendersMigration({
        mode: 'apply',
        source: fixture.source,
        decisions: fixture.decisions,
        manifest: fixture.manifest,
        client,
        assignmentVerifier: verifyAssignment,
        targetOptions: {
          afterCommit: () => {
            if (!injectFailure) return
            injectFailure = false
            throw new MigrationOperationalError(
              'INJECTED_AFTER_COMMIT',
              'Fictional connection loss after committed Prozorro batch',
            )
          },
        },
      })

    const failed = await run()
    expect(failed.result).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
    })
    expect(
      await client.query(
        'select count(*)::int as count from prozorro_tender_import_runs',
      ),
    ).toMatchObject({ rows: [{ count: 0 }] })
    expect(
      await client.query('select count(*)::int as count from prozorro_tenders'),
    ).toMatchObject({ rows: [{ count: 0 }] })

    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.result.evidence.loadedRecordCount).toBe(5)
    expect(
      await client.query(
        `select status, value_amount::text as value_amount
         from prozorro_tenders order by source_id`,
      ),
    ).toMatchObject({
      rows: [
        { status: 'active.tendering', value_amount: '125000.50' },
        { status: 'complete', value_amount: '250000.25' },
        { status: 'cancelled', value_amount: null },
      ],
    })
    expect(
      await client.query(
        'select count(*)::int as count from prozorro_tender_owners',
      ),
    ).toMatchObject({ rows: [{ count: 2 }] })
    expect(
      await client.query(
        'select count(*)::int as count from legacy_identity_mappings',
      ),
    ).toMatchObject({ rows: [{ count: 3 }] })
    expect(
      await client.query(
        `select action, details ->> 'sourceUpdaterCount' as updater_count
         from audit_events`,
      ),
    ).toMatchObject({
      rows: [
        {
          action: 'prozorro-tenders.legacy-import.completed',
          updater_count: '1',
        },
      ],
    })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
  })

  it('detects stale exact money after a completed run', async () => {
    const run = () =>
      runProzorroTendersMigration({
        mode: 'apply',
        source: fixture.source,
        decisions: fixture.decisions,
        manifest: fixture.manifest,
        client,
        assignmentVerifier: verifyAssignment,
      })
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(
      `update prozorro_tenders set value_amount = 125000.51
       where source_id = 'source-701-1'`,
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
