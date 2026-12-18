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
import type { StaticPagesMigrationValue } from './static-pages-model'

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

type GroupRow = {
  readonly slug: string
  readonly title: string
  readonly menu_icon: string | null
  readonly is_active: boolean
  readonly sort: number
  readonly created_at: Date | string
  readonly updated_at: Date | string
}

type PageRow = {
  readonly group_id: string | null
  readonly slug: string
  readonly title: string
  readonly body: unknown
  readonly body_html: string
  readonly state: 'draft' | 'published'
  readonly published_at: Date | string | null
  readonly in_menu: boolean
  readonly menu_icon: string | null
  readonly sort: number
  readonly created_at: Date | string
  readonly updated_at: Date | string
}

type StoredObjectRow = {
  readonly municipality_id: string
  readonly owner_feature: string
  readonly object_key: string
  readonly original_name: string
  readonly media_type: string
  readonly size_bytes: string
  readonly sha256: string
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
  readonly created_at: Date | string
  readonly ready_at: Date | string | null
  readonly retired_at: Date | string | null
  readonly deleted_at: Date | string | null
}

type RelationRow = {
  readonly page_id: string
  readonly stored_object_id: string
  readonly relation_text: string | null
  readonly sort: number
  readonly created_at: Date | string
  readonly updated_at: Date | string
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
      'STATIC_PAGES_TARGET_TIMESTAMP_INVALID',
      'Static Pages target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

const timestampOrNull = (value: Date | string | null): string | null =>
  value === null ? null : timestamp(value)

const safeInteger = (value: string): number => {
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) {
    throw new MigrationOperationalError(
      'STATIC_PAGES_TARGET_SIZE_INVALID',
      'Static Pages target contains an unsafe stored-object size',
    )
  }
  return parsed
}

const preserveChangedPageSlug = async (
  client: Client,
  targetId: string,
  previousSlug: string,
  nextSlug: string,
  createdAt: string,
): Promise<void> => {
  if (previousSlug === nextSlug) {
    return
  }
  const conflict = await client.query<{ readonly conflict: boolean }>({
    text: `
      select exists (
        select 1
        from static_pages
        where slug = $1 and id <> $2
        union all
        select 1
        from static_page_slug_redirects
        where old_slug = $1 and page_id <> $2
      ) as conflict
    `,
    values: [nextSlug, targetId],
  })
  if (conflict.rows[0]?.conflict) {
    throw new MigrationOperationalError(
      'STATIC_PAGES_REDIRECT_CONFLICT',
      'Changed Static Pages slug conflicts with another canonical or historical slug',
    )
  }
  await client.query({
    text: `
      delete from static_page_slug_redirects
      where old_slug = $1 and page_id = $2
    `,
    values: [nextSlug, targetId],
  })
  const preserved = await client.query({
    text: `
      insert into static_page_slug_redirects (old_slug, page_id, created_at)
      values ($1, $2, $3::timestamptz)
      on conflict (old_slug) do update set
        page_id = excluded.page_id,
        created_at = excluded.created_at
      where static_page_slug_redirects.page_id = excluded.page_id
    `,
    values: [previousSlug, targetId, createdAt],
  })
  if (preserved.rowCount !== 1) {
    throw new MigrationOperationalError(
      'STATIC_PAGES_REDIRECT_CONFLICT',
      'Changed Static Pages slug could not be preserved without replacing another page redirect',
    )
  }
}

export const assertStaticPagesTenantIdentity = async (
  client: Client,
  municipalityId: string,
): Promise<void> => {
  const result = await client.query<{ readonly municipality_id: string }>(`
    select municipality_id::text
    from dosvit_tenant_identity
  `)
  if (
    result.rows.length !== 1 ||
    result.rows[0]?.municipality_id !== municipalityId
  ) {
    throw new MigrationOperationalError(
      'TENANT_DATABASE_IDENTITY_MISMATCH',
      'Target database does not belong to the Static Pages municipality scope',
    )
  }
}

