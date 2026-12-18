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
  GenderEqualityMigrationValue,
  GenderEqualityReferenceRequirement,
} from './gender-equality-model'
import { writeGenderEqualityTargetRecord } from './gender-equality-target-values'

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

export const assertGenderEqualityTenantIdentity = async (
  client: Client,
  municipalityId: string,
): Promise<void> => {
  const rows = (
    await client.query<{ readonly municipality_id: string }>(
      'select municipality_id::text from dosvit_tenant_identity',
    )
  ).rows
  if (rows.length === 1 && rows[0]?.municipality_id === municipalityId) return
  throw new MigrationOperationalError(
    'TENANT_DATABASE_IDENTITY_MISMATCH',
    'Target database does not belong to the Gender Equality municipality',
  )
}

export const assertGenderEqualityReferences = async (
  client: Client,
  references: readonly GenderEqualityReferenceRequirement[],
): Promise<void> => {
  for (const reference of references) {
    const table = reference.kind === 'news-tag' ? 'news_tags' : 'document_tags'
    const count = Number(
      (
        await client.query<{ readonly count: string }>({
          text: `select count(*)::text as count from ${table} where id = $1`,
          values: [reference.targetId],
        })
      ).rows[0]?.count ?? '-1',
    )
    if (count === 1) continue
    throw new MigrationOperationalError(
      'GENDER_EQUALITY_TARGET_REFERENCE_MISMATCH',
      'Gender Equality target tag reference is missing or ambiguous',
    )
  }
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertGenderEqualityTenantIdentity(client, scope.municipalityId)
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

const sourceLegacyId = (
  record: MigrationRecord<GenderEqualityMigrationValue>,
): string | null =>
  record.value.kind === 'gender-equality-section'
    ? record.value.legacyArticleId
    : record.value.legacySettingsId

const assertOrInsertMapping = async (
  client: Client,
  scope: MigrationScope,
  record: MigrationRecord<GenderEqualityMigrationValue>,
): Promise<void> => {
  if (sourceLegacyId(record) === null) return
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
      'GENDER_EQUALITY_MAPPING_CONFLICT',
      'Existing Gender Equality identity mapping disagrees with the plan',
    )
  }
  if (mapping) return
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

const appendCompletionAudit = async (
  client: Client,
  options: PostgresGenderEqualityTargetOptions,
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
    sourceVersion: options.sourceVersion,
    coreAssignmentId: options.coreAssignmentId,
    sourceArticleCount: options.sourceArticleCount,
    sourceSettingsCount: options.sourceSettingsCount,
    sourceInventoryChecksum: options.sourceInventoryChecksum,
  }
  await client.query({
    text: `insert into audit_events
             (id, municipality_id, actor_type, actor_id, actor_subject,
              actor_organization_id, actor_display_name, system_actor,
              request_id, feature_key, action, target_type, target_id,
              details, occurred_at, recorded_at)
           values ($1, $2, 'system', null, null, null, null,
                   'legacy-migration', $3, 'gender-equality',
                   'gender-equality.legacy-import.completed',
                   'migration-scope', $4, $5::jsonb,
                   $6::timestamptz, now())
           on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-gender-equality:${checkpoint.manifestChecksum.slice(0, 24)}`,
      scope.id,
      JSON.stringify(details),
      options.auditOccurredAt,
    ],
  })
  const actual = (
    await client.query<{
      readonly actor_type: string
      readonly actor_id: string | null
      readonly actor_subject: string | null
      readonly actor_organization_id: string | null
      readonly actor_display_name: string | null
      readonly system_actor: string | null
      readonly request_id: string | null
      readonly municipality_id: string
      readonly feature_key: string
      readonly action: string
      readonly target_type: string | null
      readonly target_id: string | null
      readonly details: unknown
      readonly occurred_at: Date | string
    }>({
      text: `select actor_type, actor_id::text, actor_subject,
                    actor_organization_id, actor_display_name, system_actor,
                    request_id, municipality_id::text, feature_key, action,
                    target_type, target_id, details, occurred_at
             from audit_events where id = $1`,
      values: [options.auditEventId],
    })
  ).rows[0]
  const occurredAt = actual?.occurred_at
    ? new Date(actual.occurred_at).toISOString()
    : null
  const matches =
    actual?.actor_type === 'system' &&
    actual.actor_id === null &&
    actual.actor_subject === null &&
    actual.actor_organization_id === null &&
    actual.actor_display_name === null &&
    actual.system_actor === 'legacy-migration' &&
    actual.request_id ===
      `legacy-gender-equality:${checkpoint.manifestChecksum.slice(0, 24)}` &&
    actual.municipality_id === scope.municipalityId &&
    actual.feature_key === 'gender-equality' &&
    actual.action === 'gender-equality.legacy-import.completed' &&
    actual.target_type === 'migration-scope' &&
    actual.target_id === scope.id &&
    occurredAt === new Date(options.auditOccurredAt).toISOString() &&
    checksumJson(actual.details as JsonValue) ===
      checksumJson(details as unknown as JsonValue)
  if (matches) return
  throw new MigrationOperationalError(
    'GENDER_EQUALITY_AUDIT_CONFLICT',
    'Existing Gender Equality completion audit disagrees with this run',
  )
}

export type PostgresGenderEqualityTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly sourceVersion: string
  readonly coreAssignmentId: number
  readonly sourceArticleCount: number
  readonly sourceSettingsCount: number
  readonly sourceInventoryChecksum: string
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

export const createPostgresGenderEqualityTarget = (
  client: Client,
  options: PostgresGenderEqualityTargetOptions,
): MunicipalityMigrationTarget<GenderEqualityMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertGenderEqualityTenantIdentity(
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
                'Gender Equality checkpoint changed concurrently',
              )
            }
            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              const outcome = await writeGenderEqualityTargetRecord(
                client,
                record,
              )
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
                   revision = excluded.revision,
                   status = excluded.status,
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
            if (!committed) await client.query('rollback')
            throw error
          }
        },
      },
    }),
    { afterStageCommit: options.afterCommit },
  )
