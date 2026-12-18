import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest'

import manifestInput from '../fixtures/links/fictional-beta3.migration.json'
import {
  createMigrationScope,
  parseMigrationManifest,
} from './migration-manifest'
import {
  inspectMigrationStaging,
  migrationStagingResetConfirmation,
  resetMigrationStaging,
} from './migration-staging-operator'

const databaseConfig = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(databaseConfig, {
    ...databaseConfig.admin,
    database: databaseConfig.testTenant.database,
  }),
  application_name: 'dosvit-migration-staging-operator-integration-test',
  connectionTimeoutMillis: 5_000,
})
const manifest = parseMigrationManifest(manifestInput)
const scope = createMigrationScope(manifest)
const priorManifestChecksum = 'b'.repeat(64)

const createTemporaryTables = async (): Promise<void> => {
  await client.query(`create temporary table dosvit_tenant_identity (
    municipality_id uuid primary key
  )`)
  await client.query(`create temporary table legacy_migration_checkpoints (
    scope_id text primary key,
    manifest_checksum char(64) not null,
    revision integer not null,
    status text not null,
    cursor text,
    extracted_record_count integer not null,
    loaded_record_count integer not null,
    source_checksum char(64) not null,
    target_checksum char(64) not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`)
  await client.query(`create temporary table legacy_migration_staged_records (
    scope_id text not null references legacy_migration_checkpoints(scope_id)
      on delete cascade,
    ordinal integer not null,
    mapping_key text primary key,
    target_id uuid not null,
    entity_type varchar(80) not null,
    legacy_id text not null,
    value jsonb not null,
    created_at timestamptz not null default now(),
    unique (scope_id, ordinal)
  )`)
}

const seedCheckpoint = async (input: {
  readonly status: 'running' | 'ready' | 'completed'
  readonly revision?: number
  readonly manifestChecksum?: string
  readonly cursor?: string | null
  readonly loadedRecordCount?: number
  readonly ordinals?: readonly number[]
}): Promise<void> => {
  const revision = input.revision ?? 3
  const loadedRecordCount = input.loadedRecordCount ?? 2
  await client.query({
    text: `insert into legacy_migration_checkpoints
      (scope_id, manifest_checksum, revision, status, cursor,
       extracted_record_count, loaded_record_count, source_checksum,
       target_checksum, created_at, updated_at)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,now(),now())`,
    values: [
      scope.id,
      input.manifestChecksum ?? priorManifestChecksum,
      revision,
      input.status,
      input.cursor === undefined
        ? input.status === 'running'
          ? 'private-legacy-cursor'
          : null
        : input.cursor,
      loadedRecordCount,
      loadedRecordCount,
      'c'.repeat(64),
      'd'.repeat(64),
    ],
  })
  for (const ordinal of input.ordinals ?? []) {
    await client.query({
      text: `insert into legacy_migration_staged_records
        (scope_id, ordinal, mapping_key, target_id, entity_type, legacy_id,
         value, created_at)
        values ($1,$2,$3,$4,'private-entity',$5,$6::jsonb,now())`,
      values: [
        scope.id,
        ordinal,
        `${scope.id}/private-mapping-${ordinal}`,
        `90000000-0000-4000-8000-${String(ordinal + 1).padStart(12, '0')}`,
        `private-legacy-id-${ordinal}`,
        JSON.stringify({ privateValue: `must-not-emit-${ordinal}` }),
      ],
    })
  }
}

const rowCounts = async (): Promise<{
  readonly checkpoints: number
  readonly staged: number
}> =>
  (
    await client.query<{
      readonly checkpoints: number
      readonly staged: number
    }>(`select
      (select count(*)::integer from legacy_migration_checkpoints) checkpoints,
      (select count(*)::integer from legacy_migration_staged_records) staged`)
  ).rows[0] ?? { checkpoints: -1, staged: -1 }

beforeAll(async () => {
  await client.connect()
  await createTemporaryTables()
})

