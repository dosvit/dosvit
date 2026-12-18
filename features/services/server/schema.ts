import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import type {
  CitizenServiceKind,
  ServicesLifecycleState,
} from '@dosvit/contracts/services'
import { documents, documentTags } from '@dosvit/documents/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import { newsTags } from '@dosvit/news/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const serviceCatalogSectionState = pgEnum(
  'service_catalog_section_state',
  ['draft', 'published', 'archived'] as const satisfies readonly [
    ServicesLifecycleState,
    ServicesLifecycleState,
    ServicesLifecycleState,
  ],
)

export const citizenServiceState = pgEnum('citizen_service_state', [
  'draft',
  'published',
  'archived',
] as const satisfies readonly [
  ServicesLifecycleState,
  ServicesLifecycleState,
  ServicesLifecycleState,
])

export const citizenServiceKind = pgEnum('citizen_service_kind', [
  'internal',
  'external',
] as const satisfies readonly [CitizenServiceKind, CitizenServiceKind])

export const citizenServiceDocumentPurpose = pgEnum(
  'citizen_service_document_purpose',
  ['related', 'rate-regulation'],
)

export const serviceCatalogSettings = pgTable(
  'service_catalog_settings',
  {
    key: varchar({ length: 32 }).primaryKey(),
    about: jsonb('about_json').$type<TiptapDocument>().notNull(),
    aboutHtml: text().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'service_catalog_settings_singleton_check',
      sql`${table.key} = 'default'`,
    ),
    check(
      'service_catalog_settings_about_check',
      sql`jsonb_typeof(${table.about}) = 'object'`,
    ),
    check(
      'service_catalog_settings_html_size_check',
      sql`octet_length(${table.aboutHtml}) <= 1000000`,
    ),
  ],
)

