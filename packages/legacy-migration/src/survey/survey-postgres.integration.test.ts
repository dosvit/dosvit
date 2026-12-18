import { createHash } from 'node:crypto'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  createFictionalSurveyFixture,
  createFictionalSurveyObjectTransfer,
  fictionalSurveyTargetIds,
} from '../fixtures/survey/fictional-survey-fixtures'
import { MigrationOperationalError } from '../migration-error'
import { runSurveyMigration } from './survey-migration'
import type { SurveyRouteInventory } from './survey-reconciliation'

const fixture = createFictionalSurveyFixture()
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-survey-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})

const transferred = createFictionalSurveyObjectTransfer(fixture)
const sourceObjectBytes = [...fixture.objects.values()][0]
const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const createTemporaryTarget = async (): Promise<void> => {
  await client.query(`
    create temporary table dosvit_tenant_identity (
      municipality_id uuid primary key
    );
    create temporary table documents (id uuid primary key);
    create temporary table survey_settings (
      singleton boolean primary key,
      about_json jsonb not null,
      about_html text not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
    create temporary table survey_categories (
      id uuid primary key,
      slug text not null unique,
      name text not null,
      color text,
      is_active boolean not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      archived_at timestamptz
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
    create temporary table surveys (
      id uuid primary key,
      legacy_id text,
      title text not null,
      description_json jsonb not null,
      description_html text not null,
      category_id uuid not null references survey_categories(id),
      lifecycle text not null,
      visibility text not null,
      starts_at timestamptz,
      ends_at timestamptz,
      comments_enabled boolean not null,
      collects_demographics boolean not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      finished_at timestamptz,
      archived_at timestamptz,
      manual_finish_reason text
    );
    create temporary table survey_lifecycle_intents (
      survey_id uuid not null references surveys(id) on delete cascade,
      boundary text not null,
      due_at timestamptz not null,
      processed_at timestamptz,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      primary key (survey_id, boundary)
    );
    create temporary table survey_documents (
      survey_id uuid not null references surveys(id),
      document_id uuid not null references documents(id),
      primary key (survey_id, document_id)
    );
    create temporary table survey_attachments (
      id uuid primary key,
      survey_id uuid not null references surveys(id),
      object_id uuid not null references stored_objects(id),
      title text,
      position integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (survey_id, object_id),
      unique (survey_id, position)
    );
    create temporary table survey_questions (
      id uuid primary key,
      survey_id uuid not null references surveys(id),
      type text not null,
      title text not null,
      position integer not null,
      minimum_selections integer,
      maximum_selections integer,
      maximum_length integer,
      unique (survey_id, id),
      unique (survey_id, position)
    );
    create temporary table survey_variants (
      id uuid primary key,
      survey_id uuid not null,
      question_id uuid not null,
      title text not null,
      position integer not null,
      unique (question_id, id),
      unique (question_id, position),
      foreign key (survey_id, question_id)
        references survey_questions(survey_id, id)
    );
    create temporary table survey_submissions (
      id uuid primary key,
      survey_id uuid not null references surveys(id),
      actor_id uuid not null,
      actor_display_name text not null,
      submitted_at timestamptz not null,
      age_band text,
      gender text,
      consent_version text,
      demographics_captured_at timestamptz,
      unique (survey_id, id),
      unique (survey_id, actor_id)
    );
    create temporary table survey_answers (
      id uuid primary key,
      survey_id uuid not null,
      submission_id uuid not null,
      question_id uuid not null,
      type text not null,
      text text,
      unique (id, question_id),
      unique (submission_id, question_id),
      foreign key (survey_id, submission_id)
        references survey_submissions(survey_id, id),
      foreign key (survey_id, question_id)
        references survey_questions(survey_id, id)
    );
    create temporary table survey_answer_variants (
      answer_id uuid not null,
      question_id uuid not null,
      variant_id uuid not null,
      primary key (answer_id, variant_id),
      foreign key (answer_id, question_id)
        references survey_answers(id, question_id),
      foreign key (question_id, variant_id)
        references survey_variants(question_id, id)
    );
    create temporary table survey_comments (
      id uuid primary key,
      survey_id uuid not null references surveys(id),
      parent_id uuid,
      actor_id uuid not null,
      actor_display_name text not null,
      message text not null,
      moderation text not null,
      revision integer not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (survey_id, id),
      foreign key (survey_id, parent_id)
        references survey_comments(survey_id, id)
    );
    create temporary table survey_comment_reactions (
      comment_id uuid not null references survey_comments(id),
      actor_id uuid not null,
      actor_display_name text not null,
      reaction text not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      primary key (comment_id, actor_id)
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
    truncate table survey_answer_variants, survey_answers,
      survey_comment_reactions, survey_comments, survey_submissions,
      survey_variants, survey_questions, survey_attachments, survey_documents,
      survey_lifecycle_intents, surveys, survey_categories, survey_settings,
      stored_objects, audit_events,
      legacy_identity_mappings, legacy_migration_staged_records,
      legacy_migration_checkpoints, documents,
      dosvit_tenant_identity
  `)
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [fixture.manifest.municipalityId],
  })
  await client.query({
    text: 'insert into documents (id) values ($1)',
    values: [fictionalSurveyTargetIds.document],
  })
  await client.query({
    text: `insert into legacy_identity_mappings
      (mapping_key, scope_id, target_id, entity_type, legacy_id,
       created_at, updated_at)
      values ($1,$2,$3,'Document',$4,now(),now())`,
    values: [
      'fictional-documents:Document:legacy-document-survey',
      `${fixture.manifest.municipalityId}/documents`,
      fictionalSurveyTargetIds.document,
      'legacy-document-survey',
    ],
  })
  transferred.targetBytes.clear()
}

