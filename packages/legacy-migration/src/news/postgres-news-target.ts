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
import type { NewsMigrationValue, NewsTargetSnapshot } from './news-model'
import {
  readNewsTargetRecord,
  writeNewsTargetRecord,
} from './news-target-values'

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

export const assertNewsTenantIdentity = async (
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
    'Target database does not belong to the News municipality',
  )
}

export const assertNewsDocumentReferences = async (
  client: Client,
  documentIds: readonly string[],
): Promise<void> => {
  for (const documentId of documentIds) {
    const count = Number(
      (
        await client.query<{ readonly count: string }>({
          text: 'select count(*)::text as count from documents where id = $1',
          values: [documentId],
        })
      ).rows[0]?.count ?? '-1',
    )
    if (count !== 1) {
      throw new MigrationOperationalError(
        'NEWS_DOCUMENT_REFERENCE_MISMATCH',
        'Mapped News Documents reference is missing or ambiguous',
      )
    }
  }
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertNewsTenantIdentity(client, scope.municipalityId)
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
  record: MigrationRecord<NewsMigrationValue>,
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
      'NEWS_MAPPING_CONFLICT',
      'Existing News identity mapping disagrees with the immutable plan',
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

export type PostgresNewsTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly sourceVersion: string
  readonly coreAssignmentId: number
  readonly sourceInventoryChecksum: string
  readonly objectCount: number
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

const appendCompletionAudit = async (
  client: Client,
  options: PostgresNewsTargetOptions,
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
                   'news','news.legacy-import.completed','migration-scope',$4,
                   $5::jsonb,$6::timestamptz,now())
           on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-news:${checkpoint.manifestChecksum.slice(0, 20)}`,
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
    actual.feature_key !== 'news' ||
    actual.action !== 'news.legacy-import.completed' ||
    actual.target_id !== scope.id ||
    checksumJson(actual.details as JsonValue) !==
      checksumJson(details as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'NEWS_AUDIT_CONFLICT',
      'Existing News completion audit disagrees with this run',
    )
  }
}

export const createPostgresNewsTarget = (
  client: Client,
  options: PostgresNewsTargetOptions,
): MunicipalityMigrationTarget<NewsMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertNewsTenantIdentity(client, input.scope.municipalityId)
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
                'News checkpoint changed concurrently',
              )
            }
            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              const outcome = await writeNewsTargetRecord(client, record)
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

export type NewsTargetInspector = {
  readonly inspect: (
    scope: MigrationScope,
    records: readonly MigrationRecord<NewsMigrationValue>[],
  ) => Promise<NewsTargetSnapshot>
}

export const createPostgresNewsTargetInspector = (
  client: Client,
): NewsTargetInspector => ({
  inspect: async (scope, records) => {
    await assertNewsTenantIdentity(client, scope.municipalityId)
    const inspected: NewsTargetSnapshot['records'][number][] = []
    for (const record of records) {
      const value = await readNewsTargetRecord(client, record)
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
      await client.query<{
        readonly mapping_key: string
        readonly scope_id: string
        readonly target_id: string
        readonly entity_type: string
        readonly legacy_id: string
      }>({
        text: `select mapping_key, scope_id, target_id::text, entity_type,
                      legacy_id
               from legacy_identity_mappings where scope_id = $1
               order by mapping_key`,
        values: [scope.id],
      })
    ).rows
    const namespaceRow = (
      await client.query<{
        readonly category_count: string
        readonly tag_count: string
        readonly object_count: string
        readonly article_count: string
        readonly article_tag_count: string
        readonly gallery_item_count: string
        readonly inline_image_count: string
        readonly article_document_count: string
      }>(`select
          (select count(*)::text from news_categories) as category_count,
          (select count(*)::text from news_tags) as tag_count,
          (select count(*)::text from stored_objects
             where owner_feature = 'news') as object_count,
          (select count(*)::text from news_articles) as article_count,
          (select count(*)::text from news_article_tags) as article_tag_count,
          (select count(*)::text from news_article_gallery_items)
            as gallery_item_count,
          (select count(*)::text from news_article_inline_images)
            as inline_image_count,
          (select count(*)::text from news_article_documents)
            as article_document_count`)
    ).rows[0]
    const checkpoint = await readCheckpoint(client, scope)
    const auditCount = Number(
      (
        await client.query<{ readonly count: string }>({
          text: `select count(*)::text as count from audit_events
                 where feature_key = 'news'
                   and action = 'news.legacy-import.completed'
                   and target_id = $1`,
          values: [scope.id],
        })
      ).rows[0]?.count ?? '-1',
    )
    if (checkpoint?.status !== 'completed') {
      throw new MigrationOperationalError(
        'NEWS_CHECKPOINT_INCOMPLETE',
        'News target checkpoint is not completed',
      )
    }
    if (!namespaceRow) {
      throw new MigrationOperationalError(
        'NEWS_TARGET_INSPECTION_FAILED',
        'News target namespace counts could not be inspected',
      )
    }
    return {
      records: inspected,
      mappingCount: mappings.length,
      mappingChecksum: checksumJson(mappings as unknown as JsonValue),
      namespaceCounts: {
        category: Number(namespaceRow.category_count),
        tag: Number(namespaceRow.tag_count),
        'stored-object': Number(namespaceRow.object_count),
        article: Number(namespaceRow.article_count),
        'article-tag': Number(namespaceRow.article_tag_count),
        'gallery-item': Number(namespaceRow.gallery_item_count),
        'inline-image': Number(namespaceRow.inline_image_count),
        'article-document': Number(namespaceRow.article_document_count),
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
