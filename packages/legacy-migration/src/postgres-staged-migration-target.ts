import type { Client, QueryResult } from 'pg'

import { MigrationOperationalError } from './migration-error'
import type {
  JsonValue,
  MigrationCheckpoint,
  MigrationLoadReport,
  MigrationRecord,
  MunicipalityMigrationTarget,
} from './migration-model'

type LegacyBatchTarget<TargetValue extends JsonValue> = Pick<
  MunicipalityMigrationTarget<TargetValue>,
  'checkpoints' | 'loader'
>

type StagedRecordRow = {
  readonly mapping_key: string
  readonly target_id: string
  readonly entity_type: string
  readonly legacy_id: string
  readonly value: JsonValue
}

export type PostgresStagedMigrationTargetOptions = {
  readonly checkpointTable?: string | undefined
  readonly stagingTable?: string | undefined
  readonly afterStageCommit?: (() => Promise<void> | void) | undefined
}

const safeIdentifier = /^[a-z][a-z0-9_]*$/u

const checkedIdentifier = (value: string, label: string): string => {
  if (!safeIdentifier.test(value)) {
    throw new MigrationOperationalError(
      'MIGRATION_TABLE_IDENTIFIER_INVALID',
      `${label} is not a safe PostgreSQL identifier`,
    )
  }
  return value
}

const transactionCommand = (query: unknown): string | null => {
  const text =
    typeof query === 'string'
      ? query
      : query && typeof query === 'object' && 'text' in query
        ? String(query.text)
        : ''
  const normalized = text.trim().replace(/;$/u, '').toLowerCase()
  return normalized === 'begin' ||
    normalized === 'commit' ||
    normalized === 'rollback'
    ? normalized
    : null
}

const emptyQueryResult = (command: string): QueryResult<never> => ({
  command: command.toUpperCase(),
  rowCount: 0,
  oid: 0,
  rows: [],
  fields: [],
})

const createPromotionClient = (client: Client) => {
  let promotionActive = false
  const proxy = new Proxy(client, {
    get(target, property) {
      if (property === 'query') {
        return (query: unknown, ...rest: readonly unknown[]) => {
          const command = transactionCommand(query)
          if (promotionActive && command) {
            return Promise.resolve(emptyQueryResult(command))
          }
          return Reflect.apply(target.query, target, [query, ...rest])
        }
      }
      const value = Reflect.get(target, property, target) as unknown
      return typeof value === 'function' ? value.bind(target) : value
    },
  }) as Client

  return {
    client: proxy,
    start: () => {
      if (promotionActive) {
        throw new MigrationOperationalError(
          'PROMOTION_ALREADY_ACTIVE',
          'A migration promotion is already active on this database client',
        )
      }
      promotionActive = true
    },
    stop: () => {
      promotionActive = false
    },
  }
}

const saveCheckpoint = async (
  client: Client,
  checkpointTable: string,
  checkpoint: MigrationCheckpoint,
): Promise<void> => {
  await client.query({
    text: `insert into ${checkpointTable} (
             scope_id, manifest_checksum, revision, status, cursor,
             extracted_record_count, loaded_record_count,
             source_checksum, target_checksum, created_at, updated_at
           )
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,now(),now())
           on conflict (scope_id) do update set
             manifest_checksum = excluded.manifest_checksum,
             revision = excluded.revision,
             status = excluded.status,
             cursor = excluded.cursor,
             extracted_record_count = excluded.extracted_record_count,
             loaded_record_count = excluded.loaded_record_count,
             source_checksum = excluded.source_checksum,
             target_checksum = excluded.target_checksum,
             updated_at = now()`,
    values: [
      checkpoint.scopeId,
      checkpoint.manifestChecksum,
      checkpoint.revision,
      checkpoint.status,
      checkpoint.cursor,
      checkpoint.extractedRecordCount,
      checkpoint.loadedRecordCount,
      checkpoint.sourceChecksum,
      checkpoint.targetChecksum,
    ],
  })
}

/**
 * Adds durable page staging and transaction-wide final promotion around an
 * existing PostgreSQL batch target. The legacy target is constructed with a
 * controlled client whose transaction commands are absorbed only while the
 * outer promotion transaction is active; all of its record, mapping,
 * checkpoint, and audit writes therefore belong to that outer transaction.
 */
export const createPostgresStagedMigrationTarget = <
  TargetValue extends JsonValue,
