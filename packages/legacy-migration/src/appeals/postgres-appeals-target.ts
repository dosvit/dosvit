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
  AppealsMigrationValue,
  AppealsTargetSnapshot,
} from './appeals-model'
import type { AppealsTargetInspector } from './appeals-reconciliation'
import {
  readAppealsTargetValue,
  writeAppealsTargetRecord,
} from './appeals-target-values'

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
  readonly mapping_key: string
  readonly scope_id: string
  readonly target_id: string
  readonly entity_type: string
  readonly legacy_id: string
}

export const assertAppealsTenantIdentity = async (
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
      'Target database does not belong to the Appeals municipality',
    )
  }
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertAppealsTenantIdentity(client, scope.municipalityId)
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
  record: MigrationRecord<AppealsMigrationValue>,
): Promise<void> => {
  const mapping = (
    await client.query<MappingRow>({
      text: `select mapping_key, scope_id, target_id::text, entity_type,
                    legacy_id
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
      'APPEALS_MAPPING_CONFLICT',
      'Existing Appeals identity mapping disagrees with the immutable plan',
    )
  }
  if (mapping) return
  await client.query({
    text: `insert into legacy_identity_mappings
             (mapping_key, scope_id, target_id, entity_type, legacy_id,
              created_at, updated_at)
           values ($1,$2,$3,$4,$5,now(),now())`,
    values: [
      record.mappingKey,
      scope.id,
      record.targetId,
      record.identity.entityType,
      record.identity.legacyId,
    ],
  })
}

export type AppealsStoredObjectVerifier = (input: {
  readonly targetId: string
  readonly value: Extract<
    AppealsMigrationValue,
    { readonly kind: 'stored-object' }
  >
}) => Promise<boolean>

export type PostgresAppealsTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly publicRoutes: readonly string[]
  readonly verifyStoredObject: AppealsStoredObjectVerifier
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

const completionAuditDetails = (
  checkpoint: MigrationCheckpoint,
  options: PostgresAppealsTargetOptions,
) => ({
  scopeId: checkpoint.scopeId,
  manifestChecksum: checkpoint.manifestChecksum,
  extractedRecordCount: checkpoint.extractedRecordCount,
  loadedRecordCount: checkpoint.loadedRecordCount,
  sourceChecksum: checkpoint.sourceChecksum,
  targetChecksum: checkpoint.targetChecksum,
  featureEnabled: options.featureEnabled,
  publicRoutes: [...options.publicRoutes],
})

const appendCompletionAudit = async (
  client: Client,
  options: PostgresAppealsTargetOptions,
  scope: MigrationScope,
  checkpoint: MigrationCheckpoint,
): Promise<void> => {
  const details = completionAuditDetails(checkpoint, options)
  await client.query({
    text: `insert into audit_events
             (id, municipality_id, actor_type, actor_id, actor_subject,
              actor_organization_id, actor_display_name, system_actor,
              request_id, feature_key, action, target_type, target_id,
              details, occurred_at, recorded_at)
           values ($1,$2,'system',null,null,null,null,'legacy-migration',$3,
                   'appeals','appeals.legacy-import.completed',
                   'migration-scope',$4,$5::jsonb,$6::timestamptz,now())
           on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-appeals:${checkpoint.manifestChecksum.slice(0, 24)}`,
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
    actual.feature_key !== 'appeals' ||
    actual.action !== 'appeals.legacy-import.completed' ||
    actual.target_type !== 'migration-scope' ||
    actual.target_id !== scope.id ||
    checksumJson(actual.details as JsonValue) !==
      checksumJson(details as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'APPEALS_AUDIT_CONFLICT',
      'Existing Appeals completion audit disagrees with this run',
    )
  }
}

const assertStoredObjectVerified = async (
  options: PostgresAppealsTargetOptions,
  record: MigrationRecord<AppealsMigrationValue>,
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
      'APPEALS_TARGET_OBJECT_VERIFICATION_FAILED',
      'Appeals target object verification failed before metadata commit',
    )
  }
  if (!verified) {
    throw new MigrationOperationalError(
      'APPEALS_TARGET_OBJECT_NOT_VERIFIED',
      'Appeals target object metadata cannot commit before copied bytes are verified',
    )
  }
}

export const createPostgresAppealsTarget = (
  client: Client,
  options: PostgresAppealsTargetOptions,
): MunicipalityMigrationTarget<AppealsMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertAppealsTenantIdentity(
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
                'Appeals checkpoint changed concurrently',
              )
            }

            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              await assertStoredObjectVerified(options, record)
              const outcome = await writeAppealsTargetRecord(client, record)
              counts[outcome] += 1
              await assertOrInsertMapping(client, input.scope, record)
            }
            await client.query({
              text: `insert into legacy_migration_checkpoints
                   (scope_id, manifest_checksum, revision, status, cursor,
                    extracted_record_count, loaded_record_count,
                    source_checksum, target_checksum, created_at, updated_at)
                 values ($1,$2,$3,$4,$5,$6,$7,$8,$9,now(),now())
                 on conflict (scope_id) do update set
                   manifest_checksum = excluded.manifest_checksum,
                   revision = excluded.revision,
                   status = excluded.status, cursor = excluded.cursor,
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

const supportedEntityTypes = [
  'appeal-settings',
  'appeal-settings-document',
  'appeal-state',
  'appeal-topic',
  'appeal-status',
  'appeal-transition',
  'appeal-stored-object',
  'appeal',
  'appeal-file',
  'appeal-status-event',
] as const

const targetTableCounts = async (
  client: Client,
): Promise<Readonly<Record<(typeof supportedEntityTypes)[number], number>>> => {
  const row = (
    await client.query<Readonly<Record<string, string>>>(`
      select
        (select count(*)::text from appeal_settings) as settings,
        (select count(*)::text from appeal_settings_documents) as settings_documents,
        (select count(*)::text from appeal_state) as state,
        (select count(*)::text from appeal_topics) as topics,
        (select count(*)::text from appeal_statuses) as statuses,
        (select count(*)::text from appeal_status_transitions) as transitions,
        (select count(*)::text from stored_objects
          where owner_feature = 'appeals') as stored_objects,
        (select count(*)::text from appeals) as appeals,
        (select count(*)::text from appeal_files) as files,
        (select count(*)::text from appeal_status_events) as status_events
    `)
  ).rows[0]
  if (!row) {
    throw new MigrationOperationalError(
      'APPEALS_TARGET_SNAPSHOT_INVALID',
      'Appeals target table inventory is unavailable',
    )
  }
  return {
    'appeal-settings': Number(row.settings),
    'appeal-settings-document': Number(row.settings_documents),
    'appeal-state': Number(row.state),
    'appeal-topic': Number(row.topics),
    'appeal-status': Number(row.statuses),
    'appeal-transition': Number(row.transitions),
    'appeal-stored-object': Number(row.stored_objects),
    appeal: Number(row.appeals),
    'appeal-file': Number(row.files),
    'appeal-status-event': Number(row.status_events),
  }
}

const assertExactMappingCoverage = async (
  client: Client,
  mappings: readonly MappingRow[],
): Promise<void> => {
  const actual = await targetTableCounts(client)
  for (const entityType of supportedEntityTypes) {
    const mapped = mappings.filter(
      (mapping) => mapping.entity_type === entityType,
    ).length
    if (mapped !== actual[entityType]) {
      throw new MigrationOperationalError(
        'APPEALS_TARGET_MAPPING_COVERAGE_MISMATCH',
        'Appeals target rows and stable identity mappings are not one-to-one',
      )
    }
  }
}

export type PostgresAppealsInspectorOptions = {
  readonly readFeatureEnabled: () => Promise<boolean>
  readonly readPublicRoutes: () => Promise<readonly string[]>
}

export const createPostgresAppealsInspector = (
  client: Client,
  options: PostgresAppealsInspectorOptions,
): AppealsTargetInspector => ({
  readSnapshot: async (scope): Promise<AppealsTargetSnapshot> => {
    await assertAppealsTenantIdentity(client, scope.municipalityId)
    const mappings = (
      await client.query<MappingRow>({
        text: `select mapping_key, scope_id, target_id::text, entity_type,
                      legacy_id from legacy_identity_mappings
               where scope_id = $1 order by mapping_key`,
        values: [scope.id],
      })
    ).rows
    if (
      mappings.some(
        ({ entity_type }) =>
          !supportedEntityTypes.includes(
            entity_type as (typeof supportedEntityTypes)[number],
          ),
      )
    ) {
      throw new MigrationOperationalError(
        'APPEALS_TARGET_MAPPING_INVALID',
        'Appeals scope contains an unsupported identity mapping',
      )
    }
    await assertExactMappingCoverage(client, mappings)

    const records: MigrationRecord<AppealsMigrationValue>[] = []
    for (const mapping of mappings) {
      const identity = {
        entityType: mapping.entity_type,
        legacyId: mapping.legacy_id,
      }
      const value = await readAppealsTargetValue(client, {
        targetId: mapping.target_id,
        identity,
      })
      if (!value) {
        throw new MigrationOperationalError(
          'APPEALS_TARGET_MAPPING_ROW_MISSING',
          'Appeals stable identity mapping has no target business row',
        )
      }
      records.push({
        identity,
        mappingKey: mapping.mapping_key,
        targetId: mapping.target_id,
        value,
      })
    }
    const [featureEnabled, publicRoutes] = await Promise.all([
      options.readFeatureEnabled(),
      options.readPublicRoutes(),
    ])
    if (
      typeof featureEnabled !== 'boolean' ||
      !Array.isArray(publicRoutes) ||
      !publicRoutes.every((value) => typeof value === 'string')
    ) {
      throw new MigrationOperationalError(
        'APPEALS_TARGET_FEATURE_STATE_INVALID',
        'Appeals feature-state or public-route reader returned invalid data',
      )
    }
    return { records, featureEnabled, publicRoutes }
  },
})
