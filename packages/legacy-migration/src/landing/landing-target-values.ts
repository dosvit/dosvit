import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type {
  LandingMigrationValue,
  LandingSettingsValue,
} from './landing-model'

type LandingRecord = MigrationRecord<LandingMigrationValue>

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'LANDING_TARGET_TIMESTAMP_INVALID',
      'Landing target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

export const readLandingTargetRecord = async (
  client: Client,
  record: LandingRecord,
): Promise<LandingMigrationValue | null> => {
  const value = record.value
  switch (value.kind) {
    case 'settings': {
      const row = (
        await client.query<{
          singleton: boolean
          emblem_size: LandingSettingsValue['emblemSize']
          title_size: LandingSettingsValue['titleSize']
          emblem_alignment: LandingSettingsValue['emblemAlignment']
          identity_surface: LandingSettingsValue['identitySurface']
          informers_surface: LandingSettingsValue['informersSurface']
          cover_mode: LandingSettingsValue['coverMode']
          cover_object_id: string | null
          show_community_head: boolean
          informer_size: LandingSettingsValue['informerSize']
          informer_cards_have_background: boolean
          welcome_enabled: boolean
          welcome_text: string | null
          shortcut_corner: LandingSettingsValue['shortcutCorner']
          shortcut_shape: LandingSettingsValue['shortcutShape']
          shortcut_size: LandingSettingsValue['shortcutSize']
          youtube_video_id: string | null
          created_at: Date | string
          updated_at: Date | string
        }>(`select singleton, emblem_size::text, title_size::text,
                    emblem_alignment::text, identity_surface::text,
                    informers_surface::text, cover_mode::text,
                    cover_object_id::text, show_community_head,
                    informer_size::text, informer_cards_have_background,
                    welcome_enabled, welcome_text, shortcut_corner::text,
                    shortcut_shape::text, shortcut_size::text,
                    youtube_video_id, created_at, updated_at
             from landing_settings where singleton = true`)
      ).rows[0]
      return row
        ? {
            kind: 'settings',
            singleton: true,
            emblemSize: row.emblem_size,
            titleSize: row.title_size,
            emblemAlignment: row.emblem_alignment,
            identitySurface: row.identity_surface,
            informersSurface: row.informers_surface,
            coverMode: row.cover_mode,
            coverObjectId: row.cover_object_id,
            showCommunityHead: row.show_community_head,
            informerSize: row.informer_size,
            informerCardsHaveBackground: row.informer_cards_have_background,
            welcomeEnabled: row.welcome_enabled,
            welcomeText: row.welcome_text,
            shortcutCorner: row.shortcut_corner,
            shortcutShape: row.shortcut_shape,
            shortcutSize: row.shortcut_size,
            youtubeVideoId: row.youtube_video_id,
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
          size_bytes: string
          sha256: string
          state: string
          created_at: Date | string
          ready_at: Date | string | null
          retired_at: Date | string | null
          deleted_at: Date | string | null
        }>({
          text: `select municipality_id::text, owner_feature, object_key,
                        original_name, media_type, size_bytes::text, sha256,
                        state::text, created_at, ready_at, retired_at, deleted_at
                 from stored_objects where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      if (
        row.owner_feature !== 'landing' ||
        row.state !== 'ready' ||
        row.ready_at === null ||
        row.retired_at !== null ||
        row.deleted_at !== null
      ) {
        throw new MigrationOperationalError(
          'LANDING_TARGET_OBJECT_INVALID',
          'Landing target object has incompatible ownership or lifecycle',
        )
      }
      const sizeBytes = Number(row.size_bytes)
      if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0) {
        throw new MigrationOperationalError(
          'LANDING_TARGET_OBJECT_SIZE_INVALID',
          'Landing target object has an invalid byte size',
        )
      }
      return {
        kind: 'stored-object',
        municipalityId: row.municipality_id,
        ownerFeature: 'landing',
        objectKey: row.object_key,
        originalName: row.original_name,
        mediaType: row.media_type as Extract<
          LandingMigrationValue,
          { kind: 'stored-object' }
        >['mediaType'],
        sizeBytes,
        sha256: row.sha256,
        state: 'ready',
        createdAt: timestamp(row.created_at),
        readyAt: timestamp(row.ready_at),
      }
    }
    case 'gallery-item': {
      const row = (
        await client.query<{
          object_id: string
          alt_text: string | null
          sort_order: number
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select object_id::text, alt_text, sort_order, created_at, updated_at
                 from landing_gallery_items where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'gallery-item',
            objectId: row.object_id,
            altText: row.alt_text,
            sortOrder: row.sort_order,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
          }
        : null
    }
    case 'informer': {
      const row = (
        await client.query<{
          value: string
          title: string
          description: string | null
          sort_order: number
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select value, title, description, sort_order, created_at, updated_at
                 from landing_informers where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'informer',
            value: row.value,
            title: row.title,
            description: row.description,
            sortOrder: row.sort_order,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
          }
        : null
    }
    case 'shortcut': {
      const row = (
        await client.query<{
          feature_key: string
          sort_order: number
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select feature_key, sort_order, created_at, updated_at
                 from landing_shortcuts where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'shortcut',
            featureKey: row.feature_key,
            sortOrder: row.sort_order,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
          }
        : null
    }
    case 'section': {
      const row = (
        await client.query<{
          contribution_key: string
          sort_order: number
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select contribution_key::text, sort_order, created_at, updated_at
                 from landing_sections where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? ({
            kind: 'section',
            contributionKey: row.contribution_key,
            sortOrder: row.sort_order,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
          } as LandingMigrationValue)
        : null
    }
    case 'partner': {
      const row = (
        await client.query<{
          logo_object_id: string
          label: string
          url: string
          is_active: boolean
          sort_order: number
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select logo_object_id::text, label, url, is_active, sort_order,
                        created_at, updated_at
                 from landing_partners where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'partner',
            logoObjectId: row.logo_object_id,
            label: row.label,
            url: row.url,
            isActive: row.is_active,
            sortOrder: row.sort_order,
            origin: value.origin,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
          }
        : null
    }
    case 'useful-link': {
      const row = (
        await client.query<{
          title: string
          url: string
          is_active: boolean
          sort_order: number
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select title, url, is_active, sort_order, created_at, updated_at
                 from landing_useful_links where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'useful-link',
            title: row.title,
            url: row.url,
            isActive: row.is_active,
            sortOrder: row.sort_order,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
          }
        : null
    }
  }
}

const upsert = async (client: Client, record: LandingRecord): Promise<void> => {
  const value = record.value
  switch (value.kind) {
    case 'settings':
      await client.query({
        text: `insert into landing_settings
                 (singleton, emblem_size, title_size, emblem_alignment,
                  identity_surface, informers_surface, cover_mode,
                  cover_object_id, show_community_head, informer_size,
                  informer_cards_have_background, welcome_enabled, welcome_text,
                  shortcut_corner, shortcut_shape, shortcut_size,
                  youtube_video_id, created_at, updated_at)
               values (true,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
               on conflict (singleton) do update set
                 emblem_size=excluded.emblem_size, title_size=excluded.title_size,
                 emblem_alignment=excluded.emblem_alignment,
                 identity_surface=excluded.identity_surface,
                 informers_surface=excluded.informers_surface,
                 cover_mode=excluded.cover_mode,
                 cover_object_id=excluded.cover_object_id,
                 show_community_head=excluded.show_community_head,
                 informer_size=excluded.informer_size,
                 informer_cards_have_background=excluded.informer_cards_have_background,
                 welcome_enabled=excluded.welcome_enabled,
                 welcome_text=excluded.welcome_text,
                 shortcut_corner=excluded.shortcut_corner,
                 shortcut_shape=excluded.shortcut_shape,
                 shortcut_size=excluded.shortcut_size,
                 youtube_video_id=excluded.youtube_video_id,
                 created_at=excluded.created_at, updated_at=excluded.updated_at`,
        values: [
          value.emblemSize,
          value.titleSize,
          value.emblemAlignment,
          value.identitySurface,
          value.informersSurface,
          value.coverMode,
          value.coverObjectId,
          value.showCommunityHead,
          value.informerSize,
          value.informerCardsHaveBackground,
          value.welcomeEnabled,
          value.welcomeText,
          value.shortcutCorner,
          value.shortcutShape,
          value.shortcutSize,
          value.youtubeVideoId,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    case 'stored-object':
      await client.query({
        text: `insert into stored_objects
                 (id, municipality_id, owner_feature, object_key, original_name,
                  media_type, size_bytes, sha256, state, created_at, ready_at,
                  retired_at, deleted_at)
               values ($1,$2,'landing',$3,$4,$5,$6,$7,'ready',$8,$9,null,null)
               on conflict (id) do update set
                 municipality_id=excluded.municipality_id,
                 owner_feature=excluded.owner_feature, object_key=excluded.object_key,
                 original_name=excluded.original_name, media_type=excluded.media_type,
                 size_bytes=excluded.size_bytes, sha256=excluded.sha256,
                 state=excluded.state, created_at=excluded.created_at,
                 ready_at=excluded.ready_at, retired_at=null, deleted_at=null`,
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
      return
    case 'gallery-item':
      await client.query({
        text: `insert into landing_gallery_items
                 (id, object_id, alt_text, sort_order, created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6)
               on conflict (id) do update set object_id=excluded.object_id,
                 alt_text=excluded.alt_text, sort_order=excluded.sort_order,
                 created_at=excluded.created_at, updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.objectId,
          value.altText,
          value.sortOrder,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    case 'informer':
      await client.query({
        text: `insert into landing_informers
                 (id, value, title, description, sort_order, created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6,$7)
               on conflict (id) do update set value=excluded.value,
                 title=excluded.title, description=excluded.description,
                 sort_order=excluded.sort_order, created_at=excluded.created_at,
                 updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.value,
          value.title,
          value.description,
          value.sortOrder,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    case 'shortcut':
      await client.query({
        text: `insert into landing_shortcuts
                 (id, feature_key, sort_order, created_at, updated_at)
               values ($1,$2,$3,$4,$5)
               on conflict (id) do update set feature_key=excluded.feature_key,
                 sort_order=excluded.sort_order, created_at=excluded.created_at,
                 updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.featureKey,
          value.sortOrder,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    case 'section':
      await client.query({
        text: `insert into landing_sections
                 (id, contribution_key, sort_order, created_at, updated_at)
               values ($1,$2,$3,$4,$5)
               on conflict (id) do update set contribution_key=excluded.contribution_key,
                 sort_order=excluded.sort_order, created_at=excluded.created_at,
                 updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.contributionKey,
          value.sortOrder,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    case 'partner':
      await client.query({
        text: `insert into landing_partners
                 (id, logo_object_id, label, url, is_active, sort_order,
                  created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8)
               on conflict (id) do update set logo_object_id=excluded.logo_object_id,
                 label=excluded.label, url=excluded.url, is_active=excluded.is_active,
                 sort_order=excluded.sort_order, created_at=excluded.created_at,
                 updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.logoObjectId,
          value.label,
          value.url,
          value.isActive,
          value.sortOrder,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    case 'useful-link':
      await client.query({
        text: `insert into landing_useful_links
                 (id, title, url, is_active, sort_order, created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6,$7)
               on conflict (id) do update set title=excluded.title, url=excluded.url,
                 is_active=excluded.is_active, sort_order=excluded.sort_order,
                 created_at=excluded.created_at, updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.title,
          value.url,
          value.isActive,
          value.sortOrder,
          value.createdAt,
          value.updatedAt,
        ],
      })
  }
}

export const writeLandingTargetRecord = async (
  client: Client,
  record: LandingRecord,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readLandingTargetRecord(client, record)
  if (
    current !== null &&
    checksumJson(current as unknown as JsonValue) ===
      checksumJson(record.value as unknown as JsonValue)
  ) {
    return 'unchanged'
  }
  await upsert(client, record)
  return current === null ? 'inserted' : 'updated'
}
