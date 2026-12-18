import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { MigrationOperationalError } from '../migration-error'
import {
  createCommunityStructureManifest,
  runCommunityStructureMigration,
} from './community-structure-migration'
import {
  createCommunityStructureRichMigrationFixture,
  createFictionalCommunityStructureObjectTransfer,
} from './community-structure-test-fixture'

const fixture = createCommunityStructureRichMigrationFixture('0.8.2-beta.21')
let objectMemory = createFictionalCommunityStructureObjectTransfer(fixture)
const manifest = createCommunityStructureManifest({
  municipalityId: fixture.municipalityId,
  municipalityKey: fixture.municipalityKey,
  sourceDatabase: fixture.source.source.manifest.sourceDatabase,
  sourceVersion: '0.8.2-beta.21',
  exportChecksum: fixture.source.rawChecksum,
  batchSize: 2,
})
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-community-structure-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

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
    create temporary table community_structure_units (
      id uuid primary key,
      slug varchar(120) not null unique,
      kind text not null,
      status text not null,
      display_in_structure boolean not null,
      sort_order integer not null,
      parent_id uuid,
      manager_id uuid,
      photo_object_id uuid references stored_objects(id),
      title varchar(300),
      description text,
      staff_label varchar(200),
      edrpou varchar(8),
      family_name varchar(100),
      given_name varchar(100),
      patronymic varchar(100),
      position varchar(300),
      office_status text,
      departed_on date,
      display_after_departure boolean not null,
      education text,
      birth_date date,
      show_birth_date boolean not null,
      activities jsonb not null,
      authorities jsonb not null,
      phones jsonb not null,
      emails jsonb not null,
      websites jsonb not null,
      address text,
      address_data jsonb,
      schedule jsonb not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table community_structure_parties (
      id uuid primary key,
      title varchar(200) not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create unique index community_structure_postgres_test_parties_title_unique
      on community_structure_parties (lower(title));
    create temporary table community_structure_commissions (
      id uuid primary key,
      title varchar(300) not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create unique index community_structure_postgres_test_commissions_title_unique
      on community_structure_commissions (lower(title));
    create temporary table community_structure_elected_terms (
      id uuid primary key,
      person_id uuid not null references community_structure_units(id),
      role text not null,
      title varchar(300) not null,
      office_status text not null,
      starts_on date,
      ends_on date,
      display_after_end boolean not null,
      convocation varchar(120),
      district_number integer,
      district_addresses jsonb not null,
      party_id uuid references community_structure_parties(id),
      commission_id uuid references community_structure_commissions(id),
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table community_structure_unit_files (
      id uuid primary key,
      unit_id uuid not null references community_structure_units(id),
      object_id uuid not null references stored_objects(id),
      title text,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (unit_id, object_id),
      unique (unit_id, sort_order)
    );
    create temporary table community_structure_unit_reports (
      id uuid primary key,
      unit_id uuid not null references community_structure_units(id),
      object_id uuid not null references stored_objects(id),
      title text,
      sort_order integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (unit_id, object_id),
      unique (unit_id, sort_order)
    );
    create temporary table community_structure_unit_documents (
      unit_id uuid not null references community_structure_units(id),
      document_id uuid not null,
      sort_order integer not null,
      primary key (unit_id, document_id),
      unique (unit_id, sort_order)
    );
    create temporary table document_convocations (
      id uuid primary key,
      title varchar(200) not null
    );
    create temporary table documents (
      id uuid primary key,
      title varchar(300) not null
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
    truncate table community_structure_elected_terms,
      community_structure_unit_files, community_structure_unit_reports,
      community_structure_unit_documents,
      community_structure_parties, community_structure_commissions,
      community_structure_units, stored_objects, documents,
      document_convocations, audit_events,
      legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints,
      dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [fixture.municipalityId],
  })
  await client.query({
    text: 'insert into document_convocations (id, title) values ($1, $2)',
    values: [fixture.targetConvocationId, 'II тестове скликання'],
  })
  for (const [index, documentId] of fixture.targetDocumentIds.entries()) {
    await client.query({
      text: 'insert into documents (id, title) values ($1, $2)',
      values: [documentId, `Fictional authoritative document ${index + 1}`],
    })
  }
  const owningMappings = [
    {
      key: 'documents:convocation',
      targetId: fixture.targetConvocationId,
      entityType: 'Convocation',
      legacyId: fixture.targetConvocationId,
    },
    ...fixture.targetDocumentIds.map((targetId, index) => ({
      key: `documents:document:${index}`,
      targetId,
      entityType: 'Document',
      legacyId: `legacy-document-${index === 0 ? 'first' : 'second'}`,
    })),
  ]
  for (const mapping of owningMappings) {
    await client.query({
      text: `insert into legacy_identity_mappings
        (mapping_key, scope_id, target_id, entity_type, legacy_id,
         created_at, updated_at)
        values ($1, $2, $3, $4, $5, now(), now())`,
      values: [
        mapping.key,
        `${fixture.municipalityId}/documents`,
        mapping.targetId,
        mapping.entityType,
        mapping.legacyId,
      ],
    })
  }
}

const run = (afterCommit?: (() => Promise<void> | void) | undefined) =>
  runCommunityStructureMigration({
    mode: 'apply',
    source: fixture.source,
    decisions: fixture.decisions,
    manifest,
    client,
    assignmentVerifier: async ({ expected }) => {
      expect(expected.assignmentId).toBe(9001)
      expect(expected.status).toBe('active')
    },
    featureStateReader: async () => true,
    publicRoutesReader: async () => [
      '/cc-structure',
      '/cc-structure/unit/:unitSlug',
    ],
    objectTransfer: objectMemory.transfer,
    ...(afterCommit ? { afterCommit } : {}),
  })

beforeAll(async () => {
  await client.connect()
  await createTemporaryTarget()
})

afterAll(async () => {
  await client.end()
})

beforeEach(async () => {
  objectMemory = createFictionalCommunityStructureObjectTransfer(fixture)
  await resetTarget()
})

describe('PostgreSQL-backed Community Structure migration', () => {
  it('resumes across three ordered phases, reconciles, and becomes a no-op', async () => {
    let fail = true
    const first = await run(() => {
      if (!fail) return
      fail = false
      throw new MigrationOperationalError(
        'INJECTED_AFTER_COMMIT',
        'Fictional connection loss after a committed Community Structure batch',
      )
    })
    expect(first.result).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
    })
    expect(
      await client.query(
        `select count(*)::int as count from stored_objects
         where owner_feature = 'community-structure'`,
      ),
    ).toMatchObject({ rows: [{ count: 0 }] })
    expect(objectMemory.operations).toEqual({ copies: 6, removals: 0 })

    const resumed = await run()
    expect(
      resumed.result.reconciliation?.comparisons.filter(
        ({ matches }) => !matches,
      ),
    ).toEqual([])
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.result.evidence.loadedRecordCount).toBe(22)
    expect(
      await client.query(
        `select role, office_status, starts_on::text, ends_on::text
         from community_structure_elected_terms order by role, title, id`,
      ),
    ).toMatchObject({
      rows: [
        {
          role: 'community-head',
          office_status: 'current',
          starts_on: null,
          ends_on: null,
        },
        {
          role: 'deputy',
          office_status: 'former',
          starts_on: null,
          ends_on: null,
        },
        {
          role: 'deputy',
          office_status: 'former',
          starts_on: null,
          ends_on: null,
        },
      ],
    })
    expect(
      await client.query(
        `select count(*)::int as count from legacy_identity_mappings
         where scope_id = $1`,
        [`${fixture.municipalityId}/community-structure`],
      ),
    ).toMatchObject({ rows: [{ count: 17 }] })
    expect(objectMemory.targetBytes.size).toBe(6)
    await expect(
      client.query(`select
        (select count(*)::int from community_structure_units
          where photo_object_id is not null) as photos,
        (select count(*)::int from community_structure_unit_files) as files,
        (select count(*)::int from community_structure_unit_reports) as reports,
        (select count(*)::int from community_structure_unit_documents) as documents`),
    ).resolves.toMatchObject({
      rows: [{ photos: 1, files: 2, reports: 3, documents: 2 }],
    })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(objectMemory.operations).toEqual({ copies: 6, removals: 0 })
  })

  it('detects target drift after a completed import', async () => {
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(
      `update community_structure_elected_terms
       set office_status = 'current'
       where office_status = 'former'`,
    )
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })

  it('rejects corrupt committed object bytes on replay', async () => {
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    const objectKey = objectMemory.targetBytes.keys().next().value
    if (typeof objectKey !== 'string') {
      throw new Error('Fictional target contains no Community Structure object')
    }
    objectMemory.targetBytes.set(
      objectKey,
      new TextEncoder().encode('corrupt target object bytes'),
    )

    await expect(run()).rejects.toMatchObject({
      code: 'COMMUNITY_STRUCTURE_TARGET_OBJECT_CONFLICT',
    })
  })

  it('detects completion-audit object evidence drift', async () => {
    await expect(run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query({
      text: `update audit_events
             set details = jsonb_set(
               details,
               '{objectInventoryChecksum}',
               to_jsonb($1::text),
               false
             )
             where feature_key = 'community-structure'`,
      values: ['f'.repeat(64)],
    })

    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })
  })

  it('refuses a fresh import over unrelated target rows', async () => {
    await client.query(`
      insert into community_structure_units
        (id, slug, kind, status, display_in_structure, sort_order,
         display_after_departure, show_birth_date, activities, authorities,
         phones, emails, websites, schedule, created_at, updated_at, title)
      values
        ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'unrelated', 'department',
         'active', true, 0, false, false, '[]', '[]', '[]', '[]', '[]',
         '[]', now(), now(), 'Unrelated')
    `)
    await expect(run()).rejects.toMatchObject({
      code: 'COMMUNITY_STRUCTURE_TARGET_NOT_EMPTY',
    })
  })

  it('refuses the wrong municipality before copying object bytes', async () => {
    await client.query(
      `update dosvit_tenant_identity
       set municipality_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'`,
    )

    await expect(run()).rejects.toMatchObject({
      code: 'TENANT_DATABASE_IDENTITY_MISMATCH',
    })
    expect(objectMemory.targetBytes).toHaveLength(0)
    expect(objectMemory.operations).toEqual({ copies: 0, removals: 0 })
  })
})
