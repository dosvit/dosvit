import { createHash } from 'node:crypto'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  createFictionalPublicDiscussionsFixture,
  createFictionalPublicDiscussionsObjectReader,
  fictionalPublicDiscussionsReferenceTargetIds,
} from '../fixtures/public-discussions/fictional-public-discussions-fixtures'
import { MigrationOperationalError } from '../migration-error'
import { runPublicDiscussionsMigration } from './public-discussions-migration'

const fixture = createFictionalPublicDiscussionsFixture()
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-public-discussions-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const targetBytes = new Map<string, Uint8Array>()
const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const objectTransfer = {
  reader: createFictionalPublicDiscussionsObjectReader(fixture),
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
    create temporary table documents (id uuid primary key);
    create temporary table tenant_actors (
      id uuid primary key,
      municipality_id uuid not null,
      logto_subject text not null,
      logto_organization_id text not null,
      display_name text
    );
    create temporary table public_discussions_settings (
      key text primary key,
      about_json jsonb not null,
      about_html text not null,
      source_html_sha256 text,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table public_discussion_categories (
      id uuid primary key,
      name text not null,
      color text,
      is_active boolean not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table public_discussion_types (
      id uuid primary key,
      name text not null,
      color text,
      is_active boolean not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table public_discussion_tags (
      id uuid primary key,
      name text not null,
      color text,
      is_active boolean not null,
      revision integer not null,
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
    create temporary table public_discussion_acts (
      id uuid primary key,
      legacy_id text unique,
      title text not null,
      lifecycle text not null,
      visibility text not null,
      intro_json jsonb not null,
      intro_html text not null,
      source_html_sha256 text,
      category_id uuid not null references public_discussion_categories(id),
      type_id uuid not null references public_discussion_types(id),
      author_kind text not null,
      author_community_unit_id uuid references community_structure_units(id),
      author_enterprise_id uuid references enterprises(id),
      initiator_kind text not null,
      initiator_community_unit_id uuid references community_structure_units(id),
      initiator_enterprise_id uuid references enterprises(id),
      opens_at timestamptz not null,
      closes_at timestamptz not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      archived_at timestamptz,
      closed_at timestamptz,
      close_reason text
    );
    create temporary table public_discussion_act_lifecycle_intents (
      act_id uuid not null references public_discussion_acts(id) on delete cascade,
      boundary text not null,
      due_at timestamptz not null,
      processed_at timestamptz,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      primary key (act_id, boundary)
    );
    create temporary table public_discussion_act_tags (
      act_id uuid not null references public_discussion_acts(id),
      tag_id uuid not null references public_discussion_tags(id),
      primary key (act_id, tag_id)
    );
    create temporary table public_discussion_act_documents (
      act_id uuid not null references public_discussion_acts(id),
      document_id uuid not null references documents(id),
      position integer not null,
      primary key (act_id, document_id),
      unique (act_id, position)
    );
    create temporary table public_discussion_sections (
      id uuid primary key,
      act_id uuid not null references public_discussion_acts(id),
      anchor_key text not null,
      title text,
      content_json jsonb not null,
      content_html text not null,
      source_html_sha256 text,
      position integer not null,
      unique (act_id, anchor_key),
      unique (act_id, position)
    );
    create temporary table public_discussion_comments (
      id uuid primary key,
      act_id uuid references public_discussion_acts(id),
      section_id uuid references public_discussion_sections(id),
      parent_id uuid references public_discussion_comments(id),
      actor_id uuid not null,
      actor_display_name text not null,
      message text not null,
      moderation text not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table public_discussion_act_reactions (
      act_id uuid not null references public_discussion_acts(id),
      actor_id uuid not null,
      reaction text not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      primary key (act_id, actor_id)
    );
    create temporary table public_discussion_section_reactions (
      section_id uuid not null references public_discussion_sections(id),
      actor_id uuid not null,
      reaction text not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      primary key (section_id, actor_id)
    );
    create temporary table public_discussion_comment_reactions (
      comment_id uuid not null references public_discussion_comments(id),
      actor_id uuid not null,
      reaction text not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      primary key (comment_id, actor_id)
    );
    create temporary table public_discussion_consultations (
      id uuid primary key,
      legacy_id text unique,
      title text not null,
      description_json jsonb not null,
      description_html text not null,
      source_html_sha256 text,
      starts_at timestamptz not null,
      visibility text not null,
      initiator_kind text,
      initiator_community_unit_id uuid references community_structure_units(id),
      initiator_enterprise_id uuid references enterprises(id),
      address_json jsonb not null,
      address_note text,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      archived_at timestamptz
    );
    create temporary table public_discussion_consultation_lifecycle_intents (
      consultation_id uuid primary key references public_discussion_consultations(id) on delete cascade,
      due_at timestamptz not null,
      processed_at timestamptz,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table public_discussion_consultation_acts (
      consultation_id uuid not null references public_discussion_consultations(id),
      act_id uuid not null references public_discussion_acts(id),
      position integer not null,
      primary key (consultation_id, act_id),
      unique (consultation_id, position)
    );
    create temporary table public_discussion_content_objects (
      owner_kind text not null,
      owner_id text not null,
      object_id uuid not null references stored_objects(id),
      position integer not null,
      primary key (owner_kind, owner_id, position)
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
    truncate table public_discussion_content_objects,
      public_discussion_consultation_acts, public_discussion_comment_reactions,
      public_discussion_section_reactions, public_discussion_act_reactions,
      public_discussion_comments, public_discussion_sections,
      public_discussion_act_documents, public_discussion_act_tags,
      public_discussion_consultation_lifecycle_intents,
      public_discussion_act_lifecycle_intents,
      public_discussion_consultations, public_discussion_acts,
      public_discussions_settings, public_discussion_categories,
      public_discussion_types, public_discussion_tags, stored_objects,
      audit_events, legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints,
      tenant_actors, community_structure_units, enterprises, documents,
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
    legacyId: 'legacy-community-public-discussions',
    targetId: fictionalPublicDiscussionsReferenceTargetIds.communityStructure,
  })
  await seedReference({
    table: 'enterprises',
    featureKey: 'enterprises-registry',
    entityType: 'enterprise',
    legacyId: 'legacy-enterprise-public-discussions',
    targetId: fictionalPublicDiscussionsReferenceTargetIds.enterprise,
  })
  await seedReference({
    table: 'documents',
    featureKey: 'documents',
    entityType: 'Document',
    legacyId: 'document-mirror',
    targetId: fictionalPublicDiscussionsReferenceTargetIds.document,
  })
  for (const actor of fixture.decisions.actorMappings) {
    await client.query({
      text: `insert into tenant_actors
        (id, municipality_id, logto_subject, logto_organization_id, display_name)
        values ($1,$2,$3,$4,$5)`,
      values: [
        actor.targetActorId,
        fixture.manifest.municipalityId,
        actor.logtoSubject,
        actor.logtoOrganizationId,
        actor.displayName,
      ],
    })
  }
  targetBytes.clear()
}

const publicRoutes = async (): Promise<readonly string[]> => {
  const acts = (
    await client.query<{ readonly id: string; readonly legacy_id: string }>(
      `select id::text, legacy_id from public_discussion_acts
       where visibility = 'public' and lifecycle in ('open', 'closed')
       order by id`,
    )
  ).rows.flatMap(({ id, legacy_id: legacyId }) => [
    `/public-discussions/show/${id}`,
    `/public-discussions/show/${legacyId}`,
  ])
  const consultations = (
    await client.query<{ readonly id: string; readonly legacy_id: string }>(
      `select id::text, legacy_id from public_discussion_consultations
       where visibility = 'public' and archived_at is null order by id`,
    )
  ).rows.flatMap(({ id, legacy_id: legacyId }) => [
    `/public-discussions/consultation/${id}`,
    `/public-discussions/consultation/${legacyId}`,
  ])
  return [...acts, ...consultations].sort()
}

beforeAll(async () => {
  await client.connect()
  await createTemporaryTarget()
})

afterAll(async () => {
  await client.end()
})

beforeEach(resetTarget)

const run = (afterCommit?: () => Promise<void> | void) =>
  runPublicDiscussionsMigration({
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

describe('PostgreSQL-backed Public Discussions migration', () => {
  it('resumes after a committed batch, reconciles exact graph and bytes, then becomes a no-op', async () => {
    let injectFailure = true
    const failed = await run(() => {
      if (!injectFailure) return
      injectFailure = false
      throw new MigrationOperationalError(
        'INJECTED_AFTER_COMMIT',
        'Fictional connection loss after a Public Discussions batch',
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
    ).toMatchObject({ rows: [{ loaded_record_count: 3 }] })
    expect(targetBytes.size).toBe(1)

    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.result.evidence.loadedRecordCount).toBe(
      resumed.plan.records.length,
    )
    expect(
      await client.query(
        `select lifecycle, count(*)::int as count
         from public_discussion_acts group by lifecycle order by lifecycle`,
      ),
    ).toMatchObject({
      rows: [
        { lifecycle: 'closed', count: 1 },
        { lifecycle: 'open', count: 1 },
        { lifecycle: 'scheduled', count: 1 },
      ],
    })
    expect(
      await client.query(
        `select boundary, count(*)::int as count
         from public_discussion_act_lifecycle_intents
         group by boundary order by boundary`,
      ),
    ).toMatchObject({
      rows: [
        { boundary: 'close', count: 2 },
        { boundary: 'open', count: 2 },
      ],
    })
    expect(
      await client.query(
        `select count(*)::int as count
         from public_discussion_consultation_lifecycle_intents`,
      ),
    ).toMatchObject({ rows: [{ count: 2 }] })
    expect(
      await client.query(
        `select owner_kind, owner_id, object_id::text, position
         from public_discussion_content_objects order by position`,
      ),
    ).toMatchObject({
      rows: [
        { owner_kind: 'about', owner_id: 'default', position: 0 },
        { owner_kind: 'about', owner_id: 'default', position: 1 },
      ],
    })
    expect(
      await client.query(
        `select action, details ->> 'sourceVersion' as source_version
         from audit_events`,
      ),
    ).toMatchObject({
      rows: [
        {
          action: 'public-discussions.legacy-import.completed',
          source_version: '0.1.1-beta.15',
        },
      ],
    })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(repeated.objectTransfer).toMatchObject({ copied: 0, unchanged: 1 })
  })

  it('refuses a nonempty fresh Public Discussions target', async () => {
    await client.query(`insert into public_discussion_types
      (id, name, color, is_active, revision, created_at, updated_at)
      values ('79000000-0000-4000-8000-000000000001', 'Stale fixture',
              null, true, 0, now(), now())`)
    await expect(run()).rejects.toMatchObject({
      code: 'PUBLIC_DISCUSSIONS_TARGET_NOT_EMPTY',
    })
    expect(targetBytes.size).toBe(0)
  })

  it('requires exact owning-feature mappings and tenant actor identity', async () => {
    await client.query({
      text: 'delete from legacy_identity_mappings where target_id = $1',
      values: [fictionalPublicDiscussionsReferenceTargetIds.document],
    })
    await expect(run()).rejects.toMatchObject({
      code: 'PUBLIC_DISCUSSIONS_TARGET_REFERENCE_MISMATCH',
    })
    expect(targetBytes.size).toBe(0)

    await resetTarget()
    await client.query({
      text: 'update tenant_actors set logto_organization_id = $1 where id = $2',
      values: [
        'wrong-organization',
        fictionalPublicDiscussionsReferenceTargetIds.actorA,
      ],
    })
    await expect(run()).rejects.toMatchObject({
      code: 'PUBLIC_DISCUSSIONS_TARGET_ACTOR_MISMATCH',
    })
    expect(targetBytes.size).toBe(0)
  })

  it('detects post-completion row, object, and audit drift', async () => {
    const initial = await run()
    expect(initial).toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(`insert into public_discussion_types
      (id, name, color, is_active, revision, created_at, updated_at)
      values ('79000000-0000-4000-8000-000000000099', 'Extra fixture',
              null, true, 0, now(), now())`)
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })

    await resetTarget()
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    const [storedKey] = targetBytes.keys()
    if (!storedKey) throw new Error('Missing fictional target object')
    targetBytes.set(storedKey, Uint8Array.of(9))
    await expect(run()).rejects.toMatchObject({
      code: 'PUBLIC_DISCUSSIONS_TARGET_OBJECT_CONFLICT',
    })

    await resetTarget()
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(
      `update audit_events set actor_subject = 'tampered-subject'`,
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
