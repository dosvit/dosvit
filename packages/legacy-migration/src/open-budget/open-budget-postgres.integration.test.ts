import { readFileSync } from 'node:fs'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createFictionalOpenBudgetObjectTransfer } from '../../fixtures/open-budget/fictional-object-transfer'
import { MigrationOperationalError } from '../migration-error'
import { parseMigrationManifest } from '../migration-manifest'
import { runOpenBudgetMigration } from './open-budget-migration'
import { parseOpenBudgetSourceExportJson } from './open-budget-source'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/open-budget/${name}`, import.meta.url),
    'utf8',
  )

const source = parseOpenBudgetSourceExportJson(
  readFixture('fictional-beta6.export.json'),
)
const manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta6.migration.json')),
)
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-open-budget-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const relatedDocumentsTagId = '26000000-0000-4000-8000-000000000101'
const responsibleUnitId = '26000000-0000-4000-8000-000000000102'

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
      kind text not null
    );
    create temporary table open_budget_settings (
      singleton boolean primary key,
      mode text not null,
      official_budget_id varchar(200),
      title_text varchar(200),
      related_documents_tag_id uuid references document_tags(id),
      responsible_unit_id uuid references community_structure_units(id),
      show_participation_budget boolean not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table open_budget_classifiers (
      id uuid primary key,
      type text not null,
      code varchar(100),
      name varchar(500) not null,
      alias varchar(500),
      is_default boolean not null,
      is_total boolean not null,
      is_profitable boolean not null,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table open_budget_entries (
      id uuid primary key,
      classifier_id uuid not null references open_budget_classifiers(id),
      code varchar(100),
      name varchar(500) not null,
      group_code varchar(100),
      group_name varchar(500),
      is_transfer boolean not null,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table open_budget_periods (
      id uuid primary key,
      year integer not null,
      quarter integer not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (year, quarter)
    );
    create temporary table open_budget_values (
      period_id uuid not null references open_budget_periods(id),
      entry_id uuid not null references open_budget_entries(id),
      plan numeric not null,
      fact numeric not null,
      primary key (period_id, entry_id)
    );
    create temporary table open_budget_official_projections (
      budget_id varchar(200) primary key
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
      ready_at timestamptz
    );
    create temporary table open_budget_attachments (
      stored_object_id uuid primary key references stored_objects(id),
      sort integer unique not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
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
    truncate table open_budget_values, open_budget_entries,
      open_budget_classifiers, open_budget_periods, open_budget_settings,
      open_budget_official_projections, open_budget_attachments,
      stored_objects, audit_events,
      legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints,
      document_tags, community_structure_units, dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [manifest.municipalityId],
  })
  await client.query({
    text: 'insert into document_tags (id) values ($1)',
    values: [relatedDocumentsTagId],
  })
  await client.query({
    text: `insert into community_structure_units (id, kind)
           values ($1, 'department')`,
    values: [responsibleUnitId],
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

describe('PostgreSQL-backed Open Budget migration', () => {
  it('resumes after a committed batch, reconciles exact state and objects, and becomes a no-op', async () => {
    const memory = createFictionalOpenBudgetObjectTransfer()
    let injectFailure = true
    const run = () =>
      runOpenBudgetMigration({
        mode: 'apply',
        source,
        manifest,
        client,
        objectTransfer: memory.transfer,
        targetOptions: {
          afterCommit: () => {
            if (!injectFailure) return
            injectFailure = false
            throw new MigrationOperationalError(
              'INJECTED_AFTER_COMMIT',
              'Fictional connection loss after committed Open Budget batch',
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
        'select revision, cursor from legacy_migration_checkpoints',
      ),
    ).toMatchObject({ rows: [{ revision: 1, cursor: '3' }] })

    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
      evidence: { loadedRecordCount: 15 },
    })
    expect(
      await client.query(
        `select classifier.type, period.year, period.quarter,
                sum(value.plan)::text as plan, sum(value.fact)::text as fact
         from open_budget_values value
         join open_budget_periods period on period.id = value.period_id
         join open_budget_entries entry on entry.id = value.entry_id
         join open_budget_classifiers classifier on classifier.id = entry.classifier_id
         group by classifier.type, period.year, period.quarter
         order by period.year, period.quarter, classifier.type`,
      ),
    ).toMatchObject({
      rows: expect.arrayContaining([
        expect.objectContaining({ plan: '1540000', fact: '1490000' }),
      ]),
    })
    expect(memory.calls.copies).toBe(1)
    expect(memory.calls.removals).toBe(0)
    await expect(
      client.query(
        `select attachment.sort, object.original_name, object.owner_feature
         from open_budget_attachments attachment
         join stored_objects object on object.id = attachment.stored_object_id`,
      ),
    ).resolves.toMatchObject({
      rows: [
        {
          sort: 0,
          original_name: 'budget-note.pdf',
          owner_feature: 'open-budget',
        },
      ],
    })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(memory.calls.copies).toBe(1)
  })

  it('detects exact-decimal target drift after a completed checkpoint', async () => {
    const memory = createFictionalOpenBudgetObjectTransfer()
    const run = () =>
      runOpenBudgetMigration({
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
      update open_budget_values
      set plan = plan + 0.125
      where (period_id, entry_id) = (
        select period_id, entry_id from open_budget_values
        order by period_id, entry_id limit 1
      )
    `)
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })

  it('refuses corrupted committed object bytes before touching completed database state', async () => {
    const memory = createFictionalOpenBudgetObjectTransfer()
    const run = () =>
      runOpenBudgetMigration({
        mode: 'apply',
        source,
        manifest,
        client,
        objectTransfer: memory.transfer,
      })

    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    const objectKey = memory.targetObjects.keys().next().value
    if (!objectKey) throw new Error('Fictional target object was not copied')
    memory.targetObjects.set(objectKey, new TextEncoder().encode('corrupt'))

    await expect(run()).rejects.toMatchObject({
      code: 'OPEN_BUDGET_TARGET_OBJECT_CONFLICT',
    })
    expect(
      await client.query(
        `select status, loaded_record_count
         from legacy_migration_checkpoints`,
      ),
    ).toMatchObject({
      rows: [{ status: 'completed', loaded_record_count: 15 }],
    })
  })
})
