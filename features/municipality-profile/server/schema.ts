import type { MunicipalityFeedbackStatus } from '@dosvit/contracts/municipality-profile'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

/** Municipality-profile tenant data lives in the selected municipality DB. */
export const municipalityProfiles = pgTable(
  'municipality_profiles',
  {
    municipalityId: uuid().primaryKey(),
    name: text().notNull(),
    shortName: text().notNull(),
    description: text().notNull(),
    email: varchar({ length: 254 }).notNull(),
    phone: varchar({ length: 40 }).notNull(),
    addressLine: text().notNull(),
    latitude: numeric({ precision: 10, scale: 7 }).notNull(),
    longitude: numeric({ precision: 10, scale: 7 }).notNull(),
    regionName: varchar({ length: 200 }),
    administrativeCenterName: varchar({ length: 200 }),
    edrpou: varchar({ length: 8 }),
    koatuu: varchar({ length: 20 }),
    contactsTitle: varchar({ length: 255 }).notNull(),
    contactsEnabled: boolean().notNull(),
    hotlineDescription: varchar({ length: 500 }),
    facebookUrl: varchar({ length: 2_048 }),
    twitterUrl: varchar({ length: 2_048 }),
    youtubeUrl: varchar({ length: 2_048 }),
    instagramUrl: varchar({ length: 2_048 }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'municipality_profiles_edrpou_check',
      sql`${table.edrpou} is null or ${table.edrpou} ~ '^[0-9]{8}$'`,
    ),
    check(
      'municipality_profiles_koatuu_check',
      sql`${table.koatuu} is null or ${table.koatuu} ~ '^[0-9]{5,20}$'`,
    ),
    check(
      'municipality_profiles_updated_after_created_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const municipalityHotlineContacts = pgTable(
  'municipality_hotline_contacts',
  {
    id: uuid().primaryKey(),
    municipalityId: uuid()
      .notNull()
      .references(() => municipalityProfiles.municipalityId, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    phone: varchar({ length: 40 }).notNull(),
    comment: varchar({ length: 300 }),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('municipality_hotline_contacts_order_index').on(
      table.municipalityId,
      table.sortOrder,
      table.id,
    ),
    check(
      'municipality_hotline_contacts_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)

export const municipalityOfficeHours = pgTable(
  'municipality_office_hours',
  {
    id: uuid().primaryKey(),
    municipalityId: uuid()
      .notNull()
      .references(() => municipalityProfiles.municipalityId, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    days: varchar({ length: 100 }).notNull(),
    workHours: varchar({ length: 100 }).notNull(),
    breakHours: varchar({ length: 100 }),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('municipality_office_hours_order_index').on(
      table.municipalityId,
      table.sortOrder,
      table.id,
    ),
    check('municipality_office_hours_sort_check', sql`${table.sortOrder} >= 0`),
  ],
)

export const municipalityFeedbackStatus = pgEnum(
  'municipality_feedback_status',
  ['new', 'processed'] as const satisfies readonly [
    MunicipalityFeedbackStatus,
    MunicipalityFeedbackStatus,
  ],
)

export const municipalityFeedback = pgTable(
  'municipality_feedback',
  {
    id: uuid().primaryKey(),
    name: varchar({ length: 100 }).notNull(),
    email: varchar({ length: 254 }).notNull(),
    subject: varchar({ length: 100 }).notNull(),
    message: text().notNull(),
    status: municipalityFeedbackStatus().notNull(),
    staffComment: jsonb('staff_comment').$type<TiptapDocument>().notNull(),
    submissionRequestId: varchar({ length: 200 }).notNull(),
    submittedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('municipality_feedback_request_unique').on(
      table.submissionRequestId,
    ),
    index('municipality_feedback_inbox_index').on(
      table.status,
      table.submittedAt,
      table.id,
    ),
    index('municipality_feedback_email_index').on(table.email),
    check(
      'municipality_feedback_message_size_check',
      sql`length(${table.message}) between 1 and 5000`,
    ),
    check(
      'municipality_feedback_comment_document_check',
      sql`jsonb_typeof(${table.staffComment}) = 'object'`,
    ),
    check(
      'municipality_feedback_updated_after_submission_check',
      sql`${table.updatedAt} >= ${table.submittedAt}`,
    ),
  ],
)

export const municipalityFeedbackAttachments = pgTable(
  'municipality_feedback_attachments',
  {
    id: uuid().primaryKey(),
    feedbackId: uuid()
      .notNull()
      .references(() => municipalityFeedback.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    storedObjectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('municipality_feedback_attachment_object_unique').on(
      table.storedObjectId,
    ),
    uniqueIndex('municipality_feedback_attachment_order_unique').on(
      table.feedbackId,
      table.sortOrder,
    ),
    index('municipality_feedback_attachment_feedback_index').on(
      table.feedbackId,
      table.sortOrder,
    ),
    check(
      'municipality_feedback_attachment_sort_check',
      sql`${table.sortOrder} between 0 and 2`,
    ),
  ],
)
