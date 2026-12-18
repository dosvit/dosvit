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
  JobsMigrationValue,
  JobsReferenceRequirement,
  JobsTargetSnapshot,
} from './jobs-model'
import type { JobsTargetInspector } from './jobs-reconciliation'
import {
  readAllJobsTargetRows,
  writeJobsTargetRecord,
} from './jobs-target-values'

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

const unmappedSettingsTargetId = '00000000-0000-4000-8000-000000000000'

export const assertJobsTenantIdentity = async (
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
      'Target database does not belong to the Jobs municipality',
    )
  }
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertJobsTenantIdentity(client, scope.municipalityId)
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
  record: MigrationRecord<JobsMigrationValue>,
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
      'JOBS_MAPPING_CONFLICT',
      'Existing Jobs identity mapping disagrees with the immutable plan',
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

const completionAuditDetails = (
  checkpoint: MigrationCheckpoint,
  featureEnabled: boolean,
): JobsTargetSnapshot['completionAudit']['details'] => ({
  scopeId: checkpoint.scopeId,
  manifestChecksum: checkpoint.manifestChecksum,
  extractedRecordCount: checkpoint.extractedRecordCount,
  loadedRecordCount: checkpoint.loadedRecordCount,
  sourceChecksum: checkpoint.sourceChecksum,
  targetChecksum: checkpoint.targetChecksum,
  featureEnabled,
})

const appendCompletionAudit = async (
  client: Client,
  options: PostgresJobsTargetOptions,
  scope: MigrationScope,
  checkpoint: MigrationCheckpoint,
): Promise<void> => {
  const details = completionAuditDetails(checkpoint, options.featureEnabled)
  await client.query({
    text: `insert into audit_events
             (id, municipality_id, actor_type, actor_id, actor_subject,
              actor_organization_id, actor_display_name, system_actor,
              request_id, feature_key, action, target_type, target_id,
              details, occurred_at, recorded_at)
           values ($1, $2, 'system', null, null, null, null,
                   'legacy-migration', $3, 'jobs',
                   'jobs.legacy-import.completed', 'migration-scope', $4,
                   $5::jsonb, $6::timestamptz, now())
           on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-jobs:${checkpoint.manifestChecksum.slice(0, 24)}`,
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
    actual.feature_key !== 'jobs' ||
    actual.action !== 'jobs.legacy-import.completed' ||
    actual.target_type !== 'migration-scope' ||
    actual.target_id !== scope.id ||
    checksumJson(actual.details as JsonValue) !==
      checksumJson(details as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'JOBS_AUDIT_CONFLICT',
      'Existing Jobs completion audit disagrees with this run',
    )
  }
}

export type JobsStoredObjectVerifier = (input: {
  readonly targetId: string
  readonly value: Extract<
    JobsMigrationValue,
    { readonly kind: 'stored-object' }
  >
}) => Promise<boolean>

export type PostgresJobsTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly verifyStoredObject: JobsStoredObjectVerifier
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

const assertStoredObjectVerified = async (
  options: PostgresJobsTargetOptions,
  record: MigrationRecord<JobsMigrationValue>,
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
      'JOBS_TARGET_OBJECT_VERIFICATION_FAILED',
      'Jobs target object verification failed before metadata commit',
    )
  }
  if (!verified) {
    throw new MigrationOperationalError(
      'JOBS_TARGET_OBJECT_NOT_VERIFIED',
      'Jobs target object metadata cannot commit before the copied PDF is verified',
    )
  }
}

export const createPostgresJobsTarget = (
  client: Client,
  options: PostgresJobsTargetOptions,
): MunicipalityMigrationTarget<JobsMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertJobsTenantIdentity(client, input.scope.municipalityId)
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
                'Jobs checkpoint changed concurrently',
              )
            }

            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              await assertStoredObjectVerified(options, record)
              const outcome = await writeJobsTargetRecord(client, record)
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

const assertExactReferenceRows = async (
  client: Client,
  input: {
    readonly table:
      | 'tenant_actors'
      | 'community_structure_units'
      | 'enterprises'
    readonly ids: readonly string[]
    readonly municipalityId: string
  },
): Promise<void> => {
  if (input.ids.length === 0) return
  const municipalityPredicate =
    input.table === 'tenant_actors' ? ' and municipality_id = $2' : ''
  const result = await client.query<{ readonly id: string }>({
    text: `select id::text from ${input.table}
           where id = any($1::uuid[])${municipalityPredicate}`,
    values:
      input.table === 'tenant_actors'
        ? [[...input.ids], input.municipalityId]
        : [[...input.ids]],
  })
  const expected = [...new Set(input.ids)].sort()
  const actual = result.rows.map(({ id }) => id).sort()
  if (checksumJson(expected) !== checksumJson(actual)) {
    throw new MigrationOperationalError(
      'JOBS_TARGET_REFERENCE_MISMATCH',
      `Jobs target ${input.table} references are incomplete`,
    )
  }
}

