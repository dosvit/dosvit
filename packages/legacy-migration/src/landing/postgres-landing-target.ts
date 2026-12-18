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
  LandingMigrationValue,
  LandingTargetSnapshot,
} from './landing-model'
import {
  readLandingTargetRecord,
  writeLandingTargetRecord,
} from './landing-target-values'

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

export const assertLandingTenantIdentity = async (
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
    'Target database does not belong to the Landing municipality',
  )
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertLandingTenantIdentity(client, scope.municipalityId)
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
  record: MigrationRecord<LandingMigrationValue>,
): Promise<void> => {
  const mapping = (
    await client.query<MappingRow>({
      text: `select mapping_key, scope_id, target_id::text, entity_type, legacy_id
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
      'LANDING_MAPPING_CONFLICT',
      'Existing Landing identity mapping disagrees with the immutable plan',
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

export type PostgresLandingTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly sourceVersion: string
  readonly coreAssignmentId: number
  readonly sourceInventoryChecksum: string
  readonly objectCount: number
  readonly verifyStoredObject: (input: {
    readonly targetId: string
    readonly value: Extract<
      LandingMigrationValue,
      { readonly kind: 'stored-object' }
    >
  }) => Promise<boolean>
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

const appendCompletionAudit = async (
  client: Client,
  options: PostgresLandingTargetOptions,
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
    sourceInventoryChecksum: options.sourceInventoryChecksum,
    objectCount: options.objectCount,
  }
  await client.query({
    text: `insert into audit_events
             (id, municipality_id, actor_type, actor_id, actor_subject,
              actor_organization_id, actor_display_name, system_actor,
              request_id, feature_key, action, target_type, target_id,
              details, occurred_at, recorded_at)
           values ($1,$2,'system',null,null,null,null,'legacy-migration',$3,
                   'landing','landing.legacy-import.completed','migration-scope',$4,
                   $5::jsonb,$6::timestamptz,now())
           on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-landing:${checkpoint.manifestChecksum.slice(0, 20)}`,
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
    actual.feature_key !== 'landing' ||
    actual.action !== 'landing.legacy-import.completed' ||
    actual.target_id !== scope.id ||
    checksumJson(actual.details as JsonValue) !==
      checksumJson(details as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'LANDING_AUDIT_CONFLICT',
      'Existing Landing completion audit disagrees with this run',
    )
  }
}

export const createPostgresLandingTarget = (
  client: Client,
  options: PostgresLandingTargetOptions,
): MunicipalityMigrationTarget<LandingMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertLandingTenantIdentity(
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
                'Landing checkpoint changed concurrently',
              )
            }
            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              if (
                record.value.kind === 'stored-object' &&
                !(await options.verifyStoredObject({
                  targetId: record.targetId,
                  value: record.value,
                }))
              ) {
                throw new MigrationOperationalError(
                  'LANDING_TARGET_OBJECT_NOT_VERIFIED',
                  'Landing object metadata cannot commit before copied bytes are verified',
                )
              }
              const outcome = await writeLandingTargetRecord(client, record)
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
                   manifest_checksum=excluded.manifest_checksum,
                   revision=excluded.revision, status=excluded.status,
                   cursor=excluded.cursor,
                   extracted_record_count=excluded.extracted_record_count,
                   loaded_record_count=excluded.loaded_record_count,
                   source_checksum=excluded.source_checksum,
                   target_checksum=excluded.target_checksum,
                   updated_at=now()`,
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

export type LandingTargetInspector = {
  readonly inspect: (
    scope: MigrationScope,
    records: readonly MigrationRecord<LandingMigrationValue>[],
  ) => Promise<LandingTargetSnapshot>
}

export const createPostgresLandingTargetInspector = (
  client: Client,
): LandingTargetInspector => ({
  inspect: async (scope, records) => {
    await assertLandingTenantIdentity(client, scope.municipalityId)
    const inspected: LandingTargetSnapshot['records'][number][] = []
    for (const record of records) {
      const value = await readLandingTargetRecord(client, record)
      if (value) {
        inspected.push({
          identity: record.identity,
          mappingKey: record.mappingKey,
          targetId: record.targetId,
          value: value as unknown as JsonValue,
        })
      }
    }
    const mappings = (
      await client.query<MappingRow>({
        text: `select mapping_key, scope_id, target_id::text, entity_type,
                      legacy_id from legacy_identity_mappings
               where scope_id = $1 order by mapping_key`,
        values: [scope.id],
      })
    ).rows
    const namespace = (
      await client.query<{
        settings_count: string
        object_count: string
        gallery_count: string
        informer_count: string
        shortcut_count: string
        section_count: string
        partner_count: string
        link_count: string
      }>(`select
          (select count(*)::text from landing_settings) settings_count,
          (select count(*)::text from stored_objects where owner_feature='landing') object_count,
          (select count(*)::text from landing_gallery_items) gallery_count,
          (select count(*)::text from landing_informers) informer_count,
          (select count(*)::text from landing_shortcuts) shortcut_count,
          (select count(*)::text from landing_sections) section_count,
          (select count(*)::text from landing_partners) partner_count,
          (select count(*)::text from landing_useful_links) link_count`)
    ).rows[0]
    const checkpoint = await readCheckpoint(client, scope)
    const auditCount = Number(
      (
        await client.query<{ readonly count: string }>({
          text: `select count(*)::text count from audit_events
                 where feature_key='landing'
                   and action='landing.legacy-import.completed'
                   and target_id=$1`,
          values: [scope.id],
        })
      ).rows[0]?.count ?? '-1',
    )
    if (!namespace || checkpoint?.status !== 'completed') {
      throw new MigrationOperationalError(
        'LANDING_TARGET_INSPECTION_FAILED',
        'Landing target namespace or completed checkpoint is missing',
      )
    }
    return {
      records: inspected,
      mappingCount: mappings.length,
      mappingChecksum: checksumJson(
        (mappings as unknown as JsonValue[]).map(checksumJson).sort(),
      ),
      namespaceCounts: {
        settings: Number(namespace.settings_count),
        'stored-object': Number(namespace.object_count),
        'gallery-item': Number(namespace.gallery_count),
        informer: Number(namespace.informer_count),
        shortcut: Number(namespace.shortcut_count),
        section: Number(namespace.section_count),
        partner: Number(namespace.partner_count),
        'useful-link': Number(namespace.link_count),
      },
      checkpoint: {
        scopeId: checkpoint.scopeId,
        manifestChecksum: checkpoint.manifestChecksum,
        status: 'completed',
      },
      auditCount,
    }
  },
})
