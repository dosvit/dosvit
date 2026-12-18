import { readFileSync } from 'node:fs'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { MigrationOperationalError } from '../migration-error'
import { parseMigrationManifest } from '../migration-manifest'
import { runEDataSpendingLegacyMigration } from './e-data-spending-migration'
import { parseEDataSpendingSourceExportJson } from './e-data-spending-source'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/e-data-spending/${name}`, import.meta.url),
    'utf8',
  )

const source = parseEDataSpendingSourceExportJson(
  readFixture('fictional-beta7.export.json'),
)
const manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta7.migration.json')),
)
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-e-data-spending-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table community_structure_units (
      id uuid primary key,
      kind text not null,
      title text,
      edrpou text,
      slug text not null
    );
    create temporary table enterprises (
      id uuid primary key,
      title text not null,
      edrpou text,
      slug text not null
    );
    create temporary table e_data_spending_settings (
      singleton boolean primary key,
      about_json jsonb not null,
      about_html text not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table e_data_spending_import_runs (
      id uuid primary key,
      idempotency_key text not null unique,
      source_kind text not null,
      trigger text not null,
      scope_fingerprint text not null,
      state text not null,
      started_at timestamptz not null,
      finished_at timestamptz,
      fetched integer not null,
      accepted integer not null,
      updated integer not null,
      unchanged integer not null,
      rejected integer not null,
      adapter_contract_version text not null,
      failure_code text
    );
    create temporary table e_data_spending_import_checkpoints (
      source_kind text not null,
      owner_edrpou text not null,
      adapter_contract_version text not null
    );
    create temporary table e_data_spending_import_rejections (
      id uuid primary key
    );
    create temporary table e_data_spending_transactions (
      id uuid primary key,
      source_id text not null unique,
      document_number text,
      document_date date,
      transaction_date timestamptz not null,
      payment_type text,
      source_name text,
      amount numeric not null,
      currency text not null,
      payer_edrpou text not null,
      payer_name text not null,
      recipient_edrpou text not null,
      recipient_name text not null,
      payment_details text not null,
      additional_details text,
      external_url text,
      source_hash text not null,
      adapter_contract_version text not null,
      first_fetched_at timestamptz not null,
      last_seen_at timestamptz not null,
      last_import_run_id uuid not null,
      is_current boolean not null
    );
    create temporary table e_data_spending_transaction_owners (
      transaction_id uuid not null,
      kind text not null,
      owner_id uuid not null,
      edrpou text not null,
      title text not null,
      public_path text,
      first_observed_at timestamptz not null,
      last_observed_at timestamptz not null,
      primary key (transaction_id, kind, owner_id)
    );
    create temporary table e_data_spending_contracts (
      id uuid primary key,
      source_id text not null unique,
      disposer_edrpou text not null,
      document_number text not null,
      document_date date,
      signed_date date,
      subject text not null,
      reason text,
      amount numeric not null,
      currency text not null,
      contractors jsonb not null,
      external_url text,
      source_hash text not null,
      adapter_contract_version text not null,
      first_fetched_at timestamptz not null,
      last_seen_at timestamptz not null,
      last_import_run_id uuid not null,
      is_current boolean not null
    );
    create temporary table e_data_spending_contract_owners (
      contract_id uuid not null,
      kind text not null,
      owner_id uuid not null,
      edrpou text not null,
      title text not null,
      public_path text,
      first_observed_at timestamptz not null,
      last_observed_at timestamptz not null,
      primary key (contract_id, kind, owner_id)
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
  `)
}