export const readStaticPagesTargetValue = async (
  client: Client,
  targetId: string,
  kind: StaticPagesMigrationValue['kind'],
): Promise<StaticPagesMigrationValue | null> => {
  if (kind === 'group') {
    const result = await client.query<GroupRow>({
      text: `
        select
          slug,
          title,
          menu_icon,
          is_active,
          sort,
          created_at,
          updated_at
        from static_page_groups
        where id = $1
      `,
      values: [targetId],
    })
    const row = result.rows[0]
    return row
      ? {
          kind: 'group',
          slug: row.slug,
          title: row.title,
          menuIcon: row.menu_icon,
          isActive: row.is_active,
          sort: row.sort,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }

  if (kind === 'page') {
    const result = await client.query<PageRow>({
      text: `
        select
          group_id::text,
          slug,
          title,
          body,
          body_html,
          state,
          published_at,
          in_menu,
          menu_icon,
          sort,
          created_at,
          updated_at
        from static_pages
        where id = $1
      `,
      values: [targetId],
    })
    const row = result.rows[0]
    return row
      ? {
          kind: 'page',
          groupId: row.group_id,
          slug: row.slug,
          title: row.title,
          body: row.body as JsonValue,
          bodyHtml: row.body_html,
          state: row.state,
          publishedAt: timestampOrNull(row.published_at),
          inMenu: row.in_menu,
          menuIcon: row.menu_icon,
          sort: row.sort,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }

  if (kind === 'stored-object') {
    const result = await client.query<StoredObjectRow>({
      text: `
        select
          municipality_id::text,
          owner_feature,
          object_key,
          original_name,
          media_type,
          size_bytes::text,
          sha256,
          state,
          created_at,
          ready_at,
          retired_at,
          deleted_at
        from stored_objects
        where id = $1
      `,
      values: [targetId],
    })
    const row = result.rows[0]
    return row
      ? {
          kind: 'stored-object',
          municipalityId: row.municipality_id,
          ownerFeature: row.owner_feature,
          objectKey: row.object_key,
          originalName: row.original_name,
          mediaType: row.media_type,
          sizeBytes: safeInteger(row.size_bytes),
          sha256: row.sha256,
          state: row.state,
          createdAt: timestamp(row.created_at),
          readyAt: timestampOrNull(row.ready_at),
          retiredAt: timestampOrNull(row.retired_at),
          deletedAt: timestampOrNull(row.deleted_at),
        }
      : null
  }

  const relationTable =
    kind === 'gallery-item'
      ? 'static_page_gallery_items'
      : 'static_page_documents'
  const textColumn = kind === 'gallery-item' ? 'alt_text' : 'title'
  const result = await client.query<RelationRow>({
    text: `
      select
        page_id::text,
        stored_object_id::text,
        ${textColumn} as relation_text,
        sort,
        created_at,
        updated_at
      from ${relationTable}
      where id = $1
    `,
    values: [targetId],
  })
  const row = result.rows[0]
  if (!row) {
    return null
  }
  const common = {
    pageId: row.page_id,
    storedObjectId: row.stored_object_id,
    sort: row.sort,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
  }
  return kind === 'gallery-item'
    ? { kind, ...common, altText: row.relation_text }
    : { kind, ...common, title: row.relation_text }
}

const writeTargetRecord = async (
  client: Client,
  record: MigrationRecord<StaticPagesMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const existing = await readStaticPagesTargetValue(
    client,
    record.targetId,
    record.value.kind,
  )
  if (
    existing &&
    checksumJson(existing as unknown as JsonValue) ===
      checksumJson(record.value as unknown as JsonValue)
  ) {
    return 'unchanged'
  }

  const value = record.value
  if (value.kind === 'group') {
    await client.query({
      text: `
        insert into static_page_groups (
          id,
          slug,
          title,
          menu_icon,
          is_active,
          sort,
          created_at,
          updated_at
        )
        values ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::timestamptz)
        on conflict (id) do update set
          slug = excluded.slug,
          title = excluded.title,
          menu_icon = excluded.menu_icon,
          is_active = excluded.is_active,
          sort = excluded.sort,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at
      `,
      values: [
        record.targetId,
        value.slug,
        value.title,
        value.menuIcon,
        value.isActive,
        value.sort,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'page') {
    await client.query({
      text: `
        insert into static_pages (
          id,
          group_id,
          slug,
          title,
          body,
          body_html,
          state,
          published_at,
          in_menu,
          menu_icon,
          sort,
          created_at,
          updated_at
        )
        values (
          $1,
          $2,
          $3,
          $4,
          $5::jsonb,
          $6,
          $7,
          $8::timestamptz,
          $9,
          $10,
          $11,
          $12::timestamptz,
          $13::timestamptz
        )
        on conflict (id) do update set
          group_id = excluded.group_id,
          slug = excluded.slug,
          title = excluded.title,
          body = excluded.body,
          body_html = excluded.body_html,
          state = excluded.state,
          published_at = excluded.published_at,
          in_menu = excluded.in_menu,
          menu_icon = excluded.menu_icon,
          sort = excluded.sort,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at
      `,
      values: [
        record.targetId,
        value.groupId,
        value.slug,
        value.title,
        JSON.stringify(value.body),
        value.bodyHtml,
        value.state,
        value.publishedAt,
        value.inMenu,
        value.menuIcon,
        value.sort,
        value.createdAt,
        value.updatedAt,
      ],
    })
    if (existing?.kind === 'page') {
      await preserveChangedPageSlug(
        client,
        record.targetId,
        existing.slug,
        value.slug,
        value.updatedAt,
      )
    }
  } else if (value.kind === 'stored-object') {
    await client.query({
      text: `
        insert into stored_objects (
          id,
          municipality_id,
          owner_feature,
          object_key,
          original_name,
          media_type,
          size_bytes,
          sha256,
          state,
          created_at,
          ready_at,
          retired_at,
          deleted_at
        )
        values (
          $1, $2, $3, $4, $5, $6, $7, $8, $9,
          $10::timestamptz, $11::timestamptz, $12::timestamptz, $13::timestamptz
        )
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
          retired_at = excluded.retired_at,
          deleted_at = excluded.deleted_at
      `,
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
        value.retiredAt,
        value.deletedAt,
      ],
    })
  } else {
    const gallery = value.kind === 'gallery-item'
    const table = gallery
      ? 'static_page_gallery_items'
      : 'static_page_documents'
    const textColumn = gallery ? 'alt_text' : 'title'
    const relationText = gallery ? value.altText : value.title
    await client.query({
      text: `
        insert into ${table} (
          id,
          page_id,
          stored_object_id,
          ${textColumn},
          sort,
          created_at,
          updated_at
        )
        values ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz)
        on conflict (id) do update set
          page_id = excluded.page_id,
          stored_object_id = excluded.stored_object_id,
          ${textColumn} = excluded.${textColumn},
          sort = excluded.sort,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at
      `,
      values: [
        record.targetId,
        value.pageId,
        value.storedObjectId,
        relationText,
        value.sort,
        value.createdAt,
        value.updatedAt,
      ],
    })
  }
  return existing ? 'updated' : 'inserted'
}

const assertOrInsertMapping = async (
  client: Client,
  scope: MigrationScope,
  record: MigrationRecord<StaticPagesMigrationValue>,
): Promise<void> => {
  const existing = await client.query<MappingRow>({
    text: `
      select
        scope_id,
        target_id::text,
        entity_type,
        legacy_id
      from legacy_identity_mappings
      where mapping_key = $1
    `,
    values: [record.mappingKey],
  })
  const mapping = existing.rows[0]
  if (
    mapping &&
    (mapping.scope_id !== scope.id ||
      mapping.target_id !== record.targetId ||
      mapping.entity_type !== record.identity.entityType ||
      mapping.legacy_id !== record.identity.legacyId)
  ) {
    throw new MigrationOperationalError(
      'STATIC_PAGES_MAPPING_CONFLICT',
      'Existing Static Pages identity mapping disagrees with the migration plan',
    )
  }
  if (mapping) {
    return
  }
  await client.query({
    text: `
      insert into legacy_identity_mappings (
        mapping_key,
        scope_id,
        target_id,
        entity_type,
        legacy_id,
        created_at,
        updated_at
      )
      values ($1, $2, $3, $4, $5, now(), now())
    `,
    values: [
      record.mappingKey,
      scope.id,
      record.targetId,
      record.identity.entityType,
      record.identity.legacyId,
    ],
  })
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertStaticPagesTenantIdentity(client, scope.municipalityId)
  const result = await client.query<CheckpointRow>({
    text: `
      select
        scope_id,
        manifest_checksum,
        revision,
        status,
        cursor,
        extracted_record_count,
        loaded_record_count,
        source_checksum,
        target_checksum
      from legacy_migration_checkpoints
      where scope_id = $1
    `,
    values: [scope.id],
  })
  const row = result.rows[0]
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

export type PostgresStaticPagesTargetOptions = {
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

export const createPostgresStaticPagesTarget = (
  client: Client,
  options: PostgresStaticPagesTargetOptions = {},
): MunicipalityMigrationTarget<StaticPagesMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: {
        read: (scope) => readCheckpoint(client, scope),
      },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertStaticPagesTenantIdentity(
              client,
              input.scope.municipalityId,
            )
            await client.query({
              text: 'select pg_advisory_xact_lock(hashtext($1))',
              values: [input.scope.id],
            })
            const current = await client.query<{ readonly revision: number }>({
              text: `
            select revision
            from legacy_migration_checkpoints
            where scope_id = $1
            for update
          `,
              values: [input.scope.id],
            })
            if ((current.rows[0]?.revision ?? 0) !== input.expectedRevision) {
              throw new MigrationOperationalError(
                'CHECKPOINT_CONFLICT',
                'Static Pages migration checkpoint changed concurrently',
              )
            }

            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              const result = await writeTargetRecord(client, record)
              counts[result] += 1
              await assertOrInsertMapping(client, input.scope, record)
            }

            await client.query({
              text: `
            insert into legacy_migration_checkpoints (
              scope_id,
              manifest_checksum,
              revision,
              status,
              cursor,
              extracted_record_count,
              loaded_record_count,
              source_checksum,
              target_checksum,
              created_at,
              updated_at
            )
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
              updated_at = now()
          `,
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
