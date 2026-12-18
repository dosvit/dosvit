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
import type { SurveyMigrationValue, SurveyPlan } from './survey-model'
import { writeSurveyTargetRecord } from './survey-target-values'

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

export const assertSurveyTenantIdentity = async (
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
    'Target database does not belong to the Survey municipality',
  )
}

export const assertPostgresSurveyDocuments = async (
  client: Client,
  municipalityId: string,
  references: SurveyPlan['documents'],
): Promise<void> => {
  for (const reference of references) {
    const businessCount = Number(
      (
        await client.query<{ readonly count: string }>({
          text: 'select count(*)::text as count from documents where id = $1',
          values: [reference.targetDocumentId],
        })
      ).rows[0]?.count ?? '-1',
    )
    const mappingCount = Number(
      (
        await client.query<{ readonly count: string }>({
          text: `select count(*)::text as count
                 from legacy_identity_mappings
                 where target_id = $1 and legacy_id = $2
                   and scope_id = $3 and entity_type = 'Document'`,
          values: [
            reference.targetDocumentId,
            reference.legacyDocumentId,
            `${municipalityId}/documents`,
          ],
        })
      ).rows[0]?.count ?? '-1',
    )
    if (businessCount !== 1 || mappingCount !== 1) {
      throw new MigrationOperationalError(
        'SURVEY_DOCUMENT_REFERENCE_MISMATCH',
        'Reviewed Survey Document target or its owning stable mapping is missing or ambiguous',
      )
    }
  }
}

export const assertFreshSurveyTarget = async (
  client: Client,
  scopeId: string,
): Promise<void> => {
  const checkpoint = await client.query({
    text: 'select 1 from legacy_migration_checkpoints where scope_id = $1',
    values: [scopeId],
  })
  if (checkpoint.rows.length > 0) return
  const row = (
    await client.query<Record<string, string>>({
      text: `select
      (select count(*)::text from survey_settings) as settings,
      (select count(*)::text from survey_categories) as categories,
      (select count(*)::text from surveys) as surveys,
      (select count(*)::text from survey_documents) as documents,
      (select count(*)::text from survey_attachments) as attachments,
      (select count(*)::text from survey_questions) as questions,
      (select count(*)::text from survey_variants) as variants,
      (select count(*)::text from survey_submissions) as submissions,
      (select count(*)::text from survey_answers) as answers,
      (select count(*)::text from survey_answer_variants) as answer_variants,
      (select count(*)::text from survey_comments) as comments,
      (select count(*)::text from survey_comment_reactions) as reactions,
      (select count(*)::text from stored_objects
        where owner_feature = 'survey') as objects,
      (select count(*)::text from legacy_identity_mappings
        where scope_id = $1) as mappings,
      (select count(*)::text from audit_events
        where feature_key = 'survey') as audits`,
      values: [scopeId],
    })
  ).rows[0]
  if (!row || Object.values(row).some((count) => count !== '0')) {
    throw new MigrationOperationalError(
      'SURVEY_TARGET_NOT_EMPTY',
      'Fresh Survey import refuses to overwrite existing target rows',
    )
  }
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertSurveyTenantIdentity(client, scope.municipalityId)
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
  record: MigrationRecord<SurveyMigrationValue>,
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
      'SURVEY_MAPPING_CONFLICT',
      'Existing Survey identity mapping disagrees with immutable plan',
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

export type PostgresSurveyTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly sourceVersion: string
  readonly coreAssignmentId: number
  readonly sourceInventoryChecksum: string
  readonly objectInventoryChecksum: string
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

type CompletionEvidence = Pick<
  MigrationCheckpoint,
  | 'manifestChecksum'
  | 'extractedRecordCount'
  | 'loadedRecordCount'
  | 'sourceChecksum'
  | 'targetChecksum'
>

export const createSurveyCompletionAuditDescriptor = (
  options: PostgresSurveyTargetOptions,
  scope: MigrationScope,
  evidence: CompletionEvidence,
) => ({
  id: options.auditEventId,
  municipalityId: scope.municipalityId,
  requestId: `legacy-survey:${evidence.manifestChecksum.slice(0, 24)}`,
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
})

const appendCompletionAudit = async (
  client: Client,
  options: PostgresSurveyTargetOptions,
  scope: MigrationScope,
  checkpoint: MigrationCheckpoint,
): Promise<void> => {
  const expected = createSurveyCompletionAuditDescriptor(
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
       'survey','survey.legacy-import.completed','migration-scope',$4,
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
      text: `select municipality_id::text, actor_type, system_actor, request_id,
                    feature_key, action, target_type, target_id, details,
                    occurred_at = $2::timestamptz as occurred_at_matches,
                    recorded_at = $2::timestamptz as recorded_at_matches
             from audit_events where id = $1`,
      values: [expected.id, expected.occurredAt],
    })
  ).rows[0]
  if (
    actual?.municipality_id !== expected.municipalityId ||
    actual.actor_type !== 'system' ||
    actual.system_actor !== 'legacy-migration' ||
    actual.request_id !== expected.requestId ||
    actual.feature_key !== 'survey' ||
    actual.action !== 'survey.legacy-import.completed' ||
    actual.target_type !== 'migration-scope' ||
    actual.target_id !== expected.targetId ||
    !actual.occurred_at_matches ||
    !actual.recorded_at_matches ||
    checksumJson(actual.details as JsonValue) !==
      checksumJson(expected.details as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'SURVEY_AUDIT_CONFLICT',
      'Existing Survey completion audit disagrees with this run',
    )
  }
}

export const createPostgresSurveyTarget = (
  client: Client,
  options: PostgresSurveyTargetOptions,
): MunicipalityMigrationTarget<SurveyMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertSurveyTenantIdentity(client, input.scope.municipalityId)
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
                'Survey checkpoint changed concurrently',
              )
            }
            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              const outcome = await writeSurveyTargetRecord(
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
