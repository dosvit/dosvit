import type { Client, QueryResultRow } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { BroadcastsMigrationValue } from './broadcasts-model'

type VideoValue = Extract<
  BroadcastsMigrationValue,
  { readonly kind: 'broadcast-video' }
>
type AboutValue = Extract<
  BroadcastsMigrationValue,
  { readonly kind: 'broadcast-about' }
>
type ObjectValue = Extract<
  BroadcastsMigrationValue,
  { readonly kind: 'stored-object' }
>

export type BroadcastsVideoTargetValue = Omit<VideoValue, 'legacyVideoId'>
export type BroadcastsAboutTargetValue = Omit<
  AboutValue,
  'legacyAboutId' | 'legacyTranslationId'
>
export type BroadcastsObjectTargetValue = Omit<ObjectValue, 'legacyFileId'>

type VideoRow = QueryResultRow & {
  readonly id: string
  readonly kind: VideoValue['videoKind']
  readonly state: VideoValue['state']
  readonly title: string
  readonly description: string | null
  readonly duration_label: string | null
  readonly youtube_video_id: string
  readonly event_at: Date | string
  readonly session_id: string | null
  readonly convocation_id: string | null
  readonly cover_object_id: string | null
  readonly created_at: Date | string
  readonly updated_at: Date | string
  readonly archived_at: Date | string | null
}

type AboutRow = QueryResultRow & {
  readonly kind: AboutValue['aboutKind']
  readonly body_json: unknown
  readonly body_html: string
  readonly created_at: Date | string
  readonly updated_at: Date | string
}

type ObjectRow = QueryResultRow & {
  readonly id: string
  readonly municipality_id: string
  readonly owner_feature: string
  readonly object_key: string
  readonly original_name: string
  readonly media_type: string
  readonly size_bytes: string | number
  readonly sha256: string
  readonly state: string
  readonly created_at: Date | string
  readonly ready_at: Date | string | null
}

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'BROADCASTS_TARGET_TIMESTAMP_INVALID',
      'Broadcasts target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

export const expectedBroadcastsVideoTargetValue = (
  value: VideoValue,
): BroadcastsVideoTargetValue => ({
  kind: 'broadcast-video',
  videoKind: value.videoKind,
  state: value.state,
  title: value.title,
  description: value.description,
  durationLabel: value.durationLabel,
  youtubeVideoId: value.youtubeVideoId,
  eventAt: value.eventAt,
  sessionId: value.sessionId,
  convocationId: value.convocationId,
  coverObjectId: value.coverObjectId,
  createdAt: value.createdAt,
  updatedAt: value.updatedAt,
  archivedAt: value.archivedAt,
})

export const expectedBroadcastsAboutTargetValue = (
  value: AboutValue,
): BroadcastsAboutTargetValue => ({
  kind: 'broadcast-about',
  aboutKind: value.aboutKind,
  body: value.body,
  bodyHtml: value.bodyHtml,
  createdAt: value.createdAt,
  updatedAt: value.updatedAt,
})

export const expectedBroadcastsObjectTargetValue = (
  value: ObjectValue,
): BroadcastsObjectTargetValue => ({
  kind: 'stored-object',
  municipalityId: value.municipalityId,
  ownerFeature: 'broadcasts',
  objectKey: value.objectKey,
  originalName: value.originalName,
  mediaType: value.mediaType,
  sizeBytes: value.sizeBytes,
  sha256: value.sha256,
  state: 'ready',
  createdAt: value.createdAt,
  readyAt: value.readyAt,
})

const videoValue = (row: VideoRow): BroadcastsVideoTargetValue => {
  if (row.archived_at !== null) {
    throw new MigrationOperationalError(
      'BROADCASTS_TARGET_ARCHIVE_STATE_INVALID',
      'Imported Broadcasts target row unexpectedly has an archive timestamp',
    )
  }
  return {
    kind: 'broadcast-video',
    videoKind: row.kind,
    state: row.state,
    title: row.title,
    description: row.description,
    durationLabel: row.duration_label,
    youtubeVideoId: row.youtube_video_id,
    eventAt: timestamp(row.event_at),
    sessionId: row.session_id,
    convocationId: row.convocation_id,
    coverObjectId: row.cover_object_id,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
    archivedAt: null,
  }
}

