import { readFileSync } from 'node:fs'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  emptyCoreShellExceptions,
  parseCoreShellExceptions,
} from './core-shell-exceptions'
import {
  createCoreShellManifest,
  runCoreShellMigration,
} from './core-shell-migration'
import type { LegacyCoreExport } from './core-shell-model'
import { parseMysqlCoreExport } from './mysql-core-export'

const fixture = readFileSync(
  new URL('../../fixtures/core-shell/fictional-core.sql', import.meta.url),
  'utf8',
)
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-core-shell-integration-test',
  connectionTimeoutMillis: 5_000,
})

const createTemporaryPlatform = async (): Promise<void> => {
  await client.query(`
    create temporary table regions (
      id uuid primary key, name text not null,
      created_at timestamptz not null, updated_at timestamptz not null
    );
    create temporary table settlement_types (
      id uuid primary key, name text not null,
      created_at timestamptz not null, updated_at timestamptz not null
    );
    create temporary table territorial_districts (
      id uuid primary key, region_id uuid not null, name text not null,
      created_at timestamptz not null, updated_at timestamptz not null
    );
    create temporary table municipalities (
      id uuid primary key, key text unique not null, name text not null,
      short_name text not null, region_name text not null, timezone text not null,
      theme text not null, default_feature_key text not null,
      logto_organization_id text, menu_enabled boolean not null,
      is_test boolean not null, created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table municipality_domains (
      id uuid primary key, municipality_id uuid not null, hostname text unique not null,
      is_primary boolean not null, created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table municipality_branding (
      municipality_id uuid primary key, meta_title text, meta_description text,
      logo_object_id uuid, share_image_object_id uuid,
      legacy_logo_source_path text, legacy_share_image_source_path text,
      created_at timestamptz not null, updated_at timestamptz not null
    );
    create temporary table municipality_features (
      municipality_id uuid not null, feature_key text not null,
      enabled boolean not null, navigation_enabled boolean not null,
      navigation_order integer not null, admin_navigation_enabled boolean not null,
      extended_navigation_enabled boolean not null,
      extended_navigation_order integer, revision integer not null default 1,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      primary key (municipality_id, feature_key)
    );
    create temporary table municipality_legacy_routes (
      id uuid primary key, municipality_id uuid not null, feature_key text not null,
      from_path text not null, to_path text not null, created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (municipality_id, from_path)
    );
    create temporary table territorial_units (
      id uuid primary key, municipality_id uuid not null, district_id uuid not null,
      settlement_type_id uuid not null, name text not null, legacy_slug text not null,
      area_square_kilometers double precision, population integer,
      created_at timestamptz not null, updated_at timestamptz not null
    );
    create temporary table municipality_geography (
      municipality_id uuid primary key, region_id uuid not null,
      administrative_center_id uuid, created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table legacy_identity_mappings (
      mapping_key text primary key, scope_id text not null, target_id uuid not null,
      entity_type text not null, legacy_id text not null,
      created_at timestamptz not null, updated_at timestamptz not null,
      unique (scope_id, target_id)
    );
    create temporary table legacy_migration_checkpoints (
      scope_id text primary key, manifest_checksum text not null,
      revision integer not null, status text not null, cursor text,
      extracted_record_count integer not null, loaded_record_count integer not null,
      source_checksum text not null, target_checksum text not null,
      created_at timestamptz not null, updated_at timestamptz not null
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
  `)
}

beforeAll(async () => {
  await client.connect()
  await createTemporaryPlatform()
})

afterAll(async () => {
  await client.end()
})

beforeEach(async () => {
  await client.query(`
    truncate table
      municipality_geography,
      territorial_units,
      municipality_legacy_routes,
      municipality_features,
      municipality_branding,
      municipality_domains,
      municipalities,
      territorial_districts,
      settlement_types,
      regions,
      legacy_identity_mappings,
      legacy_migration_staged_records,
      legacy_migration_checkpoints
  `)
})

