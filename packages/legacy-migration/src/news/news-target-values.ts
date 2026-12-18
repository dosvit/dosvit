import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { NewsMigrationValue } from './news-model'

type RecordValue = MigrationRecord<NewsMigrationValue>

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'NEWS_TARGET_TIMESTAMP_INVALID',
      'News target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

const nullableTimestamp = (value: Date | string | null): string | null =>
  value === null ? null : timestamp(value)

const readTargetValue = async (
  client: Client,
  record: RecordValue,
): Promise<NewsMigrationValue | null> => {
  const value = record.value
  switch (value.kind) {
    case 'category': {
      const row = (
        await client.query<{
          slug: string
          label: string
          description: string | null
          color: string | null
          is_active: boolean
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select slug, label, description, color, is_active,
                        created_at, updated_at
                 from news_categories where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'category',
            slug: row.slug,
            label: row.label,
            description: row.description,
            color: row.color,
            isActive: row.is_active,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
          }
        : null
    }
    case 'tag': {
      const row = (
        await client.query<{
          slug: string
          label: string
          color: string | null
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select slug, label, color, created_at, updated_at
                 from news_tags where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'tag',
            slug: row.slug,
            label: row.label,
            color: row.color,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
          }
        : null
    }
    case 'stored-object': {
      const row = (
        await client.query<{
          municipality_id: string
          owner_feature: string
          object_key: string
          original_name: string
          media_type: string
          size_bytes: string | number
          sha256: string
          state: string
          created_at: Date | string
          ready_at: Date | string | null
        }>({
          text: `select municipality_id::text, owner_feature, object_key,
                        original_name, media_type, size_bytes::text, sha256,
                        state::text, created_at, ready_at
                 from stored_objects where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      if (
        row.owner_feature !== 'news' ||
        row.state !== 'ready' ||
        row.ready_at === null ||
        ![
          'image/avif',
          'image/gif',
          'image/jpeg',
          'image/png',
          'image/webp',
        ].includes(row.media_type)
      ) {
        throw new MigrationOperationalError(
          'NEWS_TARGET_OBJECT_INVALID',
          'News target object has an incompatible owner, media type, or lifecycle',
        )
      }
      const sizeBytes = Number(row.size_bytes)
      if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0) {
        throw new MigrationOperationalError(
          'NEWS_TARGET_OBJECT_SIZE_INVALID',
          'News target object has an invalid byte size',
        )
      }
      return {
        kind: 'stored-object',
        municipalityId: row.municipality_id,
        ownerFeature: 'news',
        objectKey: row.object_key,
        originalName: row.original_name,
        mediaType: row.media_type as Extract<
          NewsMigrationValue,
          { readonly kind: 'stored-object' }
        >['mediaType'],
        sizeBytes,
        sha256: row.sha256,
        state: 'ready',
        createdAt: timestamp(row.created_at),
        readyAt: timestamp(row.ready_at),
      }
    }
    case 'article': {
      const row = (
        await client.query<{
          slug: string
          title: string
          teaser: string
          category_id: string
          body: unknown
          body_html: string
          cover_object_id: string | null
          state: string
          published_at: Date | string | null
          is_pinned: boolean
          is_highlighted: boolean
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select slug, title, teaser, category_id::text, body,
                        body_html, cover_object_id::text, state::text,
                        published_at, is_pinned, is_highlighted, created_at,
                        updated_at
                 from news_articles where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      if (!['draft', 'published'].includes(row.state)) {
        throw new MigrationOperationalError(
          'NEWS_TARGET_ARTICLE_STATE_INVALID',
          'Imported News article has an unsupported target state',
        )
      }
      return {
        kind: 'article',
        slug: row.slug,
        title: row.title,
        teaser: row.teaser,
        categoryId: row.category_id,
        body: row.body as JsonValue,
        bodyHtml: row.body_html,
        coverObjectId: row.cover_object_id,
        state: row.state as 'draft' | 'published',
        publishedAt: nullableTimestamp(row.published_at),
        isPinned: row.is_pinned,
        isHighlighted: row.is_highlighted,
        createdAt: timestamp(row.created_at),
        updatedAt: timestamp(row.updated_at),
      }
    }
    case 'article-tag': {
      const row = (
        await client.query<{ article_id: string; tag_id: string }>({
          text: `select article_id::text, tag_id::text
                 from news_article_tags
                 where article_id = $1 and tag_id = $2`,
          values: [value.articleId, value.tagId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'article-tag',
            articleId: row.article_id,
            tagId: row.tag_id,
          }
        : null
    }
    case 'gallery-item': {
      const row = (
        await client.query<{
          article_id: string
          object_id: string
          caption: string | null
          sort_order: number
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select article_id::text, object_id::text, caption, sort_order,
                        created_at, updated_at
                 from news_article_gallery_items where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'gallery-item',
            articleId: row.article_id,
            objectId: row.object_id,
            caption: row.caption,
            sortOrder: row.sort_order,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
          }
        : null
    }
    case 'inline-image': {
      const row = (
        await client.query<{ article_id: string; object_id: string }>({
          text: `select article_id::text, object_id::text
                 from news_article_inline_images
                 where article_id = $1 and object_id = $2`,
          values: [value.articleId, value.objectId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'inline-image',
            articleId: row.article_id,
            objectId: row.object_id,
          }
        : null
    }
    case 'article-document': {
      const row = (
        await client.query<{ article_id: string; document_id: string }>({
          text: `select article_id::text, document_id::text
                 from news_article_documents
                 where article_id = $1 and document_id = $2`,
          values: [value.articleId, value.documentId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'article-document',
            articleId: row.article_id,
            documentId: row.document_id,
          }
        : null
    }
  }
}

const same = (left: NewsMigrationValue, right: NewsMigrationValue): boolean =>
  checksumJson(left as unknown as JsonValue) ===
  checksumJson(right as unknown as JsonValue)

export const writeNewsTargetRecord = async (
  client: Client,
  record: RecordValue,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const existing = await readTargetValue(client, record)
  if (existing && same(existing, record.value)) return 'unchanged'
  if (existing?.kind === 'stored-object') {
    throw new MigrationOperationalError(
      'NEWS_TARGET_OBJECT_CONFLICT',
      'Existing immutable News object metadata disagrees with the plan',
    )
  }
  const outcome = existing ? 'updated' : 'inserted'
  const value = record.value
  switch (value.kind) {
    case 'category':
      await client.query({
        text: `insert into news_categories
                 (id, slug, label, description, color, is_active, created_at,
                  updated_at)
               values ($1,$2,$3,$4,$5,$6,$7::timestamptz,$8::timestamptz)
               on conflict (id) do update set slug=excluded.slug,
                 label=excluded.label, description=excluded.description,
                 color=excluded.color, is_active=excluded.is_active,
                 created_at=excluded.created_at, updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.slug,
          value.label,
          value.description,
          value.color,
          value.isActive,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return outcome
    case 'tag':
      await client.query({
        text: `insert into news_tags
                 (id, slug, label, color, created_at, updated_at)
               values ($1,$2,$3,$4,$5::timestamptz,$6::timestamptz)
               on conflict (id) do update set slug=excluded.slug,
                 label=excluded.label, color=excluded.color,
                 created_at=excluded.created_at, updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.slug,
          value.label,
          value.color,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return outcome
    case 'stored-object':
      await client.query({
        text: `insert into stored_objects
                 (id, municipality_id, owner_feature, object_key, original_name,
                  media_type, size_bytes, sha256, state, created_at, ready_at,
                  retired_at, deleted_at)
               values ($1,$2,'news',$3,$4,$5,$6,$7,'ready',$8::timestamptz,
                       $9::timestamptz,null,null)`,
        values: [
          record.targetId,
          value.municipalityId,
          value.objectKey,
          value.originalName,
          value.mediaType,
          value.sizeBytes,
          value.sha256,
          value.createdAt,
          value.readyAt,
        ],
      })
      return outcome
    case 'article':
      await client.query({
        text: `insert into news_articles
                 (id, slug, title, teaser, category_id, body, body_html,
                  cover_object_id, state, published_at, is_pinned,
                  is_highlighted, created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10::timestamptz,
                       $11,$12,$13::timestamptz,$14::timestamptz)
               on conflict (id) do update set slug=excluded.slug,
                 title=excluded.title, teaser=excluded.teaser,
                 category_id=excluded.category_id, body=excluded.body,
                 body_html=excluded.body_html,
                 cover_object_id=excluded.cover_object_id,
                 state=excluded.state, published_at=excluded.published_at,
                 is_pinned=excluded.is_pinned,
                 is_highlighted=excluded.is_highlighted,
                 created_at=excluded.created_at, updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.slug,
          value.title,
          value.teaser,
          value.categoryId,
          JSON.stringify(value.body),
          value.bodyHtml,
          value.coverObjectId,
          value.state,
          value.publishedAt,
          value.isPinned,
          value.isHighlighted,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return outcome
    case 'article-tag':
      await client.query({
        text: `insert into news_article_tags (article_id, tag_id)
               values ($1,$2) on conflict (article_id, tag_id) do nothing`,
        values: [value.articleId, value.tagId],
      })
      return outcome
    case 'gallery-item':
      await client.query({
        text: `insert into news_article_gallery_items
                 (id, article_id, object_id, caption, sort_order, created_at,
                  updated_at)
               values ($1,$2,$3,$4,$5,$6::timestamptz,$7::timestamptz)
               on conflict (id) do update set article_id=excluded.article_id,
                 object_id=excluded.object_id, caption=excluded.caption,
                 sort_order=excluded.sort_order,
                 created_at=excluded.created_at, updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.articleId,
          value.objectId,
          value.caption,
          value.sortOrder,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return outcome
    case 'inline-image':
      await client.query({
        text: `insert into news_article_inline_images (article_id, object_id)
               values ($1,$2) on conflict (article_id, object_id) do nothing`,
        values: [value.articleId, value.objectId],
      })
      return outcome
    case 'article-document':
      await client.query({
        text: `insert into news_article_documents (article_id, document_id)
               values ($1,$2) on conflict (article_id, document_id) do nothing`,
        values: [value.articleId, value.documentId],
      })
      return outcome
  }
}

export const readNewsTargetRecord = readTargetValue
