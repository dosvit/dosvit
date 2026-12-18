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
import type { EconomicProfileMigrationValue } from './economic-profile-model'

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

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'ECONOMIC_PROFILE_TARGET_TIMESTAMP_INVALID',
      'Economic Profile target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

const safeInteger = (value: string | number): number => {
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) {
    throw new MigrationOperationalError(
      'ECONOMIC_PROFILE_TARGET_SIZE_INVALID',
      'Economic Profile target object has an unsafe byte size',
    )
  }
  return parsed
}

export const assertEconomicProfileTenantIdentity = async (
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
      'Target database does not belong to the Economic Profile municipality',
    )
  }
}

export const assertFreshEconomicProfileTarget = async (
  client: Client,
  scopeId: string,
  checkpoint: MigrationCheckpoint | null,
): Promise<void> => {
  if (checkpoint) return
  const counts = (
    await client.query<{
      readonly sections: string
      readonly assets: string
      readonly objects: string
      readonly mappings: string
      readonly audits: string
    }>({
      text: `select
               (select count(*)::text from economic_profile_sections) as sections,
               (select count(*)::text from economic_profile_assets) as assets,
               (select count(*)::text from stored_objects
                where owner_feature = 'economic-profile') as objects,
               (select count(*)::text from legacy_identity_mappings
                where scope_id = $1) as mappings,
               (select count(*)::text from audit_events
                where feature_key = 'economic-profile'
                  and action = 'economic-profile.legacy-import.completed'
                  and target_id = $1) as audits`,
      values: [scopeId],
    })
  ).rows[0]
  if (
    counts?.sections !== '0' ||
    counts.assets !== '0' ||
    counts.objects !== '0' ||
    counts.mappings !== '0' ||
    counts.audits !== '0'
  ) {
    throw new MigrationOperationalError(
      'ECONOMIC_PROFILE_TARGET_NOT_EMPTY',
      'Fresh Economic Profile import refuses to overwrite existing target rows',
    )
  }
}

