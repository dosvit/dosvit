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
  BroadcastsMigrationValue,
  BroadcastsReferenceRequirement,
} from './broadcasts-model'
import { writeBroadcastsTargetRecord } from './broadcasts-target-values'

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

export const assertBroadcastsTenantIdentity = async (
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
    'Target database does not belong to the Broadcasts municipality',
  )
}

export const assertPostgresBroadcastsReferences = async (
  client: Client,
  input: {
    readonly municipalityId: string
    readonly references: readonly BroadcastsReferenceRequirement[]
  },
): Promise<void> => {
  await assertBroadcastsTenantIdentity(client, input.municipalityId)
  for (const reference of input.references) {
    const convocationRows = reference.convocationId
      ? (
          await client.query<{ readonly id: string }>({
            text: 'select id::text from document_convocations where id = $1',
            values: [reference.convocationId],
          })
        ).rows
      : []
    if (reference.convocationId && convocationRows.length !== 1) {
      throw new MigrationOperationalError(
        'BROADCASTS_TARGET_REFERENCE_MISMATCH',
        'Reviewed Broadcasts convocation reference is missing or ambiguous',
      )
    }
    const sessionRows = reference.sessionId
      ? (
          await client.query<{
            readonly id: string
            readonly convocation_id: string | null
          }>({
            text: `select id::text, convocation_id::text
                   from document_sessions where id = $1`,
            values: [reference.sessionId],
          })
        ).rows
      : []
    if (reference.sessionId && sessionRows.length !== 1) {
      throw new MigrationOperationalError(
        'BROADCASTS_TARGET_REFERENCE_MISMATCH',
        'Reviewed Broadcasts session reference is missing or ambiguous',
      )
    }
    const sessionConvocationId = sessionRows[0]?.convocation_id ?? null
    if (
      sessionRows.length === 1 &&
      sessionConvocationId !== null &&
      sessionConvocationId !== reference.convocationId
    ) {
      throw new MigrationOperationalError(
        'BROADCASTS_TARGET_REFERENCE_MISMATCH',
        'Reviewed Broadcasts session and convocation do not form one Documents pair',
      )
    }
  }
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertBroadcastsTenantIdentity(client, scope.municipalityId)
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

const hasSourceIdentity = (
  record: MigrationRecord<BroadcastsMigrationValue>,
): boolean =>
  record.value.kind !== 'broadcast-about' || record.value.legacyAboutId !== null

const assertOrInsertMapping = async (
  client: Client,
  scope: MigrationScope,
  record: MigrationRecord<BroadcastsMigrationValue>,
): Promise<void> => {
  if (!hasSourceIdentity(record)) return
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
      'BROADCASTS_MAPPING_CONFLICT',
      'Existing Broadcasts identity mapping disagrees with the immutable plan',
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

const auditDetails = (
  checkpoint: MigrationCheckpoint,
  options: PostgresBroadcastsTargetOptions,
) => ({
  scopeId: checkpoint.scopeId,
  manifestChecksum: checkpoint.manifestChecksum,
  extractedRecordCount: checkpoint.extractedRecordCount,
  loadedRecordCount: checkpoint.loadedRecordCount,
  sourceChecksum: checkpoint.sourceChecksum,
  targetChecksum: checkpoint.targetChecksum,
  featureEnabled: options.featureEnabled,
  sourceVersion: options.sourceVersion,
  coreAssignmentId: options.coreAssignmentId,
  sourceInventoryChecksum: options.sourceInventoryChecksum,
  objectCount: options.objectCount,
})

const appendCompletionAudit = async (
  client: Client,
  options: PostgresBroadcastsTargetOptions,
  scope: MigrationScope,
  checkpoint: MigrationCheckpoint,
): Promise<void> => {
  const details = auditDetails(checkpoint, options)
  await client.query({
    text: `insert into audit_events
             (id, municipality_id, actor_type, actor_id, actor_subject,
              actor_organization_id, actor_display_name, system_actor,
              request_id, feature_key, action, target_type, target_id,
              details, occurred_at, recorded_at)
           values ($1, $2, 'system', null, null, null, null,
                   'legacy-migration', $3, 'broadcasts',
                   'broadcasts.legacy-import.completed', 'migration-scope',
                   $4, $5::jsonb, $6::timestamptz, now())
           on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-broadcasts:${checkpoint.manifestChecksum.slice(0, 24)}`,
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
      readonly target_type: string | null
      readonly target_id: string | null
      readonly details: unknown
    }>({
      text: `select municipality_id::text, feature_key, action, target_type,
                    target_id, details from audit_events where id = $1`,
      values: [options.auditEventId],
    })
  ).rows[0]
  if (
    actual?.municipality_id !== scope.municipalityId ||
    actual.feature_key !== 'broadcasts' ||
    actual.action !== 'broadcasts.legacy-import.completed' ||
    actual.target_type !== 'migration-scope' ||
    actual.target_id !== scope.id ||
    checksumJson(actual.details as JsonValue) !==
      checksumJson(details as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'BROADCASTS_AUDIT_CONFLICT',
      'Existing Broadcasts completion audit disagrees with this run',
    )
  }
}

export type BroadcastsStoredObjectVerifier = (input: {
  readonly targetId: string
  readonly value: Extract<
    BroadcastsMigrationValue,
    { readonly kind: 'stored-object' }
  >
}) => Promise<boolean>

export type PostgresBroadcastsTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly sourceVersion: '0.0.4-beta.12' | '0.0.4-beta.13'
  readonly coreAssignmentId: number
  readonly sourceInventoryChecksum: string
  readonly objectCount: number
  readonly verifyStoredObject: BroadcastsStoredObjectVerifier
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

const assertStoredObjectVerified = async (
  options: PostgresBroadcastsTargetOptions,
  record: MigrationRecord<BroadcastsMigrationValue>,
): Promise<void> => {
  if (record.value.kind !== 'stored-object') return
  let verified: boolean
  try {
    verified = await options.verifyStoredObject({
      targetId: record.targetId,
      value: record.value,
    })
  } catch {
    throw new MigrationOperationalError(
      'BROADCASTS_TARGET_OBJECT_VERIFICATION_FAILED',
      'Broadcasts target object verification failed before metadata commit',
    )
  }
  if (!verified) {
    throw new MigrationOperationalError(
      'BROADCASTS_TARGET_OBJECT_NOT_VERIFIED',
      'Broadcasts object metadata cannot commit before copied bytes are verified',
    )
  }
}

export const createPostgresBroadcastsTarget = (
  client: Client,
  options: PostgresBroadcastsTargetOptions,
): MunicipalityMigrationTarget<BroadcastsMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertBroadcastsTenantIdentity(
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
                'Broadcasts checkpoint changed concurrently',
              )
            }
            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              await assertStoredObjectVerified(options, record)
              const outcome = await writeBroadcastsTargetRecord(client, record)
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
