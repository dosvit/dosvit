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
  CommunityStructureMigrationValue,
  CommunityStructureReferenceRequirement,
} from './community-structure-model'
import { writeCommunityStructureTargetRecord } from './community-structure-target-values'
import type { CommunityStructureSourceAdapter } from './community-structure-version'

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

export const assertCommunityStructureTenantIdentity = async (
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
      'Target database does not belong to the Community Structure municipality',
    )
  }
}

export const assertPostgresCommunityStructureReferences = async (
  client: Client,
  municipalityId: string,
  references: readonly CommunityStructureReferenceRequirement[],
): Promise<void> => {
  for (const reference of references) {
    const targetId =
      reference.kind === 'documents-convocation'
        ? reference.targetConvocationId
        : reference.targetDocumentId
    const table =
      reference.kind === 'documents-convocation'
        ? 'document_convocations'
        : 'documents'
    const entityType =
      reference.kind === 'documents-convocation' ? 'Convocation' : 'Document'
    const business = await client.query<{ readonly title?: string }>({
      text: `select title from ${table} where id = $1`,
      values: [targetId],
    })
    const mapping = await client.query({
      text: `select 1 from legacy_identity_mappings
             where target_id = $1 and legacy_id = $2
               and scope_id = $3 and entity_type = $4`,
      values: [
        targetId,
        reference.owningLegacyId,
        `${municipalityId}/documents`,
        entityType,
      ],
    })
    if (
      business.rows.length !== 1 ||
      mapping.rows.length !== 1 ||
      (reference.kind === 'documents-convocation' &&
        business.rows[0]?.title !== reference.targetTitle)
    ) {
      throw new MigrationOperationalError(
        'COMMUNITY_STRUCTURE_TARGET_REFERENCE_MISMATCH',
        'Reviewed Community Structure Documents reference or its owning stable mapping is missing',
      )
    }
  }
}

export const assertFreshCommunityStructureTarget = async (
  client: Client,
  scopeId: string,
): Promise<void> => {
  const checkpoint = await client.query({
    text: 'select 1 from legacy_migration_checkpoints where scope_id = $1',
    values: [scopeId],
  })
  if (checkpoint.rowCount && checkpoint.rowCount > 0) return
  const counts = (
    await client.query<{
      readonly units: string
      readonly terms: string
      readonly objects: string
      readonly files: string
      readonly reports: string
      readonly documents: string
    }>(
      `select
        (select count(*)::text from community_structure_units) as units,
        (select count(*)::text from community_structure_elected_terms) as terms,
        (select count(*)::text from stored_objects
          where owner_feature = 'community-structure') as objects,
        (select count(*)::text from community_structure_unit_files) as files,
        (select count(*)::text from community_structure_unit_reports) as reports,
        (select count(*)::text from community_structure_unit_documents) as documents`,
    )
  ).rows[0]
  if (
    counts?.units !== '0' ||
    counts.terms !== '0' ||
    counts.objects !== '0' ||
    counts.files !== '0' ||
    counts.reports !== '0' ||
    counts.documents !== '0'
  ) {
    throw new MigrationOperationalError(
      'COMMUNITY_STRUCTURE_TARGET_NOT_EMPTY',
      'Fresh Community Structure import refuses to overwrite existing target rows',
    )
  }
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertCommunityStructureTenantIdentity(client, scope.municipalityId)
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
  record: MigrationRecord<CommunityStructureMigrationValue>,
): boolean =>
  record.value.kind !== 'community-structure-hierarchy' &&
  record.value.kind !== 'community-structure-unit-document'

const assertOrInsertMapping = async (
  client: Client,
  scope: MigrationScope,
  record: MigrationRecord<CommunityStructureMigrationValue>,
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
      'COMMUNITY_STRUCTURE_MAPPING_CONFLICT',
      'Existing Community Structure identity mapping disagrees with the immutable plan',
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

export type PostgresCommunityStructureTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly sourceVersion: CommunityStructureSourceAdapter['version']
  readonly coreAssignmentId: number
  readonly sourceInventoryChecksum: string
  readonly objectInventoryChecksum: string
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

const appendCompletionAudit = async (
  client: Client,
  options: PostgresCommunityStructureTargetOptions,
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
    objectInventoryChecksum: options.objectInventoryChecksum,
  }
  await client.query({
    text: `insert into audit_events
      (id, municipality_id, actor_type, actor_id, actor_subject,
       actor_organization_id, actor_display_name, system_actor,
       request_id, feature_key, action, target_type, target_id,
       details, occurred_at, recorded_at)
      values ($1, $2, 'system', null, null, null, null,
       'legacy-migration', $3, 'community-structure',
       'community-structure.legacy-import.completed', 'migration-scope',
       $4, $5::jsonb, $6::timestamptz, now())
      on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-community-structure:${checkpoint.manifestChecksum.slice(0, 24)}`,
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
    actual.feature_key !== 'community-structure' ||
    actual.action !== 'community-structure.legacy-import.completed' ||
    actual.target_id !== scope.id ||
    checksumJson(actual.details as JsonValue) !==
      checksumJson(details as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'COMMUNITY_STRUCTURE_AUDIT_CONFLICT',
      'Existing Community Structure completion audit disagrees with this run',
    )
  }
}

export const createPostgresCommunityStructureTarget = (
  client: Client,
  options: PostgresCommunityStructureTargetOptions,
): MunicipalityMigrationTarget<CommunityStructureMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertCommunityStructureTenantIdentity(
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
                'Community Structure checkpoint changed concurrently',
              )
            }
            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              const outcome = await writeCommunityStructureTargetRecord(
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
            values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), now())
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
