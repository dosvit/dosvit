import { createHash } from 'node:crypto'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { checksumJson } from '../canonical-json'
import {
  createFictionalJobsMigrationFixture,
  createFictionalJobsObjectTransfer,
  type FictionalJobsMigrationFixture,
} from '../fixtures/jobs/fictional-jobs-fixtures'
import { MigrationOperationalError } from '../migration-error'
import { createDeterministicTargetId } from '../migration-identity'
import type { JsonValue } from '../migration-model'
import { type JobsApplyRuntime, runJobsMigration } from './jobs-migration'
import type { JobsPlan } from './jobs-model'
import type { JobsObjectTransfer } from './jobs-object-transfer'
import {
  assertJobsTenantIdentity,
  assertPostgresJobsReferences,
  createPostgresJobsInspector,
  createPostgresJobsTarget,
} from './postgres-jobs-target'

const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-jobs-migration-integration-test',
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
    create temporary table tenant_actors (
      id uuid primary key,
      municipality_id uuid not null references dosvit_tenant_identity(municipality_id)
    );
    create temporary table community_structure_units (id uuid primary key);
    create temporary table enterprises (id uuid primary key);
    create temporary table job_settings (
      singleton boolean primary key,
      address_mode text not null,
      address_fields_json jsonb not null,
      require_birth_date boolean not null,
      require_phone boolean not null,
      require_email boolean not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table job_categories (
      id uuid primary key,
      name text not null,
      color text not null,
      is_active boolean not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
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
    create temporary table job_vacancies (
      id uuid primary key,
      legacy_id text unique,
      title text not null,
      state text not null,
      category_id uuid not null references job_categories(id),
      owner_kind text not null,
      owner_community_unit_id uuid references community_structure_units(id),
      owner_enterprise_id uuid references enterprises(id),
      contact_kind text,
      contact_community_unit_id uuid references community_structure_units(id),
      contact_enterprise_id uuid references enterprises(id),
      territorial_unit_id uuid,
      education text,
      experience_json jsonb not null,
      experience_html text not null,
      experience_text text not null,
      language_proficiency text,
      appointment_type text not null,
      appointment_note text,
      legislation_knowledge_json jsonb not null,
      legislation_knowledge_html text not null,
      legislation_knowledge_text text not null,
      employment_type text not null,
      civil_service_category text not null,
      salary_amount bigint not null,
      salary_note text,
      applications_close_at timestamptz,
      competition_at timestamptz,
      competition_address_json jsonb,
      revision integer not null,
      archived_at timestamptz,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table job_vacancy_requirements (
      id uuid primary key,
      vacancy_id uuid not null references job_vacancies(id),
      kind text not null,
      text text not null,
      position integer not null,
      unique (vacancy_id, kind, position)
    );
    create temporary table job_vacancy_competition_results (
      id uuid primary key,
      vacancy_id uuid unique not null references job_vacancies(id),
      object_id uuid unique not null references stored_objects(id),
      original_name text not null,
      media_type text not null,
      byte_size integer not null
    );
    create temporary table job_applications (
      id uuid primary key,
      legacy_id text unique,
      vacancy_id uuid not null references job_vacancies(id),
      applicant_actor_id uuid not null,
      applicant_snapshot_json jsonb not null,
      submitted_by_actor_id uuid not null,
      source text not null,
      status text not null,
      resume_kind text not null,
      resume_document_json jsonb,
      resume_html text,
      resume_text text,
      accompanying_text text,
      internal_notes_json jsonb not null,
      internal_notes_html text not null,
      anonymized_at timestamptz,
      revision integer not null,
      submitted_at timestamptz not null,
      updated_at timestamptz not null,
      unique (vacancy_id, applicant_actor_id)
    );
    create temporary table job_application_resume_files (
      id uuid primary key,
      application_id uuid unique not null references job_applications(id),
      object_id uuid unique not null references stored_objects(id),
      original_name text not null,
      media_type text not null,
      byte_size integer not null
    );
    create temporary table job_outbox_intents (
      id uuid primary key,
      idempotency_key text not null
    );
    create temporary table job_reminders (
      id uuid primary key,
      vacancy_id uuid not null references job_vacancies(id),
      idempotency_key text not null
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
      manifest_checksum text not null,
      revision integer not null,
      status text not null,
      cursor text,
      extracted_record_count integer not null,
      loaded_record_count integer not null,
      source_checksum text not null,
      target_checksum text not null,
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
    truncate table
      job_application_resume_files,
      job_applications,
      job_vacancy_competition_results,
      job_vacancy_requirements,
      job_reminders,
      job_outbox_intents,
      job_vacancies,
      stored_objects,
      job_categories,
      job_settings,
      audit_events,
      legacy_identity_mappings,
      legacy_migration_staged_records,
      legacy_migration_checkpoints,
      tenant_actors,
      community_structure_units,
      enterprises,
      dosvit_tenant_identity
  `)
}

beforeAll(async () => {
  await client.connect()
  await createTemporaryTarget()
})

afterAll(async () => {
  await client.end()
})

beforeEach(resetTarget)

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const isPdf = (bytes: Uint8Array): boolean =>
  bytes.byteLength >= 5 &&
  bytes[0] === 0x25 &&
  bytes[1] === 0x50 &&
  bytes[2] === 0x44 &&
  bytes[3] === 0x46 &&
  bytes[4] === 0x2d

type Harness = {
  readonly fixture: FictionalJobsMigrationFixture
  readonly plan: JobsPlan
  readonly runtime: JobsApplyRuntime
  readonly objectTransfer: JobsObjectTransfer
  readonly targetBytes: Map<string, Uint8Array>
  readonly calls: { copies: number; removals: number }
  readonly state: {
    featureEnabled: boolean
    publicRoutes: string[]
    publicSearchObjectIds: string[]
    commitCount: number
    failOnCommit: number | null
    verifyObjects: boolean
  }
  readonly run: () => ReturnType<typeof runJobsMigration>
}

const seedTargetScope = async (
  fixture: FictionalJobsMigrationFixture,
  plan: JobsPlan,
): Promise<void> => {
  await client.query({
    text: `insert into dosvit_tenant_identity
             (municipality_id, database_name, created_at, updated_at)
           values ($1, 'fictional_jobs_target', now(), now())`,
    values: [fixture.manifest.municipalityId],
  })
  const ids = (kind: JobsPlan['references'][number]['kind']): string[] =>
    plan.references
      .filter((reference) => reference.kind === kind)
      .map(({ targetId }) => targetId)
  await client.query({
    text: `insert into tenant_actors (id, municipality_id)
           select target_id, $2::uuid from unnest($1::uuid[]) as target_id`,
    values: [ids('actor'), fixture.manifest.municipalityId],
  })
  await client.query({
    text: `insert into community_structure_units (id)
           select target_id from unnest($1::uuid[]) as target_id`,
    values: [ids('community-structure-unit')],
  })
  await client.query({
    text: `insert into enterprises (id)
           select target_id from unnest($1::uuid[]) as target_id`,
    values: [ids('enterprise')],
  })
}

const createHarness = async (
  scenario: 'rich' | 'disabled',
  options: { readonly externalRouteInventory?: boolean } = {},
): Promise<Harness> => {
  const fixture = createFictionalJobsMigrationFixture(scenario)
  const previewTransfer = createFictionalJobsObjectTransfer(fixture)
  const preview = await runJobsMigration({
    mode: 'dry-run',
    source: fixture.source,
    decisions: fixture.decisions,
    manifest: fixture.manifest,
    objectTransfer: previewTransfer.transfer,
  })
  const plan = preview.plan
  await seedTargetScope(fixture, plan)
  const memory = createFictionalJobsObjectTransfer(fixture)
  const copier = {
    ...memory.transfer.copier,
    hasCommittedMetadata: async (objectId: string): Promise<boolean> =>
      (
        await client.query<{ readonly found: boolean }>({
          text: 'select exists(select 1 from stored_objects where id = $1) as found',
          values: [objectId],
        })
      ).rows[0]?.found ?? false,
  }
  const objectTransfer: JobsObjectTransfer = {
    reader: memory.transfer.reader,
    copier,
  }
  const effectiveManifest = {
    ...fixture.manifest,
    executionIdentity: preview.executionIdentity,
  }
  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'jobs-migration-audit',
    legacyId: 'completed',
  })
  const state = {
    featureEnabled: plan.featureEnabled,
    publicRoutes: [...plan.publicRoutes],
    publicSearchObjectIds: [] as string[],
    commitCount: 0,
    failOnCommit: null as number | null,
    verifyObjects: true,
  }
  const territorialIds = plan.references
    .filter(({ kind }) => kind === 'territorial-unit')
    .map(({ targetId }) => targetId)
    .sort()
  const target = createPostgresJobsTarget(client, {
    auditEventId,
    auditOccurredAt: fixture.source.source.manifest.capturedAt,
    featureEnabled: plan.featureEnabled,
    verifyStoredObject: async ({ targetId, value }) => {
      const bytes = memory.targetBytes.get(targetId)
      return (
        state.verifyObjects &&
        bytes !== undefined &&
        isPdf(bytes) &&
        bytes.byteLength === value.sizeBytes &&
        sha256(bytes) === value.sha256
      )
    },
    afterCommit: () => {
      state.commitCount += 1
      if (state.failOnCommit !== state.commitCount) return
      state.failOnCommit = null
      throw new MigrationOperationalError(
        'INJECTED_AFTER_COMMIT',
        'Fictional connection loss after a committed Jobs batch',
      )
    },
  })
  const inspector = createPostgresJobsInspector(client, {
    auditEventId,
    readFeatureEnabled: async () => state.featureEnabled,
    readPublicSearchObjectIds: async () => state.publicSearchObjectIds,
    ...(options.externalRouteInventory
      ? { readPublicRoutes: async () => state.publicRoutes }
      : {}),
  })
  const runtime: JobsApplyRuntime = {
    assertMunicipality: async ({ municipalityId }) => {
      await assertJobsTenantIdentity(client, municipalityId)
    },
    assertFeatureAssignment: async (input) => {
      if (
        input.municipalityId !== fixture.manifest.municipalityId ||
        input.expectedEnabled !== state.featureEnabled ||
        input.sourceVersion !== plan.sourceVersion ||
        input.sourceCommit !== plan.sourceCommit ||
        checksumJson(input.rolloutHistory as unknown as JsonValue) !==
          checksumJson(plan.rolloutHistory as unknown as JsonValue)
      ) {
        throw new Error('Fictional Jobs feature assignment mismatch')
      }
    },
    assertReferences: async ({ municipalityId, references }) => {
      await assertPostgresJobsReferences(client, {
        municipalityId,
        references,
        verifyTerritorialReferences: async ({ territorialUnitIds }) => {
          if (
            checksumJson([...territorialUnitIds].sort()) !==
            checksumJson(territorialIds)
          ) {
            throw new Error('Fictional territorial reference mismatch')
          }
        },
      })
    },
    target,
    inspector,
  }
  return {
    fixture,
    plan,
    runtime,
    objectTransfer,
    targetBytes: memory.targetBytes,
    calls: memory.calls,
    state,
    run: () =>
      runJobsMigration({
        mode: 'apply',
        source: fixture.source,
        decisions: fixture.decisions,
        manifest: fixture.manifest,
        runtime,
        objectTransfer,
      }),
  }
}

describe('PostgreSQL-backed Jobs migration', () => {
  it('resumes after a committed batch, reconciles every table, and becomes a no-op', async () => {
    const harness = await createHarness('rich')
    harness.state.failOnCommit = 1
    const failed = await harness.run()
    expect(failed.result).toMatchObject({
      status: 'failed',
      failure: { phase: 'load', code: 'INJECTED_AFTER_COMMIT' },
    })
    expect(
      await client.query(
        `select id from audit_events where feature_key = 'jobs'`,
      ),
    ).toMatchObject({ rows: [] })

    harness.state.failOnCommit = Math.ceil(
      harness.plan.records.length / harness.fixture.manifest.batchSize,
    )
    const failedAfterCompletion = await harness.run()
    expect(failedAfterCompletion.result).toMatchObject({
      status: 'failed',
      failure: { phase: 'load', code: 'INJECTED_AFTER_COMMIT' },
    })
    expect(
      await client.query(
        `select id from audit_events where feature_key = 'jobs'`,
      ),
    ).toMatchObject({ rows: [] })

    const resumed = await harness.run()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      load: {
        inserted: harness.plan.records.length,
        updated: 0,
        unchanged: 0,
      },
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.result.evidence.loadedRecordCount).toBe(
      harness.plan.records.length,
    )

    const counts = (
      await client.query<{
        readonly settings: number
        readonly categories: number
        readonly objects: number
        readonly vacancies: number
        readonly requirements: number
        readonly competition_results: number
        readonly applications: number
        readonly resume_files: number
        readonly outbox: number
        readonly reminders: number
        readonly mappings: number
        readonly checkpoints: number
        readonly audits: number
      }>(`select
        (select count(*)::integer from job_settings) as settings,
        (select count(*)::integer from job_categories) as categories,
        (select count(*)::integer from stored_objects where owner_feature = 'jobs') as objects,
        (select count(*)::integer from job_vacancies) as vacancies,
        (select count(*)::integer from job_vacancy_requirements) as requirements,
        (select count(*)::integer from job_vacancy_competition_results) as competition_results,
        (select count(*)::integer from job_applications) as applications,
        (select count(*)::integer from job_application_resume_files) as resume_files,
        (select count(*)::integer from job_outbox_intents) as outbox,
        (select count(*)::integer from job_reminders) as reminders,
        (select count(*)::integer from legacy_identity_mappings) as mappings,
        (select count(*)::integer from legacy_migration_checkpoints) as checkpoints,
        (select count(*)::integer from audit_events where feature_key = 'jobs') as audits`)
    ).rows[0]
    expect(counts).toEqual({
      settings: harness.plan.counts.settings,
      categories: harness.plan.counts.category,
      objects: harness.plan.counts['stored-object'],
      vacancies: harness.plan.counts.vacancy,
      requirements: harness.plan.counts.requirement,
      competition_results: harness.plan.counts['competition-result'],
      applications: harness.plan.counts.application,
      resume_files: harness.plan.counts['resume-file'],
      outbox: 0,
      reminders: 0,
      mappings: harness.plan.records.length,
      checkpoints: 1,
      audits: 1,
    })
    expect(harness.calls.copies).toBe(harness.plan.objects.length)
    expect(harness.calls.removals).toBe(0)

    const repeated = await harness.run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(harness.calls.copies).toBe(harness.plan.objects.length)
  })

  it('reports an unmapped stale target row through exact PostgreSQL reconciliation', async () => {
    const harness = await createHarness('rich')
    await expect(harness.run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    await client.query(`
      insert into job_categories
        (id, name, color, is_active, revision, created_at, updated_at)
      values
        ('ffffffff-ffff-4fff-8fff-fffffffffff1', 'Застаріла категорія',
         '#123456', false, 0, now(), now())
    `)
    const stale = await harness.run()
    expect(stale.result).toMatchObject({
      status: 'failed',
      failure: { phase: 'reconciliation', code: 'RECONCILIATION_MISMATCH' },
    })
    expect(stale.result.reconciliation?.comparisons).toContainEqual(
      expect.objectContaining({
        name: 'target-jobs-record-count',
        matches: false,
      }),
    )
  })

  it('detects public-search and route inventory drift', async () => {
    const harness = await createHarness('rich', {
      externalRouteInventory: true,
    })
    await expect(harness.run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    harness.state.publicSearchObjectIds.push(
      harness.plan.objects[0]?.target.objectId ??
        'ffffffff-ffff-4fff-8fff-fffffffffff2',
    )
    harness.state.publicRoutes.push('/jobs/stale-route')
    const drift = await harness.run()
    expect(drift.result).toMatchObject({
      status: 'failed',
      failure: { code: 'RECONCILIATION_MISMATCH' },
    })
    expect(drift.result.reconciliation?.comparisons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'target-jobs-public-route-count',
          matches: false,
        }),
        expect.objectContaining({
          name: 'target-jobs-public-search-private-object-count',
          matches: false,
        }),
      ]),
    )
  })

  it('rejects a committed object-byte mismatch instead of repairing it silently', async () => {
    const harness = await createHarness('rich')
    await expect(harness.run()).resolves.toMatchObject({
      result: { status: 'completed' },
    })
    const object = harness.plan.objects[0]
    if (!object) throw new Error('Rich Jobs fixture has no object')
    harness.targetBytes.set(object.target.objectId, new Uint8Array([1, 2, 3]))
    await expect(harness.run()).rejects.toMatchObject({
      code: 'JOBS_TARGET_OBJECT_CONFLICT',
    })
    expect(harness.calls.removals).toBe(0)
  })

  it('never commits Stored Object metadata when copied bytes are not verified', async () => {
    const harness = await createHarness('rich')
    harness.state.verifyObjects = false
    const failed = await harness.run()
    expect(failed.result).toMatchObject({
      status: 'failed',
      failure: {
        phase: 'load',
        code: 'JOBS_TARGET_OBJECT_NOT_VERIFIED',
      },
    })
    expect(
      await client.query(
        `select id from stored_objects where owner_feature = 'jobs'`,
      ),
    ).toMatchObject({ rows: [] })
    expect(
      await client.query(
        `select id from audit_events where feature_key = 'jobs'`,
      ),
    ).toMatchObject({ rows: [] })
  })

  it('migrates disabled Jobs data while retaining disabled route state', async () => {
    const harness = await createHarness('disabled')
    const output = await harness.run()
    expect(output.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(output.plan.featureEnabled).toBe(false)
    expect(output.plan.publicRoutes).toEqual([])
    expect(output.plan.counts.application).toBeGreaterThan(0)
    expect(output.plan.counts['stored-object']).toBeGreaterThan(0)
    expect(await client.query(`select id from job_applications`)).toMatchObject(
      { rows: [expect.objectContaining({ id: expect.any(String) })] },
    )
  })

  it('rejects a wrong municipality before object or database mutation', async () => {
    const harness = await createHarness('rich')
    const wrong = createFictionalJobsMigrationFixture('disabled')
    await client.query('delete from tenant_actors')
    await client.query({
      text: `update dosvit_tenant_identity set municipality_id = $1`,
      values: [wrong.manifest.municipalityId],
    })
    await expect(harness.run()).rejects.toMatchObject({
      code: 'JOBS_MUNICIPALITY_IDENTITY_MISMATCH',
    })
    expect(harness.calls.copies).toBe(0)
    expect(await client.query(`select id from job_categories`)).toMatchObject({
      rows: [],
    })
    expect(
      await client.query(`select scope_id from legacy_migration_checkpoints`),
    ).toMatchObject({ rows: [] })
  })
})