export const readEconomicProfileTargetValue = async (
  client: Client,
  targetId: string,
  expected: EconomicProfileMigrationValue,
): Promise<EconomicProfileMigrationValue | null> => {
  if (expected.kind === 'section') {
    const row = (
      await client.query<{
        readonly key: string
        readonly payload_version: number
        readonly payload: unknown
        readonly is_visible: boolean
        readonly revision: number
        readonly created_at: Date | string
        readonly updated_at: Date | string
      }>({
        text: `select key::text, payload_version, payload, is_visible, revision,
                      created_at, updated_at
               from economic_profile_sections where key::text = $1`,
        values: [expected.key],
      })
    ).rows[0]
    return row
      ? {
          kind: 'section',
          key: row.key as typeof expected.key,
          payloadVersion: row.payload_version as 1,
          payload: row.payload as JsonValue,
          isVisible: row.is_visible,
          revision: row.revision as 1,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'stored-object') {
    const row = (
      await client.query<{
        readonly municipality_id: string
        readonly owner_feature: string
        readonly object_key: string
        readonly original_name: string
        readonly media_type: string
        readonly size_bytes: string
        readonly sha256: string
        readonly state: string
        readonly created_at: Date | string
        readonly ready_at: Date | string
      }>({
        text: `select municipality_id::text, owner_feature, object_key,
                      original_name, media_type, size_bytes::text, sha256,
                      state, created_at, ready_at
               from stored_objects where id = $1`,
        values: [targetId],
      })
    ).rows[0]
    return row
      ? {
          kind: 'stored-object',
          municipalityId: row.municipality_id,
          ownerFeature: row.owner_feature as 'economic-profile',
          objectKey: row.object_key,
          originalName: row.original_name,
          mediaType: row.media_type,
          sizeBytes: safeInteger(row.size_bytes),
          sha256: row.sha256,
          state: row.state as 'ready',
          createdAt: timestamp(row.created_at),
          readyAt: timestamp(row.ready_at),
        }
      : null
  }
  const row = (
    await client.query<{
      readonly section_key: string
      readonly item_key: string
      readonly role: string
      readonly position: number
      readonly stored_object_id: string
      readonly alt: string | null
      readonly caption: string | null
      readonly created_at: Date | string
      readonly updated_at: Date | string
    }>({
      text: `select section_key::text, item_key, role, position,
                    stored_object_id::text, alt, caption, created_at, updated_at
             from economic_profile_assets where id = $1`,
      values: [targetId],
    })
  ).rows[0]
  return row
    ? {
        kind: 'asset',
        sectionKey: row.section_key as typeof expected.sectionKey,
        itemKey: row.item_key,
        role: row.role as typeof expected.role,
        position: row.position,
        storedObjectId: row.stored_object_id,
        alt: row.alt,
        caption: row.caption,
        createdAt: timestamp(row.created_at),
        updatedAt: timestamp(row.updated_at),
      }
    : null
}

const writeTargetRecord = async (
  client: Client,
  record: MigrationRecord<EconomicProfileMigrationValue>,
): Promise<'inserted' | 'unchanged' | 'updated'> => {
  const existing = await readEconomicProfileTargetValue(
    client,
    record.targetId,
    record.value,
  )
  if (
    existing &&
    checksumJson(existing as unknown as JsonValue) ===
      checksumJson(record.value as unknown as JsonValue)
  ) {
    return 'unchanged'
  }
  const value = record.value
  if (value.kind === 'section') {
    await client.query({
      text: `insert into economic_profile_sections
               (key, payload_version, payload, is_visible, revision,
                created_at, updated_at)
             values ($1, $2, $3::jsonb, $4, $5, $6::timestamptz,
                     $7::timestamptz)
             on conflict (key) do update set
               payload_version = excluded.payload_version,
               payload = excluded.payload,
               is_visible = excluded.is_visible,
               revision = excluded.revision,
               created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        value.key,
        value.payloadVersion,
        JSON.stringify(value.payload),
        value.isVisible,
        value.revision,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'stored-object') {
    await client.query({
      text: `insert into stored_objects
               (id, municipality_id, owner_feature, object_key, original_name,
                media_type, size_bytes, sha256, state, created_at, ready_at,
                retired_at, deleted_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9,
                     $10::timestamptz, $11::timestamptz, null, null)
             on conflict (id) do update set
               municipality_id = excluded.municipality_id,
               owner_feature = excluded.owner_feature,
               object_key = excluded.object_key,
               original_name = excluded.original_name,
               media_type = excluded.media_type,
               size_bytes = excluded.size_bytes,
               sha256 = excluded.sha256,
               state = excluded.state,
               created_at = excluded.created_at,
               ready_at = excluded.ready_at,
               retired_at = null,
               deleted_at = null`,
      values: [
        record.targetId,
        value.municipalityId,
        value.ownerFeature,
        value.objectKey,
        value.originalName,
        value.mediaType,
        value.sizeBytes,
        value.sha256,
        value.state,
        value.createdAt,
        value.readyAt,
      ],
    })
  } else {
    await client.query({
      text: `insert into economic_profile_assets
               (id, section_key, item_key, role, position, stored_object_id,
                alt, caption, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8,
                     $9::timestamptz, $10::timestamptz)
             on conflict (id) do update set
               section_key = excluded.section_key,
               item_key = excluded.item_key,
               role = excluded.role,
               position = excluded.position,
               stored_object_id = excluded.stored_object_id,
               alt = excluded.alt,
               caption = excluded.caption,
               created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        value.sectionKey,
        value.itemKey,
        value.role,
        value.position,
        value.storedObjectId,
        value.alt,
        value.caption,
        value.createdAt,
        value.updatedAt,
      ],
    })
  }
  return existing ? 'updated' : 'inserted'
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertEconomicProfileTenantIdentity(client, scope.municipalityId)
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
  record: MigrationRecord<EconomicProfileMigrationValue>,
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
      'ECONOMIC_PROFILE_MAPPING_CONFLICT',
      'Existing Economic Profile identity mapping disagrees with the plan',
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

export type PostgresEconomicProfileTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly sourceManifests: Readonly<Record<string, string>>
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

const appendCompletionAudit = async (
  client: Client,
  options: PostgresEconomicProfileTargetOptions,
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
    sourceManifests: options.sourceManifests,
  }
  await client.query({
    text: `insert into audit_events
             (id, municipality_id, actor_type, actor_id, actor_subject,
              actor_organization_id, actor_display_name, system_actor,
              request_id, feature_key, action, target_type, target_id,
              details, occurred_at, recorded_at)
           values ($1, $2, 'system', null, null, null, null,
                   'legacy-migration', $3, 'economic-profile',
                   'economic-profile.legacy-import.completed',
                   'migration-scope', $4, $5::jsonb, $6::timestamptz, now())
           on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-economic-profile:${checkpoint.manifestChecksum.slice(0, 20)}`,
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
    actual.feature_key !== 'economic-profile' ||
    actual.action !== 'economic-profile.legacy-import.completed' ||
    actual.target_id !== scope.id ||
    checksumJson(actual.details as JsonValue) !==
      checksumJson(details as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'ECONOMIC_PROFILE_AUDIT_CONFLICT',
      'Existing Economic Profile completion audit disagrees with this run',
    )
  }
}

export const createPostgresEconomicProfileTarget = (
  client: Client,
  options: PostgresEconomicProfileTargetOptions,
): MunicipalityMigrationTarget<EconomicProfileMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertEconomicProfileTenantIdentity(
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
                'Economic Profile checkpoint changed concurrently',
              )
            }
            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              const outcome = await writeTargetRecord(client, record)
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