const aboutValue = (row: AboutRow): BroadcastsAboutTargetValue => ({
  kind: 'broadcast-about',
  aboutKind: row.kind,
  body: row.body_json as JsonValue,
  bodyHtml: row.body_html,
  createdAt: timestamp(row.created_at),
  updatedAt: timestamp(row.updated_at),
})

const objectValue = (row: ObjectRow): BroadcastsObjectTargetValue => {
  const sizeBytes = Number(row.size_bytes)
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0) {
    throw new MigrationOperationalError(
      'BROADCASTS_TARGET_OBJECT_SIZE_INVALID',
      'Broadcasts target object contains an invalid byte size',
    )
  }
  if (
    row.owner_feature !== 'broadcasts' ||
    row.state !== 'ready' ||
    row.ready_at === null ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(row.media_type)
  ) {
    throw new MigrationOperationalError(
      'BROADCASTS_TARGET_OBJECT_STATE_INVALID',
      'Broadcasts target object has invalid ownership, media, or lifecycle state',
    )
  }
  return {
    kind: 'stored-object',
    municipalityId: row.municipality_id,
    ownerFeature: 'broadcasts',
    objectKey: row.object_key,
    originalName: row.original_name,
    mediaType: row.media_type as ObjectValue['mediaType'],
    sizeBytes,
    sha256: row.sha256,
    state: 'ready',
    createdAt: timestamp(row.created_at),
    readyAt: timestamp(row.ready_at),
  }
}

const readVideo = async (
  client: Client,
  targetId: string,
): Promise<BroadcastsVideoTargetValue | null> => {
  const row = (
    await client.query<VideoRow>({
      text: `select id::text, kind::text, state::text, title, description,
                    duration_label, youtube_video_id, event_at,
                    session_id::text, convocation_id::text,
                    cover_object_id::text, created_at, updated_at, archived_at
             from broadcast_videos where id = $1`,
      values: [targetId],
    })
  ).rows[0]
  return row ? videoValue(row) : null
}

const readAbout = async (
  client: Client,
  kind: AboutValue['aboutKind'],
): Promise<BroadcastsAboutTargetValue | null> => {
  const row = (
    await client.query<AboutRow>({
      text: `select kind::text, body_json, body_html, created_at, updated_at
             from broadcast_about_sections where kind = $1`,
      values: [kind],
    })
  ).rows[0]
  return row ? aboutValue(row) : null
}

const readObject = async (
  client: Client,
  targetId: string,
): Promise<BroadcastsObjectTargetValue | null> => {
  const row = (
    await client.query<ObjectRow>({
      text: `select id::text, municipality_id::text, owner_feature, object_key,
                    original_name, media_type, size_bytes::text, sha256,
                    state::text, created_at, ready_at
             from stored_objects where id = $1`,
      values: [targetId],
    })
  ).rows[0]
  return row ? objectValue(row) : null
}

const sameValue = (left: unknown, right: unknown): boolean =>
  checksumJson(left as JsonValue) === checksumJson(right as JsonValue)

