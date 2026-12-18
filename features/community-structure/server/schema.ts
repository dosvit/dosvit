import type {
  CommunityStructureActivity,
  CommunityStructureAddressData,
  CommunityStructureElectedRole,
  CommunityStructureOfficeStatus,
  CommunityStructureScheduleEntry,
  CommunityStructureUnitKind,
  CommunityStructureUnitStatus,
} from '@dosvit/contracts/community-structure'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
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

export const communityStructureUnitKind = pgEnum(
  'community_structure_unit_kind',
  ['person', 'department'] as const satisfies readonly [
    CommunityStructureUnitKind,
    CommunityStructureUnitKind,
  ],
)

export const communityStructureUnitStatus = pgEnum(
  'community_structure_unit_status',
  ['active', 'inactive'] as const satisfies readonly [
    CommunityStructureUnitStatus,
    CommunityStructureUnitStatus,
  ],
)

export const communityStructureOfficeStatus = pgEnum(
  'community_structure_office_status',
  ['current', 'former'] as const satisfies readonly [
    CommunityStructureOfficeStatus,
    CommunityStructureOfficeStatus,
  ],
)

export const communityStructureElectedRole = pgEnum(
  'community_structure_elected_role',
  ['community-head', 'deputy'] as const satisfies readonly [
    CommunityStructureElectedRole,
    CommunityStructureElectedRole,
  ],
)

const dictionaryColumns = () => ({
  id: uuid().primaryKey(),
  title: varchar({ length: 300 }).notNull(),
  createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
})

export const communityStructureParties = pgTable(
  'community_structure_parties',
  dictionaryColumns(),
  (table) => [
    uniqueIndex('community_structure_parties_title_unique').on(
      sql`lower(${table.title})`,
    ),
    check(
      'community_structure_parties_title_check',
      sql`length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})`,
    ),
  ],
)

export const communityStructureCommissions = pgTable(
  'community_structure_commissions',
  dictionaryColumns(),
  (table) => [
    uniqueIndex('community_structure_commissions_title_unique').on(
      sql`lower(${table.title})`,
    ),
    check(
      'community_structure_commissions_title_check',
      sql`length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})`,
    ),
  ],
)

