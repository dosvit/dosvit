import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { MigrationManifest } from '../migration-manifest'
import type { ResolvedIdentityProjection } from './identity-migration-executor'
import { identityMigrationSourceVersion } from './identity-migration-source'
import { createPostgresIdentityMigrationTarget } from './postgres-identity-migration-target'

const municipalityId = '11111111-1111-4111-8111-111111111111'
const manifest: MigrationManifest = {
  municipalityId,
  municipalityKey: 'test-hromada',
  featureKey: 'identity',
  source: {
    system: 'legacy-identity',
    database: 'reviewed-export',
    version: identityMigrationSourceVersion,
    exportChecksum: '1'.repeat(64),
  },
  importerVersion: 'identity/1',
  batchSize: 1_000,
}
const projection: ResolvedIdentityProjection = {
  targetActorId: '22222222-2222-4222-8222-222222222222',
  sourceKeys: ['citizen:20', 'citizen:21'],
  logtoSubject: 'user_reviewed_citizen',
  logtoOrganizationId: 'org_test_hromada',
  organizationRole: 'member',
  profileKind: 'citizen',
  displayName: 'Олена Громадянка',
  email: 'citizen@example.test',
}
const earlierProjection: ResolvedIdentityProjection = {
  targetActorId: '00000000-0000-4000-8000-000000000001',
  sourceKeys: ['admin:10'],
  logtoSubject: 'user_reviewed_admin',
  logtoOrganizationId: 'org_test_hromada',
  organizationRole: 'manager',
  profileKind: 'staff',
  displayName: 'Марія Адміністраторка',
  email: 'admin@example.test',
}

const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-identity-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table tenant_actors (
      id uuid primary key,
      municipality_id uuid not null references dosvit_tenant_identity(municipality_id),
      logto_subject varchar(255) not null,
      logto_organization_id varchar(80) not null,
      display_name text,
      email varchar(254),
      phone varchar(40),
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (municipality_id, logto_organization_id, logto_subject)
    );
    create temporary table member_profiles (
      id uuid primary key,
      actor_id uuid not null unique references tenant_actors(id),
      birth_date date,
      registration_address jsonb,
      living_address jsonb,
      social_status text,
      preferential_category text,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table staff_profiles (
      id uuid primary key,
      actor_id uuid not null unique references tenant_actors(id),
      position text,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table legacy_actor_source_mappings (
      mapping_key text primary key,
      scope_id text not null,
      source_key varchar(512) not null,
      target_actor_id uuid not null references tenant_actors(id),
      manifest_checksum varchar(64) not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (scope_id, source_key)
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
  `)
}

const resetTarget = async (): Promise<void> => {
  await client.query(`
    truncate table legacy_migration_checkpoints,
      legacy_actor_source_mappings, member_profiles, staff_profiles,
      tenant_actors, dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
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
  await resetTarget()
})

describe('PostgreSQL identity migration target', () => {
  it('atomically preserves many-to-one aliases and becomes an exact no-op', async () => {
    const target = createPostgresIdentityMigrationTarget(client)

    await expect(
      target.applyAndReconcile({
        manifest,
        municipalityId,
        projections: [projection],
      }),
    ).resolves.toEqual({
      inserted: 1,
      updated: 0,
      unchanged: 0,
      reconciliation: 'matched',
    })
    await expect(
      client.query(
        `select source_key, target_actor_id::text
         from legacy_actor_source_mappings order by source_key`,
      ),
    ).resolves.toMatchObject({
      rows: [
        { source_key: 'citizen:20', target_actor_id: projection.targetActorId },
        { source_key: 'citizen:21', target_actor_id: projection.targetActorId },
      ],
    })
    await expect(
      target.applyAndReconcile({
        manifest,
        municipalityId,
        projections: [projection],
      }),
    ).resolves.toEqual({
      inserted: 0,
      updated: 0,
      unchanged: 1,
      reconciliation: 'matched',
    })
  })

  it('detects target drift after completion instead of silently repairing it', async () => {
    const target = createPostgresIdentityMigrationTarget(client)
    await target.applyAndReconcile({
      manifest,
      municipalityId,
      projections: [projection],
    })
    await client.query({
      text: 'update tenant_actors set display_name = $2 where id = $1',
      values: [projection.targetActorId, 'Tampered'],
    })

    await expect(
      target.applyAndReconcile({
        manifest,
        municipalityId,
        projections: [projection],
      }),
    ).rejects.toThrow(/does not match the reviewed identity plan/)
    await expect(
      client.query<{ readonly display_name: string }>({
        text: 'select display_name from tenant_actors where id = $1',
        values: [projection.targetActorId],
      }),
    ).resolves.toMatchObject({ rows: [{ display_name: 'Tampered' }] })
  })

  it('requires the exact completed checkpoint revision', async () => {
    const target = createPostgresIdentityMigrationTarget(client)
    await target.applyAndReconcile({
      manifest,
      municipalityId,
      projections: [projection],
    })
    await client.query(
      `update legacy_migration_checkpoints set revision = 2
       where scope_id = $1`,
      [`${municipalityId}/identity`],
    )

    await expect(
      target.applyAndReconcile({
        manifest,
        municipalityId,
        projections: [projection],
      }),
    ).rejects.toThrow(/checkpoint disagrees/)
  })

  it('rejects a changed identity manifest after completion', async () => {
    const target = createPostgresIdentityMigrationTarget(client)
    await target.applyAndReconcile({
      manifest,
      municipalityId,
      projections: [projection],
    })

    await expect(
      target.applyAndReconcile({
        manifest: {
          ...manifest,
          source: { ...manifest.source, database: 'different-export' },
        },
        municipalityId,
        projections: [projection],
      }),
    ).rejects.toThrow(/different source or decisions/)
  })

  it('rolls back earlier actor writes when a later profile kind conflicts', async () => {
    await client.query({
      text: `insert into tenant_actors
               (id, municipality_id, logto_subject, logto_organization_id,
                display_name, email, phone, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6, null, now(), now())`,
      values: [
        projection.targetActorId,
        municipalityId,
        projection.logtoSubject,
        projection.logtoOrganizationId,
        projection.displayName,
        projection.email,
      ],
    })
    await client.query({
      text: `insert into staff_profiles
               (id, actor_id, position, revision, created_at, updated_at)
             values ($1, $2, null, 0, now(), now())`,
      values: [
        '33333333-3333-4333-8333-333333333333',
        projection.targetActorId,
      ],
    })

    await expect(
      createPostgresIdentityMigrationTarget(client).applyAndReconcile({
        manifest,
        municipalityId,
        projections: [projection, earlierProjection],
      }),
    ).rejects.toThrow(/profile kind disagrees/)
    await expect(
      client.query<{ readonly count: number }>({
        text: 'select count(*)::integer as count from tenant_actors where id = $1',
        values: [earlierProjection.targetActorId],
      }),
    ).resolves.toMatchObject({ rows: [{ count: 0 }] })
    await expect(
      client.query(
        'select count(*)::integer as count from legacy_actor_source_mappings',
      ),
    ).resolves.toMatchObject({ rows: [{ count: 0 }] })
    await expect(
      client.query(
        'select count(*)::integer as count from legacy_migration_checkpoints',
      ),
    ).resolves.toMatchObject({ rows: [{ count: 0 }] })
  })
})
