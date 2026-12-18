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
  CalendarMigrationValue,
  CalendarReferenceRequirement,
} from './calendar-model'
import { writeCalendarTargetRecord } from './calendar-target-values'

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

export const assertCalendarTenantIdentity = async (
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
      'Target database does not belong to the Calendar municipality',
    )
  }
}

const referenceTable = (
  kind: Exclude<CalendarReferenceRequirement['kind'], 'territorial-unit'>,
): string => {
  switch (kind) {
    case 'community-structure':
      return 'community_structure_units'
    case 'enterprise':
      return 'enterprises'
    case 'news-tag':
      return 'news_tags'
    case 'document-tag':
      return 'document_tags'
  }
}

const referenceOwner = (
  kind: Exclude<CalendarReferenceRequirement['kind'], 'territorial-unit'>,
): { readonly featureKey: string; readonly entityType: string } => {
  switch (kind) {
    case 'community-structure':
      return {
        featureKey: 'community-structure',
        entityType: 'community-structure-unit',
      }
    case 'enterprise':
      return { featureKey: 'enterprises-registry', entityType: 'enterprise' }
    case 'news-tag':
      return { featureKey: 'news', entityType: 'Tag' }
    case 'document-tag':
      return { featureKey: 'documents', entityType: 'Tag' }
  }
}

export const assertPostgresCalendarReferences = async (
  client: Client,
  municipalityId: string,
  references: readonly CalendarReferenceRequirement[],
): Promise<void> => {
  for (const reference of references) {
    if (reference.kind === 'territorial-unit') continue
    const table = referenceTable(reference.kind)
    const owner = referenceOwner(reference.kind)
    const business = await client.query({
      text: `select 1 from ${table} where id = $1`,
      values: [reference.targetId],
    })
    const mapping = await client.query({
      text: `select 1 from legacy_identity_mappings
             where target_id = $1 and legacy_id = $2
               and scope_id = $3 and entity_type = $4`,
      values: [
        reference.targetId,
        reference.legacyId,
        `${municipalityId}/${owner.featureKey}`,
        owner.entityType,
      ],
    })
    if (business.rows.length !== 1 || mapping.rows.length !== 1) {
      throw new MigrationOperationalError(
        'CALENDAR_TARGET_REFERENCE_MISMATCH',
        'Reviewed Calendar owning-feature reference or its stable mapping is missing',
      )
    }
  }
}