const resetTarget = async (): Promise<void> => {
  await client.query(`
    truncate table e_data_spending_contract_owners,
      e_data_spending_transaction_owners, e_data_spending_contracts,
      e_data_spending_transactions, e_data_spending_import_rejections,
      e_data_spending_import_checkpoints, e_data_spending_import_runs,
      e_data_spending_settings, audit_events, legacy_identity_mappings,
      legacy_migration_staged_records, legacy_migration_checkpoints,
      enterprises, community_structure_units,
      dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [manifest.municipalityId],
  })
  await client.query({
    text: `insert into community_structure_units
             (id, kind, title, edrpou, slug)
           values ($1, 'department', $2, '00000000', 'fictional-finance')`,
    values: [
      '27000000-0000-4000-8000-000000000101',
      'Вигаданий фінансовий відділ',
    ],
  })
  await client.query({
    text: `insert into enterprises (id, title, edrpou, slug)
           values ($1, $2, '00000000', 'fictional-enterprise')`,
    values: [
      '27000000-0000-4000-8000-000000000102',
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

describe('PostgreSQL-backed E-data Spending legacy migration', () => {
  it('resumes after a committed batch, reconciles exact values, and becomes a no-op', async () => {
    let injectFailure = true
    const run = () =>
      runEDataSpendingLegacyMigration({
        mode: 'apply',
        source,
        manifest,
        client,
        targetOptions: {
          afterCommit: () => {
            if (!injectFailure) return
            injectFailure = false
            throw new MigrationOperationalError(
              'INJECTED_AFTER_COMMIT',
              'Fictional connection loss after committed E-data batch',
            )
          },
        },
      })

    const failed = await run()
    expect(failed.result).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
    })
    await expect(
      client.query(
        'select count(*)::int as count from e_data_spending_import_runs',
      ),
    ).resolves.toMatchObject({ rows: [{ count: 0 }] })
    await expect(
      client.query(
        'select count(*)::int as count from e_data_spending_transactions',
      ),
    ).resolves.toMatchObject({ rows: [{ count: 0 }] })

    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
      evidence: { loadedRecordCount: 7 },
    })
    await expect(
      client.query(
        `select currency, sum(amount)::text as amount
         from e_data_spending_transactions group by currency`,
      ),
    ).resolves.toMatchObject({
      rows: [{ currency: 'UAH', amount: '9007199254741003.26' }],
    })
    await expect(
      client.query(
        `select count(*)::int as count
         from e_data_spending_transaction_owners`,
      ),
    ).resolves.toMatchObject({ rows: [{ count: 4 }] })
    const hidden = (
      await client.query<{ readonly contractors: readonly unknown[] }>(
        `select contractors from e_data_spending_contracts
         where source_id = 'fictional-upstream-contract-2'`,
      )
    ).rows[0]?.contractors
    expect(hidden).toEqual([
      {
        displayName: 'Вигаданий прихований контрагент',
        publishedIdentifier: null,
        sourceType: 'legacy-hidden-md5',
      },
    ])

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
  })

  it('detects target drift after a completed run', async () => {
    const run = () =>
      runEDataSpendingLegacyMigration({
        mode: 'apply',
        source,
        manifest,
        client,
      })
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(
      `update e_data_spending_transactions set amount = amount + 1
       where source_id = 'fictional-upstream-transaction-1'`,
    )
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })

  it('rejects a wrong municipality and a nonempty first-run target before writes', async () => {
    await client.query('truncate table dosvit_tenant_identity')
    await client.query(
      `insert into dosvit_tenant_identity (municipality_id)
       values ('27000000-0000-4000-8000-000000000099')`,
    )
    await expect(
      runEDataSpendingLegacyMigration({
        mode: 'apply',
        source,
        manifest,
        client,
      }),
    ).rejects.toMatchObject({ code: 'TENANT_DATABASE_IDENTITY_MISMATCH' })

    await resetTarget()
    await client.query(
      `insert into e_data_spending_settings
         (singleton, about_json, about_html, revision, created_at, updated_at)
       values (true, '{"type":"doc","content":[]}', '', 0, now(), now())`,
    )
    await expect(
      runEDataSpendingLegacyMigration({
        mode: 'apply',
        source,
        manifest,
        client,
      }),
    ).rejects.toMatchObject({ code: 'E_DATA_SPENDING_TARGET_NOT_EMPTY' })
    await expect(
      client.query(
        'select count(*)::int as count from e_data_spending_transactions',
      ),
    ).resolves.toMatchObject({ rows: [{ count: 0 }] })
  })
})
