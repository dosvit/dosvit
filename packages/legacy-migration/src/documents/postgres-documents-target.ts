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
import type { DocumentsMigrationValue, DocumentsPlan } from './documents-model'
import type { DocumentsSourceDecisions } from './documents-source'
import { writeDocumentsTargetRecord } from './documents-target-values'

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

const canonicalTimestamp = (value: Date | string): string => {
  const timestamp = new Date(value)
  if (Number.isNaN(timestamp.valueOf())) {
    throw new MigrationOperationalError(
      'DOCUMENTS_AUDIT_TIMESTAMP_INVALID',
      'Documents completion audit has an invalid timestamp',
    )
  }
  return timestamp.toISOString()
}

export const assertDocumentsTenantIdentity = async (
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
      'Target database does not belong to the Documents municipality',
    )
  }
}

export const assertDocumentsTargetResponsibleUnits = async (
  client: Client,
  mappings: DocumentsSourceDecisions['responsibleUnits'],
): Promise<void> => {
  for (const mapping of mappings) {
    const rows = (
      await client.query<{
        readonly kind: string
        readonly title: string | null
        readonly slug: string
      }>({
        text: `select kind, title, slug from community_structure_units
               where id = $1`,
        values: [mapping.targetId],
      })
    ).rows
    const row = rows[0]
    if (
      rows.length !== 1 ||
      row?.kind !== mapping.targetKind ||
      row.title !== mapping.title ||
      row.slug !== mapping.slug
    ) {
      throw new MigrationOperationalError(
        'DOCUMENTS_TARGET_RESPONSIBLE_UNIT_MISMATCH',
        'Reviewed Documents responsible unit does not match the municipality database',
      )
    }
  }
}

export const assertDocumentsTargetReady = async (
  client: Client,
  scopeId: string,
): Promise<void> => {
  const checkpoint = await client.query({
    text: 'select scope_id from legacy_migration_checkpoints where scope_id = $1',
    values: [scopeId],
  })
  if (checkpoint.rows.length > 0) return
  const result = await client.query<Record<string, string>>(`select
      (select count(*) from document_types)::text as types,
      (select count(*) from document_statuses)::text as statuses,
      (select count(*) from document_categories)::text as categories,
      (select count(*) from document_tags)::text as tags,
      (select count(*) from document_keywords)::text as keywords,
      (select count(*) from document_convocations)::text as convocations,
      (select count(*) from document_sessions)::text as sessions,
      (select count(*) from documents)::text as documents,
      (select count(*) from document_tag_links)::text as tag_links,
      (select count(*) from document_keyword_links)::text as keyword_links,
      (select count(*) from document_relations)::text as relations,
      (select count(*) from document_attachments)::text as attachments,
      (select count(*) from document_archives)::text as archives,
      (select count(*) from document_archive_directories)::text as directories,
      (select count(*) from document_archive_files)::text as archive_files,
      (select count(*) from stored_objects where owner_feature = 'documents')::text
        as stored_objects`)
  const row = result.rows[0]
  const total = row
    ? Object.values(row).reduce((sum, value) => sum + Number(value), 0)
    : -1
  if (total !== 0) {
    throw new MigrationOperationalError(
      'DOCUMENTS_TARGET_NOT_EMPTY',
      'First Documents import requires empty feature-owned target tables',
    )
  }
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertDocumentsTenantIdentity(client, scope.municipalityId)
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
  record: MigrationRecord<DocumentsMigrationValue>,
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
      'DOCUMENTS_MAPPING_CONFLICT',
      'Existing Documents identity mapping disagrees with the immutable plan',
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
  options: PostgresDocumentsTargetOptions,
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
    sourceVersion: options.plan.sourceVersion,
    coreAssignmentId: options.plan.coreAssignment.assignmentId,
    sourceInventoryChecksum: options.plan.sourceInventoryChecksum,
    targetCounts: options.plan.counts,
    objectCount: options.plan.objects.length,
  }
  await client.query({
    text: `insert into audit_events
             (id, municipality_id, actor_type, actor_id, actor_subject,
              actor_organization_id, actor_display_name, system_actor,
              request_id, feature_key, action, target_type, target_id,
              details, occurred_at, recorded_at)
           values ($1, $2, 'system', null, null, null, null,
                   'legacy-migration', $3, 'documents',
                   'documents.legacy-import.completed', 'migration-scope',
                   $4, $5::jsonb, $6::timestamptz, now())
           on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-documents:${checkpoint.manifestChecksum.slice(0, 24)}`,
      scope.id,
      JSON.stringify(details),
      options.auditOccurredAt,
    ],
  })
  const actual = (
    await client.query<{
      municipality_id: string
      actor_type: string
      actor_id: string | null
      actor_subject: string | null
      actor_organization_id: string | null
      actor_display_name: string | null
      system_actor: string | null
      request_id: string | null
      feature_key: string
      action: string
      target_type: string | null
      target_id: string | null
      details: unknown
      occurred_at: Date | string
    }>({
      text: `select municipality_id::text, actor_type, actor_id::text,
                    actor_subject, actor_organization_id, actor_display_name,
                    system_actor, request_id, feature_key, action, target_type,
                    target_id, details, occurred_at
             from audit_events where id = $1`,
      values: [options.auditEventId],
    })
  ).rows[0]
  if (
    actual?.municipality_id !== scope.municipalityId ||
    actual.actor_type !== 'system' ||
    actual.actor_id !== null ||
    actual.actor_subject !== null ||
    actual.actor_organization_id !== null ||
    actual.actor_display_name !== null ||
    actual.system_actor !== 'legacy-migration' ||
    actual.request_id !==
      `legacy-documents:${checkpoint.manifestChecksum.slice(0, 24)}` ||
    actual.feature_key !== 'documents' ||
    actual.action !== 'documents.legacy-import.completed' ||
    actual.target_type !== 'migration-scope' ||
    actual.target_id !== scope.id ||
    canonicalTimestamp(actual.occurred_at) !==
      canonicalTimestamp(options.auditOccurredAt) ||
    checksumJson(actual.details as JsonValue) !==
      checksumJson(details as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'DOCUMENTS_AUDIT_CONFLICT',
      'Existing Documents completion audit disagrees with this run',
    )
  }
}

export type PostgresDocumentsTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly plan: DocumentsPlan
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

export const createPostgresDocumentsTarget = (
  client: Client,
  options: PostgresDocumentsTargetOptions,
): MunicipalityMigrationTarget<DocumentsMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertDocumentsTenantIdentity(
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
                'Documents checkpoint changed concurrently',
              )
            }
            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              const outcome = await writeDocumentsTargetRecord(client, record)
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
            if (!committed) await client.query('rollback')
            throw error
          }
        },
      },
    }),
    { afterStageCommit: options.afterCommit },
  )
