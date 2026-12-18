import type {
  EnterpriseOfferingKind,
  EnterprisePropertyType,
  EnterpriseStatus,
} from '@dosvit/contracts/enterprises-registry'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const enterpriseLifecycleStatus = pgEnum('enterprise_lifecycle_status', [
  'active',
  'inactive',
  'archived',
] as const satisfies readonly [
  EnterpriseStatus,
  EnterpriseStatus,
  EnterpriseStatus,
])

export const enterprisePropertyClassification = pgEnum(
  'enterprise_property_classification',
  [
    'communal',
    'municipal',
    'private',
    'cooperative',
  ] as const satisfies readonly [
    EnterprisePropertyType,
    EnterprisePropertyType,
    EnterprisePropertyType,
    EnterprisePropertyType,
  ],
)

export const enterpriseOfferingKind = pgEnum('enterprise_offering_kind', [
  'product',
  'service',
] as const satisfies readonly [EnterpriseOfferingKind, EnterpriseOfferingKind])

export const enterpriseOfferingState = pgEnum('enterprise_offering_state', [
  'active',
  'inactive',
])

export const enterpriseAssetRole = pgEnum('enterprise_asset_role', [
  'main-image',
  'gallery',
  'attachment',
])

export const enterpriseSectors = pgTable(
  'enterprise_sectors',
  {
    id: uuid().primaryKey(),
    title: varchar({ length: 200 }).notNull(),
    color: varchar({ length: 7 }),
    isActive: boolean().notNull(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('enterprise_sectors_title_unique').on(
      sql`lower(${table.title})`,
    ),
    index('enterprise_sectors_order_index').on(
      table.isActive,
      table.sortOrder,
      table.id,
    ),
    check(
      'enterprise_sectors_nonblank_title_check',
      sql`length(btrim(${table.title})) > 0`,
    ),
    check(
      'enterprise_sectors_color_check',
      sql`${table.color} is null or ${table.color} ~ '^#[0-9A-Fa-f]{6}$'`,
    ),
    check(
      'enterprise_sectors_nonnegative_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)

export const enterpriseOwnershipTypes = pgTable(
  'enterprise_ownership_types',
  {
    id: uuid().primaryKey(),
    title: varchar({ length: 200 }).notNull(),
    isActive: boolean().notNull(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('enterprise_ownership_types_title_unique').on(
      sql`lower(${table.title})`,
    ),
    index('enterprise_ownership_types_order_index').on(
      table.isActive,
      table.sortOrder,
      table.id,
    ),
    check(
      'enterprise_ownership_types_nonblank_title_check',
      sql`length(btrim(${table.title})) > 0`,
    ),
    check(
      'enterprise_ownership_types_nonnegative_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)

export const enterprises = pgTable(
  'enterprises',
  {
    id: uuid().primaryKey(),
    slug: varchar({ length: 120 }).notNull(),
    status: enterpriseLifecycleStatus().notNull(),
    sectorId: uuid()
      .notNull()
      .references(() => enterpriseSectors.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    ownershipTypeId: uuid()
      .notNull()
      .references(() => enterpriseOwnershipTypes.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    propertyType: enterprisePropertyClassification().notNull(),
    edrpou: varchar({ length: 8 }),
    employeeCount: integer(),
    title: varchar({ length: 300 }).notNull(),
    managerName: varchar({ length: 300 }),
    description: text(),
    phones: jsonb().$type<readonly string[]>().notNull(),
    emails: jsonb().$type<readonly string[]>().notNull(),
    website: varchar({ length: 2_048 }),
    territorialUnitId: uuid().notNull(),
    addressLocality: varchar({ length: 200 }).notNull(),
    addressStreet: varchar({ length: 300 }).notNull(),
    addressBuilding: varchar({ length: 80 }).notNull(),
    addressPostcode: varchar({ length: 20 }),
    latitude: doublePrecision().notNull(),
    longitude: doublePrecision().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    publishedAt: timestamp({ withTimezone: true, mode: 'date' }),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('enterprises_slug_unique').on(table.slug),
    index('enterprises_public_order_index').on(
      table.status,
      table.title,
      table.id,
    ),
    index('enterprises_sector_filter_index').on(
      table.status,
      table.sectorId,
      table.id,
    ),
    index('enterprises_ownership_filter_index').on(
      table.status,
      table.ownershipTypeId,
      table.id,
    ),
    index('enterprises_territorial_filter_index').on(
      table.status,
      table.territorialUnitId,
      table.id,
    ),
    index('enterprises_edrpou_search_index').on(table.edrpou),
    check(
      'enterprises_nonblank_title_check',
      sql`length(btrim(${table.title})) > 0`,
    ),
    check(
      'enterprises_edrpou_check',
      sql`${table.edrpou} is null or ${table.edrpou} ~ '^[0-9]{8}$'`,
    ),
    check(
      'enterprises_employee_count_check',
      sql`${table.employeeCount} is null or ${table.employeeCount} >= 0`,
    ),
    check(
      'enterprises_latitude_check',
      sql`${table.latitude} between -90 and 90`,
    ),
    check(
      'enterprises_longitude_check',
      sql`${table.longitude} between -180 and 180`,
    ),
    check(
      'enterprises_publication_state_check',
      sql`(
        (${table.status} = 'active' and ${table.publishedAt} is not null and ${table.archivedAt} is null)
        or
        (${table.status} = 'inactive' and ${table.publishedAt} is null and ${table.archivedAt} is null)
        or
        (${table.status} = 'archived' and ${table.publishedAt} is null and ${table.archivedAt} is not null)
      )`,
    ),
  ],
)

export const enterpriseScheduleEntries = pgTable(
  'enterprise_schedule_entries',
  {
    id: uuid().primaryKey(),
    enterpriseId: uuid()
      .notNull()
      .references(() => enterprises.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    label: varchar({ length: 80 }).notNull(),
    workingHours: varchar({ length: 120 }).notNull(),
    breakHours: varchar({ length: 120 }),
    sortOrder: integer().notNull(),
  },
  (table) => [
    index('enterprise_schedule_order_index').on(
      table.enterpriseId,
      table.sortOrder,
      table.id,
    ),
    check(
      'enterprise_schedule_nonnegative_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)

export const enterpriseOfferings = pgTable(
  'enterprise_offerings',
  {
    id: uuid().primaryKey(),
    enterpriseId: uuid()
      .notNull()
      .references(() => enterprises.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    kind: enterpriseOfferingKind().notNull(),
    status: enterpriseOfferingState().notNull(),
    title: varchar({ length: 300 }).notNull(),
    description: text(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('enterprise_offerings_public_order_index').on(
      table.enterpriseId,
      table.status,
      table.sortOrder,
      table.id,
    ),
    check(
      'enterprise_offerings_nonblank_title_check',
      sql`length(btrim(${table.title})) > 0`,
    ),
    check(
      'enterprise_offerings_nonnegative_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)

export const enterpriseAssets = pgTable(
  'enterprise_assets',
  {
    id: uuid().primaryKey(),
    enterpriseId: uuid()
      .notNull()
      .references(() => enterprises.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    objectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    role: enterpriseAssetRole().notNull(),
    caption: text(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('enterprise_assets_order_index').on(
      table.enterpriseId,
      table.role,
      table.sortOrder,
      table.id,
    ),
    uniqueIndex('enterprise_assets_main_image_unique')
      .on(table.enterpriseId)
      .where(sql`${table.role} = 'main-image'`),
    check(
      'enterprise_assets_nonnegative_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
    check(
      'enterprise_assets_caption_check',
      sql`${table.caption} is null or length(btrim(${table.caption})) > 0`,
    ),
  ],
)

/**
 * Documents live in the same municipality database but remain owned by the
 * Documents feature. This table deliberately stores only the stable UUID;
 * the migration and API boundaries validate it without creating a package
 * dependency cycle between the two features.
 */
export const enterpriseDocumentLinks = pgTable(
  'enterprise_document_links',
  {
    id: uuid().primaryKey(),
    enterpriseId: uuid()
      .notNull()
      .references(() => enterprises.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    documentId: uuid().notNull(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('enterprise_document_links_unique').on(
      table.enterpriseId,
      table.documentId,
    ),
    index('enterprise_document_links_order_index').on(
      table.enterpriseId,
      table.sortOrder,
      table.id,
    ),
    check(
      'enterprise_document_links_nonnegative_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)
