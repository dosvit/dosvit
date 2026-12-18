import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { checksumJson } from '../canonical-json'
import {
  createFictionalBroadcastsFixture,
  createFictionalBroadcastsObjectReader,
} from '../fixtures/broadcasts/fictional-broadcasts-fixtures'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue } from '../migration-model'
import { parseBroadcastsTransformDecisions } from './broadcasts-decisions'
import {
  type BroadcastsAssignmentVerifier,
  runBroadcastsMigration,
} from './broadcasts-migration'
import type {
  BroadcastsObjectStat,
  BroadcastsTargetObjectCopier,
} from './broadcasts-object-transfer'

const active = createFictionalBroadcastsFixture({
  municipalityId: '00000000-0000-4000-8000-000000000001',
  sourceVersion: '0.0.4-beta.12',
  featureAssignment: 'active',
})
const inactive = createFictionalBroadcastsFixture({
  municipalityId: '00000000-0000-4000-8000-000000000201',
  sourceVersion: '0.0.4-beta.13',
  featureAssignment: 'inactive',
})
type Fixture = typeof active

const required = <Value>(value: Value | undefined, label: string): Value => {
  if (value === undefined) throw new Error(`Missing fictional ${label}`)
  return value
}

const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-broadcasts-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table document_convocations (
      id uuid primary key,
      title text not null
    );
    create temporary table document_sessions (
      id uuid primary key,
      convocation_id uuid references document_convocations(id),
      title text not null
    );
    create temporary table stored_objects (
      id uuid primary key,
      municipality_id uuid not null references dosvit_tenant_identity(municipality_id),
      owner_feature text not null,
      object_key text unique not null,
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
    create temporary table broadcast_videos (
      id uuid primary key,
      kind text not null,
      state text not null,
      title varchar(100) not null,
      description varchar(300),
      duration_label varchar(50),
      youtube_video_id varchar(11) not null,
      event_at timestamptz not null,
      session_id uuid references document_sessions(id),
      convocation_id uuid references document_convocations(id),
      cover_object_id uuid unique references stored_objects(id),
      created_at timestamptz not null,
      updated_at timestamptz not null,
      archived_at timestamptz
    );
    create temporary table broadcast_about_sections (
      kind text primary key,
      body_json jsonb not null,
      body_html text not null,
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

const targetObjects = new Map<string, BroadcastsObjectStat>()

const copier: BroadcastsTargetObjectCopier = {
  inspect: async ({ objectKey }) => targetObjects.get(objectKey) ?? null,
  hasCommittedMetadata: async (objectId) =>
    Number(
      (
        await client.query<{ readonly count: string }>({
          text: 'select count(*)::text as count from stored_objects where id = $1',
          values: [objectId],
        })
      ).rows[0]?.count ?? '0',
    ) === 1,
  copy: async ({ objectKey }, bytes) => {
    const { createHash } = await import('node:crypto')
    targetObjects.set(objectKey, {
      byteSize: bytes.byteLength,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    })
  },
  remove: async ({ objectKey }) => {
    targetObjects.delete(objectKey)
  },
}

const resetTarget = async (fixture: Fixture): Promise<void> => {
  await client.query(`
    truncate table broadcast_videos, broadcast_about_sections, stored_objects,
      document_sessions, document_convocations, audit_events,
      legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints,
      dosvit_tenant_identity
  `)
  targetObjects.clear()
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [fixture.manifest.municipalityId],
  })
  const mapping = fixture.decisions.governanceMappings[0]
  if (mapping?.targetConvocationId) {
    await client.query({
      text: 'insert into document_convocations (id, title) values ($1, $2)',
      values: [mapping.targetConvocationId, 'I тестове скликання'],
    })
  }
  if (mapping?.targetSessionId) {
    await client.query({
      text: `insert into document_sessions (id, convocation_id, title)
             values ($1, $2, $3)`,
      values: [mapping.targetSessionId, mapping.targetConvocationId, '7'],
    })
  }
}

const assignmentVerifier =
  (fixture: Fixture, calls: { count: number }): BroadcastsAssignmentVerifier =>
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
      featureKey !== 'broadcasts' ||
      checksumJson(expected as unknown as JsonValue) !==
        checksumJson(authoritative as unknown as JsonValue)
    ) {
      throw new Error('Fictional Broadcasts Core assignment mismatch')
    }
  }

