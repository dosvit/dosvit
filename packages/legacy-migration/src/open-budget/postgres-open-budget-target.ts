import type { Client } from 'pg'
import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { MigrationScope } from '../migration-manifest'
import type {
  JsonValue,
  MigrationCheckpoint,
  MigrationRecord,
  MunicipalityMigrationTarget,
} from '../migration-model'
import { createPostgresStagedMigrationTarget } from '../postgres-staged-migration-target'
import type {
  OpenBudgetMigrationValue,
  OpenBudgetPlan,
} from './open-budget-model'
import { writeOpenBudgetTargetRecord } from './open-budget-target-values'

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

type MappingRow = {
  readonly scope_id: string
  readonly target_id: string
  readonly entity_type: string
  readonly legacy_id: string
}

export const assertOpenBudgetTenantIdentity = async (
  client: Client,
  municipalityId: string,
): Promise<void> => {
  const result = await client.query<{ readonly municipality_id: string }>(
    'select municipality_id::text from dosvit_tenant_identity',
  )
  if (
    result.rows.length !== 1 ||
    result.rows[0]?.municipality_id !== municipalityId
  ) {
    throw new MigrationOperationalError(
      'TENANT_DATABASE_IDENTITY_MISMATCH',
      'Target database does not belong to the Open Budget municipality',
    )
  }
}

export const assertOpenBudgetTargetReferences = async (
  client: Client,
  plan: OpenBudgetPlan,
): Promise<void> => {
  const setting = plan.records.find(
    ({ value }) => value.kind === 'settings',
  )?.value
  if (setting?.kind !== 'settings') {
    return
  }
  if (setting.relatedDocumentsTagId) {
    const rows = await client.query({
      text: 'select id from document_tags where id = $1',
      values: [setting.relatedDocumentsTagId],
    })
    if (rows.rows.length !== 1) {
      throw new MigrationOperationalError(
        'OPEN_BUDGET_TARGET_DOCUMENT_TAG_MISSING',
        'Reviewed Open Budget Documents tag mapping is absent from the municipality database',
      )
    }
  }
  if (setting.responsibleUnitId) {
    const rows = await client.query<{ readonly kind: string }>({
      text: 'select kind from community_structure_units where id = $1',
      values: [setting.responsibleUnitId],
    })
    if (rows.rows[0]?.kind !== 'department' || rows.rows.length !== 1) {
      throw new MigrationOperationalError(
        'OPEN_BUDGET_TARGET_RESPONSIBLE_UNIT_MISSING',
        'Reviewed Open Budget responsible-unit mapping is absent or not a department',
      )
    }
  }
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertOpenBudgetTenantIdentity(client, scope.municipalityId)
  const row = (
    await client.query<CheckpointRow>({
      text: `select scope_id, manifest_checksum, revision, status, cursor,
                    extracted_record_count, loaded_record_count,
                    source_checksum, target_checksum
             from legacy_migration_checkpoints where scope_id = $1`,
      values: [scope.id],
    })
  ).rows[0]
  return row
    ? {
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
    : null
}

const assertOrInsertMapping = async (
  client: Client,
  scope: MigrationScope,
  record: MigrationRecord<OpenBudgetMigrationValue>,
): Promise<void> => {
  const mapping = (
    await client.query<MappingRow>({
      text: `select scope_id, target_id::text, entity_type, legacy_id
             from legacy_identity_mappings where mapping_key = $1`,
      values: [record.mappingKey],
    })
  ).rows[0]
  if (
    mapping &&
    (mapping.scope_id !== scope.id ||
      mapping.target_id !== record.targetId ||
      mapping.entity_type !== record.identity.entityType ||
      mapping.legacy_id !== record.identity.legacyId)
  ) {
    throw new MigrationOperationalError(
      'OPEN_BUDGET_MAPPING_CONFLICT',
      'Existing Open Budget identity mapping disagrees with the immutable plan',
    )
  }
  if (mapping) {
    return
  }
  await client.query({
    text: `insert into legacy_identity_mappings
             (mapping_key, scope_id, target_id, entity_type, legacy_id,
              created_at, updated_at)
           values ($1, $2, $3, $4, $5, now(), now())`,
    values: [
      record.mappingKey,
      scope.id,
      record.targetId,
      record.identity.entityType,
      record.identity.legacyId,
    ],
  })
}

export type PostgresOpenBudgetTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

const appendCompletionAudit = async (
  client: Client,
  options: PostgresOpenBudgetTargetOptions,
  scope: MigrationScope,
  checkpoint: MigrationCheckpoint,
): Promise<void> => {
  const details = {
    scopeId: scope.id,
    manifestChecksum: checkpoint.manifestChecksum,
    extractedRecordCount: checkpoint.extractedRecordCount,
    loadedRecordCount: checkpoint.loadedRecordCount,
    sourceChecksum: checkpoint.sourceChecksum,
    targetChecksum: checkpoint.targetChecksum,
    featureEnabled: options.featureEnabled,
  }
  await client.query({
    text: `insert into audit_events
             (id, municipality_id, actor_type, actor_id, actor_subject,
              actor_organization_id, actor_display_name, system_actor,
              request_id, feature_key, action, target_type, target_id,
              details, occurred_at, recorded_at)
           values ($1, $2, 'system', null, null, null, null,
                   'legacy-migration', $3, 'open-budget',
                   'open-budget.legacy-import.completed',
                   'migration-scope', $4, $5::jsonb, $6::timestamptz, now())
           on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-open-budget:${checkpoint.manifestChecksum.slice(0, 24)}`,
      scope.id,
      JSON.stringify(details),
      options.auditOccurredAt,
    ],
  })
  const actual = (
    await client.query<{
      readonly municipality_id: string
      readonly feature_key: string
      readonly action: string
      readonly target_id: string | null
      readonly details: unknown
    }>({
      text: `select municipality_id::text, feature_key, action, target_id,
                    details from audit_events where id = $1`,
      values: [options.auditEventId],
    })
  ).rows[0]
  if (
    actual?.municipality_id !== scope.municipalityId ||
    actual.feature_key !== 'open-budget' ||
    actual.action !== 'open-budget.legacy-import.completed' ||
    actual.target_id !== scope.id ||
    checksumJson(actual.details as JsonValue) !==
      checksumJson(details as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'OPEN_BUDGET_AUDIT_CONFLICT',
      'Existing Open Budget completion audit disagrees with this run',
    )
  }
}