export const writeBroadcastsTargetRecord = async (
  client: Client,
  record: MigrationRecord<BroadcastsMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const value = record.value
  if (value.kind === 'stored-object') {
    const current = await readObject(client, record.targetId)
    const expected = expectedBroadcastsObjectTargetValue(value)
    if (current && sameValue(current, expected)) return 'unchanged'
    await client.query({
      text: `insert into stored_objects
               (id, municipality_id, owner_feature, object_key, original_name,
                media_type, size_bytes, sha256, state, created_at, ready_at,
                retired_at, deleted_at)
             values ($1, $2, 'broadcasts', $3, $4, $5, $6, $7, 'ready',
                     $8::timestamptz, $9::timestamptz, null, null)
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
               retired_at = null,
               deleted_at = null`,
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
    return current ? 'updated' : 'inserted'
  }
  if (value.kind === 'broadcast-video') {
    const current = await readVideo(client, record.targetId)
    const expected = expectedBroadcastsVideoTargetValue(value)
    if (current && sameValue(current, expected)) return 'unchanged'
    await client.query({
      text: `insert into broadcast_videos
               (id, kind, state, title, description, duration_label,
                youtube_video_id, event_at, session_id, convocation_id,
                cover_object_id, created_at, updated_at, archived_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz, $9, $10,
                     $11, $12::timestamptz, $13::timestamptz,
                     $14::timestamptz)
             on conflict (id) do update set
               kind = excluded.kind,
               state = excluded.state,
               title = excluded.title,
               description = excluded.description,
               duration_label = excluded.duration_label,
               youtube_video_id = excluded.youtube_video_id,
               event_at = excluded.event_at,
               session_id = excluded.session_id,
               convocation_id = excluded.convocation_id,
               cover_object_id = excluded.cover_object_id,
               created_at = excluded.created_at,
               updated_at = excluded.updated_at,
               archived_at = excluded.archived_at`,
      values: [
        record.targetId,
        value.videoKind,
        value.state,
        value.title,
        value.description,
        value.durationLabel,
        value.youtubeVideoId,
        value.eventAt,
        value.sessionId,
        value.convocationId,
        value.coverObjectId,
        value.createdAt,
        value.updatedAt,
        value.archivedAt,
      ],
    })
    return current ? 'updated' : 'inserted'
  }

  const current = await readAbout(client, value.aboutKind)
  const expected = expectedBroadcastsAboutTargetValue(value)
  if (current && sameValue(current, expected)) return 'unchanged'
  await client.query({
    text: `insert into broadcast_about_sections
             (kind, body_json, body_html, created_at, updated_at)
           values ($1, $2::jsonb, $3, $4::timestamptz, $5::timestamptz)
           on conflict (kind) do update set
             body_json = excluded.body_json,
             body_html = excluded.body_html,
             created_at = excluded.created_at,
             updated_at = excluded.updated_at`,
    values: [
      value.aboutKind,
      JSON.stringify(value.body),
      value.bodyHtml,
      value.createdAt,
      value.updatedAt,
    ],
  })
  return current ? 'updated' : 'inserted'
}

export const readAllBroadcastsTargetValues = async (
  client: Client,
): Promise<{
  readonly videos: readonly {
    readonly targetId: string
    readonly value: BroadcastsVideoTargetValue
  }[]
  readonly abouts: readonly BroadcastsAboutTargetValue[]
  readonly objects: readonly {
    readonly targetId: string
    readonly value: BroadcastsObjectTargetValue
  }[]
}> => {
  const videos = await client.query<VideoRow>(
    `select id::text, kind::text, state::text, title, description,
            duration_label, youtube_video_id, event_at, session_id::text,
            convocation_id::text, cover_object_id::text, created_at,
            updated_at, archived_at from broadcast_videos`,
  )
  const abouts = await client.query<AboutRow>(
    `select kind::text, body_json, body_html, created_at, updated_at
     from broadcast_about_sections`,
  )
  const objects = await client.query<ObjectRow>(
    `select id::text, municipality_id::text, owner_feature, object_key,
            original_name, media_type, size_bytes::text, sha256, state::text,
            created_at, ready_at from stored_objects
     where owner_feature = 'broadcasts'`,
  )
  return {
    videos: videos.rows.map((row) => ({
      targetId: row.id,
      value: videoValue(row),
    })),
    abouts: abouts.rows.map(aboutValue),
    objects: objects.rows.map((row) => ({
      targetId: row.id,
      value: objectValue(row),
    })),
  }
}
