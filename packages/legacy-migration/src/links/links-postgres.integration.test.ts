import { readFileSync } from 'node:fs'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { MigrationOperationalError } from '../migration-error'
import { parseMigrationManifest } from '../migration-manifest'
import { runLinksMigration } from './links-migration'
import { parseLinksSourceExportJson } from './links-source'

const readFixture = (name: string): string =>
  readFileSync(new URL(`../../fixtures/links/${name}`, import.meta.url), 'utf8')

const source = parseLinksSourceExportJson(
  readFixture('fictional-beta2.export.json'),
)
const manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta2.migration.json')),
)
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-links-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table links_external_links (
      id uuid primary key,
      label varchar(191) not null,
      url varchar(2048) not null,
      color_token text not null,
      is_active boolean not null,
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
    truncate table links_external_links, audit_events,
      legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints,
      dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [manifest.municipalityId],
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

describe('PostgreSQL-backed Links migration', () => {
  it('resumes after a committed batch, reconciles exact values, and becomes a no-op', async () => {
    let injectFailure = true
    const run = () =>
      runLinksMigration({
        mode: 'apply',
        source,
        manifest,
        client,
        targetOptions: {
          afterCommit: () => {
            if (!injectFailure) {
              return
            }
            injectFailure = false
            throw new MigrationOperationalError(
              'INJECTED_AFTER_COMMIT',
              'Fictional connection loss after committed Links batch',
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
        'select count(*)::int as count from links_external_links',
      ),
    ).toMatchObject({ rows: [{ count: 0 }] })

    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.result.evidence.loadedRecordCount).toBe(3)
    expect(
      await client.query(
        `select label, is_active from links_external_links
         order by created_at, id`,
      ),
    ).toMatchObject({
      rows: [
        {
          label: 'Портал послуг тестової громади',
          is_active: true,
        },
        { label: 'Відкриті дані тестової громади', is_active: true },
        { label: 'Архівний сервіс тестової громади', is_active: false },
      ],
    })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
  })

  it('detects stale target data after a completed run', async () => {
    const run = () =>
      runLinksMigration({ mode: 'apply', source, manifest, client })
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(
      `update links_external_links set label = 'stale target value'
       where id = (select id from links_external_links order by id limit 1)`,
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
