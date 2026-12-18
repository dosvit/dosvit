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
  PublicDiscussionsMigrationValue,
  PublicDiscussionsReferenceRequirement,
} from './public-discussions-model'
import { writePublicDiscussionsTargetRecord } from './public-discussions-target-values'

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

export const assertPublicDiscussionsTenantIdentity = async (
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
      'Target database does not belong to the Public Discussions municipality',
    )
  }
}

const owningReference = (
  kind: Exclude<PublicDiscussionsReferenceRequirement['kind'], 'actor'>,
): {
  readonly table: string
  readonly featureKey: string
  readonly entityType: string
} => {
  switch (kind) {
    case 'community-structure':
      return {
        table: 'community_structure_units',
        featureKey: 'community-structure',
        entityType: 'community-structure-unit',
      }
    case 'enterprise':
      return {
        table: 'enterprises',
        featureKey: 'enterprises-registry',
        entityType: 'enterprise',
      }
    case 'document':
      return {
        table: 'documents',
        featureKey: 'documents',
        entityType: 'Document',
      }
  }
}

export const assertPostgresPublicDiscussionsReferences = async (
  client: Client,
  municipalityId: string,
  references: readonly PublicDiscussionsReferenceRequirement[],
): Promise<void> => {
  for (const reference of references) {
    if (reference.kind === 'actor') {
      const actor = (
        await client.query<{
          readonly municipality_id: string
          readonly logto_subject: string
          readonly logto_organization_id: string
          readonly display_name: string | null
        }>({
          text: `select municipality_id::text, logto_subject,
                        logto_organization_id, display_name
                 from tenant_actors where id = $1`,
          values: [reference.targetId],
        })
      ).rows[0]
      if (
        actor?.municipality_id !== municipalityId ||
        actor.logto_subject !== reference.logtoSubject ||
        actor.logto_organization_id !== reference.logtoOrganizationId ||
        actor.display_name !== reference.displayName
      ) {
        throw new MigrationOperationalError(
          'PUBLIC_DISCUSSIONS_TARGET_ACTOR_MISMATCH',
          'Reviewed Public Discussions participant mapping disagrees with tenant actor/Logto identity',
        )
      }
      continue
    }
    const owner = owningReference(reference.kind)
    const business = await client.query({
      text: `select 1 from ${owner.table} where id = $1`,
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
        'PUBLIC_DISCUSSIONS_TARGET_REFERENCE_MISMATCH',
        'Reviewed Public Discussions owning-feature reference or stable mapping is missing',
      )
    }
  }
}

export const assertFreshPublicDiscussionsTarget = async (
  client: Client,
  scopeId: string,
): Promise<void> => {
  const checkpoint = await client.query({
    text: 'select 1 from legacy_migration_checkpoints where scope_id = $1',
    values: [scopeId],
  })
  if (checkpoint.rows.length > 0) return
  const row = (
    await client.query<Readonly<Record<string, string>>>(
      `select
      (select count(*)::text from public_discussions_settings) as settings,
      (select count(*)::text from public_discussion_categories) as categories,
      (select count(*)::text from public_discussion_types) as types,
      (select count(*)::text from public_discussion_tags) as tags,
      (select count(*)::text from public_discussion_acts) as acts,
      (select count(*)::text from public_discussion_act_tags) as act_tags,
      (select count(*)::text from public_discussion_act_documents) as act_documents,
      (select count(*)::text from public_discussion_sections) as sections,
      (select count(*)::text from public_discussion_comments) as comments,
      (select count(*)::text from public_discussion_act_reactions) as act_reactions,
      (select count(*)::text from public_discussion_section_reactions) as section_reactions,
      (select count(*)::text from public_discussion_comment_reactions) as comment_reactions,
      (select count(*)::text from public_discussion_consultations) as consultations,
      (select count(*)::text from public_discussion_consultation_acts) as consultation_acts,
      (select count(*)::text from public_discussion_content_objects) as content_objects,
      (select count(*)::text from stored_objects
        where owner_feature = 'public-discussions') as objects,
      (select count(*)::text from legacy_identity_mappings
        where scope_id = $1) as mappings`,
      [scopeId],
    )
  ).rows[0]
  if (!row || Object.values(row).some((count) => count !== '0')) {
    throw new MigrationOperationalError(
      'PUBLIC_DISCUSSIONS_TARGET_NOT_EMPTY',
      'Fresh Public Discussions import refuses to overwrite existing target rows',
    )
  }
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertPublicDiscussionsTenantIdentity(client, scope.municipalityId)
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
  record: MigrationRecord<PublicDiscussionsMigrationValue>,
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
      'PUBLIC_DISCUSSIONS_MAPPING_CONFLICT',
      'Existing Public Discussions identity mapping disagrees with the immutable plan',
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

export type PostgresPublicDiscussionsTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly sourceVersion: string
  readonly coreAssignmentId: number
  readonly sourceInventoryChecksum: string
  readonly objectInventoryChecksum: string
  readonly participantCount: number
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

export const createPublicDiscussionsCompletionAuditDescriptor = (
  options: PostgresPublicDiscussionsTargetOptions,
  scope: MigrationScope,
  evidence: CompletionEvidence,
) => ({
  id: options.auditEventId,
  municipalityId: scope.municipalityId,
  actorType: 'system' as const,
  actorId: null,
  actorSubject: null,
  actorOrganizationId: null,
  actorDisplayName: null,
  systemActor: 'legacy-migration',
  requestId: `legacy-public-discussions:${evidence.manifestChecksum.slice(0, 24)}`,
  featureKey: 'public-discussions',
  action: 'public-discussions.legacy-import.completed',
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
    participantCount: options.participantCount,
  },
  occurredAt: options.auditOccurredAt,
  recordedAt: options.auditOccurredAt,
})

const appendCompletionAudit = async (
  client: Client,
  options: PostgresPublicDiscussionsTargetOptions,
  scope: MigrationScope,
  checkpoint: MigrationCheckpoint,
): Promise<void> => {
  const expected = createPublicDiscussionsCompletionAuditDescriptor(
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
       'public-discussions','public-discussions.legacy-import.completed',
       'migration-scope',$4,$5::jsonb,$6::timestamptz,$6::timestamptz)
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
      'PUBLIC_DISCUSSIONS_AUDIT_CONFLICT',
      'Existing Public Discussions completion audit disagrees with this run',
    )
  }
}

export const createPostgresPublicDiscussionsTarget = (
  client: Client,
  options: PostgresPublicDiscussionsTargetOptions,
): MunicipalityMigrationTarget<PublicDiscussionsMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertPublicDiscussionsTenantIdentity(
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
                'Public Discussions checkpoint changed concurrently',
              )
            }
            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              const outcome = await writePublicDiscussionsTargetRecord(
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
