import { createHash } from 'node:crypto'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  createFictionalCalendarFixture,
  createFictionalCalendarObjectReader,
  fictionalCalendarReferenceTargetIds,
} from '../fixtures/calendar/fictional-calendar-fixtures'
import { MigrationOperationalError } from '../migration-error'
import { runCalendarMigration } from './calendar-migration'

const fixture = createFictionalCalendarFixture()
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-calendar-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const targetBytes = new Map<string, Uint8Array>()
const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const objectTransfer = {
  reader: createFictionalCalendarObjectReader(fixture),
  copier: {
    inspect: async (target: { readonly objectKey: string }) => {
      const bytes = targetBytes.get(target.objectKey)
      return bytes
        ? { byteSize: bytes.byteLength, sha256: sha256(bytes) }
        : null
    },
    copy: async (target: { readonly objectKey: string }, bytes: Uint8Array) => {
      targetBytes.set(target.objectKey, Uint8Array.from(bytes))
    },
    remove: async (target: { readonly objectKey: string }) => {
      targetBytes.delete(target.objectKey)
    },
    inventory: async (namespacePrefix: string) =>
      [...targetBytes.entries()]
        .filter(([objectKey]) => objectKey.startsWith(namespacePrefix))
        .map(([objectKey, bytes]) => ({
          objectKey,
          byteSize: bytes.byteLength,
          sha256: sha256(bytes),
        })),
  },
}

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table community_structure_units (id uuid primary key);
    create temporary table enterprises (id uuid primary key);
    create temporary table news_tags (id uuid primary key);
    create temporary table document_tags (id uuid primary key);
    create temporary table calendar_event_types (
      id uuid primary key,
      slug text not null unique,
      label text not null,
      color text not null,
      is_active boolean not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table calendar_event_tags (
      id uuid primary key,
      slug text not null unique,
      label text not null,
      color text not null,
      is_active boolean not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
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
    create temporary table calendar_events (
      id uuid primary key,
      state text not null,
      slug text not null unique,
      type_id uuid not null references calendar_event_types(id),
      sort_order integer,
      title text not null,
      start_at timestamptz not null,
      end_at timestamptz not null,
      community_structure_unit_id uuid references community_structure_units(id),
      enterprise_id uuid references enterprises(id),
      territorial_unit_id uuid,
      address jsonb,
      registration_url text,
      body_json jsonb not null,
      body_html text not null,
      cover_object_id uuid references stored_objects(id),
      news_tag_id uuid references news_tags(id),
      document_tag_id uuid references document_tags(id),
      created_at timestamptz not null,
      updated_at timestamptz not null,
      archived_at timestamptz
    );
    create temporary table calendar_event_tag_links (
      event_id uuid not null references calendar_events(id),
      tag_id uuid not null references calendar_event_tags(id),
      primary key (event_id, tag_id)
    );
    create temporary table calendar_event_gallery_items (
      id uuid primary key,
      event_id uuid not null references calendar_events(id),
      object_id uuid not null references stored_objects(id),
      caption text,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (event_id, sort_order),
      unique (event_id, object_id)
    );
    create temporary table calendar_event_attachments (
      id uuid primary key,
      event_id uuid not null references calendar_events(id),
      object_id uuid not null references stored_objects(id),
      title text,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (event_id, sort_order),
      unique (event_id, object_id)
    );
    create temporary table calendar_event_inline_images (
      event_id uuid not null references calendar_events(id),
      object_id uuid not null references stored_objects(id),
      primary key (event_id, object_id)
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

const seedReference = async (input: {
  readonly table: string
  readonly featureKey: string
  readonly entityType: string
  readonly legacyId: string
  readonly targetId: string
}): Promise<void> => {
  await client.query({
    text: `insert into ${input.table} (id) values ($1)`,
    values: [input.targetId],
  })
  await client.query({
    text: `insert into legacy_identity_mappings
      (mapping_key, scope_id, target_id, entity_type, legacy_id,
       created_at, updated_at)
      values ($1,$2,$3,$4,$5,now(),now())`,
    values: [
      `fixture-owning:${input.entityType}:${input.legacyId}`,
      `${fixture.manifest.municipalityId}/${input.featureKey}`,
      input.targetId,
      input.entityType,
      input.legacyId,
    ],
  })
}

const resetTarget = async (): Promise<void> => {
  await client.query(`
    truncate table calendar_event_tag_links,
      calendar_event_gallery_items, calendar_event_attachments,
      calendar_event_inline_images, calendar_events, calendar_event_types,
      calendar_event_tags, stored_objects, audit_events,
      legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints,
      community_structure_units, enterprises, news_tags, document_tags,
      dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [fixture.manifest.municipalityId],
  })
  await seedReference({
    table: 'community_structure_units',
    featureKey: 'community-structure',
    entityType: 'community-structure-unit',
    legacyId: 'legacy-community-unit-calendar',
    targetId: fictionalCalendarReferenceTargetIds.communityStructure,
  })
  await seedReference({
    table: 'enterprises',
    featureKey: 'enterprises-registry',
    entityType: 'enterprise',
    legacyId: 'legacy-enterprise-calendar',
    targetId: fictionalCalendarReferenceTargetIds.enterprise,
  })
  await seedReference({
    table: 'news_tags',
    featureKey: 'news',
    entityType: 'Tag',
    legacyId: 'legacy-news-tag-calendar',
    targetId: fictionalCalendarReferenceTargetIds.newsTag,
  })
  await seedReference({
    table: 'document_tags',
    featureKey: 'documents',
    entityType: 'Tag',
    legacyId: 'legacy-documents-tag-calendar',
    targetId: fictionalCalendarReferenceTargetIds.documentTag,
  })
  targetBytes.clear()
}

const publicRoutes = async (): Promise<readonly string[]> =>
  (
    await client.query<{ readonly slug: string }>(
      `select slug from calendar_events
       where state = 'published' order by slug`,
    )
  ).rows.map(({ slug }) => `/calendar/${slug}`)

beforeAll(async () => {
  await client.connect()
  await createTemporaryTarget()
})

afterAll(async () => {
  await client.end()
})

beforeEach(resetTarget)

const run = (afterCommit?: () => Promise<void> | void) =>
  runCalendarMigration({
    mode: 'apply',
    source: fixture.source,
    decisions: fixture.decisions,
    manifest: fixture.manifest,
    client,
    assignmentVerifier: async () => undefined,
    featureStateReader: async () => true,
    territorialUnitVerifier: async ({ references }) => {
      if (
        references.length !== 1 ||
        references[0]?.targetId !==
          fictionalCalendarReferenceTargetIds.territorialUnit
      ) {
        throw new Error('Fictional Calendar territorial mapping drifted')
      }
    },
    publicRoutesReader: publicRoutes,
    platformLegacyRedirectWriter: async (redirects) => ({
      inserted: redirects.length,
      updated: 0,
      unchanged: 0,
    }),
    objectTransfer,
    ...(afterCommit ? { targetOptions: { afterCommit } } : {}),
  })

describe('PostgreSQL-backed Calendar migration', () => {
  it('resumes after a committed batch, reconciles graph and bytes, then becomes a no-op', async () => {
    let injectFailure = true
    const failed = await run(() => {
      if (!injectFailure) return
      injectFailure = false
      throw new MigrationOperationalError(
        'INJECTED_AFTER_COMMIT',
        'Fictional connection loss after a committed Calendar batch',
      )
    })
    expect(failed.result).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
    })
    expect(
      await client.query(
        'select loaded_record_count from legacy_migration_checkpoints',
      ),
    ).toMatchObject({ rows: [{ loaded_record_count: 2 }] })
    expect(targetBytes.size).toBe(4)

    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.result.evidence.loadedRecordCount).toBe(
      resumed.plan.records.length,
    )
    expect(resumed.plan.counts).toMatchObject({
      'calendar-event': 2,
      'calendar-gallery-item': 1,
      'calendar-attachment': 1,
      'calendar-inline-image': 1,
      'calendar-stored-object': 4,
    })
    expect(
      await client.query(
        `select slug, state, community_structure_unit_id is not null as community,
                enterprise_id is not null as enterprise
         from calendar_events order by slug`,
      ),
    ).toMatchObject({
      rows: [
        {
          slug: 'den-vyhadanoi-hromady',
          state: 'published',
          community: true,
          enterprise: false,
        },
        {
          slug: 'proiekt-vyhadanoho-yarmarku',
          state: 'draft',
          community: false,
          enterprise: true,
        },
      ],
    })
    const body = (
      await client.query<{
        readonly body_json: { readonly content: unknown[] }
      }>(
        `select body_json from calendar_events
         where slug = 'den-vyhadanoi-hromady'`,
      )
    ).rows[0]?.body_json
    expect(JSON.stringify(body)).toContain('managedImage')
    expect(
      await client.query(
        'select count(*)::int as count from calendar_event_inline_images',
      ),
    ).toMatchObject({ rows: [{ count: 1 }] })
    expect(
      await client.query(
        `select action, details ->> 'sourceVersion' as source_version
         from audit_events`,
      ),
    ).toMatchObject({
      rows: [
        {
          action: 'calendar.legacy-import.completed',
          source_version: '0.0.1-beta.20',
        },
      ],
    })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(repeated.objectTransfer).toMatchObject({ copied: 0, unchanged: 4 })
  })

  it('refuses a nonempty fresh Calendar target', async () => {
    await client.query(`insert into calendar_event_types
      (id, slug, label, color, is_active, created_at, updated_at)
      values ('69000000-0000-4000-8000-000000000001', 'stale-fixture',
              'Сторонній тестовий тип', '#000000', true, now(), now())`)
    await expect(run()).rejects.toMatchObject({
      code: 'CALENDAR_TARGET_NOT_EMPTY',
    })
  })

  it('requires owning business rows and their stable legacy mappings', async () => {
    await client.query({
      text: `delete from legacy_identity_mappings
             where target_id = $1`,
      values: [fictionalCalendarReferenceTargetIds.newsTag],
    })
    await expect(run()).rejects.toMatchObject({
      code: 'CALENDAR_TARGET_REFERENCE_MISMATCH',
    })
    expect(targetBytes.size).toBe(0)
  })

  it.each([
    ['scope_id', 'wrong-municipality/news'],
    ['entity_type', 'WrongTag'],
  ] as const)(
    'rejects an owning mapping with the correct IDs but wrong %s',
    async (column, wrongValue) => {
      await client.query({
        text: `update legacy_identity_mappings set ${column} = $1
               where target_id = $2`,
        values: [wrongValue, fictionalCalendarReferenceTargetIds.newsTag],
      })

      await expect(run()).rejects.toMatchObject({
        code: 'CALENDAR_TARGET_REFERENCE_MISMATCH',
      })
      expect(targetBytes.size).toBe(0)
    },
  )

  it('detects an unmapped stale Calendar row after completion', async () => {
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(`insert into calendar_event_types
      (id, slug, label, color, is_active, created_at, updated_at)
      values ('69000000-0000-4000-8000-000000000099', 'stale-after-import',
              'Сторонній рядок', '#000000', true, now(), now())`)
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })

  it.each([
    [
      'details',
      `update audit_events
       set details = details || '{"tampered":true}'::jsonb`,
    ],
    [
      'actor metadata',
      `update audit_events set actor_subject = 'tampered-subject'`,
    ],
    [
      'recorded timestamp',
      `update audit_events set recorded_at = recorded_at + interval '1 second'`,
    ],
  ] as const)(
    'detects changed Calendar completion-audit %s',
    async (_label, mutation) => {
      await expect(run()).resolves.toMatchObject({
        result: { status: 'completed' },
      })
      await client.query(mutation)

      await expect(run()).resolves.toMatchObject({
        result: {
          status: 'failed',
          failure: { code: 'RECONCILIATION_MISMATCH' },
          reconciliation: { verdict: 'mismatched' },
        },
      })
    },
  )

  it('detects an additional Calendar completion audit', async () => {
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(`insert into audit_events
      select '69000000-0000-4000-8000-000000000098'::uuid,
             municipality_id, actor_type, actor_id, actor_subject,
             actor_organization_id, actor_display_name, system_actor,
             request_id, feature_key, action, target_type, target_id,
             details, occurred_at, recorded_at
      from audit_events`)

    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })
})
