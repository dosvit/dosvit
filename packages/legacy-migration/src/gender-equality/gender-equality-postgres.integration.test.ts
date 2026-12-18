import { genderEqualitySectionKeys } from '@dosvit/contracts/gender-equality'
import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { checksumJson } from '../canonical-json'
import { createFictionalGenderEqualityMigrationFixture } from '../fixtures/gender-equality/fictional-gender-equality-fixtures'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue } from '../migration-model'
import { parseGenderEqualityTransformDecisions } from './gender-equality-decisions'
import {
  type GenderEqualityAssignmentVerifier,
  runGenderEqualityMigration,
} from './gender-equality-migration'

const rich = createFictionalGenderEqualityMigrationFixture('rich')
const disabled = createFictionalGenderEqualityMigrationFixture('disabled')
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-gender-equality-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table news_tags (
      id uuid primary key
    );
    create temporary table document_tags (
      id uuid primary key
    );
    create temporary table gender_equality_sections (
      key varchar(96) primary key,
      body_json jsonb not null,
      body_html text not null,
      is_published boolean not null,
      revision integer not null check (revision >= 1),
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table gender_equality_settings (
      key varchar(16) primary key check (key = 'default'),
      news_tag_id uuid references news_tags(id) on delete set null,
      documents_tag_id uuid references document_tags(id) on delete set null,
      revision integer not null check (revision >= 1),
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

type Fixture = ReturnType<typeof createFictionalGenderEqualityMigrationFixture>

const resetTarget = async (fixture: Fixture): Promise<void> => {
  await client.query(`
    truncate table gender_equality_settings, gender_equality_sections,
      audit_events, legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints,
      news_tags, document_tags, dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [fixture.manifest.municipalityId],
  })
  if (fixture.scope.newsTagId) {
    await client.query({
      text: 'insert into news_tags (id) values ($1)',
      values: [fixture.scope.newsTagId],
    })
  }
  if (fixture.scope.documentsTagId) {
    await client.query({
      text: 'insert into document_tags (id) values ($1)',
      values: [fixture.scope.documentsTagId],
    })
  }
  for (const key of genderEqualitySectionKeys) {
    await client.query({
      text: `insert into gender_equality_sections
               (key, body_json, body_html, is_published, revision,
                created_at, updated_at)
             values ($1, '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
                     '<p></p>', false, 1,
                     '2024-01-01T00:00:00.000Z',
                     '2024-01-01T00:00:00.000Z')`,
      values: [key],
    })
  }
  await client.query(`
    insert into gender_equality_settings
      (key, news_tag_id, documents_tag_id, revision, created_at, updated_at)
    values ('default', null, null, 1,
            '2024-01-01T00:00:00.000Z', '2024-01-01T00:00:00.000Z')
  `)
}

const assignmentVerifier =
  (
    fixture: Fixture,
    calls: { count: number },
  ): GenderEqualityAssignmentVerifier =>
  async ({ municipalityId, featureKey, expected }) => {
    calls.count += 1
    const source = fixture.source.source.manifest
    const authoritative = {
      ...source.coreAssignment,
      sourceVersion: source.sourceVersion,
      sourceCommit: source.sourceCommit,
    }
    if (
      municipalityId !== fixture.manifest.municipalityId ||
      featureKey !== 'gender-equality' ||
      checksumJson(expected as unknown as JsonValue) !==
        checksumJson(authoritative as unknown as JsonValue)
    ) {
      throw new Error('Fictional Core assignment does not match')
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
  await resetTarget(rich)
})

describe('PostgreSQL-backed Gender Equality migration', () => {
  it('resumes an interrupted transaction sequence, reconciles, audits, and becomes a no-op', async () => {
    let injectFailure = true
    const verifierCalls = { count: 0 }
    const run = () =>
      runGenderEqualityMigration({
        mode: 'apply',
        source: rich.source,
        decisions: rich.decisions,
        manifest: rich.manifest,
        client,
        assignmentVerifier: assignmentVerifier(rich, verifierCalls),
        targetOptions: {
          afterCommit: () => {
            if (!injectFailure) return
            injectFailure = false
            throw new MigrationOperationalError(
              'INJECTED_AFTER_COMMIT',
              'Fictional connection loss after committed Gender Equality batch',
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
        `select count(*)::int as count from gender_equality_sections
         where updated_at = '2025-03-10T09:00:00.000Z'`,
      ),
    ).toMatchObject({ rows: [{ count: 0 }] })
    expect(
      await client.query(
        'select revision, cursor from legacy_migration_checkpoints',
      ),
    ).toMatchObject({ rows: [{ revision: 1, cursor: '4' }] })

    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
      evidence: { loadedRecordCount: 11 },
    })
    expect(
      await client.query(
        `select count(*)::int as total,
                count(*) filter (where is_published)::int as published
         from gender_equality_sections`,
      ),
    ).toMatchObject({ rows: [{ total: 10, published: 7 }] })
    expect(
      await client.query(
        `select news_tag_id::text, documents_tag_id::text
         from gender_equality_settings where key = 'default'`,
      ),
    ).toMatchObject({
      rows: [
        {
          news_tag_id: rich.scope.newsTagId,
          documents_tag_id: rich.scope.documentsTagId,
        },
      ],
    })
    expect(
      await client.query(
        'select count(*)::int as count from legacy_identity_mappings',
      ),
    ).toMatchObject({ rows: [{ count: 11 }] })
    const audits = await client.query<{ readonly details: unknown }>(
      `select details from audit_events
       where action = 'gender-equality.legacy-import.completed'`,
    )
    expect(audits.rows).toHaveLength(1)
    expect(audits.rows[0]?.details).toMatchObject({
      featureEnabled: true,
      sourceArticleCount: 10,
      sourceSettingsCount: 1,
      loadedRecordCount: 11,
    })
    expect(JSON.stringify(audits.rows[0]?.details)).not.toContain(
      'Вигаданий матеріал',
    )

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(verifierCalls.count).toBe(3)
  })

  it('detects target drift after a completed checkpoint without overwriting it', async () => {
    const calls = { count: 0 }
    const run = () =>
      runGenderEqualityMigration({
        mode: 'apply',
        source: rich.source,
        decisions: rich.decisions,
        manifest: rich.manifest,
        client,
        assignmentVerifier: assignmentVerifier(rich, calls),
      })
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(
      `update gender_equality_sections set body_html = '<p>stale target</p>'
       where key = 'what-is-gender-equality'`,
    )
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
    expect(
      await client.query(
        `select body_html from gender_equality_sections
         where key = 'what-is-gender-equality'`,
      ),
    ).toMatchObject({ rows: [{ body_html: '<p>stale target</p>' }] })
  })

  it('rejects changed reviewed decisions after completion', async () => {
    const calls = { count: 0 }
    const run = (decisions = rich.decisions) =>
      runGenderEqualityMigration({
        mode: 'apply',
        source: rich.source,
        decisions,
        manifest: rich.manifest,
        client,
        assignmentVerifier: assignmentVerifier(rich, calls),
      })
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    const changed = structuredClone(rich.decisionsValue)
    changed.review.reviewId = 'fictional-gender-equality-rich-review-v2'
    await expect(
      run(parseGenderEqualityTransformDecisions(changed)),
    ).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'MANIFEST_CHECKSUM_MISMATCH', phase: 'checkpoint' },
      },
    })
    expect(
      await client.query('select count(*)::int as count from audit_events'),
    ).toMatchObject({ rows: [{ count: 1 }] })
  })

  it('detects completion-audit drift after a completed checkpoint', async () => {
    const calls = { count: 0 }
    const run = () =>
      runGenderEqualityMigration({
        mode: 'apply',
        source: rich.source,
        decisions: rich.decisions,
        manifest: rich.manifest,
        client,
        assignmentVerifier: assignmentVerifier(rich, calls),
      })
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(
      `update audit_events
       set details = jsonb_set(details, '{sourceArticleCount}', '99'::jsonb)
       where action = 'gender-equality.legacy-import.completed'`,
    )
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })

  it('retains published content while recording an inactive Core assignment', async () => {
    await resetTarget(disabled)
    const calls = { count: 0 }
    const output = await runGenderEqualityMigration({
      mode: 'apply',
      source: disabled.source,
      decisions: disabled.decisions,
      manifest: disabled.manifest,
      client,
      assignmentVerifier: assignmentVerifier(disabled, calls),
    })
    expect(output).toMatchObject({
      plan: { featureEnabled: false, publicRoutes: [] },
      result: { status: 'completed', reconciliation: { verdict: 'matched' } },
    })
    expect(
      await client.query(
        `select count(*) filter (where is_published)::int as published
         from gender_equality_sections`,
      ),
    ).toMatchObject({ rows: [{ published: 2 }] })
    expect(
      await client.query(
        `select details->>'featureEnabled' as enabled from audit_events
         where action = 'gender-equality.legacy-import.completed'`,
      ),
    ).toMatchObject({ rows: [{ enabled: 'false' }] })
    expect(calls.count).toBe(1)
  })
})