export const communityStructureUnits = pgTable(
  'community_structure_units',
  {
    id: uuid().primaryKey(),
    slug: varchar({ length: 120 }).notNull(),
    kind: communityStructureUnitKind().notNull(),
    status: communityStructureUnitStatus().notNull(),
    displayInStructure: boolean().notNull(),
    sortOrder: integer().notNull(),
    parentId: uuid().references((): AnyPgColumn => communityStructureUnits.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    photoObjectId: uuid().references(() => storedObjects.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    managerId: uuid().references(
      (): AnyPgColumn => communityStructureUnits.id,
      {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      },
    ),
    title: varchar({ length: 300 }),
    description: text(),
    staffLabel: varchar({ length: 200 }),
    edrpou: varchar({ length: 8 }),
    familyName: varchar({ length: 100 }),
    givenName: varchar({ length: 100 }),
    patronymic: varchar({ length: 100 }),
    position: varchar({ length: 300 }),
    officeStatus: communityStructureOfficeStatus(),
    departedOn: date({ mode: 'string' }),
    displayAfterDeparture: boolean().notNull(),
    education: text(),
    birthDate: date({ mode: 'string' }),
    showBirthDate: boolean().notNull(),
    activities: jsonb()
      .$type<readonly CommunityStructureActivity[]>()
      .notNull(),
    authorities: jsonb().$type<readonly string[]>().notNull(),
    phones: jsonb().$type<readonly string[]>().notNull(),
    emails: jsonb().$type<readonly string[]>().notNull(),
    websites: jsonb().$type<readonly string[]>().notNull(),
    address: text(),
    addressData: jsonb().$type<CommunityStructureAddressData>(),
    schedule: jsonb()
      .$type<readonly CommunityStructureScheduleEntry[]>()
      .notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('community_structure_units_slug_unique').on(table.slug),
    index('community_structure_units_public_tree_index').on(
      table.status,
      table.displayInStructure,
      table.parentId,
      table.sortOrder,
    ),
    index('community_structure_units_admin_kind_status_index').on(
      table.kind,
      table.status,
    ),
    check(
      'community_structure_units_nonnegative_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
    check(
      'community_structure_units_not_own_parent_check',
      sql`${table.parentId} is null or ${table.parentId} <> ${table.id}`,
    ),
    check(
      'community_structure_units_not_own_manager_check',
      sql`${table.managerId} is null or ${table.managerId} <> ${table.id}`,
    ),
    check(
      'community_structure_units_kind_shape_check',
      sql`(
        (
          ${table.kind} = 'department'
          and ${table.title} is not null
          and length(btrim(${table.title})) > 0
          and ${table.familyName} is null
          and ${table.givenName} is null
          and ${table.position} is null
          and ${table.officeStatus} is null
          and ${table.departedOn} is null
        )
        or
        (
          ${table.kind} = 'person'
          and ${table.title} is null
          and ${table.managerId} is null
          and ${table.familyName} is not null
          and length(btrim(${table.familyName})) > 0
          and ${table.givenName} is not null
          and length(btrim(${table.givenName})) > 0
          and ${table.position} is not null
          and length(btrim(${table.position})) > 0
          and ${table.officeStatus} is not null
        )
      )`,
    ),
    check(
      'community_structure_units_edrpou_check',
      sql`${table.edrpou} is null or ${table.edrpou} ~ '^[0-9]{8}$'`,
    ),
  ],
)

export const communityStructureElectedTerms = pgTable(
  'community_structure_elected_terms',
  {
    id: uuid().primaryKey(),
    personId: uuid()
      .notNull()
      .references(() => communityStructureUnits.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    role: communityStructureElectedRole().notNull(),
    title: varchar({ length: 300 }).notNull(),
    officeStatus: communityStructureOfficeStatus().notNull(),
    startsOn: date({ mode: 'string' }),
    endsOn: date({ mode: 'string' }),
    displayAfterEnd: boolean().notNull(),
    convocation: varchar({ length: 120 }),
    districtNumber: integer(),
    districtAddresses: jsonb().$type<readonly string[]>().notNull(),
    partyId: uuid().references(() => communityStructureParties.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    commissionId: uuid().references(() => communityStructureCommissions.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('community_structure_terms_person_index').on(
      table.personId,
      table.startsOn,
      table.endsOn,
    ),
    index('community_structure_terms_role_index').on(
      table.role,
      table.officeStatus,
      table.endsOn,
    ),
    check(
      'community_structure_terms_date_order_check',
      sql`${table.startsOn} is null or ${table.endsOn} is null or ${table.endsOn} >= ${table.startsOn}`,
    ),
    check(
      'community_structure_terms_nonnegative_district_check',
      sql`${table.districtNumber} is null or ${table.districtNumber} >= 0`,
    ),
  ],
)

const unitFileColumns = () => ({
  id: uuid().primaryKey(),
  unitId: uuid()
    .notNull()
    .references(() => communityStructureUnits.id, {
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
})

export const communityStructureUnitFiles = pgTable(
  'community_structure_unit_files',
  unitFileColumns(),
  (table) => [
    uniqueIndex('community_structure_unit_files_object_unique').on(
      table.unitId,
      table.objectId,
    ),
    uniqueIndex('community_structure_unit_files_order_unique').on(
      table.unitId,
      table.sortOrder,
    ),
    check(
      'community_structure_unit_files_title_check',
      sql`${table.title} is null or (length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title}))`,
    ),
    check(
      'community_structure_unit_files_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)

export const communityStructureUnitReports = pgTable(
  'community_structure_unit_reports',
  unitFileColumns(),
  (table) => [
    uniqueIndex('community_structure_unit_reports_object_unique').on(
      table.unitId,
      table.objectId,
    ),
    uniqueIndex('community_structure_unit_reports_order_unique').on(
      table.unitId,
      table.sortOrder,
    ),
    check(
      'community_structure_unit_reports_title_check',
      sql`${table.title} is null or (length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title}))`,
    ),
    check(
      'community_structure_unit_reports_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)

/**
 * Only authoritative Document IDs are retained here. Document projections are
 * resolved through the host-owned Documents repository, never copied.
 */
export const communityStructureUnitDocuments = pgTable(
  'community_structure_unit_documents',
  {
    unitId: uuid()
      .notNull()
      .references(() => communityStructureUnits.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    documentId: uuid().notNull(),
    sortOrder: integer().notNull(),
  },
  (table) => [
    primaryKey({
      name: 'community_structure_unit_documents_primary',
      columns: [table.unitId, table.documentId],
    }),
    uniqueIndex('community_structure_unit_documents_order_unique').on(
      table.unitId,
      table.sortOrder,
    ),
    index('community_structure_unit_documents_document_index').on(
      table.documentId,
      table.unitId,
    ),
    check(
      'community_structure_unit_documents_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)
