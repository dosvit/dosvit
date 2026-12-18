import { readFileSync } from 'node:fs'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createFictionalDocumentsObjectTransfer } from '../../fixtures/documents/fictional-object-transfer'
import { MigrationOperationalError } from '../migration-error'
import { parseMigrationManifest } from '../migration-manifest'
import {
  type DocumentsAssignmentVerifier,
  runDocumentsMigration,
} from './documents-migration'
import { parseDocumentsSourceExportJson } from './documents-source'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/documents/${name}`, import.meta.url),
    'utf8',
  )

const source = parseDocumentsSourceExportJson(
  readFixture('fictional-beta26.export.json'),
)
const manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta26.migration.json')),
)
const verifyAssignment: DocumentsAssignmentVerifier = async ({
  municipalityId,
  featureKey,
  expected,
}) => {
  if (
    municipalityId !== manifest.municipalityId ||
    featureKey !== 'documents' ||
    expected.assignmentId !== 280026 ||
    expected.applicationVersionId !== 1208 ||
    expected.applicationRegistrationId !==
      'abff072e-7f7d-4131-a01f-51629db64ae3' ||
    expected.status !== 'active'
  ) {
    throw new Error('Fictional Core assignment mismatch')
  }
}

const writeLegacyRedirects = async (redirects: readonly unknown[]) => ({
  inserted: redirects.length,
  updated: 0,
  unchanged: 0,
})
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-documents-migration-integration-test',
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
      slug text not null
    );
    create temporary table document_types (
      id uuid primary key,
      title text not null,
      color text,
      sort_order integer not null,
      is_active boolean not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table document_statuses (
      id uuid primary key,
      title text not null,
      color text,
      is_active boolean not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table document_categories (
      id uuid primary key,
      title text not null,
      sort_order integer not null,
      is_active boolean not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table document_tags (
      id uuid primary key,
      title text not null,
      color text,
      is_active boolean not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table document_keywords (
      id uuid primary key,
      title text not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table document_convocations (
      id uuid primary key,
      title text not null,
      sort_order integer,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table document_sessions (
      id uuid primary key,
      convocation_id uuid references document_convocations(id),
      title text not null,
      sort_order integer,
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
    create temporary table documents (
      id uuid primary key,
      number text,
      title text not null,
      state text not null,
      type_id uuid not null references document_types(id),
      business_status_id uuid not null references document_statuses(id),
      category_id uuid references document_categories(id),
      session_id uuid references document_sessions(id),
      convocation_id uuid references document_convocations(id),
      responsible_unit_id uuid references community_structure_units(id),
      publication_date date not null,
      accepted_on date,
      expires_on date,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      archived_at timestamptz
    );
    create temporary table document_tag_links (
      document_id uuid not null references documents(id),
      tag_id uuid not null references document_tags(id),
      primary key (document_id, tag_id)
    );
    create temporary table document_keyword_links (
      document_id uuid not null references documents(id),
      keyword_id uuid not null references document_keywords(id),
      primary key (document_id, keyword_id)
    );
    create temporary table document_relations (
      source_document_id uuid not null references documents(id),
      target_document_id uuid not null references documents(id),
      primary key (source_document_id, target_document_id)
    );
    create temporary table document_attachments (
      id uuid primary key,
      document_id uuid not null references documents(id),
      stored_object_id uuid references stored_objects(id),
      role text not null,
      title text,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table document_archives (
      id uuid primary key,
      slug text not null unique,
      title text not null,
      year integer,
      state text not null,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      archived_at timestamptz
    );
    create temporary table document_archive_directories (
      id uuid primary key,
      archive_id uuid not null references document_archives(id),
      parent_id uuid references document_archive_directories(id),
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table document_archive_files (
      id uuid primary key,
      archive_id uuid not null references document_archives(id),
      directory_id uuid references document_archive_directories(id),
      stored_object_id uuid references stored_objects(id),
      sort_order integer not null,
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

const resetTarget = async (municipalityId = manifest.municipalityId) => {
  await client.query(`
    truncate table document_archive_files, document_archive_directories,
      document_archives, document_attachments, document_relations,
      document_keyword_links, document_tag_links, documents, stored_objects,
      document_sessions, document_convocations, document_keywords,
      document_tags, document_categories, document_statuses, document_types,
      audit_events, legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints,
      community_structure_units, dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [municipalityId],
  })
  await client.query({
    text: `insert into community_structure_units (id, kind, title, slug)
           values ($1, 'department', $2, 'fictional-documents-department')`,
    values: [
      '28000000-0000-4000-8000-000000000101',
      'Вигаданий відділ документів',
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

describe('PostgreSQL-backed Documents legacy migration', () => {
  it('resumes after a committed batch, reconciles objects and topology, and repeats as a no-op', async () => {
    const memory = createFictionalDocumentsObjectTransfer()
    let injectFailure = true
    const run = () =>
      runDocumentsMigration({
        mode: 'apply',
        source,
        manifest,
        assignmentVerifier: verifyAssignment,
        platformLegacyRedirectWriter: writeLegacyRedirects,
        client,
        objectTransfer: memory.transfer,
        targetOptions: {
          afterCommit: () => {
            if (!injectFailure) return
            injectFailure = false
            throw new MigrationOperationalError(
              'INJECTED_AFTER_COMMIT',
              'Fictional connection loss after committed Documents batch',
            )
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
      evidence: { loadedRecordCount: 25 },
    })
    await expect(
      client.query(`select count(*)::integer as count from stored_objects
                    where owner_feature = 'documents'`),
    ).resolves.toMatchObject({ rows: [{ count: 4 }] })
    await expect(
      client.query(`select count(*)::integer as count
                    from document_archive_directories`),
    ).resolves.toMatchObject({ rows: [{ count: 2 }] })
    await expect(
      client.query(
        `select count(*)::integer as count
                    from legacy_identity_mappings
                    where scope_id = $1`,
        [`${manifest.municipalityId}/documents`],
      ),
    ).resolves.toMatchObject({ rows: [{ count: 25 }] })
    expect(memory.calls).toEqual({ copies: 4, removals: 0 })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(memory.calls).toEqual({ copies: 4, removals: 0 })
  })

  it('detects exact target drift after completion', async () => {
    const memory = createFictionalDocumentsObjectTransfer()
    const run = () =>
      runDocumentsMigration({
        mode: 'apply',
        source,
        manifest,
        assignmentVerifier: verifyAssignment,
        platformLegacyRedirectWriter: writeLegacyRedirects,
        client,
        objectTransfer: memory.transfer,
      })
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(
      `update documents set title = 'Drifted title'
       where number = '№ 42'`,
    )
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })

  it('detects completion-audit and checkpoint drift on completed replay', async () => {
    let memory = createFictionalDocumentsObjectTransfer()
    let run = () =>
      runDocumentsMigration({
        mode: 'apply' as const,
        source,
        manifest,
        assignmentVerifier: verifyAssignment,
        platformLegacyRedirectWriter: writeLegacyRedirects,
        client,
        objectTransfer: memory.transfer,
      })
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(`update audit_events
      set details = jsonb_set(details, '{objectCount}', '99'::jsonb)
      where feature_key = 'documents'`)
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
      },
    })

    await resetTarget()
    memory = createFictionalDocumentsObjectTransfer()
    run = () =>
      runDocumentsMigration({
        mode: 'apply' as const,
        source,
        manifest,
        assignmentVerifier: verifyAssignment,
        platformLegacyRedirectWriter: writeLegacyRedirects,
        client,
        objectTransfer: memory.transfer,
      })
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(
      `update legacy_migration_checkpoints
      set revision = 99 where scope_id = $1`,
      [`${manifest.municipalityId}/documents`],
    )
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
      },
    })
  })

  it('blocks Core assignment, tenant, first-target, and responsible-unit drift before object copies', async () => {
    let memory = createFictionalDocumentsObjectTransfer()
    await expect(
      runDocumentsMigration({
        mode: 'apply',
        source,
        manifest,
        assignmentVerifier: async () => {
          throw new Error('Fictional assignment changed')
        },
        platformLegacyRedirectWriter: writeLegacyRedirects,
        client,
        objectTransfer: memory.transfer,
      }),
    ).rejects.toMatchObject({ code: 'DOCUMENTS_CORE_ASSIGNMENT_MISMATCH' })
    expect(memory.calls.copies).toBe(0)

    await resetTarget('28000000-0000-4000-8000-000000000099')
    memory = createFictionalDocumentsObjectTransfer()
    await expect(
      runDocumentsMigration({
        mode: 'apply',
        source,
        manifest,
        assignmentVerifier: verifyAssignment,
        platformLegacyRedirectWriter: writeLegacyRedirects,
        client,
        objectTransfer: memory.transfer,
      }),
    ).rejects.toMatchObject({ code: 'TENANT_DATABASE_IDENTITY_MISMATCH' })
    expect(memory.calls.copies).toBe(0)

    await resetTarget()
    await client.query(`insert into document_types
      (id, title, color, sort_order, is_active, created_at, updated_at)
      values ('28000000-0000-4000-8000-000000000999', 'Residue', null, 0,
              false, now(), now())`)
    memory = createFictionalDocumentsObjectTransfer()
    await expect(
      runDocumentsMigration({
        mode: 'apply',
        source,
        manifest,
        assignmentVerifier: verifyAssignment,
        platformLegacyRedirectWriter: writeLegacyRedirects,
        client,
        objectTransfer: memory.transfer,
      }),
    ).rejects.toMatchObject({ code: 'DOCUMENTS_TARGET_NOT_EMPTY' })
    expect(memory.calls.copies).toBe(0)

    await resetTarget()
    await client.query(
      `update community_structure_units set title = 'Wrong title'`,
    )
    memory = createFictionalDocumentsObjectTransfer()
    await expect(
      runDocumentsMigration({
        mode: 'apply',
        source,
        manifest,
        assignmentVerifier: verifyAssignment,
        platformLegacyRedirectWriter: writeLegacyRedirects,
        client,
        objectTransfer: memory.transfer,
      }),
    ).rejects.toMatchObject({
      code: 'DOCUMENTS_TARGET_RESPONSIBLE_UNIT_MISMATCH',
    })
    expect(memory.calls.copies).toBe(0)
  })
})