const routeInventory = async (): Promise<SurveyRouteInventory> => {
  const rows = (
    await client.query<{ readonly id: string; readonly legacy_id: string }>(
      `select id::text, legacy_id
       from surveys
       where visibility = 'public'
         and lifecycle in ('active', 'finished')
       order by legacy_id`,
    )
  ).rows
  return {
    publicRoutes: [
      '/survey',
      '/survey/about',
      '/survey/all',
      ...rows.flatMap(({ id }) => [
        `/survey/show/${id}`,
        `/survey/show/${id}/results`,
      ]),
    ],
    legacyRoutes: rows.flatMap(({ id, legacy_id }) => [
      {
        legacyPath: `/survey/show/${legacy_id}`,
        canonicalPath: `/survey/show/${id}`,
      },
      {
        legacyPath: `/survey/show/${legacy_id}/results`,
        canonicalPath: `/survey/show/${id}/results`,
      },
    ]),
  }
}

beforeAll(async () => {
  await client.connect()
  await createTemporaryTarget()
})

afterAll(async () => {
  await client.end()
})

beforeEach(resetTarget)

const run = (input?: {
  readonly afterCommit?: (() => Promise<void> | void) | undefined
  readonly routes?: (() => Promise<SurveyRouteInventory>) | undefined
}) =>
  runSurveyMigration({
    mode: 'apply',
    source: fixture.source,
    decisions: fixture.decisions,
    manifest: fixture.manifest,
    client,
    assignmentVerifier: async ({ expected }) => {
      if (
        expected.assignmentId !== 901 ||
        expected.applicationVersionId !== 1196 ||
        expected.status !== 'active'
      ) {
        throw new Error('Fictional Survey Core assignment drifted')
      }
    },
    featureStateReader: async () => true,
    actorVerifier: async ({ actors }) => {
      if (
        actors.length !== 1 ||
        actors[0]?.targetActorId !== fictionalSurveyTargetIds.actor
      ) {
        throw new Error('Fictional Survey actor mapping drifted')
      }
    },
    routeInventoryReader: input?.routes ?? routeInventory,
    objectTransfer: transferred.transfer,
    ...(input?.afterCommit
      ? { targetOptions: { afterCommit: input.afterCommit } }
      : {}),
  })

