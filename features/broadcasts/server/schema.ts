import type {
  BroadcastVideoKind,
  BroadcastVideoState,
} from '@dosvit/contracts/broadcasts'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import {
  documentConvocations,
  documentSessions,
} from '@dosvit/documents/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  check,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const broadcastVideoKind = pgEnum('broadcast_video_kind', [
  'board_meeting',
  'surveillance',
] as const satisfies readonly [BroadcastVideoKind, BroadcastVideoKind])

export const broadcastVideoState = pgEnum('broadcast_video_state', [
  'draft',
  'published',
  'archived',
] as const satisfies readonly [
  BroadcastVideoState,
  BroadcastVideoState,
  BroadcastVideoState,
])

export const broadcastVideos = pgTable(
  'broadcast_videos',
  {
    id: uuid().primaryKey(),
    kind: broadcastVideoKind().notNull(),
    state: broadcastVideoState().notNull(),
    title: varchar({ length: 100 }).notNull(),
    description: varchar({ length: 300 }),
    durationLabel: varchar({ length: 50 }),
    youtubeVideoId: varchar({ length: 11 }).notNull(),
    eventAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    sessionId: uuid().references(() => documentSessions.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    convocationId: uuid().references(() => documentConvocations.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    coverObjectId: uuid().references(() => storedObjects.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    index('broadcast_videos_public_board_index').on(
      table.state,
      table.eventAt,
      table.id,
    ),
    index('broadcast_videos_public_surveillance_index').on(
      table.state,
      table.createdAt,
      table.id,
    ),
    index('broadcast_videos_admin_index').on(
      table.state,
      table.updatedAt,
      table.id,
    ),
    index('broadcast_videos_session_index').on(table.sessionId, table.id),
    index('broadcast_videos_convocation_index').on(
      table.convocationId,
      table.id,
    ),
    uniqueIndex('broadcast_videos_cover_object_unique').on(table.coverObjectId),
    check(
      'broadcast_videos_title_check',
      sql`length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'broadcast_videos_description_check',
      sql`${table.description} is null or (length(btrim(${table.description})) > 0 and ${table.description} = btrim(${table.description}))`,
    ),
    check(
      'broadcast_videos_duration_check',
      sql`${table.durationLabel} is null or (length(btrim(${table.durationLabel})) > 0 and ${table.durationLabel} = btrim(${table.durationLabel}))`,
    ),
    check(
      'broadcast_videos_youtube_id_check',
      sql`${table.youtubeVideoId} ~ '^[A-Za-z0-9_-]{11}$'`,
    ),
    check(
      'broadcast_videos_governance_check',
      sql`${table.kind} <> 'surveillance' or (${table.sessionId} is null and ${table.convocationId} is null)`,
    ),
    check(
      'broadcast_videos_archive_state_check',
      sql`(
        (${table.state} = 'archived' and ${table.archivedAt} is not null)
        or
        (${table.state} <> 'archived' and ${table.archivedAt} is null)
      )`,
    ),
  ],
)

export const broadcastAboutSections = pgTable(
  'broadcast_about_sections',
  {
    kind: broadcastVideoKind().primaryKey(),
    body: jsonb('body_json').$type<TiptapDocument>().notNull(),
    bodyHtml: text().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'broadcast_about_sections_body_check',
      sql`jsonb_typeof(${table.body}) = 'object'`,
    ),
    check(
      'broadcast_about_sections_html_size_check',
      sql`octet_length(${table.bodyHtml}) <= 1000000`,
    ),
  ],
)
