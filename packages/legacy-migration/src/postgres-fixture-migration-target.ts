import type { Client } from 'pg'

import { MigrationOperationalError } from './migration-error'
import type { MigrationScope } from './migration-manifest'
import type {
  MigrationCheckpoint,
  MigrationRecord,
  MunicipalityMigrationTarget,
} from './migration-model'
import { createPostgresStagedMigrationTarget } from './postgres-staged-migration-target'

export type FixtureMigrationValue = {
  readonly title: string
}

export const createPostgresFixtureMigrationTarget = (
  client: Client,
  initialFailAfterCommit: number | null,
) => {
  let commitCount = 0
  let reconciliationCount = 0
  let failAfterCommit = initialFailAfterCommit
  let failureInjected = false

  const initialize = async (): Promise<void> => {
    await client.query(`
      create temporary table migration_test_checkpoints (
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
      )
    `)
    await client.query(`
      create temporary table migration_test_staged_records (
        scope_id text not null references migration_test_checkpoints(scope_id)
          on delete cascade,
        ordinal integer not null,
        mapping_key text primary key,
        target_id uuid not null,
        entity_type varchar(80) not null,
        legacy_id text not null,
        value jsonb not null,
        created_at timestamptz not null,
        unique (scope_id, ordinal)
      )
    `)
    await client.query(`
      create temporary table migration_test_records (
        target_id uuid primary key,
        mapping_key text unique not null,
        title text not null,
        write_count integer not null
      )
    `)
  }

  const readCheckpoint = async (
    databaseClient: Client,
    scope: MigrationScope,
  ): Promise<MigrationCheckpoint | null> => {
    const result = await databaseClient.query<{
      readonly scope_id: string
      readonly manifest_checksum: string
      readonly revision: number
      readonly status: 'running' | 'ready' | 'completed'
      readonly cursor: string | null
      readonly extracted_record_count: number
      readonly loaded_record_count: number
      readonly source_checksum: string
      readonly target_checksum: string
    }>({
      text: `
        select *
        from migration_test_checkpoints
        where scope_id = $1
      `,
      values: [scope.id],
    })
    const row = result.rows[0]
    if (!row) {
      return null
    }

    return {
      scopeId: row.scope_id,
      manifestChecksum: row.manifest_checksum.trim(),
      revision: row.revision,
      status: row.status,
      cursor: row.cursor,
      extractedRecordCount: row.extracted_record_count,
      loadedRecordCount: row.loaded_record_count,
      sourceChecksum: row.source_checksum.trim(),
      targetChecksum: row.target_checksum.trim(),
    }
  }

  const commitBatch = async ({
    databaseClient,
    expectedRevision,
    nextCheckpoint,
    records,
  }: {
    readonly databaseClient: Client
    readonly scope: MigrationScope
    readonly expectedRevision: number
    readonly nextCheckpoint: MigrationCheckpoint
    readonly records: readonly MigrationRecord<FixtureMigrationValue>[]
  }) => {
    await databaseClient.query('begin')
    let committed = false

    try {
      const current = await databaseClient.query<{
        readonly revision: number
      }>({
        text: `
          select revision
          from migration_test_checkpoints
          where scope_id = $1
          for update
        `,
        values: [nextCheckpoint.scopeId],
      })
      if ((current.rows[0]?.revision ?? 0) !== expectedRevision) {
        throw new MigrationOperationalError(
          'CHECKPOINT_CONFLICT',
          'Migration checkpoint changed concurrently',
        )
      }

      let inserted = 0
      let updated = 0
      for (const record of records) {
        const existing = await databaseClient.query({
          text: `
            select 1
            from migration_test_records
            where target_id = $1
          `,
          values: [record.targetId],
        })
        if (existing.rowCount === 0) {
          inserted += 1
        } else {
          updated += 1
        }
        await databaseClient.query({
          text: `
            insert into migration_test_records (
              target_id,
              mapping_key,
              title,
              write_count
            )
            values ($1, $2, $3, 1)
            on conflict (target_id)
            do update set
              mapping_key = excluded.mapping_key,
              title = excluded.title,
              write_count = migration_test_records.write_count + 1
          `,
          values: [record.targetId, record.mappingKey, record.value.title],
        })
      }

      await databaseClient.query({
        text: `
          insert into migration_test_checkpoints (
            scope_id,
            manifest_checksum,
            revision,
            status,
            cursor,
            extracted_record_count,
            loaded_record_count,
            source_checksum,
            target_checksum
          )
          values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          on conflict (scope_id)
          do update set
            manifest_checksum = excluded.manifest_checksum,
            revision = excluded.revision,
            status = excluded.status,
            cursor = excluded.cursor,
            extracted_record_count = excluded.extracted_record_count,
            loaded_record_count = excluded.loaded_record_count,
            source_checksum = excluded.source_checksum,
            target_checksum = excluded.target_checksum
        `,
        values: [
          nextCheckpoint.scopeId,
          nextCheckpoint.manifestChecksum,
          nextCheckpoint.revision,
          nextCheckpoint.status,
          nextCheckpoint.cursor,
          nextCheckpoint.extractedRecordCount,
          nextCheckpoint.loadedRecordCount,
          nextCheckpoint.sourceChecksum,
          nextCheckpoint.targetChecksum,
        ],
      })
      await databaseClient.query('commit')
      committed = true

      return {
        inserted,
        updated,
        unchanged: records.length - inserted - updated,
      }
    } catch (error) {
      if (!committed) {
        await databaseClient.query('rollback')
      }
      throw error
    }
  }

  const target: MunicipalityMigrationTarget<FixtureMigrationValue> =
    createPostgresStagedMigrationTarget(
      client,
      (promotionClient) => ({
        checkpoints: {
          read: (scope) => readCheckpoint(promotionClient, scope),
        },
        loader: {
          commitBatch: (input) =>
            commitBatch({ databaseClient: promotionClient, ...input }),
        },
      }),
      {
        checkpointTable: 'migration_test_checkpoints',
        stagingTable: 'migration_test_staged_records',
        afterStageCommit: () => {
          commitCount += 1
          if (
            failAfterCommit !== null &&
            commitCount === failAfterCommit &&
            !failureInjected
          ) {
            failureInjected = true
            throw new MigrationOperationalError(
              'INJECTED_AFTER_COMMIT',
              'Test connection was lost after an atomic staging commit',
            )
          }
        },
      },
    )

  const reconciler = {
    reconcile: async ({
      evidence,
    }: {
      readonly scope: MigrationScope
      readonly mode: 'apply' | 'dry-run'
      readonly evidence: {
        readonly loadedRecordCount: number
      }
    }) => {
      reconciliationCount += 1
      const result = await client.query<{
        readonly count: number
        readonly maximum_writes: number
      }>(`
        select
          count(*)::integer as count,
          coalesce(max(write_count), 0)::integer as maximum_writes
        from migration_test_records
      `)
      const row = result.rows[0] ?? {
        count: 0,
        maximum_writes: 0,
      }
      const comparisons = [
        {
          name: 'record-count',
          expected: evidence.loadedRecordCount,
          actual: row.count,
          matches: evidence.loadedRecordCount === row.count,
        },
        {
          name: 'maximum-write-count',
          expected: 1,
          actual: row.maximum_writes,
          matches: row.maximum_writes === 1,
        },
      ]
      return {
        verdict: comparisons.every(({ matches }) => matches)
          ? ('matched' as const)
          : ('mismatched' as const),
        comparisons,
      }
    },
  }

  const readWriteCounts = async (): Promise<readonly number[]> => {
    const result = await client.query<{ readonly write_count: number }>(`
      select write_count
      from migration_test_records
      order by mapping_key
    `)
    return result.rows.map(({ write_count }) => write_count)
  }

  const reset = async (): Promise<void> => {
    await client.query('truncate table migration_test_records')
    await client.query('truncate table migration_test_checkpoints cascade')
    commitCount = 0
    reconciliationCount = 0
    failAfterCommit = initialFailAfterCommit
    failureInjected = false
  }

  const readStagedRecordCount = async (): Promise<number> =>
    (
      await client.query<{ readonly count: number }>(
        'select count(*)::integer as count from migration_test_staged_records',
      )
    ).rows[0]?.count ?? 0

  const seedLiveRecord = async (input: {
    readonly targetId: string
    readonly mappingKey: string
    readonly title: string
  }): Promise<void> => {
    await client.query({
      text: `insert into migration_test_records
               (target_id, mapping_key, title, write_count)
             values ($1, $2, $3, 1)`,
      values: [input.targetId, input.mappingKey, input.title],
    })
  }

  const deleteLiveRecord = async (targetId: string): Promise<void> => {
    await client.query({
      text: 'delete from migration_test_records where target_id = $1',
      values: [targetId],
    })
  }

  const readLiveTitles = async (): Promise<readonly string[]> =>
    (
      await client.query<{ readonly title: string }>(
        'select title from migration_test_records order by mapping_key',
      )
    ).rows.map(({ title }) => title)

  return {
    initialize,
    reset,
    target,
    reconciler,
    getCommitCount: () => commitCount,
    getReconciliationCount: () => reconciliationCount,
    readWriteCounts,
    readStagedRecordCount,
    seedLiveRecord,
    deleteLiveRecord,
    readLiveTitles,
    setFailAfterCommit: (commit: number | null) => {
      failAfterCommit = commit
      failureInjected = false
    },
  }
}