export const assertFreshCalendarTarget = async (
  client: Client,
  scopeId: string,
): Promise<void> => {
  const checkpoint = await client.query({
    text: 'select 1 from legacy_migration_checkpoints where scope_id = $1',
    values: [scopeId],
  })
  if (checkpoint.rows.length > 0) return
  const row = (
    await client.query<{
      readonly types: string
      readonly tags: string
      readonly events: string
      readonly event_tags: string
      readonly gallery: string
      readonly attachments: string
      readonly inline_images: string
      readonly objects: string
    }>(`select
      (select count(*)::text from calendar_event_types) as types,
      (select count(*)::text from calendar_event_tags) as tags,
      (select count(*)::text from calendar_events) as events,
      (select count(*)::text from calendar_event_tag_links) as event_tags,
      (select count(*)::text from calendar_event_gallery_items) as gallery,
      (select count(*)::text from calendar_event_attachments) as attachments,
      (select count(*)::text from calendar_event_inline_images) as inline_images,
      (select count(*)::text from stored_objects
        where owner_feature = 'calendar') as objects`)
  ).rows[0]
  if (!row || Object.values(row).some((count) => count !== '0')) {
    throw new MigrationOperationalError(
      'CALENDAR_TARGET_NOT_EMPTY',
      'Fresh Calendar import refuses to overwrite existing target rows',
    )
  }
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertCalendarTenantIdentity(client, scope.municipalityId)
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
  record: MigrationRecord<CalendarMigrationValue>,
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
      'CALENDAR_MAPPING_CONFLICT',
      'Existing Calendar identity mapping disagrees with the immutable plan',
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

export type PostgresCalendarTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly sourceVersion: string
  readonly coreAssignmentId: number
  readonly sourceInventoryChecksum: string
  readonly objectInventoryChecksum: string
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

type CalendarCompletionAuditEvidence = Pick<
  MigrationCheckpoint,
  | 'manifestChecksum'
  | 'extractedRecordCount'
  | 'loadedRecordCount'
  | 'sourceChecksum'
  | 'targetChecksum'
>

export const createCalendarCompletionAuditDescriptor = (
  options: PostgresCalendarTargetOptions,
  scope: MigrationScope,
  evidence: CalendarCompletionAuditEvidence,
) => ({
  id: options.auditEventId,
  municipalityId: scope.municipalityId,
  actorType: 'system' as const,
  actorId: null,
  actorSubject: null,
  actorOrganizationId: null,
  actorDisplayName: null,
  systemActor: 'legacy-migration',
  requestId: `legacy-calendar:${evidence.manifestChecksum.slice(0, 24)}`,
  featureKey: 'calendar',
  action: 'calendar.legacy-import.completed',
  targetType: 'migration-scope',
  targetId: scope.id,
  details: {
    scopeId: scope.id,
    manifestChecksum: evidence.manifestChecksum,
    extractedRecordCount: evidence.extractedRecordCount,
    loadedRecordCount: evidence.loadedRecordCount,
    sourceChecksum: evidence.sourceChecksum,
    targetChecksum: evidence.targetChecksum,
    featureEnabled: options.featureEnabled,
    sourceVersion: options.sourceVersion,
    coreAssignmentId: options.coreAssignmentId,
    sourceInventoryChecksum: options.sourceInventoryChecksum,
    objectInventoryChecksum: options.objectInventoryChecksum,
  },
  occurredAt: options.auditOccurredAt,
  recordedAt: options.auditOccurredAt,
})

const appendCompletionAudit = async (
  client: Client,
  options: PostgresCalendarTargetOptions,
  scope: MigrationScope,
  checkpoint: MigrationCheckpoint,
): Promise<void> => {
  const expected = createCalendarCompletionAuditDescriptor(
    options,
    scope,
    checkpoint,
  )
  await client.query({
    text: `insert into audit_events
      (id, municipality_id, actor_type, actor_id, actor_subject,
       actor_organization_id, actor_display_name, system_actor,
       request_id, feature_key, action, target_type, target_id,
       details, occurred_at, recorded_at)
      values ($1,$2,'system',null,null,null,null,'legacy-migration',$3,
       'calendar','calendar.legacy-import.completed','migration-scope',$4,
       $5::jsonb,$6::timestamptz,$6::timestamptz)
      on conflict (id) do nothing`,
    values: [
      expected.id,
      expected.municipalityId,
      expected.requestId,
      expected.targetId,
      JSON.stringify(expected.details),
      expected.occurredAt,
    ],
  })
  const actual = (
    await client.query<{
      readonly municipality_id: string
      readonly actor_type: string
      readonly actor_id: string | null
      readonly actor_subject: string | null
      readonly actor_organization_id: string | null
      readonly actor_display_name: string | null
      readonly system_actor: string | null
      readonly request_id: string | null
      readonly feature_key: string
      readonly action: string
      readonly target_type: string | null
      readonly target_id: string | null
      readonly details: unknown
      readonly occurred_at_matches: boolean
      readonly recorded_at_matches: boolean
    }>({
      text: `select municipality_id::text, actor_type, actor_id::text,
                    actor_subject, actor_organization_id, actor_display_name,
                    system_actor, request_id, feature_key, action, target_type,
                    target_id, details,
                    occurred_at = $2::timestamptz as occurred_at_matches,
                    recorded_at = $2::timestamptz as recorded_at_matches
             from audit_events where id = $1`,
      values: [expected.id, expected.occurredAt],
    })
  ).rows[0]
  if (
    actual?.municipality_id !== expected.municipalityId ||
    actual.actor_type !== expected.actorType ||
    actual.actor_id !== expected.actorId ||
    actual.actor_subject !== expected.actorSubject ||
    actual.actor_organization_id !== expected.actorOrganizationId ||
    actual.actor_display_name !== expected.actorDisplayName ||
    actual.system_actor !== expected.systemActor ||
    actual.request_id !== expected.requestId ||
    actual.feature_key !== expected.featureKey ||
    actual.action !== expected.action ||
    actual.target_type !== expected.targetType ||
    actual.target_id !== expected.targetId ||
    !actual.occurred_at_matches ||
    !actual.recorded_at_matches ||
    checksumJson(actual.details as JsonValue) !==
      checksumJson(expected.details as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'CALENDAR_AUDIT_CONFLICT',
      'Existing Calendar completion audit disagrees with this run',
    )
  }
}

export const createPostgresCalendarTarget = (
  client: Client,
  options: PostgresCalendarTargetOptions,
): MunicipalityMigrationTarget<CalendarMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertCalendarTenantIdentity(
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
                'Calendar checkpoint changed concurrently',
              )
            }
            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              const outcome = await writeCalendarTargetRecord(
                client,
                record,
                input.scope.municipalityId,
              )
              counts[outcome] += 1
              await assertOrInsertMapping(client, input.scope, record)
            }
            await client.query({
              text: `insert into legacy_migration_checkpoints
            (scope_id, manifest_checksum, revision, status, cursor,
             extracted_record_count, loaded_record_count, source_checksum,
             target_checksum, created_at, updated_at)
            values ($1,$2,$3,$4,$5,$6,$7,$8,$9,now(),now())
            on conflict (scope_id) do update set
             manifest_checksum=excluded.manifest_checksum,
             revision=excluded.revision, status=excluded.status,
             cursor=excluded.cursor,
             extracted_record_count=excluded.extracted_record_count,
             loaded_record_count=excluded.loaded_record_count,
             source_checksum=excluded.source_checksum,
             target_checksum=excluded.target_checksum, updated_at=now()`,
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