describe('PostgreSQL-backed Survey migration', () => {
  it('resumes after a committed batch, reconciles rows and bytes, then becomes a no-op', async () => {
    let injectFailure = true
    const failed = await run({
      afterCommit: () => {
        if (!injectFailure) return
        injectFailure = false
        throw new MigrationOperationalError(
          'INJECTED_AFTER_COMMIT',
          'Fictional connection loss after a committed Survey batch',
        )
      },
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
    expect(transferred.targetBytes.size).toBe(1)

    const resumed = await run()
    expect(
      resumed.result.reconciliation?.comparisons.filter(
        ({ matches }) => !matches,
      ),
    ).toEqual([])
    expect(resumed.result.failure).toBeNull()
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.result.evidence.loadedRecordCount).toBe(
      resumed.plan.records.length,
    )
    expect(
      await client.query(
        `select lifecycle, visibility, legacy_id, comments_enabled,
                collects_demographics from surveys`,
      ),
    ).toMatchObject({
      rows: [
        {
          lifecycle: 'finished',
          visibility: 'public',
          legacy_id: 'survey-finished',
          comments_enabled: true,
          collects_demographics: true,
        },
      ],
    })
    expect(
      await client.query(
        'select count(*)::int as count from survey_lifecycle_intents',
      ),
    ).toMatchObject({ rows: [{ count: 0 }] })
    expect(
      await client.query(
        `select count(*)::int as answers,
                (select count(*)::int from survey_answer_variants) as variants
         from survey_answers`,
      ),
    ).toMatchObject({ rows: [{ answers: 3, variants: 3 }] })
    expect(
      await client.query(
        `select count(*)::int as roots,
                (select count(*)::int from survey_comments
                 where parent_id is not null) as replies,
                (select count(*)::int from survey_comment_reactions) as reactions
         from survey_comments where parent_id is null`,
      ),
    ).toMatchObject({ rows: [{ roots: 1, replies: 1, reactions: 1 }] })
    expect(await routeInventory()).toMatchObject({
      legacyRoutes: expect.arrayContaining([
        expect.objectContaining({
          legacyPath: '/survey/show/survey-finished',
        }),
        expect.objectContaining({
          legacyPath: '/survey/show/survey-finished/results',
        }),
      ]),
    })

    const repeated = await run()
    expect(repeated.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(repeated.objectTransfer).toMatchObject({ copied: 0, unchanged: 1 })
  })

  it('refuses a nonempty fresh Survey target and a missing Document target', async () => {
    await client.query(`insert into survey_settings
      (singleton, about_json, about_html, revision, created_at, updated_at)
      values (true, '{}', '', 0, now(), now())`)
    await expect(run()).rejects.toMatchObject({
      code: 'SURVEY_TARGET_NOT_EMPTY',
    })

    await resetTarget()
    await client.query('delete from documents')
    await expect(run()).rejects.toMatchObject({
      code: 'SURVEY_DOCUMENT_REFERENCE_MISMATCH',
    })
    expect(transferred.targetBytes.size).toBe(0)

    await resetTarget()
    await client.query({
      text: `delete from legacy_identity_mappings
             where scope_id = $1`,
      values: [`${fixture.manifest.municipalityId}/documents`],
    })
    await expect(run()).rejects.toMatchObject({
      code: 'SURVEY_DOCUMENT_REFERENCE_MISMATCH',
    })

    await resetTarget()
    await client.query({
      text: `insert into legacy_identity_mappings
        (mapping_key, scope_id, target_id, entity_type, legacy_id,
         created_at, updated_at)
        values ('stale-survey-mapping',$1,$2,'Survey','stale',now(),now())`,
      values: [
        `${fixture.manifest.municipalityId}/survey`,
        '86000000-0000-4000-8000-000000000099',
      ],
    })
    await expect(run()).rejects.toMatchObject({
      code: 'SURVEY_TARGET_NOT_EMPTY',
    })
  })

  it('detects target row, route, and object-byte drift on completed replay', async () => {
    const completed = await run()
    expect(
      completed.result.reconciliation?.comparisons.filter(
        ({ matches }) => !matches,
      ),
    ).toEqual([])
    expect(completed.result.failure).toBeNull()
    expect(completed).toMatchObject({ result: { status: 'completed' } })
    await client.query('update survey_comments set revision = 1')
    await expect(run()).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
        reconciliation: { verdict: 'mismatched' },
      },
    })

    await client.query('update survey_comments set revision = 0')
    await expect(
      run({
        routes: async () => ({
          ...(await routeInventory()),
          legacyRoutes: [],
        }),
      }),
    ).resolves.toMatchObject({
      result: {
        status: 'failed',
        failure: { code: 'RECONCILIATION_MISMATCH' },
      },
    })

    const objectKey = [...transferred.targetBytes.keys()][0]
    if (!objectKey || !sourceObjectBytes) {
      throw new Error('Fictional Survey object fixture is missing')
    }
    const changed = new TextEncoder().encode('changed target bytes')
    transferred.targetBytes.set(objectKey, changed)
    expect(sha256(changed)).not.toBe(sha256(sourceObjectBytes))
    await expect(run()).rejects.toMatchObject({
      code: 'SURVEY_TARGET_OBJECT_CONFLICT',
    })
  })
})
