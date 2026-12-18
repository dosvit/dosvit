import { readFileSync } from 'node:fs'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { MigrationOperationalError } from '../migration-error'
import { createDeterministicTargetId } from '../migration-identity'
import {
  createMigrationScope,
  parseMigrationManifest,
} from '../migration-manifest'
import { buildStaticPagesPlan } from './build-static-pages-plan'
import { createPostgresStaticPagesTarget } from './postgres-static-pages-target'
import {
  createMemoryStaticPagesObjectTransfer,
  createStaticPagesAssetTestFixture,
  staticPagesTargetTestCoordinate,
} from './static-pages-asset-test-support'
import { runStaticPagesMigration } from './static-pages-migration'
import { parseStaticPagesSourceExportJson } from './static-pages-source'

const readFixture = (name: string) =>
  readFileSync(
    new URL(`../../fixtures/static-pages/${name}`, import.meta.url),
    'utf8',
  )

const beta9Source = parseStaticPagesSourceExportJson(
  readFixture('fictional-beta9.export.json'),
)
const beta10Raw = readFixture('fictional-beta10.export.json')
const beta10Source = parseStaticPagesSourceExportJson(beta10Raw)
const beta9Manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta9.migration.json')),
)
const beta10Manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta10.migration.json')),
)
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-static-pages-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key,
      database_name text not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table static_page_groups (
      id uuid primary key,
      slug varchar(120) unique not null,
      title varchar(200) not null,
      menu_icon varchar(80),
      is_active boolean not null,
      sort integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table static_pages (
      id uuid primary key,
      group_id uuid references static_page_groups(id),
      slug varchar(120) unique not null,
      title varchar(200) not null,
      body jsonb not null,
      body_html text not null,
      state text not null,
      published_at timestamptz,
      in_menu boolean not null,
      menu_icon varchar(80),
      sort integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table static_page_slug_redirects (
      old_slug varchar(120) primary key,
      page_id uuid not null references static_pages(id) on delete cascade,
      created_at timestamptz not null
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
    create temporary table static_page_gallery_items (
      id uuid primary key,
      page_id uuid not null references static_pages(id),
      stored_object_id uuid unique not null references stored_objects(id),
      alt_text varchar(400),
      sort integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table static_page_documents (
      id uuid primary key,
      page_id uuid not null references static_pages(id),
      stored_object_id uuid unique not null references stored_objects(id),
      title varchar(400),
      sort integer not null,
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
  `)
}

const resetTarget = async (municipalityId: string): Promise<void> => {
  await client.query(`
    truncate table
      static_page_gallery_items,
      static_page_documents,
      static_page_slug_redirects,
      static_pages,
      static_page_groups,
      stored_objects,
      legacy_identity_mappings,
      legacy_migration_staged_records,
      legacy_migration_checkpoints,
      dosvit_tenant_identity
  `)
  await client.query({
    text: `
      insert into dosvit_tenant_identity (
        municipality_id,
        database_name,
        created_at,
        updated_at
      )
      values ($1, 'fictional_tenant', now(), now())
    `,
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
  await resetTarget(beta9Manifest.municipalityId)
})

describe('PostgreSQL-backed Static Pages migration', () => {
  it('preserves changed canonical slugs and supports a canonical reversion', async () => {
    const scope = createMigrationScope(beta9Manifest)
    const target = createPostgresStaticPagesTarget(client)
    const targetId = createDeterministicTargetId(beta9Manifest, {
      entityType: 'static-page',
      legacyId: 'redirect-test-page',
    })
    const mappingKey = `${scope.id}/static-page/redirect-test-page`
    const checksum = 'a'.repeat(64)
    const record = (slug: string, updatedAt: string) => ({
      identity: {
        entityType: 'static-page',
        legacyId: 'redirect-test-page',
      },
      mappingKey,
      targetId,
      value: {
        kind: 'page' as const,
        groupId: null,
        slug,
        title: 'Тест канонічного шляху',
        body: { type: 'doc', content: [] },
        bodyHtml: '<p></p>',
        state: 'published' as const,
        publishedAt: '2026-01-01T00:00:00.000Z',
        inMenu: false,
        menuIcon: null,
        sort: 10,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt,
      },
    })
    const commit = (revision: number, slug: string, updatedAt: string) =>
      target.loader.commitBatch({
        scope,
        expectedRevision: revision - 1,
        nextCheckpoint: {
          scopeId: scope.id,
          manifestChecksum: scope.manifestChecksum,
          revision,
          status: 'running',
          cursor: String(revision),
          extractedRecordCount: revision,
          loadedRecordCount: revision,
          sourceChecksum: checksum,
          targetChecksum: checksum,
        },
        records: [record(slug, updatedAt)],
      })

    await expect(
      commit(1, 'pershyi-kanonichnyi-shliakh', '2026-01-01T00:00:00.000Z'),
    ).resolves.toEqual({ inserted: 1, updated: 0, unchanged: 0 })
    await expect(
      commit(2, 'druhyi-kanonichnyi-shliakh', '2026-02-01T00:00:00.000Z'),
    ).resolves.toEqual({ inserted: 0, updated: 1, unchanged: 0 })
    await expect(
      client.query(`
        select old_slug, page_id::text
        from static_page_slug_redirects
        order by old_slug
      `),
    ).resolves.toMatchObject({
      rows: [
        {
          old_slug: 'pershyi-kanonichnyi-shliakh',
          page_id: targetId,
        },
      ],
    })

    await expect(
      commit(3, 'pershyi-kanonichnyi-shliakh', '2026-03-01T00:00:00.000Z'),
    ).resolves.toEqual({ inserted: 0, updated: 1, unchanged: 0 })
    await expect(
      client.query(`
        select old_slug, page_id::text
        from static_page_slug_redirects
        order by old_slug
      `),
    ).resolves.toMatchObject({
      rows: [
        {
          old_slug: 'druhyi-kanonichnyi-shliakh',
          page_id: targetId,
        },
      ],
    })
  })

  it('atomically resumes beta.9 after a committed batch and becomes a no-op', async () => {
    let injectFailure = true
    const run = () =>
      runStaticPagesMigration({
        mode: 'apply',
        source: beta9Source,
        manifest: beta9Manifest,
        client,
        targetOptions: {
          afterCommit: () => {
            if (injectFailure) {
              injectFailure = false
              throw new MigrationOperationalError(
                'INJECTED_AFTER_COMMIT',
                'Fictional connection loss after commit',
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
      evidence: { loadedRecordCount: 3 },
    })
    const counts = await client.query<{
      readonly groups: number
      readonly pages: number
      readonly mappings: number
    }>(`
      select
        (select count(*)::integer from static_page_groups) as groups,
        (select count(*)::integer from static_pages) as pages,
        (select count(*)::integer from legacy_identity_mappings) as mappings
    `)
    expect(counts.rows[0]).toEqual({ groups: 1, pages: 2, mappings: 3 })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
  })

  it('imports beta.10 and detects a stale target value on completed rerun', async () => {
    await resetTarget(beta10Manifest.municipalityId)
    const run = () =>
      runStaticPagesMigration({
        mode: 'apply',
        source: beta10Source,
        manifest: beta10Manifest,
        client,
      })

    const first = await run()
    expect(first.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(first.result.load.inserted).toBe(5)

    await client.query(`
      update static_pages
      set title = 'Stale target value'
      where slug = 'test-rules'
    `)
    const stale = await run()
    expect(stale.result).toMatchObject({
      status: 'failed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'mismatched' },
      failure: {
        code: 'RECONCILIATION_MISMATCH',
        phase: 'reconciliation',
      },
    })
    expect(stale.result.reconciliation?.comparisons).toContainEqual(
      expect.objectContaining({
        name: 'target-static-page-page-checksum',
        matches: false,
      }),
    )
  })

  it('copies reviewed objects before ready metadata, resumes, and becomes a no-op', async () => {
    const fixture = createStaticPagesAssetTestFixture(beta10Raw, {
      batchSize: 6,
    })
    await resetTarget(fixture.manifest.municipalityId)
    const memory = createMemoryStaticPagesObjectTransfer(fixture.sourceObjects)
    const plan = buildStaticPagesPlan(fixture.source.source, (identity) =>
      createDeterministicTargetId(fixture.manifest, identity),
    )
    const firstObject = plan.objects[0]
    if (!firstObject) {
      throw new Error('Static Pages asset fixture has no planned objects')
    }
    memory.targetObjects.set(
      staticPagesTargetTestCoordinate(firstObject.target),
      new TextEncoder().encode('orphaned stale target bytes'),
    )

    let injectFailure = true
    const run = () =>
      runStaticPagesMigration({
        mode: 'apply',
        source: fixture.source,
        manifest: fixture.manifest,
        client,
        objectTransfer: memory.transfer,
        targetOptions: {
          afterCommit: () => {
            if (injectFailure) {
              injectFailure = false
              throw new MigrationOperationalError(
                'INJECTED_AFTER_COMMIT',
                'Fictional connection loss after asset metadata commit',
              )
            }
          },
        },
      })

    const failed = await run()
    expect(failed.objectTransfer).toMatchObject({
      verified: 2,
      copied: 2,
      replacedOrphans: 1,
      unchanged: 0,
    })
    expect(failed.result).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
    })

    const committedAfterFailure = await client.query<{
      readonly state: string
    }>(`
      select state
      from stored_objects
    `)
    expect(committedAfterFailure.rows).toEqual([])

    const resumed = await run()
    expect(resumed.objectTransfer).toMatchObject({
      verified: 2,
      copied: 0,
      replacedOrphans: 0,
      unchanged: 2,
    })
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
      evidence: { loadedRecordCount: 9 },
    })
    const counts = await client.query<{
      readonly groups: number
      readonly pages: number
      readonly storedObjects: number
      readonly galleryItems: number
      readonly documents: number
      readonly mappings: number
    }>(`
      select
        (select count(*)::integer from static_page_groups) as groups,
        (select count(*)::integer from static_pages) as pages,
        (select count(*)::integer from stored_objects) as "storedObjects",
        (select count(*)::integer from static_page_gallery_items) as "galleryItems",
        (select count(*)::integer from static_page_documents) as documents,
        (select count(*)::integer from legacy_identity_mappings) as mappings
    `)
    expect(counts.rows[0]).toEqual({
      groups: 2,
      pages: 3,
      storedObjects: 2,
      galleryItems: 1,
      documents: 1,
      mappings: 9,
    })
    const targetAssets = await client.query<{
      readonly owner_feature: string
      readonly state: string
      readonly size_bytes: string
      readonly ready_at: Date
    }>(`
      select owner_feature, state, size_bytes::text, ready_at
      from stored_objects
      order by object_key
    `)
    expect(targetAssets.rows).toHaveLength(2)
    expect(targetAssets.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          owner_feature: 'static-pages',
          state: 'ready',
          size_bytes: String(plan.objects[0]?.source.byteSize),
          ready_at: expect.any(Date),
        }),
        expect.objectContaining({
          owner_feature: 'static-pages',
          state: 'ready',
          size_bytes: String(plan.objects[1]?.source.byteSize),
          ready_at: expect.any(Date),
        }),
      ]),
    )

    const repeated = await run()
    expect(repeated.objectTransfer).toMatchObject({
      verified: 2,
      copied: 0,
      replacedOrphans: 0,
      unchanged: 2,
    })
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })

    const firstTargetCoordinate = staticPagesTargetTestCoordinate(
      firstObject.target,
    )
    memory.targetObjects.delete(firstTargetCoordinate)
    const restored = await run()
    expect(restored.objectTransfer).toMatchObject({
      verified: 2,
      copied: 1,
      replacedOrphans: 0,
      unchanged: 1,
    })
    expect(restored.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })

    const copyCount = memory.calls.copies.length
    const removalCount = memory.calls.removals.length
    let injectedTargetRace = false
    const raced = await runStaticPagesMigration({
      mode: 'apply',
      source: fixture.source,
      manifest: fixture.manifest,
      client,
      objectTransfer: memory.transfer,
      diagnostics: (diagnostic) => {
        if (diagnostic.event === 'checkpoint.loaded' && !injectedTargetRace) {
          injectedTargetRace = true
          memory.targetObjects.set(
            firstTargetCoordinate,
            new TextEncoder().encode('conflicting committed bytes'),
          )
        }
      },
    })
    expect(raced.result).toMatchObject({
      status: 'failed',
      failure: {
        code: 'RECONCILIATION_MISMATCH',
        phase: 'reconciliation',
      },
    })
    expect(raced.result.reconciliation?.comparisons).toContainEqual(
      expect.objectContaining({
        name: `verified-object-${firstObject.target.objectId}-sha256`,
        matches: false,
      }),
    )
    await expect(run()).rejects.toMatchObject({
      code: 'STATIC_PAGES_TARGET_OBJECT_CONFLICT',
    })
    expect(memory.calls.copies).toHaveLength(copyCount)
    expect(memory.calls.removals).toHaveLength(removalCount)
  })

  it('refuses to write a database belonging to another municipality', async () => {
    await resetTarget('00000000-0000-4000-8000-000000000999')

    const output = await runStaticPagesMigration({
      mode: 'apply',
      source: beta9Source,
      manifest: beta9Manifest,
      client,
    })
    expect(output.result).toMatchObject({
      status: 'failed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      failure: {
        code: 'TENANT_DATABASE_IDENTITY_MISMATCH',
        phase: 'checkpoint',
      },
    })
    const targetCounts = await client.query<{
      readonly checkpoints: number
      readonly mappings: number
      readonly pages: number
    }>(`
      select
        (select count(*)::integer from legacy_migration_checkpoints) as checkpoints,
        (select count(*)::integer from legacy_identity_mappings) as mappings,
        (select count(*)::integer from static_pages) as pages
    `)
    expect(targetCounts.rows[0]).toEqual({
      checkpoints: 0,
      mappings: 0,
      pages: 0,
    })

    const fixture = createStaticPagesAssetTestFixture(beta10Raw)
    const memory = createMemoryStaticPagesObjectTransfer(fixture.sourceObjects)
    await expect(
      runStaticPagesMigration({
        mode: 'apply',
        source: fixture.source,
        manifest: fixture.manifest,
        client,
        objectTransfer: memory.transfer,
      }),
    ).rejects.toMatchObject({
      code: 'TENANT_DATABASE_IDENTITY_MISMATCH',
    })
    expect(memory.calls.copies).toEqual([])
    expect(memory.calls.removals).toEqual([])
  })
})