const runFixture = (
  fixture: Fixture,
  options?: {
    readonly calls?: { count: number }
    readonly afterCommit?: (() => void) | undefined
    readonly decisions?: typeof fixture.decisions | undefined
  },
) => {
  const calls = options?.calls ?? { count: 0 }
  return runBroadcastsMigration({
    mode: 'apply',
    source: fixture.source,
    decisions: options?.decisions ?? fixture.decisions,
    manifest: fixture.manifest,
    client,
    assignmentVerifier: assignmentVerifier(fixture, calls),
    featureStateReader: async () =>
      fixture.source.source.manifest.featureAssignment === 'active',
    platformLegacyRedirectWriter: async (redirects) => ({
      inserted: redirects.length,
      updated: 0,
      unchanged: 0,
    }),
    objectTransfer: {
      reader: createFictionalBroadcastsObjectReader(fixture),
      copier,
    },
    ...(options?.afterCommit ? { afterCommit: options.afterCommit } : {}),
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
  await resetTarget(active)
})

describe('PostgreSQL-backed Broadcasts migration', () => {
  it('resumes, reconciles exact rows/objects/audit, and becomes a no-op', async () => {
    let injectFailure = true
    const calls = { count: 0 }
    const run = () =>
      runFixture(active, {
        calls,
        afterCommit: () => {
          if (!injectFailure) return
          injectFailure = false
          throw new MigrationOperationalError(
            'INJECTED_AFTER_COMMIT',
            'Fictional connection loss after committed Broadcasts batch',
          )
        },
      })
    const failed = await run()
    expect(failed.result).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT', phase: 'load' },
    })
    expect(
      await client.query(
        'select revision, cursor from legacy_migration_checkpoints',
      ),
    ).toMatchObject({ rows: [{ revision: 1, cursor: '2' }] })

    const resumed = await run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
      evidence: { loadedRecordCount: 6 },
    })
    expect(
      await client.query(
        `select count(*)::int as total,
                count(*) filter (where state = 'published')::int as published,
                count(cover_object_id)::int as covers
         from broadcast_videos`,
      ),
    ).toMatchObject({ rows: [{ total: 3, published: 2, covers: 1 }] })
    expect(
      await client.query(
        `select count(*)::int as objects from stored_objects
         where owner_feature = 'broadcasts' and state = 'ready'`,
      ),
    ).toMatchObject({ rows: [{ objects: 1 }] })
    expect(
      await client.query(
        'select count(*)::int as mappings from legacy_identity_mappings',
      ),
    ).toMatchObject({ rows: [{ mappings: 6 }] })
    const audits = await client.query<{ readonly details: unknown }>(
      `select details from audit_events
       where action = 'broadcasts.legacy-import.completed'`,
    )
    expect(audits.rows).toHaveLength(1)
    expect(audits.rows[0]?.details).toMatchObject({
      featureEnabled: true,
      sourceVersion: '0.0.4-beta.12',
      objectCount: 1,
      loadedRecordCount: 6,
    })
    expect(JSON.stringify(audits.rows[0]?.details)).not.toContain(
      'Вигадане засідання',
    )

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(repeated.objectTransfer).toMatchObject({ copied: 0, unchanged: 1 })
    expect(calls.count).toBe(3)
  })

  it('detects target drift after completion without overwriting it', async () => {
    await expect(runFixture(active)).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(
      `update broadcast_videos set title = 'Стороння зміна' where state = 'draft'`,
    )
    const drifted = await runFixture(active)
    expect(drifted.result).toMatchObject({
      status: 'failed',
      failure: { code: 'RECONCILIATION_MISMATCH' },
      reconciliation: { verdict: 'mismatched' },
    })
    expect(
      await client.query(
        `select count(*)::int as count from broadcast_videos
         where title = 'Стороння зміна'`,
      ),
    ).toMatchObject({ rows: [{ count: 1 }] })
  })

  it('rejects changed reviewed decisions at the completed checkpoint', async () => {
    await expect(runFixture(active)).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    const changedValue = structuredClone(active.decisions)
    changedValue.review.reviewId = 'fictional-broadcasts-review-v2'
    const changed = parseBroadcastsTransformDecisions(changedValue)
    await expect(
      runFixture(active, { decisions: changed }),
    ).rejects.toMatchObject({ code: 'MANIFEST_CHECKSUM_MISMATCH' })
    expect(
      await client.query('select count(*)::int as count from audit_events'),
    ).toMatchObject({ rows: [{ count: 1 }] })
  })

  it('retains all rows and bytes while disabling public routes', async () => {
    await resetTarget(inactive)
    const output = await runFixture(inactive)
    expect(output).toMatchObject({
      plan: { featureEnabled: false, publicRoutes: [] },
      result: { status: 'completed', reconciliation: { verdict: 'matched' } },
    })
    expect(
      await client.query('select count(*)::int as count from broadcast_videos'),
    ).toMatchObject({ rows: [{ count: 3 }] })
    expect(
      await client.query(
        `select details->>'featureEnabled' as enabled from audit_events
         where action = 'broadcasts.legacy-import.completed'`,
      ),
    ).toMatchObject({ rows: [{ enabled: 'false' }] })
  })

  it('blocks a mismatched Documents pair before object or target writes', async () => {
    const mapping = required(
      active.decisions.governanceMappings[0],
      'governance mapping',
    )
    await client.query({
      text: 'update document_sessions set convocation_id = null where id = $1',
      values: [mapping.targetSessionId],
    })
    // A null session convocation is allowed with an independently mapped
    // convocation, so replace it with a different real convocation instead.
    const other = '61000000-0000-4000-8000-000000000052'
    await client.query({
      text: 'insert into document_convocations (id, title) values ($1, $2)',
      values: [other, 'II тестове скликання'],
    })
    await client.query({
      text: 'update document_sessions set convocation_id = $2 where id = $1',
      values: [mapping.targetSessionId, other],
    })
    await expect(runFixture(active)).rejects.toMatchObject({
      code: 'BROADCASTS_TARGET_REFERENCE_MISMATCH',
    })
    expect(targetObjects.size).toBe(0)
    expect(
      await client.query(
        'select count(*)::int as count from legacy_migration_checkpoints',
      ),
    ).toMatchObject({ rows: [{ count: 0 }] })
  })
})