export type JobsTerritorialReferenceVerifier = (input: {
  readonly municipalityId: string
  readonly territorialUnitIds: readonly string[]
}) => Promise<void>

export const assertPostgresJobsReferences = async (
  client: Client,
  input: {
    readonly municipalityId: string
    readonly references: readonly JobsReferenceRequirement[]
    readonly verifyTerritorialReferences?:
      | JobsTerritorialReferenceVerifier
      | undefined
  },
): Promise<void> => {
  await assertJobsTenantIdentity(client, input.municipalityId)
  const ids = (kind: JobsReferenceRequirement['kind']): readonly string[] =>
    input.references
      .filter((reference) => reference.kind === kind)
      .map(({ targetId }) => targetId)
  await assertExactReferenceRows(client, {
    table: 'tenant_actors',
    ids: ids('actor'),
    municipalityId: input.municipalityId,
  })
  await assertExactReferenceRows(client, {
    table: 'community_structure_units',
    ids: ids('community-structure-unit'),
    municipalityId: input.municipalityId,
  })
  await assertExactReferenceRows(client, {
    table: 'enterprises',
    ids: ids('enterprise'),
    municipalityId: input.municipalityId,
  })
  const territorialUnitIds = ids('territorial-unit')
  if (territorialUnitIds.length === 0) return
  if (!input.verifyTerritorialReferences) {
    throw new MigrationOperationalError(
      'JOBS_TERRITORIAL_REFERENCE_VERIFIER_REQUIRED',
      'Jobs territorial references require a platform-registry verifier',
    )
  }
  await input.verifyTerritorialReferences({
    municipalityId: input.municipalityId,
    territorialUnitIds,
  })
}