export const createPostgresOpenBudgetTarget = (
  client: Client,
  options: PostgresOpenBudgetTargetOptions,
): MunicipalityMigrationTarget<OpenBudgetMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertOpenBudgetTenantIdentity(
              client,
              input.scope.municipalityId,
            )
            await client.query({
              text: 'select pg_advisory_xact_lock(hashtext($1))',
              values: [input.scope.id],
            })
            const current = await client.query<{ readonly revision: number }>({
              text: `select revision from legacy_migration_checkpoints
                 where scope_id = $1 for update`,
              values: [input.scope.id],
            })
            if ((current.rows[0]?.revision ?? 0) !== input.expectedRevision) {
              throw new MigrationOperationalError(
                'CHECKPOINT_CONFLICT',
                'Open Budget checkpoint changed concurrently',
              )
            }

            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              const outcome = await writeOpenBudgetTargetRecord(client, record)
              counts[outcome] += 1
              await assertOrInsertMapping(client, input.scope, record)
            }
            await client.query({
              text: `insert into legacy_migration_checkpoints
                   (scope_id, manifest_checksum, revision, status, cursor,
                    extracted_record_count, loaded_record_count,
                    source_checksum, target_checksum, created_at, updated_at)
                 values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), now())
                 on conflict (scope_id) do update set
                   manifest_checksum = excluded.manifest_checksum,
                   revision = excluded.revision, status = excluded.status,
                   cursor = excluded.cursor,
                   extracted_record_count = excluded.extracted_record_count,
                   loaded_record_count = excluded.loaded_record_count,
                   source_checksum = excluded.source_checksum,
                   target_checksum = excluded.target_checksum,
                   updated_at = now()`,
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
            if (input.nextCheckpoint.status === 'completed') {
              await appendCompletionAudit(
                client,
                options,
                input.scope,
                input.nextCheckpoint,
              )
            }
            await client.query('commit')
            committed = true
            await options.afterCommit?.()
            return counts
          } catch (error) {
            if (!committed) {
              await client.query('rollback')
            }
            throw error
          }
        },
      },
    }),
    { afterStageCommit: options.afterCommit },
  )
