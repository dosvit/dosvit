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
import type { ServicesMigrationValue, ServicesPlan } from './services-model'
import { writeServicesTargetRecord } from './services-target-values'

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

export const assertServicesTenantIdentity = async (
  client: Client,
  municipalityId: string,
): Promise<void> => {
  const result = await client.query<{ readonly municipality_id: string }>(`
    select municipality_id::text from dosvit_tenant_identity
  `)
  if (
    result.rows.length !== 1 ||
    result.rows[0]?.municipality_id !== municipalityId
  ) {
    throw new MigrationOperationalError(
      'TENANT_DATABASE_IDENTITY_MISMATCH',
      'Target database does not belong to the Services municipality scope',
    )
  }
}

export const assertServicesTargetReferences = async (
  client: Client,
  plan: ServicesPlan,
): Promise<void> => {
  const references = {
    community_structure_units: new Set<string>(),
    enterprises: new Set<string>(),
    news_tags: new Set<string>(),
    document_tags: new Set<string>(),
    documents: new Set<string>(),
  }
  for (const { value } of plan.records) {
    if (value.kind === 'section') {
      if (value.responsibleCommunityUnitId) {
        references.community_structure_units.add(
          value.responsibleCommunityUnitId,
        )
      }
      if (value.responsibleEnterpriseId) {
        references.enterprises.add(value.responsibleEnterpriseId)
      }
      if (value.newsTagId) {
        references.news_tags.add(value.newsTagId)
      }
      if (value.documentTagId) {
        references.document_tags.add(value.documentTagId)
      }
    } else if (value.kind === 'provider-link') {
      references.enterprises.add(value.enterpriseId)
    } else if (value.kind === 'document-link') {
      references.documents.add(value.documentId)
    }
  }

  for (const [table, expectedSet] of Object.entries(references)) {
    const expected = [...expectedSet].sort()
    if (expected.length === 0) {
      continue
    }
    const actual = (
      await client.query<{ readonly id: string }>({
        text: `select id::text from ${table} where id = any($1::uuid[]) order by id`,
        values: [expected],
      })
    ).rows.map(({ id }) => id)
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new MigrationOperationalError(
        'SERVICES_TARGET_REFERENCE_MISSING',
        `Services target is missing a reviewed ${table} reference`,
      )
    }
  }
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertServicesTenantIdentity(client, scope.municipalityId)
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
  record: MigrationRecord<ServicesMigrationValue>,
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
      'SERVICES_MAPPING_CONFLICT',
      'Existing Services identity mapping disagrees with the migration plan',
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

const appendCompletionAudit = async (
  client: Client,
  options: PostgresServicesTargetOptions,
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
  }
  await client.query({
    text: `insert into audit_events
             (id, municipality_id, actor_type, actor_id, actor_subject,
              actor_organization_id, actor_display_name, system_actor,
              request_id, feature_key, action, target_type, target_id,
              details, occurred_at, recorded_at)
           values ($1, $2, 'system', null, null, null, null,
                   'legacy-migration', $3, 'services',
                   'services.legacy-import.completed', 'migration-scope', $4,
                   $5::jsonb, $6::timestamptz, now())
           on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-services:${checkpoint.manifestChecksum.slice(0, 24)}`,
      scope.id,
      JSON.stringify(details),
      options.auditOccurredAt,
    ],
  })
  const actual = (
    await client.query<{
      municipality_id: string
      feature_key: string
      action: string
      target_id: string | null
      details: unknown
    }>({
      text: `select municipality_id::text, feature_key, action, target_id,
                    details
             from audit_events where id = $1`,
      values: [options.auditEventId],
    })
  ).rows[0]
  const matches =
    actual?.municipality_id === scope.municipalityId &&
    actual.feature_key === 'services' &&
    actual.action === 'services.legacy-import.completed' &&
    actual.target_id === scope.id &&
    checksumJson(actual.details as JsonValue) ===
      checksumJson(details as unknown as JsonValue)
  if (!matches) {
    throw new MigrationOperationalError(
      'SERVICES_AUDIT_CONFLICT',
      'Existing Services migration audit event disagrees with this completion',
    )
  }
}

export type PostgresServicesTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

export const createPostgresServicesTarget = (
  client: Client,
  options: PostgresServicesTargetOptions,
): MunicipalityMigrationTarget<ServicesMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertServicesTenantIdentity(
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
                'Services migration checkpoint changed concurrently',
              )
            }

            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              const outcome = await writeServicesTargetRecord(client, record)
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