type CompletionAuditRow = {
  readonly municipality_id: string
  readonly feature_key: string
  readonly action: string
  readonly target_type: string | null
  readonly target_id: string | null
  readonly details: unknown
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const auditDetails = (
  value: unknown,
): JobsTargetSnapshot['completionAudit']['details'] => {
  if (!isRecord(value)) {
    throw new MigrationOperationalError(
      'JOBS_TARGET_AUDIT_INVALID',
      'Jobs completion audit details are not an object',
    )
  }
  const numeric = (field: string): number => {
    const candidate = value[field]
    if (!Number.isSafeInteger(candidate) || Number(candidate) < 0) {
      throw new MigrationOperationalError(
        'JOBS_TARGET_AUDIT_INVALID',
        `Jobs completion audit ${field} is invalid`,
      )
    }
    return Number(candidate)
  }
  const text = (field: string): string => {
    const candidate = value[field]
    if (typeof candidate !== 'string') {
      throw new MigrationOperationalError(
        'JOBS_TARGET_AUDIT_INVALID',
        `Jobs completion audit ${field} is invalid`,
      )
    }
    return candidate
  }
  if (typeof value.featureEnabled !== 'boolean') {
    throw new MigrationOperationalError(
      'JOBS_TARGET_AUDIT_INVALID',
      'Jobs completion audit featureEnabled is invalid',
    )
  }
  return {
    scopeId: text('scopeId'),
    manifestChecksum: text('manifestChecksum'),
    extractedRecordCount: numeric('extractedRecordCount'),
    loadedRecordCount: numeric('loadedRecordCount'),
    sourceChecksum: text('sourceChecksum'),
    targetChecksum: text('targetChecksum'),
    featureEnabled: value.featureEnabled,
  }
}

const publicRoutesFromRows = (
  rows: Awaited<ReturnType<typeof readAllJobsTargetRows>>,
  featureEnabled: boolean,
): readonly string[] => {
  if (!featureEnabled) return []
  return [
    '/jobs',
    ...rows
      .filter(
        (
          row,
        ): row is typeof row & {
          readonly value: Extract<
            JobsMigrationValue,
            { readonly kind: 'vacancy' }
          >
        } => row.value.kind === 'vacancy',
      )
      .filter(({ value }) => value.state !== 'draft')
      .map(({ value }) => `/jobs/show/${encodeURIComponent(value.legacyId)}`),
  ].sort()
}

const syntheticRecord = (
  targetId: string,
  value: JobsMigrationValue,
): MigrationRecord<JobsMigrationValue> => ({
  identity: {
    entityType: `unmapped-jobs-${value.kind}`,
    legacyId: targetId,
  },
  mappingKey: `unmapped-jobs:${value.kind}:${targetId}`,
  targetId,
  value,
})

export type PostgresJobsInspectorOptions = {
  readonly auditEventId: string
  readonly readFeatureEnabled: () => Promise<boolean>
  readonly readPublicSearchObjectIds: () => Promise<readonly string[]>
  readonly readPublicRoutes?: (() => Promise<readonly string[]>) | undefined
}

export const createPostgresJobsInspector = (
  client: Client,
  options: PostgresJobsInspectorOptions,
): JobsTargetInspector => ({
  readSnapshot: async (scope) => {
    await assertJobsTenantIdentity(client, scope.municipalityId)
    const mappings = (
      await client.query<MappingRow>({
        text: `select mapping_key, scope_id, target_id::text, entity_type,
                      legacy_id
               from legacy_identity_mappings where scope_id = $1
               order by mapping_key`,
        values: [scope.id],
      })
    ).rows
    const settingsMapping = mappings.find(
      ({ entity_type }) => entity_type === 'jobs-settings',
    )
    const rows = await readAllJobsTargetRows(
      client,
      settingsMapping?.target_id ?? unmappedSettingsTargetId,
    )
    const mappingsByTargetId = new Map(
      mappings.map((mapping) => [mapping.target_id, mapping] as const),
    )
    const records = rows.map(({ targetId, value }) => {
      const mapping = mappingsByTargetId.get(targetId)
      return mapping
        ? {
            identity: {
              entityType: mapping.entity_type,
              legacyId: mapping.legacy_id,
            },
            mappingKey: mapping.mapping_key,
            targetId,
            value,
          }
        : syntheticRecord(targetId, value)
    })
    const checkpoint = await readCheckpoint(client, scope)
    if (checkpoint?.status !== 'completed') {
      throw new MigrationOperationalError(
        'JOBS_TARGET_CHECKPOINT_MISSING',
        'Jobs target does not have a completed checkpoint',
      )
    }
    const featureEnabled = await options.readFeatureEnabled()
    if (typeof featureEnabled !== 'boolean') {
      throw new MigrationOperationalError(
        'JOBS_TARGET_FEATURE_STATE_INVALID',
        'Jobs target feature-state reader returned an invalid value',
      )
    }
    const publicSearchObjectIds = await options.readPublicSearchObjectIds()
    if (
      !Array.isArray(publicSearchObjectIds) ||
      !publicSearchObjectIds.every((value) => typeof value === 'string')
    ) {
      throw new MigrationOperationalError(
        'JOBS_TARGET_SEARCH_STATE_INVALID',
        'Jobs public-search inspector returned invalid object identities',
      )
    }
    const publicRoutes = options.readPublicRoutes
      ? await options.readPublicRoutes()
      : publicRoutesFromRows(rows, featureEnabled)
    if (
      !Array.isArray(publicRoutes) ||
      !publicRoutes.every((value) => typeof value === 'string')
    ) {
      throw new MigrationOperationalError(
        'JOBS_TARGET_ROUTE_STATE_INVALID',
        'Jobs public-route inspector returned invalid routes',
      )
    }
    const sideEffects = (
      await client.query<{
        readonly outbox_count: number
        readonly reminder_count: number
      }>(`select
           (select count(*)::integer from job_outbox_intents) as outbox_count,
           (select count(*)::integer from job_reminders) as reminder_count`)
    ).rows[0]
    if (!sideEffects) {
      throw new MigrationOperationalError(
        'JOBS_TARGET_SIDE_EFFECT_STATE_INVALID',
        'Jobs target side-effect tables could not be inspected',
      )
    }
    const audit = (
      await client.query<CompletionAuditRow>({
        text: `select municipality_id::text, feature_key, action, target_type,
                      target_id, details from audit_events where id = $1`,
        values: [options.auditEventId],
      })
    ).rows[0]
    if (
      !audit ||
      audit.municipality_id !== scope.municipalityId ||
      audit.feature_key !== 'jobs' ||
      audit.action !== 'jobs.legacy-import.completed' ||
      audit.target_type !== 'migration-scope' ||
      audit.target_id !== scope.id
    ) {
      throw new MigrationOperationalError(
        'JOBS_TARGET_AUDIT_INVALID',
        'Jobs target completion audit is missing or has the wrong scope',
      )
    }
    return {
      records,
      featureEnabled,
      publicRoutes: [...publicRoutes],
      identityMappingCount: mappings.length,
      publicSearchObjectIds: [...publicSearchObjectIds],
      historicalSideEffectCount:
        sideEffects.outbox_count + sideEffects.reminder_count,
      checkpoint: {
        scopeId: checkpoint.scopeId,
        manifestChecksum: checkpoint.manifestChecksum,
        status: 'completed',
      },
      completionAudit: {
        municipalityId: audit.municipality_id,
        featureKey: 'jobs',
        action: 'jobs.legacy-import.completed',
        targetId: audit.target_id,
        details: auditDetails(audit.details),
      },
    }
  },
})