export const serviceCatalogSections = pgTable(
  'service_catalog_sections',
  {
    id: uuid().primaryKey(),
    state: serviceCatalogSectionState().notNull(),
    slug: varchar({ length: 300 }).notNull(),
    title: varchar({ length: 300 }).notNull(),
    welcome: jsonb('welcome_json').$type<TiptapDocument>().notNull(),
    welcomeHtml: text().notNull(),
    iconKey: integer(),
    sortOrder: integer().notNull(),
    parentId: uuid().references((): AnyPgColumn => serviceCatalogSections.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    responsibleCommunityUnitId: uuid().references(
      () => communityStructureUnits.id,
      { onDelete: 'restrict', onUpdate: 'restrict' },
    ),
    responsibleEnterpriseId: uuid().references(() => enterprises.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    newsTagId: uuid().references(() => newsTags.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    documentTagId: uuid().references(() => documentTags.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('service_catalog_sections_slug_unique').on(table.slug),
    index('service_catalog_sections_public_index').on(
      table.state,
      table.parentId,
      table.sortOrder,
      table.title,
      table.id,
    ),
    index('service_catalog_sections_admin_index').on(
      table.state,
      table.updatedAt,
      table.id,
    ),
    check(
      'service_catalog_sections_slug_check',
      sql`${table.slug} = lower(btrim(${table.slug})) and ${table.slug} ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'`,
    ),
    check(
      'service_catalog_sections_title_check',
      sql`length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'service_catalog_sections_icon_check',
      sql`${table.iconKey} is null or ${table.iconKey} between 1 and 15`,
    ),
    check('service_catalog_sections_sort_check', sql`${table.sortOrder} >= 0`),
    check(
      'service_catalog_sections_parent_check',
      sql`${table.parentId} is null or ${table.parentId} <> ${table.id}`,
    ),
    check(
      'service_catalog_sections_responsible_check',
      sql`not (
        ${table.responsibleCommunityUnitId} is not null
        and ${table.responsibleEnterpriseId} is not null
      )`,
    ),
    check(
      'service_catalog_sections_published_root_icon_check',
      sql`${table.state} <> 'published' or ${table.parentId} is not null or ${table.iconKey} is not null`,
    ),
    check(
      'service_catalog_sections_archive_state_check',
      sql`(
        (${table.state} = 'archived' and ${table.archivedAt} is not null)
        or
        (${table.state} <> 'archived' and ${table.archivedAt} is null)
      )`,
    ),
    check(
      'service_catalog_sections_welcome_check',
      sql`jsonb_typeof(${table.welcome}) = 'object'`,
    ),
    check(
      'service_catalog_sections_html_size_check',
      sql`octet_length(${table.welcomeHtml}) <= 1000000`,
    ),
  ],
)

export const citizenServices = pgTable(
  'citizen_services',
  {
    id: uuid().primaryKey(),
    state: citizenServiceState().notNull(),
    kind: citizenServiceKind().notNull(),
    sectionId: uuid()
      .notNull()
      .references(() => serviceCatalogSections.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    slug: varchar({ length: 300 }),
    externalUrl: varchar({ length: 2_048 }),
    title: varchar({ length: 150 }).notNull(),
    sortOrder: integer().notNull(),
    body: jsonb('body_json').$type<TiptapDocument>().notNull(),
    bodyHtml: text().notNull(),
    instructions: jsonb('instructions_json').$type<TiptapDocument>().notNull(),
    instructionsHtml: text().notNull(),
    serviceTerm: varchar({ length: 300 }),
    refusal: jsonb('refusal_json').$type<TiptapDocument>().notNull(),
    refusalHtml: text().notNull(),
    resultText: varchar({ length: 300 }),
    mapUrl: varchar({ length: 2_048 }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('citizen_services_slug_unique').on(table.slug),
    index('citizen_services_public_section_index').on(
      table.sectionId,
      table.state,
      table.sortOrder,
      table.title,
      table.id,
    ),
    index('citizen_services_admin_index').on(
      table.state,
      table.updatedAt,
      table.id,
    ),
    check(
      'citizen_services_slug_check',
      sql`${table.slug} is null or (
        ${table.slug} = lower(btrim(${table.slug}))
        and ${table.slug} ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'
      )`,
    ),
    check(
      'citizen_services_title_check',
      sql`length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})`,
    ),
    check('citizen_services_sort_check', sql`${table.sortOrder} >= 0`),
    check(
      'citizen_services_kind_destination_check',
      sql`(
        (${table.kind} = 'internal' and ${table.slug} is not null)
        or
        (${table.kind} = 'external' and ${table.externalUrl} is not null)
      )`,
    ),
    check(
      'citizen_services_external_url_check',
      sql`${table.externalUrl} is null or ${table.externalUrl} ~* '^https?://[^/\\\\]+'`,
    ),
    check(
      'citizen_services_map_url_check',
      sql`${table.mapUrl} is null or ${table.mapUrl} ~* '^https?://[^/\\\\]+'`,
    ),
    check(
      'citizen_services_archive_state_check',
      sql`(
        (${table.state} = 'archived' and ${table.archivedAt} is not null)
        or
        (${table.state} <> 'archived' and ${table.archivedAt} is null)
      )`,
    ),
    check(
      'citizen_services_documents_check',
      sql`jsonb_typeof(${table.body}) = 'object'
        and jsonb_typeof(${table.instructions}) = 'object'
        and jsonb_typeof(${table.refusal}) = 'object'`,
    ),
    check(
      'citizen_services_html_size_check',
      sql`octet_length(${table.bodyHtml}) <= 1000000
        and octet_length(${table.instructionsHtml}) <= 1000000
        and octet_length(${table.refusalHtml}) <= 1000000`,
    ),
  ],
)

const ownedLinkColumns = () => ({
  id: uuid().primaryKey(),
  serviceId: uuid()
    .notNull()
    .references(() => citizenServices.id, {
      onDelete: 'cascade',
      onUpdate: 'restrict',
    }),
  title: varchar({ length: 300 }).notNull(),
  url: varchar({ length: 2_048 }).notNull(),
  sortOrder: integer().notNull(),
  createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
})

export const citizenServiceOnlineLinks = pgTable(
  'citizen_service_online_links',
  ownedLinkColumns(),
  (table) => [
    uniqueIndex('citizen_service_online_links_order_unique').on(
      table.serviceId,
      table.sortOrder,
    ),
    check(
      'citizen_service_online_links_title_check',
      sql`length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'citizen_service_online_links_url_check',
      sql`${table.url} ~* '^https?://[^/\\\\]+'`,
    ),
    check(
      'citizen_service_online_links_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)

export const citizenServiceRegulatoryLinks = pgTable(
  'citizen_service_regulatory_links',
  ownedLinkColumns(),
  (table) => [
    uniqueIndex('citizen_service_regulatory_links_order_unique').on(
      table.serviceId,
      table.sortOrder,
    ),
    check(
      'citizen_service_regulatory_links_title_check',
      sql`length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'citizen_service_regulatory_links_url_check',
      sql`${table.url} ~* '^https?://[^/\\\\]+'`,
    ),
    check(
      'citizen_service_regulatory_links_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)

export const citizenServiceRates = pgTable(
  'citizen_service_rates',
  {
    id: uuid().primaryKey(),
    serviceId: uuid()
      .notNull()
      .references(() => citizenServices.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    title: varchar({ length: 300 }).notNull(),
    unit: varchar({ length: 100 }).notNull(),
    rateText: varchar({ length: 300 }).notNull(),
    note: varchar({ length: 500 }),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('citizen_service_rates_order_unique').on(
      table.serviceId,
      table.sortOrder,
    ),
    check(
      'citizen_service_rates_title_check',
      sql`length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'citizen_service_rates_unit_check',
      sql`length(btrim(${table.unit})) > 0 and ${table.unit} = btrim(${table.unit})`,
    ),
    check(
      'citizen_service_rates_value_check',
      sql`length(btrim(${table.rateText})) > 0 and ${table.rateText} = btrim(${table.rateText})`,
    ),
    check('citizen_service_rates_sort_check', sql`${table.sortOrder} >= 0`),
  ],
)

export const citizenServiceProviderLinks = pgTable(
  'citizen_service_provider_links',
  {
    serviceId: uuid()
      .notNull()
      .references(() => citizenServices.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    enterpriseId: uuid()
      .notNull()
      .references(() => enterprises.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'citizen_service_provider_links_primary',
      columns: [table.serviceId, table.enterpriseId],
    }),
    uniqueIndex('citizen_service_provider_links_order_unique').on(
      table.serviceId,
      table.sortOrder,
    ),
    index('citizen_service_provider_links_enterprise_index').on(
      table.enterpriseId,
      table.serviceId,
    ),
    check(
      'citizen_service_provider_links_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)

export const citizenServiceDocumentLinks = pgTable(
  'citizen_service_document_links',
  {
    serviceId: uuid()
      .notNull()
      .references(() => citizenServices.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    documentId: uuid()
      .notNull()
      .references(() => documents.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    purpose: citizenServiceDocumentPurpose().notNull(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'citizen_service_document_links_primary',
      columns: [table.serviceId, table.documentId, table.purpose],
    }),
    uniqueIndex('citizen_service_document_links_order_unique').on(
      table.serviceId,
      table.purpose,
      table.sortOrder,
    ),
    index('citizen_service_document_links_document_index').on(
      table.documentId,
      table.serviceId,
    ),
    check(
      'citizen_service_document_links_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)

export const citizenServiceTemplates = pgTable(
  'citizen_service_templates',
  {
    id: uuid().primaryKey(),
    serviceId: uuid()
      .notNull()
      .references(() => citizenServices.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    objectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    title: varchar({ length: 300 }),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('citizen_service_templates_order_unique').on(
      table.serviceId,
      table.sortOrder,
    ),
    uniqueIndex('citizen_service_templates_object_unique').on(
      table.serviceId,
      table.objectId,
    ),
    check(
      'citizen_service_templates_title_check',
      sql`${table.title} is null or (
        length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})
      )`,
    ),
    check('citizen_service_templates_sort_check', sql`${table.sortOrder} >= 0`),
  ],
)
