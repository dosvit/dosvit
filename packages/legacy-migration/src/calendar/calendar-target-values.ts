import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { CalendarMigrationValue } from './calendar-model'

const canonicalTimestamp = (value: Date | string): string => {
  if (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u.test(value)
  ) {
    return value
  }
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'CALENDAR_TARGET_TIMESTAMP_INVALID',
      'Calendar target contains an invalid timestamp',
    )
  }
  return parsed
    .toISOString()
    .replace(/\.\d{3}Z$/u, (fraction) => fraction.replace('Z', '000Z'))
}

const timeSelect = (column: string): string =>
  `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`

const same = (
  left: CalendarMigrationValue,
  right: CalendarMigrationValue,
): boolean =>
  checksumJson(left as unknown as JsonValue) ===
  checksumJson(right as unknown as JsonValue)

export const readCalendarTargetValue = async (
  client: Client,
  record: MigrationRecord<CalendarMigrationValue>,
): Promise<CalendarMigrationValue | null> => {
  const expected = record.value
  switch (expected.kind) {
    case 'calendar-mapping-evidence':
      return expected
    case 'calendar-type':
    case 'calendar-tag': {
      const table =
        expected.kind === 'calendar-type'
          ? 'calendar_event_types'
          : 'calendar_event_tags'
      const row = (
        await client.query<{
          readonly slug: string
          readonly label: string
          readonly color: string
          readonly is_active: boolean
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select slug, label, color, is_active,
                   ${timeSelect('created_at')} as created_at,
                   ${timeSelect('updated_at')} as updated_at
                 from ${table} where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            slug: row.slug,
            label: row.label,
            color: row.color,
            isActive: row.is_active,
            createdAt: canonicalTimestamp(row.created_at),
            updatedAt: canonicalTimestamp(row.updated_at),
          }
        : null
    }
    case 'calendar-stored-object': {
      const row = (
        await client.query<{
          readonly owner_feature: string
          readonly object_key: string
          readonly original_name: string
          readonly media_type: string
          readonly size_bytes: string | number
          readonly sha256: string
          readonly state: string
          readonly created_at: string
          readonly ready_at: string | null
        }>({
          text: `select owner_feature, object_key, original_name, media_type,
                        size_bytes, sha256, state,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('ready_at')} as ready_at
                 from stored_objects where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      if (
        row.owner_feature !== 'calendar' ||
        row.state !== 'ready' ||
        row.ready_at === null
      ) {
        throw new MigrationOperationalError(
          'CALENDAR_TARGET_OBJECT_INVALID',
          'Calendar target object is not Calendar-owned and ready',
        )
      }
      return {
        kind: expected.kind,
        sourceKind: expected.sourceKind,
        originalName: row.original_name,
        mediaType: row.media_type,
        sizeBytes: Number(row.size_bytes),
        sha256: row.sha256,
        objectKey: row.object_key,
        createdAt: canonicalTimestamp(row.created_at),
        readyAt: canonicalTimestamp(row.ready_at),
      }
    }
    case 'calendar-event': {
      const row = (
        await client.query<{
          readonly state: 'draft' | 'published' | 'archived'
          readonly slug: string
          readonly type_id: string
          readonly sort_order: number | null
          readonly title: string
          readonly start_at: string
          readonly end_at: string
          readonly community_structure_unit_id: string | null
          readonly enterprise_id: string | null
          readonly territorial_unit_id: string | null
          readonly address: CalendarMigrationValue extends {
            kind: 'calendar-event'
            address: infer Value
          }
            ? Value
            : never
          readonly registration_url: string | null
          readonly body_json: JsonValue
          readonly body_html: string
          readonly cover_object_id: string | null
          readonly news_tag_id: string | null
          readonly document_tag_id: string | null
          readonly created_at: string
          readonly updated_at: string
          readonly archived_at: string | null
        }>({
          text: `select state, slug, type_id::text, sort_order, title,
                        ${timeSelect('start_at')} as start_at,
                        ${timeSelect('end_at')} as end_at,
                        community_structure_unit_id::text,
                        enterprise_id::text, territorial_unit_id::text,
                        address, registration_url, body_json, body_html,
                        cover_object_id::text, news_tag_id::text,
                        document_tag_id::text,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at,
                        ${timeSelect('archived_at')} as archived_at
                 from calendar_events where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row || row.state === 'archived') return null
      return {
        kind: expected.kind,
        state: row.state,
        slug: row.slug,
        typeId: row.type_id,
        sortOrder: row.sort_order,
        title: row.title,
        startAt: canonicalTimestamp(row.start_at),
        endAt: canonicalTimestamp(row.end_at),
        communityStructureUnitId: row.community_structure_unit_id,
        enterpriseId: row.enterprise_id,
        territorialUnitId: row.territorial_unit_id,
        address: row.address,
        sourceAddressCityId: expected.sourceAddressCityId,
        registrationUrl: row.registration_url,
        body: row.body_json,
        bodyHtml: row.body_html,
        sourceDescriptionSha256: expected.sourceDescriptionSha256,
        coverObjectId: row.cover_object_id,
        newsTagId: row.news_tag_id,
        documentTagId: row.document_tag_id,
        createdAt: canonicalTimestamp(row.created_at),
        updatedAt: canonicalTimestamp(row.updated_at),
        archivedAt: null,
      }
    }
    case 'calendar-event-tag': {
      const row = (
        await client.query({
          text: `select 1 from calendar_event_tag_links
                 where event_id = $1 and tag_id = $2`,
          values: [expected.eventId, expected.tagId],
        })
      ).rows[0]
      return row ? expected : null
    }
    case 'calendar-gallery-item':
    case 'calendar-attachment': {
      const table =
        expected.kind === 'calendar-gallery-item'
          ? 'calendar_event_gallery_items'
          : 'calendar_event_attachments'
      const textColumn =
        expected.kind === 'calendar-gallery-item' ? 'caption' : 'title'
      const row = (
        await client.query<{
          readonly event_id: string
          readonly object_id: string
          readonly text_value: string | null
          readonly sort_order: number
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select event_id::text, object_id::text,
                        ${textColumn} as text_value, sort_order,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from ${table} where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      const common = {
        eventId: row.event_id,
        objectId: row.object_id,
        sortOrder: row.sort_order,
        createdAt: canonicalTimestamp(row.created_at),
        updatedAt: canonicalTimestamp(row.updated_at),
      }
      return expected.kind === 'calendar-gallery-item'
        ? { kind: expected.kind, ...common, caption: row.text_value }
        : { kind: expected.kind, ...common, title: row.text_value }
    }
    case 'calendar-inline-image': {
      const row = (
        await client.query({
          text: `select 1 from calendar_event_inline_images
                 where event_id = $1 and object_id = $2`,
          values: [expected.eventId, expected.objectId],
        })
      ).rows[0]
      return row ? expected : null
    }
  }
}

export const writeCalendarTargetRecord = async (
  client: Client,
  record: MigrationRecord<CalendarMigrationValue>,
  municipalityId: string,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const before = await readCalendarTargetValue(client, record)
  if (before && same(before, record.value)) return 'unchanged'
  const outcome = before ? 'updated' : 'inserted'
  const value = record.value
  switch (value.kind) {
    case 'calendar-mapping-evidence':
      return 'unchanged'
    case 'calendar-type':
    case 'calendar-tag': {
      const table =
        value.kind === 'calendar-type'
          ? 'calendar_event_types'
          : 'calendar_event_tags'
      await client.query({
        text: `insert into ${table}
                 (id, slug, label, color, is_active, created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6::timestamptz,$7::timestamptz)
               on conflict (id) do update set slug=excluded.slug,
                 label=excluded.label, color=excluded.color,
                 is_active=excluded.is_active, created_at=excluded.created_at,
                 updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.slug,
          value.label,
          value.color,
          value.isActive,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return outcome
    }
    case 'calendar-stored-object':
      await client.query({
        text: `insert into stored_objects
                 (id, municipality_id, owner_feature, object_key,
                  original_name, media_type, size_bytes, sha256, state,
                  created_at, ready_at, retired_at, deleted_at)
               values ($1,$2,'calendar',$3,$4,$5,$6,$7,'ready',
                       $8::timestamptz,$9::timestamptz,null,null)
               on conflict (id) do update set municipality_id=excluded.municipality_id,
                 owner_feature=excluded.owner_feature,
                 object_key=excluded.object_key,
                 original_name=excluded.original_name,
                 media_type=excluded.media_type,
                 size_bytes=excluded.size_bytes, sha256=excluded.sha256,
                 state=excluded.state, created_at=excluded.created_at,
                 ready_at=excluded.ready_at, retired_at=null, deleted_at=null`,
        values: [
          record.targetId,
          municipalityId,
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
    case 'calendar-event':
      await client.query({
        text: `insert into calendar_events
          (id, state, slug, type_id, sort_order, title, start_at, end_at,
           community_structure_unit_id, enterprise_id, territorial_unit_id,
           address, registration_url, body_json, body_html, cover_object_id,
           news_tag_id, document_tag_id, created_at, updated_at, archived_at)
          values ($1,$2,$3,$4,$5,$6,$7::timestamptz,$8::timestamptz,
                  $9,$10,$11,$12::jsonb,$13,$14::jsonb,$15,$16,$17,$18,
                  $19::timestamptz,$20::timestamptz,null)
          on conflict (id) do update set state=excluded.state,
            slug=excluded.slug, type_id=excluded.type_id,
            sort_order=excluded.sort_order, title=excluded.title,
            start_at=excluded.start_at, end_at=excluded.end_at,
            community_structure_unit_id=excluded.community_structure_unit_id,
            enterprise_id=excluded.enterprise_id,
            territorial_unit_id=excluded.territorial_unit_id,
            address=excluded.address, registration_url=excluded.registration_url,
            body_json=excluded.body_json, body_html=excluded.body_html,
            cover_object_id=excluded.cover_object_id,
            news_tag_id=excluded.news_tag_id,
            document_tag_id=excluded.document_tag_id,
            created_at=excluded.created_at, updated_at=excluded.updated_at,
            archived_at=null`,
        values: [
          record.targetId,
          value.state,
          value.slug,
          value.typeId,
          value.sortOrder,
          value.title,
          value.startAt,
          value.endAt,
          value.communityStructureUnitId,
          value.enterpriseId,
          value.territorialUnitId,
          value.address ? JSON.stringify(value.address) : null,
          value.registrationUrl,
          JSON.stringify(value.body),
          value.bodyHtml,
          value.coverObjectId,
          value.newsTagId,
          value.documentTagId,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return outcome
    case 'calendar-event-tag':
      await client.query({
        text: `insert into calendar_event_tag_links (event_id, tag_id)
               values ($1,$2) on conflict (event_id, tag_id) do nothing`,
        values: [value.eventId, value.tagId],
      })
      return outcome
    case 'calendar-gallery-item':
    case 'calendar-attachment': {
      const gallery = value.kind === 'calendar-gallery-item'
      const table = gallery
        ? 'calendar_event_gallery_items'
        : 'calendar_event_attachments'
      const textColumn = gallery ? 'caption' : 'title'
      const textValue = gallery ? value.caption : value.title
      await client.query({
        text: `insert into ${table}
                 (id, event_id, object_id, ${textColumn}, sort_order,
                  created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6::timestamptz,$7::timestamptz)
               on conflict (id) do update set event_id=excluded.event_id,
                 object_id=excluded.object_id,
                 ${textColumn}=excluded.${textColumn},
                 sort_order=excluded.sort_order,
                 created_at=excluded.created_at,
                 updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.eventId,
          value.objectId,
          textValue,
          value.sortOrder,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return outcome
    }
    case 'calendar-inline-image':
      await client.query({
        text: `insert into calendar_event_inline_images (event_id, object_id)
               values ($1,$2) on conflict (event_id, object_id) do nothing`,
        values: [value.eventId, value.objectId],
      })
      return outcome
  }
}
