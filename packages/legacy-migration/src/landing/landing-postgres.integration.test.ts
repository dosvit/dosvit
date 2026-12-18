import { createHash } from 'node:crypto'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  createFictionalLandingObjectReader,
  fictionalLandingFixtures,
} from '../fixtures/landing/fictional-landing-fixtures'
import { MigrationOperationalError } from '../migration-error'
import { runLandingMigration } from './landing-migration'

const fixture = fictionalLandingFixtures[0]
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-landing-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const targetBytes = new Map<string, Uint8Array>()
const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const objectTransfer = {
  reader: createFictionalLandingObjectReader(),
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
    create temporary table landing_settings (
      singleton boolean primary key,
      emblem_size text not null,
      title_size text not null,
      emblem_alignment text not null,
      identity_surface text not null,
      informers_surface text not null,
      cover_mode text not null,
      cover_object_id uuid references stored_objects(id),
      show_community_head boolean not null,
      informer_size text not null,
      informer_cards_have_background boolean not null,
      welcome_enabled boolean not null,
      welcome_text text,
      shortcut_corner text not null,
      shortcut_shape text not null,
      shortcut_size text not null,
      youtube_video_id text,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table landing_gallery_items (
      id uuid primary key,
      object_id uuid not null references stored_objects(id),
      alt_text text,
      sort_order integer not null unique,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table landing_informers (
      id uuid primary key,
      value text not null,
      title text not null,
      description text,
      sort_order integer not null unique,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table landing_shortcuts (
      id uuid primary key,
      feature_key text not null unique,
      sort_order integer not null unique,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table landing_sections (
      id uuid primary key,
      contribution_key text not null unique,
      sort_order integer not null unique,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table landing_partners (
      id uuid primary key,
      logo_object_id uuid not null references stored_objects(id),
      label text not null,
      url text not null,
      is_active boolean not null,
      sort_order integer not null unique,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table landing_useful_links (
      id uuid primary key,
      title text not null,
      url text not null,
      is_active boolean not null,
      sort_order integer not null unique,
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
    truncate table landing_gallery_items, landing_informers,
      landing_shortcuts, landing_sections, landing_partners,
      landing_useful_links, landing_settings, stored_objects, audit_events,
      legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints,
      dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [fixture.source.source.manifest.municipalityId],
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

const platform = {
  featureEnabled: true,
  defaultFeatureKey: 'landing',
  menuDisabled: false,
  enabledFeatureKeys: fixture.source.source.manifest.coreEnabledFeatureKeys,
  compiledFeatureKeys: [
    'community-structure',
    'landing',
    'news',
    'participation-budget',
  ],
  compiledContributionKeys: [
    'news.latest-news',
    'participation-budget.participation-budget',
  ],
} as const

const run = (afterCommit?: () => Promise<void> | void) =>
  runLandingMigration({
    mode: 'apply',
    source: fixture.source,
    decisions: fixture.decisions,
    manifest: fixture.manifest,
    client,
    assignmentVerifier: async ({ expected }) => {
      expect(expected.assignmentId).toBe(
        fixture.source.source.manifest.coreAssignment.assignmentId,
      )
    },
    platformStateReader: async () => platform,
    publicRoutesReader: async () => ['/', '/landing'],
    objectTransfer,
    ...(afterCommit ? { afterCommit } : {}),
  })

describe('PostgreSQL-backed Landing migration', () => {
  it('resumes after a committed batch, reconciles rows and bytes, then becomes a no-op', async () => {
    let injectFailure = true
    const failed = await run(() => {
      if (!injectFailure) return
      injectFailure = false
      throw new MigrationOperationalError(
        'INJECTED_AFTER_COMMIT',
        'Fictional connection loss after a committed Landing batch',
      )
    })
    expect(failed.result).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
    })
    expect(
      await client.query(
        `select count(*)::int count from stored_objects
         where owner_feature='landing'`,
      ),
    ).toMatchObject({ rows: [{ count: 0 }] })
    expect(targetBytes.size).toBe(6)

    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.result.evidence.loadedRecordCount).toBe(20)
    expect(
      await client.query(
        `select feature_key from landing_shortcuts order by sort_order`,
      ),
    ).toMatchObject({
      rows: [
        { feature_key: 'news' },
        { feature_key: 'community-structure' },
        { feature_key: 'participation-budget' },
      ],
    })
    expect(
      await client.query(
        `select contribution_key from landing_sections order by sort_order`,
      ),
    ).toMatchObject({
      rows: [
        { contribution_key: 'news.latest-news' },
        {
          contribution_key: 'participation-budget.participation-budget',
        },
      ],
    })
    expect(
      await client.query(
        `select label, is_active from landing_partners order by sort_order`,
      ),
    ).toMatchObject({
      rows: [
        { label: 'Global Communities', is_active: true },
        {
          label: 'Агентство США з міжнародного розвитку (USAID)',
          is_active: true,
        },
        { label: 'SocialBoost', is_active: true },
        { label: 'Вигаданий партнер громади', is_active: true },
      ],
    })
    expect(
      await client.query(
        'select count(*)::int count from legacy_identity_mappings',
      ),
    ).toMatchObject({ rows: [{ count: 20 }] })
    expect(
      await client.query(
        `select action, details ->> 'sourceVersion' source_version,
                (details ->> 'objectCount')::int object_count
         from audit_events`,
      ),
    ).toMatchObject({
      rows: [
        {
          action: 'landing.legacy-import.completed',
          source_version: '0.3.3-beta.7',
          object_count: 6,
        },
      ],
    })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(repeated.objectTransfer).toMatchObject({ copied: 0, unchanged: 6 })
  })

  it('detects an unmapped stale Landing row after a completed checkpoint', async () => {
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(`insert into landing_useful_links
      (id, title, url, is_active, sort_order, created_at, updated_at)
      values ('90000000-0000-4000-8000-000000000099', 'Сторонній рядок',
              'https://stale.example.test/', false, 99, now(), now())`)
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })

  it('rechecks Core routing and registry state during reconciliation', async () => {
    let reads = 0
    const output = await runLandingMigration({
      mode: 'apply',
      source: fixture.source,
      decisions: fixture.decisions,
      manifest: fixture.manifest,
      client,
      assignmentVerifier: async () => undefined,
      platformStateReader: async () => {
        reads += 1
        return reads === 1 ? platform : { ...platform, menuDisabled: true }
      },
      publicRoutesReader: async () => ['/', '/landing'],
      objectTransfer,
    })
    expect(reads).toBe(2)
    expect(output.result).toMatchObject({
      status: 'failed',
      failure: {
        phase: 'reconciliation',
        code: 'RECONCILIATION_MISMATCH',
      },
      reconciliation: { verdict: 'mismatched' },
    })
    expect(output.result.reconciliation?.comparisons).toContainEqual(
      expect.objectContaining({
        name: 'landing-menu-disabled',
        matches: false,
      }),
    )
  })
})