describe('PostgreSQL-backed Core shell migration', () => {
  it('atomically upserts, reconciles, and becomes a completed no-op', async () => {
    const manifest = createCoreShellManifest({
      sourceDatabase: 'fictional-core',
      sourceVersion: 'integration-v1',
      exportChecksum:
        'edd4dfe8db349dc5d77f6b242381ba89885e7af2df8952a04c6191f232c30e33',
    })
    const run = () =>
      runCoreShellMigration({
        mode: 'apply',
        source: parseMysqlCoreExport(fixture),
        exceptions: emptyCoreShellExceptions,
        manifest,
        client,
      })

    const first = await run()
    expect(first.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(first.result.load.inserted).toBe(first.plan.records.length)

    const targetCounts = await client.query<{
      readonly municipalities: number
      readonly features: number
      readonly units: number
    }>(`
      select
        (select count(*)::integer from municipalities) as municipalities,
        (select count(*)::integer from municipality_features) as features,
        (select count(*)::integer from territorial_units) as units
    `)
    expect(targetCounts.rows[0]).toEqual({
      municipalities: 1,
      features: 2,
      units: 1,
    })

    await client.query(`
      update municipality_branding
      set
        logo_object_id = '00000000-0000-4000-8000-000000000901',
        share_image_object_id = '00000000-0000-4000-8000-000000000902'
    `)
    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    await expect(
      client
        .query<{
          readonly logo_object_id: string
          readonly share_image_object_id: string
        }>(
          'select logo_object_id, share_image_object_id from municipality_branding',
        )
        .then((result) => result.rows[0]),
    ).resolves.toEqual({
      logo_object_id: '00000000-0000-4000-8000-000000000901',
      share_image_object_id: '00000000-0000-4000-8000-000000000902',
    })
  })

  it('rejects changed reviewed decisions after a completed checkpoint', async () => {
    const parsed = parseMysqlCoreExport(fixture)
    const navigation = parsed.settings.find(
      (setting) =>
        setting.municipalityLegacyId === '100' &&
        setting.name === 'layout' &&
        setting.key === 'navigation',
    )
    if (!navigation) {
      throw new Error('Fictional Core navigation setting is missing')
    }
    const source: LegacyCoreExport = {
      ...parsed,
      settings: [
        ...parsed.settings,
        {
          ...navigation,
          legacyId: '99',
          value: {
            menuDisabled: true,
            defaultMainPage: 'static-pages',
          },
        },
      ],
    }
    const manifest = createCoreShellManifest({
      sourceDatabase: 'fictional-core',
      sourceVersion: 'decision-change-v1',
      exportChecksum:
        'edd4dfe8db349dc5d77f6b242381ba89885e7af2df8952a04c6191f232c30e33',
    })
    const run = (navigationSettingLegacyId: string) =>
      runCoreShellMigration({
        mode: 'apply',
        source,
        exceptions: parseCoreShellExceptions({
          version: 1,
          municipalities: {
            '100': { navigationSettingLegacyId },
          },
        }),
        manifest,
        client,
      })

    const first = await run(navigation.legacyId)
    expect(first.result.status).toBe('completed')

    const changedDecision = await run('99')
    expect(changedDecision.result).toMatchObject({
      status: 'failed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      failure: {
        phase: 'checkpoint',
        code: 'MANIFEST_CHECKSUM_MISMATCH',
      },
    })
    expect(changedDecision.executionIdentity).not.toEqual(
      first.executionIdentity,
    )

    const retained = await client.query<{
      readonly default_feature_key: string
      readonly menu_enabled: boolean
    }>(
      'select default_feature_key, menu_enabled from municipalities where key = $1',
      ['fictional-hromada'],
    )
    expect(retained.rows[0]).toEqual({
      default_feature_key: 'news',
      menu_enabled: true,
    })
  })

  it('fails completed-run reconciliation when an imported value is stale', async () => {
    const manifest = createCoreShellManifest({
      sourceDatabase: 'fictional-core',
      sourceVersion: 'stale-target-v1',
      exportChecksum:
        'edd4dfe8db349dc5d77f6b242381ba89885e7af2df8952a04c6191f232c30e33',
    })
    const run = () =>
      runCoreShellMigration({
        mode: 'apply',
        source: parseMysqlCoreExport(fixture),
        exceptions: emptyCoreShellExceptions,
        manifest,
        client,
      })

    const first = await run()
    expect(first.result.status).toBe('completed')
    await client.query(
      `
        update municipality_features
        set enabled = not enabled
        where feature_key = 'news'
      `,
    )

    const stale = await run()
    expect(stale.result).toMatchObject({
      status: 'failed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'mismatched' },
      failure: {
        phase: 'reconciliation',
        code: 'RECONCILIATION_MISMATCH',
      },
    })
    expect(stale.result.reconciliation?.comparisons).toContainEqual(
      expect.objectContaining({
        name: 'target-feature-checksum',
        matches: false,
      }),
    )
  })
})
