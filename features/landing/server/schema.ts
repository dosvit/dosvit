import type {
  LandingContributionKey,
  LandingPublicAppearance,
} from '@dosvit/contracts/landing'
import { landingContributionKeys } from '@dosvit/contracts/landing'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

type EmblemSize = LandingPublicAppearance['emblemSize']
type TitleSize = LandingPublicAppearance['titleSize']
type Alignment = LandingPublicAppearance['emblemAlignment']
type ContentSurface = LandingPublicAppearance['identitySurface']
type CoverMode = LandingPublicAppearance['coverMode']
type InformerSize = LandingPublicAppearance['informerSize']
type ShortcutCorner = LandingPublicAppearance['shortcutCorner']
type ShortcutShape = LandingPublicAppearance['shortcutShape']
type ShortcutSize = LandingPublicAppearance['shortcutSize']

export const landingEmblemSize = pgEnum('landing_emblem_size', [
  'hidden',
  'small',
  'medium',
  'large',
] as const satisfies readonly [EmblemSize, EmblemSize, EmblemSize, EmblemSize])
export const landingTitleSize = pgEnum('landing_title_size', [
  'small',
  'medium',
  'large',
] as const satisfies readonly [TitleSize, TitleSize, TitleSize])
export const landingEmblemAlignment = pgEnum('landing_emblem_alignment', [
  'left',
  'center',
] as const satisfies readonly [Alignment, Alignment])
export const landingContentSurface = pgEnum('landing_content_surface', [
  'cover',
  'separate',
] as const satisfies readonly [ContentSurface, ContentSurface])
export const landingCoverMode = pgEnum('landing_cover_mode', [
  'single',
  'slider',
  'video',
] as const satisfies readonly [CoverMode, CoverMode, CoverMode])
export const landingInformerSize = pgEnum('landing_informer_size', [
  'small',
  'medium',
  'large',
] as const satisfies readonly [InformerSize, InformerSize, InformerSize])
export const landingShortcutCorner = pgEnum('landing_shortcut_corner', [
  'sharp',
  'medium',
  'rounded',
] as const satisfies readonly [ShortcutCorner, ShortcutCorner, ShortcutCorner])
export const landingShortcutShape = pgEnum('landing_shortcut_shape', [
  'square',
  'rectangular',
] as const satisfies readonly [ShortcutShape, ShortcutShape])
export const landingShortcutSize = pgEnum('landing_shortcut_size', [
  'small',
  'large',
] as const satisfies readonly [ShortcutSize, ShortcutSize])
export const landingContributionKey = pgEnum(
  'landing_contribution_key',
  landingContributionKeys as unknown as readonly [
    LandingContributionKey,
    ...LandingContributionKey[],
  ],
)

/**
 * The selected database is the municipality boundary. Landing tables never
 * carry a municipality discriminator and cannot query across municipalities.
 */
