/**
 * Atomic platform-database target for the Core shell migration.
 *
 * A batch holds a transaction-scoped advisory lock, upserts target rows,
 * records deterministic legacy mappings, and advances its compare-and-set
 * checkpoint before committing. A crash cannot expose a target/checkpoint split.
 */

import type { Client } from 'pg'
import { MigrationOperationalError } from '../migration-error'
import type { MigrationScope } from '../migration-manifest'
import type {
  MigrationCheckpoint,
  MigrationRecord,
  MunicipalityMigrationTarget,
} from '../migration-model'
import { createPostgresStagedMigrationTarget } from '../postgres-staged-migration-target'
import type { CoreShellMigrationValue } from './core-shell-model'
import { upsertCoreShellRecord } from './upsert-core-shell-record'

type CheckpointRow = {
  readonly scope_id: string
  readonly manifest_checksum: string
  readonly revision: number
  readonly status: 'running' | 'ready' | 'completed'
  readonly cursor: string | null
  readonly extracted_record_count: number
  readonly loaded_record_count: number
  readonly source_checksum: string
  readonly target_checksum: string
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  const result = await client.query<CheckpointRow>({
    text: `
      select
        scope_id,
        manifest_checksum,
        revision,
        status,
        cursor,
        extracted_record_count,
        loaded_record_count,
        source_checksum,
        target_checksum
      from legacy_migration_checkpoints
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
    manifestChecksum: row.manifest_checksum,
    revision: row.revision,
    status: row.status,
    cursor: row.cursor,
    extractedRecordCount: row.extracted_record_count,
    loadedRecordCount: row.loaded_record_count,
    sourceChecksum: row.source_checksum,
    targetChecksum: row.target_checksum,
  }
}

const commitBatch = async (
  client: Client,
  input: {
    readonly scope: MigrationScope
    readonly expectedRevision: number
    readonly nextCheckpoint: MigrationCheckpoint
    readonly records: readonly MigrationRecord<CoreShellMigrationValue>[]
  },
) => {
  await client.query('begin')
  try {
    await client.query({
      text: 'select pg_advisory_xact_lock(hashtext($1))',
      values: [input.scope.id],
    })
    const current = await client.query<{ readonly revision: number }>({
      text: `
        select revision
        from legacy_migration_checkpoints
        where scope_id = $1
        for update
      `,
      values: [input.scope.id],
    })
    if ((current.rows[0]?.revision ?? 0) !== input.expectedRevision) {
      throw new MigrationOperationalError(
        'CHECKPOINT_CONFLICT',
        'Core shell migration checkpoint changed concurrently',
      )
    }

    const mappingKeys = input.records.map((record) => record.mappingKey)
    const existingMappings =
      mappingKeys.length === 0
        ? new Set<string>()
        : new Set(
            (
              await client.query<{ readonly mapping_key: string }>({
                text: `
                  select mapping_key
                  from legacy_identity_mappings
                  where mapping_key = any($1::text[])
                `,
                values: [mappingKeys],
              })
            ).rows.map((row) => row.mapping_key),
          )

    for (const record of input.records) {
      await upsertCoreShellRecord(client, record)
      await client.query({
        text: `
          insert into legacy_identity_mappings (
            mapping_key,
            scope_id,
            target_id,
            entity_type,
            legacy_id,
            created_at,
            updated_at
          )
          values ($1, $2, $3, $4, $5, now(), now())
          on conflict (mapping_key) do update set
            scope_id = excluded.scope_id,
            target_id = excluded.target_id,
            entity_type = excluded.entity_type,
            legacy_id = excluded.legacy_id,
            updated_at = now()
        `,
        values: [
          record.mappingKey,
          input.scope.id,
          record.targetId,
          record.identity.entityType,
          record.identity.legacyId,
        ],
      })
    }

    await client.query({
      text: `
        insert into legacy_migration_checkpoints (
          scope_id,
          manifest_checksum,
          revision,
          status,
          cursor,
          extracted_record_count,
          loaded_record_count,
          source_checksum,
          target_checksum,
          created_at,
          updated_at
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), now())
        on conflict (scope_id) do update set
          manifest_checksum = excluded.manifest_checksum,
          revision = excluded.revision,
          status = excluded.status,
          cursor = excluded.cursor,
          extracted_record_count = excluded.extracted_record_count,
          loaded_record_count = excluded.loaded_record_count,
          source_checksum = excluded.source_checksum,
          target_checksum = excluded.target_checksum,
          updated_at = now()
      `,
      values: [
        input.nextCheckpoint.scopeId,
        input.nextCheckpoint.manifestChecksum,
        input.nextCheckpoint.revision,
        input.nextCheckpoint.status,
        input.nextCheckpoint.cursor,
        input.nextCheckpoint.extractedRecordCount,
        input.nextCheckpoint.loadedRecordCount,
        input.nextCheckpoint.sourceChecksum,
        input.nextCheckpoint.targetChecksum,
      ],
    })
    await client.query('commit')

    const updated = input.records.filter((record) =>
      existingMappings.has(record.mappingKey),
    ).length
    return {
      inserted: input.records.length - updated,
      updated,
      unchanged: 0,
    }
  } catch (error) {
    await client.query('rollback')
    throw error
  }
}

export const createPostgresCoreShellTarget = (
  client: Client,
): MunicipalityMigrationTarget<CoreShellMigrationValue> =>
  createPostgresStagedMigrationTarget(client, (client) => ({
    checkpoints: {
      read: (scope) => readCheckpoint(client, scope),
    },
    loader: {
      commitBatch: (input) => commitBatch(client, input),
    },
  }))
