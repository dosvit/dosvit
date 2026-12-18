import { createHash } from 'node:crypto'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  createFictionalNewsFixture,
  createFictionalNewsObjectReader,
} from '../fixtures/news/fictional-news-fixtures'
import { MigrationOperationalError } from '../migration-error'
import { runNewsMigration } from './news-migration'

const fixture = createFictionalNewsFixture()
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-news-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const targetBytes = new Map<string, Uint8Array>()
const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const objectTransfer = {
  reader: createFictionalNewsObjectReader(fixture),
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
    create temporary table documents (
      id uuid primary key
    );
    create temporary table news_categories (
      id uuid primary key,
      slug text not null unique,
      label text not null,
      description text,
      color text,
      is_active boolean not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table news_tags (
      id uuid primary key,
      slug text not null unique,
      label text not null,
      color text,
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
    create temporary table news_articles (
      id uuid primary key,
      slug text not null unique,
      title text not null,
      teaser text not null,
      category_id uuid not null references news_categories(id),
      body jsonb not null,
      body_html text not null,
      cover_object_id uuid references stored_objects(id),
      state text not null,
      published_at timestamptz,
      is_pinned boolean not null,
      is_highlighted boolean not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table news_article_tags (
      article_id uuid not null references news_articles(id),
      tag_id uuid not null references news_tags(id),
      primary key (article_id, tag_id)
    );
    create temporary table news_article_gallery_items (
      id uuid primary key,
      article_id uuid not null references news_articles(id),
      object_id uuid not null references stored_objects(id),
      caption text,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (article_id, sort_order),
      unique (article_id, object_id)
    );
    create temporary table news_article_inline_images (
      article_id uuid not null references news_articles(id),
      object_id uuid not null references stored_objects(id),
      primary key (article_id, object_id)
    );
    create temporary table news_article_documents (
      article_id uuid not null references news_articles(id),
      document_id uuid not null references documents(id),
      primary key (article_id, document_id)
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
    truncate table news_article_tags, news_article_gallery_items,
      news_article_inline_images, news_article_documents, news_articles,
      news_categories, news_tags, stored_objects, audit_events,
      legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints, documents,
      dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [fixture.source.source.manifest.municipalityId],
  })
  for (const documentId of Object.values(fixture.documentTargetIds)) {
    await client.query({
      text: 'insert into documents (id) values ($1)',
      values: [documentId],
    })
  }
  targetBytes.clear()
}

const publicRoutes = async (): Promise<readonly string[]> =>
  (
    await client.query<{ readonly slug: string }>(
      `select article.slug
      from news_articles article
      join news_categories category on category.id = article.category_id
      where article.state = 'published'
        and article.published_at <= $1::timestamptz
        and category.is_active = true
      order by article.slug`,
      [fixture.source.source.manifest.capturedAt],
    )
  ).rows.map(({ slug }) => `/news/${slug}`)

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

const run = (afterCommit?: () => Promise<void> | void) =>
  runNewsMigration({
    mode: 'apply',
    source: fixture.source,
    decisions: fixture.decisions,
    manifest: fixture.manifest,
    client,
    assignmentVerifier: async () => undefined,
    featureStateReader: async () => true,
    publicRoutesReader: publicRoutes,
    objectTransfer,
    ...(afterCommit ? { targetOptions: { afterCommit } } : {}),
  })

describe('PostgreSQL-backed News migration', () => {
  it('resumes after a committed batch, reconciles exact rows and bytes, then becomes a no-op', async () => {
    let injectFailure = true
    const failed = await run(() => {
      if (!injectFailure) return
      injectFailure = false
      throw new MigrationOperationalError(
        'INJECTED_AFTER_COMMIT',
        'Fictional connection loss after a committed News batch',
      )
    })
    expect(failed.result).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
    })
    expect(
      await client.query('select count(*)::int as count from news_categories'),
    ).toMatchObject({ rows: [{ count: 0 }] })
    expect(
      await client.query('select count(*)::int as count from news_articles'),
    ).toMatchObject({ rows: [{ count: 0 }] })
    expect(targetBytes.size).toBe(3)

    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.result.evidence.loadedRecordCount).toBe(18)
    expect(
      await client.query(`select slug, state, is_pinned, is_highlighted,
                                 published_at is not null as has_publication
                          from news_articles order by slug`),
    ).toMatchObject({
      rows: [
        {
          slug: 'arkhivnyi-testovyi-zapys',
          state: 'draft',
          is_pinned: false,
          is_highlighted: false,
          has_publication: false,
        },
        {
          slug: 'proiekt-vyhadanoi-podii',
          state: 'draft',
          is_pinned: false,
          is_highlighted: false,
          has_publication: false,
        },
        {
          slug: 'vidkryttia-vyhadanoho-tsentru',
          state: 'published',
          is_pinned: true,
          is_highlighted: false,
          has_publication: true,
        },
      ],
    })
    expect(
      await client.query(`select body #>> '{content,1,type}' as node_type,
                                 body #>> '{content,1,attrs,objectId}' as object_id
                          from news_articles
                          where slug = 'vidkryttia-vyhadanoho-tsentru'`),
    ).toMatchObject({
      rows: [
        {
          node_type: 'managedImage',
          object_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        },
      ],
    })
    expect(
      await client.query(
        'select count(*)::int as count from news_article_inline_images',
      ),
    ).toMatchObject({ rows: [{ count: 1 }] })
    expect(
      await client.query(
        'select count(*)::int as count from news_article_documents',
      ),
    ).toMatchObject({ rows: [{ count: 3 }] })
    expect(
      await client.query(
        'select count(*)::int as count from legacy_identity_mappings',
      ),
    ).toMatchObject({ rows: [{ count: 18 }] })
    expect(
      await client.query(
        `select action, details ->> 'sourceVersion' as source_version,
                (details ->> 'objectCount')::int as object_count
         from audit_events`,
      ),
    ).toMatchObject({
      rows: [
        {
          action: 'news.legacy-import.completed',
          source_version: '2.1.1-beta.9',
          object_count: 3,
        },
      ],
    })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(repeated.objectTransfer).toMatchObject({ copied: 0, unchanged: 3 })
  })

  it('detects unmapped stale News rows after a completed checkpoint', async () => {
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(`insert into news_categories
      (id, slug, label, description, color, is_active, created_at, updated_at)
      values ('90000000-0000-4000-8000-000000000099', 'stale-test-row',
              'Сторонній рядок', null, null, false, now(), now())`)

    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })
})