afterAll(async () => {
  await client.end()
})

beforeEach(async () => {
  await client.query('truncate table legacy_migration_checkpoints cascade')
  await client.query('truncate table dosvit_tenant_identity')
  await client.query({
    text: 'insert into dosvit_tenant_identity (municipality_id) values ($1)',
    values: [manifest.municipalityId],
  })
})

afterEach(async () => {
  await client.query(
    'drop trigger if exists migration_staging_delete_failure on legacy_migration_checkpoints',
  )
})

describe('PostgreSQL migration staging operator', () => {
  it('inspects absent and incomplete staging without exposing staged values', async () => {
    await expect(inspectMigrationStaging(client, manifest)).resolves.toEqual({
      type: 'migration-staging',
      status: 'succeeded',
      mode: 'inspect',
      outcome: 'absent',
      municipalityKey: manifest.municipalityKey,
      featureKey: manifest.featureKey,
      manifestChecksum: scope.manifestChecksum,
    })

    await seedCheckpoint({
      status: 'running',
      manifestChecksum: scope.manifestChecksum,
      ordinals: [0, 1],
    })
    const inspection = await inspectMigrationStaging(client, manifest)
    expect(inspection).toMatchObject({
      outcome: 'incomplete',
      checkpointStatus: 'running',
      revision: 3,
      manifestMatches: true,
      loadedRecordCount: 2,
      stagedRecordCount: 2,
      cursorPresent: true,
      ordinalSequenceValid: true,
      stagingConsistent: true,
    })
    const serialized = JSON.stringify(inspection)
    expect(serialized).not.toContain('private-legacy-cursor')
    expect(serialized).not.toContain('private-legacy-id')
    expect(serialized).not.toContain('must-not-emit')
    expect(serialized).not.toContain(manifest.municipalityId)
    await expect(rowCounts()).resolves.toEqual({ checkpoints: 1, staged: 2 })
  })

  it('reports ready/completed consistency without mutating either state', async () => {
    await seedCheckpoint({
      status: 'ready',
      ordinals: [1],
      loadedRecordCount: 2,
    })
    await expect(
      inspectMigrationStaging(client, manifest),
    ).resolves.toMatchObject({
      outcome: 'incomplete',
      checkpointStatus: 'ready',
      cursorPresent: false,
      ordinalSequenceValid: false,
      stagingConsistent: false,
    })

    await client.query('truncate table legacy_migration_checkpoints cascade')
    await seedCheckpoint({
      status: 'completed',
      ordinals: [],
      loadedRecordCount: 2,
    })
    await expect(
      inspectMigrationStaging(client, manifest),
    ).resolves.toMatchObject({
      outcome: 'completed',
      checkpointStatus: 'completed',
      stagedRecordCount: 0,
      cursorPresent: false,
      ordinalSequenceValid: true,
      stagingConsistent: true,
    })
    await expect(rowCounts()).resolves.toEqual({ checkpoints: 1, staged: 0 })
  })

  it('rejects wrong identity, confirmation, revision, and prior checksum without deletion', async () => {
    await seedCheckpoint({ status: 'ready', ordinals: [0, 1] })
    const exactConfirmation = migrationStagingResetConfirmation(manifest, 3)
    const reset = (overrides: {
      readonly expectedRevision?: number
      readonly priorManifestChecksum?: string
      readonly confirmation?: string
    }) =>
      resetMigrationStaging(client, {
        manifest,
        expectedRevision: overrides.expectedRevision ?? 3,
        priorManifestChecksum:
          overrides.priorManifestChecksum ?? priorManifestChecksum,
        confirmation: overrides.confirmation ?? exactConfirmation,
      })

    await expect(reset({ confirmation: 'RESET:wrong' })).rejects.toMatchObject({
      code: 'MIGRATION_STAGING_CONFIRMATION_REQUIRED',
    })
    await expect(
      reset({
        expectedRevision: 4,
        confirmation: migrationStagingResetConfirmation(manifest, 4),
      }),
    ).rejects.toMatchObject({ code: 'MIGRATION_STAGING_REVISION_CONFLICT' })
    await expect(
      reset({ priorManifestChecksum: 'e'.repeat(64) }),
    ).rejects.toMatchObject({
      code: 'MIGRATION_STAGING_MANIFEST_CHECKSUM_CONFLICT',
    })

    await client.query(`update dosvit_tenant_identity
      set municipality_id = '99000000-0000-4000-8000-000000000099'`)
    await expect(reset({})).rejects.toMatchObject({
      code: 'MIGRATION_STAGING_TENANT_IDENTITY_MISMATCH',
    })
    await expect(rowCounts()).resolves.toEqual({ checkpoints: 1, staged: 2 })
  })

  it.each(['running', 'ready'] as const)(
    'atomically resets an exactly guarded %s checkpoint',
    async (status) => {
      await seedCheckpoint({ status, ordinals: [0, 1] })
      await expect(
        resetMigrationStaging(client, {
          manifest,
          expectedRevision: 3,
          priorManifestChecksum,
          confirmation: migrationStagingResetConfirmation(manifest, 3),
        }),
      ).resolves.toMatchObject({
        status: 'succeeded',
        mode: 'reset',
        outcome: 'reset',
        revision: 3,
        deletedStagedRecordCount: 2,
      })
      await expect(rowCounts()).resolves.toEqual({ checkpoints: 0, staged: 0 })
    },
  )

  it('never resets completed staging', async () => {
    await seedCheckpoint({ status: 'completed', ordinals: [] })
    await expect(
      resetMigrationStaging(client, {
        manifest,
        expectedRevision: 3,
        priorManifestChecksum,
        confirmation: migrationStagingResetConfirmation(manifest, 3),
      }),
    ).rejects.toMatchObject({
      code: 'MIGRATION_STAGING_COMPLETED_RESET_FORBIDDEN',
    })
    await expect(rowCounts()).resolves.toEqual({ checkpoints: 1, staged: 0 })
  })

  it('refuses missing and unsupported checkpoint states', async () => {
    const reset = () =>
      resetMigrationStaging(client, {
        manifest,
        expectedRevision: 3,
        priorManifestChecksum,
        confirmation: migrationStagingResetConfirmation(manifest, 3),
      })
    await expect(reset()).rejects.toMatchObject({
      code: 'MIGRATION_STAGING_CHECKPOINT_NOT_FOUND',
    })

    await seedCheckpoint({ status: 'ready', ordinals: [0, 1] })
    await client.query(
      `update legacy_migration_checkpoints
      set status = 'failed' where scope_id = $1`,
      [scope.id],
    )
    await expect(reset()).rejects.toMatchObject({
      code: 'MIGRATION_STAGING_CHECKPOINT_STATE_INVALID',
    })
    await expect(rowCounts()).resolves.toEqual({ checkpoints: 1, staged: 2 })
  })

  it('rolls staged deletion back when checkpoint deletion fails', async () => {
    await seedCheckpoint({ status: 'ready', ordinals: [0, 1] })
    await client.query(`create or replace function pg_temp.reject_staging_reset()
      returns trigger language plpgsql as $$
      begin
        raise exception 'private injected checkpoint deletion failure';
      end
      $$`)
    await client.query(`create trigger migration_staging_delete_failure
      before delete on legacy_migration_checkpoints
      for each row execute function pg_temp.reject_staging_reset()`)

    await expect(
      resetMigrationStaging(client, {
        manifest,
        expectedRevision: 3,
        priorManifestChecksum,
        confirmation: migrationStagingResetConfirmation(manifest, 3),
      }),
    ).rejects.toThrow()
    await expect(rowCounts()).resolves.toEqual({ checkpoints: 1, staged: 2 })
  })
})