>(
  client: Client,
  createLegacyTarget: (
    promotionClient: Client,
  ) => LegacyBatchTarget<TargetValue>,
  options: PostgresStagedMigrationTargetOptions = {},
): MunicipalityMigrationTarget<TargetValue> => {
  const checkpointTable = checkedIdentifier(
    options.checkpointTable ?? 'legacy_migration_checkpoints',
    'Migration checkpoint table',
  )
  const stagingTable = checkedIdentifier(
    options.stagingTable ?? 'legacy_migration_staged_records',
    'Migration staging table',
  )
  const promotionClient = createPromotionClient(client)
  const legacyTarget = createLegacyTarget(promotionClient.client)

  const stageBatch: MunicipalityMigrationTarget<TargetValue>['loader']['commitBatch'] =
    async ({ scope, expectedRevision, nextCheckpoint, records }) => {
      await client.query('begin')
      let committed = false
      try {
        await client.query({
          text: 'select pg_advisory_xact_lock(hashtext($1))',
          values: [scope.id],
        })
        const current = await client.query<{ readonly revision: number }>({
          text: `select revision from ${checkpointTable}
                 where scope_id = $1 for update`,
          values: [scope.id],
        })
        if ((current.rows[0]?.revision ?? 0) !== expectedRevision) {
          throw new MigrationOperationalError(
            'CHECKPOINT_CONFLICT',
            'Migration checkpoint changed concurrently while staging',
          )
        }
        if (
          nextCheckpoint.status !== 'running' &&
          nextCheckpoint.status !== 'ready'
        ) {
          throw new MigrationOperationalError(
            'INVALID_STAGING_CHECKPOINT',
            'Staging can only persist running or ready checkpoints',
          )
        }

        await saveCheckpoint(client, checkpointTable, nextCheckpoint)
        const firstOrdinal = nextCheckpoint.loadedRecordCount - records.length
        for (const [index, record] of records.entries()) {
          await client.query({
            text: `insert into ${stagingTable} (
                     scope_id, ordinal, mapping_key, target_id, entity_type,
                     legacy_id, value, created_at
                   ) values ($1,$2,$3,$4,$5,$6,$7::jsonb,now())`,
            values: [
              scope.id,
              firstOrdinal + index,
              record.mappingKey,
              record.targetId,
              record.identity.entityType,
              record.identity.legacyId,
              JSON.stringify(record.value),
            ],
          })
        }
        await client.query('commit')
        committed = true
        await options.afterStageCommit?.()
        return { inserted: records.length, updated: 0, unchanged: 0 }
      } catch (error) {
        if (!committed) await client.query('rollback')
        throw error
      }
    }

  return {
    checkpoints: legacyTarget.checkpoints,
    loader: legacyTarget.loader,
    promoter: {
      promote: async ({
        scope,
        expectedRevision,
        readyCheckpoint,
        reconcile,
      }) => {
        if (
          readyCheckpoint.status !== 'ready' ||
          readyCheckpoint.revision !== expectedRevision
        ) {
          throw new MigrationOperationalError(
            'INVALID_PROMOTION_CHECKPOINT',
            'Only the expected ready checkpoint can be promoted',
          )
        }

        await client.query('begin')
        let finished = false
        try {
          const staged = await client.query<StagedRecordRow>({
            text: `select mapping_key, target_id::text, entity_type, legacy_id,
                          value
                   from ${stagingTable}
                   where scope_id = $1
                   order by ordinal`,
            values: [scope.id],
          })
          if (staged.rows.length !== readyCheckpoint.loadedRecordCount) {
            throw new MigrationOperationalError(
              'STAGED_RECORD_COUNT_MISMATCH',
              'Staged record count does not match the ready checkpoint',
            )
          }
          const records = staged.rows.map(
            (row): MigrationRecord<TargetValue> => ({
              mappingKey: row.mapping_key,
              targetId: row.target_id,
              identity: {
                entityType: row.entity_type,
                legacyId: row.legacy_id,
              },
              value: row.value as TargetValue,
            }),
          )
          const completedCheckpoint: MigrationCheckpoint = {
            ...readyCheckpoint,
            revision: expectedRevision + 1,
            status: 'completed',
          }

          promotionClient.start()
          let load: MigrationLoadReport
          try {
            load = await legacyTarget.loader.commitBatch({
              scope,
              expectedRevision,
              nextCheckpoint: completedCheckpoint,
              records,
            })
          } finally {
            promotionClient.stop()
          }

          const reconciliation = await reconcile()
          if (reconciliation.verdict !== 'matched') {
            await client.query('rollback')
            finished = true
            return {
              load: { inserted: 0, updated: 0, unchanged: 0 },
              reconciliation,
              checkpoint: null,
            }
          }

          await client.query({
            text: `delete from ${stagingTable} where scope_id = $1`,
            values: [scope.id],
          })
          await client.query('commit')
          finished = true
          return {
            load,
            reconciliation,
            checkpoint: completedCheckpoint,
          }
        } catch (error) {
          if (!finished) await client.query('rollback')
          throw error
        }
      },
    },
    staging: {
      stageBatch,
      reset: async ({ scope, expectedRevision }) => {
        await client.query('begin')
        try {
          await client.query({
            text: 'select pg_advisory_xact_lock(hashtext($1))',
            values: [scope.id],
          })
          const current = await client.query<{
            readonly revision: number
            readonly status: string
            readonly manifest_checksum: string
          }>({
            text: `select revision, status, manifest_checksum
                   from ${checkpointTable}
                   where scope_id = $1 for update`,
            values: [scope.id],
          })
          const checkpoint = current.rows[0]
          if (
            !checkpoint ||
            checkpoint.revision !== expectedRevision ||
            (checkpoint.status !== 'running' &&
              checkpoint.status !== 'ready') ||
            checkpoint.manifest_checksum.trim() !== scope.manifestChecksum
          ) {
            throw new MigrationOperationalError(
              'CHECKPOINT_RESET_CONFLICT',
              'Only the expected incomplete checkpoint can be reset',
            )
          }
          await client.query({
            text: `delete from ${stagingTable} where scope_id = $1`,
            values: [scope.id],
          })
          await client.query({
            text: `delete from ${checkpointTable} where scope_id = $1`,
            values: [scope.id],
          })
          await client.query('commit')
        } catch (error) {
          await client.query('rollback')
          throw error
        }
      },
    },
  }
}