export const landingSettings = pgTable(
  'landing_settings',
  {
    singleton: boolean().default(true).primaryKey(),
    emblemSize: landingEmblemSize().notNull(),
    titleSize: landingTitleSize().notNull(),
    emblemAlignment: landingEmblemAlignment().notNull(),
    identitySurface: landingContentSurface().notNull(),
    informersSurface: landingContentSurface().notNull(),
    coverMode: landingCoverMode().notNull(),
    coverObjectId: uuid().references(() => storedObjects.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    showCommunityHead: boolean().notNull(),
    informerSize: landingInformerSize().notNull(),
    informerCardsHaveBackground: boolean().notNull(),
    welcomeEnabled: boolean().notNull(),
    welcomeText: varchar({ length: 300 }),
    shortcutCorner: landingShortcutCorner().notNull(),
    shortcutShape: landingShortcutShape().notNull(),
    shortcutSize: landingShortcutSize().notNull(),
    youtubeVideoId: varchar({ length: 11 }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check('landing_settings_singleton_check', sql`${table.singleton} = true`),
    check(
      'landing_settings_head_alignment_check',
      sql`not (${table.emblemAlignment} = 'center' and ${table.showCommunityHead})`,
    ),
    check(
      'landing_settings_surface_check',
      sql`not (${table.identitySurface} = 'separate' and ${table.informersSurface} = 'separate')`,
    ),
    check(
      'landing_settings_shortcut_shape_check',
      sql`(${table.shortcutShape} <> 'rectangular' or ${table.shortcutSize} = 'large')
        and (${table.shortcutSize} <> 'small' or ${table.shortcutShape} = 'square')`,
    ),
    check(
      'landing_settings_welcome_check',
      sql`not ${table.welcomeEnabled}
        or (${table.welcomeText} is not null
          and length(btrim(${table.welcomeText})) > 0
          and ${table.welcomeText} = btrim(${table.welcomeText}))`,
    ),
    check(
      'landing_settings_video_check',
      sql`${table.youtubeVideoId} is null
        or ${table.youtubeVideoId} ~ '^[A-Za-z0-9_-]{11}$'`,
    ),
    check(
      'landing_settings_video_mode_check',
      sql`${table.coverMode} <> 'video' or ${table.youtubeVideoId} is not null`,
    ),
  ],
)

export const landingGalleryItems = pgTable(
  'landing_gallery_items',
  {
    id: uuid().primaryKey(),
    objectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    altText: varchar({ length: 300 }),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('landing_gallery_object_unique').on(table.objectId),
    uniqueIndex('landing_gallery_order_unique').on(table.sortOrder),
    check(
      'landing_gallery_alt_text_check',
      sql`${table.altText} is null
        or (length(btrim(${table.altText})) > 0
          and ${table.altText} = btrim(${table.altText}))`,
    ),
    check(
      'landing_gallery_order_check',
      sql`${table.sortOrder} between 0 and 3`,
    ),
  ],
)

export const landingInformers = pgTable(
  'landing_informers',
  {
    id: uuid().primaryKey(),
    value: varchar({ length: 6 }).notNull(),
    title: varchar({ length: 70 }).notNull(),
    description: varchar({ length: 90 }),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('landing_informers_order_unique').on(table.sortOrder),
    check(
      'landing_informers_content_check',
      sql`length(btrim(${table.value})) > 0
        and ${table.value} = btrim(${table.value})
        and length(btrim(${table.title})) > 0
        and ${table.title} = btrim(${table.title})
        and (${table.description} is null
          or (length(btrim(${table.description})) > 0
            and ${table.description} = btrim(${table.description})))`,
    ),
    check(
      'landing_informers_order_check',
      sql`${table.sortOrder} between 0 and 5`,
    ),
  ],
)

export const landingShortcuts = pgTable(
  'landing_shortcuts',
  {
    id: uuid().primaryKey(),
    featureKey: varchar({ length: 63 }).notNull(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('landing_shortcuts_feature_unique').on(table.featureKey),
    uniqueIndex('landing_shortcuts_order_unique').on(table.sortOrder),
    check(
      'landing_shortcuts_feature_check',
      sql`${table.featureKey} ~ '^[a-z][a-z0-9-]{0,62}$'`,
    ),
    check(
      'landing_shortcuts_order_check',
      sql`${table.sortOrder} between 0 and 11`,
    ),
  ],
)

export const landingSections = pgTable(
  'landing_sections',
  {
    id: uuid().primaryKey(),
    contributionKey: landingContributionKey().notNull(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('landing_sections_contribution_unique').on(
      table.contributionKey,
    ),
    uniqueIndex('landing_sections_order_unique').on(table.sortOrder),
    check(
      'landing_sections_order_check',
      sql`${table.sortOrder} between 0 and 6`,
    ),
  ],
)

export const landingPartners = pgTable(
  'landing_partners',
  {
    id: uuid().primaryKey(),
    logoObjectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    label: varchar({ length: 200 }).notNull(),
    url: varchar({ length: 2_048 }).notNull(),
    isActive: boolean().notNull(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('landing_partners_order_unique').on(table.sortOrder),
    index('landing_partners_public_index').on(
      table.isActive,
      table.sortOrder,
      table.id,
    ),
    check(
      'landing_partners_label_check',
      sql`length(btrim(${table.label})) > 0 and ${table.label} = btrim(${table.label})`,
    ),
    check(
      'landing_partners_url_check',
      sql`${table.url} ~ '^https?://[^/\\\\]+'`,
    ),
    check(
      'landing_partners_order_check',
      sql`${table.sortOrder} between 0 and 999`,
    ),
  ],
)

export const landingUsefulLinks = pgTable(
  'landing_useful_links',
  {
    id: uuid().primaryKey(),
    title: varchar({ length: 100 }).notNull(),
    url: varchar({ length: 2_048 }).notNull(),
    isActive: boolean().notNull(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('landing_useful_links_order_unique').on(table.sortOrder),
    index('landing_useful_links_public_index').on(
      table.isActive,
      table.sortOrder,
      table.id,
    ),
    check(
      'landing_useful_links_title_check',
      sql`length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'landing_useful_links_url_check',
      sql`${table.url} ~ '^https?://[^/\\\\]+'`,
    ),
    check(
      'landing_useful_links_order_check',
      sql`${table.sortOrder} between 0 and 999`,
    ),
  ],
)
