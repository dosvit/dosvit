import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type {
  PetitionAddress,
  PetitionLifecycle,
  PetitionSource,
} from '@dosvit/contracts/petitions'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { documents } from '@dosvit/documents/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import { newsArticles } from '@dosvit/news/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  boolean,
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

import type { PetitionActorSnapshot, PetitionSettingsRecord } from './model'

export const petitionLifecycle = pgEnum('petition_lifecycle', [
  'pending-moderation',
  'collecting',
  'insufficient-support',
  'awaiting-response',
  'answered',
  'rejected',
] as const satisfies readonly [
  PetitionLifecycle,
  PetitionLifecycle,
  PetitionLifecycle,
  PetitionLifecycle,
  PetitionLifecycle,
  PetitionLifecycle,
])

export const petitionSource = pgEnum('petition_source', [
  'citizen',
  'admin',
] as const satisfies readonly [PetitionSource, PetitionSource])

export const petitionResponsibleKind = pgEnum('petition_responsible_kind', [
  'community-structure-unit',
  'enterprise',
])

export const petitionFileRole = pgEnum('petition_file_role', [
  'cover',
  'gallery',
  'document',
  'response',
])

export const petitionReceptionDay = pgEnum('petition_reception_day', [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
])

export const petitionReceptionContactKind = pgEnum(
  'petition_reception_contact_kind',
  ['phone', 'email'],
)

export const petitionNotificationState = pgEnum('petition_notification_state', [
  'pending',
  'delivered',
  'failed',
  'cancelled',
])

export const petitionOutboxKind = pgEnum('petition_outbox_kind', [
  'notification',
  'deadline-evaluation',
])

/** Editable policy is separate from monotonic numbering state. */
export const petitionSettings = pgTable(
  'petition_settings',
  {
    singleton: boolean().primaryKey().default(true),
    requiredSignatureCount: integer().notNull(),
    signatureDurationDays: integer().notNull(),
    profileRequirements: jsonb('profile_requirements_json')
      .$type<PetitionSettingsRecord['profileRequirements']>()
      .notNull(),
    consentContent: jsonb('consent_content_json')
      .$type<TiptapDocument>()
      .notNull(),
    consentContentHtml: text().notNull(),
    consentVersion: varchar({ length: 100 }).notNull(),
    consentEffectiveAt: timestamp({
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    moderationReminderHours: integer(),
    responseReminderHours: integer(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check('petition_settings_singleton_check', sql`${table.singleton} = true`),
    check(
      'petition_settings_threshold_check',
      sql`${table.requiredSignatureCount} between 1 and 2147483647
        and ${table.signatureDurationDays} between 1 and 3650`,
    ),
    check(
      'petition_settings_profile_check',
      sql`jsonb_typeof(${table.profileRequirements}) = 'object'`,
    ),
    check(
      'petition_settings_consent_check',
      sql`jsonb_typeof(${table.consentContent}) = 'object'
        and octet_length(${table.consentContentHtml}) <= 1000000
        and length(btrim(${table.consentVersion})) between 1 and 100
        and ${table.consentVersion} = btrim(${table.consentVersion})`,
    ),
    check(
      'petition_settings_reminder_check',
      sql`(${table.moderationReminderHours} is null or ${table.moderationReminderHours} between 1 and 8760)
        and (${table.responseReminderHours} is null or ${table.responseReminderHours} between 1 and 8760)`,
    ),
    check('petition_settings_revision_check', sql`${table.revision} >= 0`),
    check(
      'petition_settings_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const petitionState = pgTable(
  'petition_state',
  {
    singleton: boolean().primaryKey().default(true),
    numberSequence: integer().notNull(),
  },
  (table) => [
    check('petition_state_singleton_check', sql`${table.singleton} = true`),
    check(
      'petition_state_number_sequence_check',
      sql`${table.numberSequence} >= 0`,
    ),
  ],
)

export const petitionHelp = pgTable(
  'petition_help',
  {
    singleton: boolean().primaryKey().default(true),
    content: jsonb('content_json').$type<TiptapDocument>().notNull(),
    contentHtml: text().notNull(),
    version: varchar({ length: 100 }).notNull(),
    effectiveAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check('petition_help_singleton_check', sql`${table.singleton} = true`),
    check(
      'petition_help_content_check',
      sql`jsonb_typeof(${table.content}) = 'object'
        and octet_length(${table.contentHtml}) <= 1000000
        and length(btrim(${table.version})) between 1 and 100
        and ${table.version} = btrim(${table.version})`,
    ),
    check('petition_help_revision_check', sql`${table.revision} >= 0`),
    check(
      'petition_help_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const petitionCategories = pgTable(
  'petition_categories',
  {
    id: uuid().primaryKey(),
    code: varchar({ length: 100 }).notNull(),
    label: varchar({ length: 200 }).notNull(),
    color: varchar({ length: 7 }).notNull(),
    isActive: boolean().notNull(),
    position: integer().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('petition_categories_code_unique').on(table.code),
    index('petition_categories_active_position_index').on(
      table.isActive,
      table.position,
      table.id,
    ),
    check(
      'petition_categories_code_check',
      sql`${table.code} = lower(btrim(${table.code}))
        and ${table.code} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
    check(
      'petition_categories_label_check',
      sql`length(btrim(${table.label})) between 1 and 200
        and ${table.label} = btrim(${table.label})`,
    ),
    check(
      'petition_categories_color_check',
      sql`${table.color} ~ '^#[0-9a-f]{6}$'`,
    ),
    check(
      'petition_categories_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
    check('petition_categories_revision_check', sql`${table.revision} >= 0`),
    check(
      'petition_categories_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const petitionReceptionPoints = pgTable(
  'petition_reception_points',
  {
    id: uuid().primaryKey(),
    name: varchar({ length: 300 }).notNull(),
    address: jsonb('address_json').$type<PetitionAddress>().notNull(),
    isActive: boolean().notNull(),
    position: integer().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('petition_reception_points_active_position_index').on(
      table.isActive,
      table.position,
      table.id,
    ),
    check(
      'petition_reception_points_name_check',
      sql`length(btrim(${table.name})) between 1 and 300
        and ${table.name} = btrim(${table.name})`,
    ),
    check(
      'petition_reception_points_address_check',
      sql`jsonb_typeof(${table.address}) = 'object'
        and ${table.address} ? 'latitude'
        and ${table.address} ? 'longitude'
        and (
          (${table.address}->'latitude' = 'null'::jsonb and ${table.address}->'longitude' = 'null'::jsonb)
          or (
            jsonb_typeof(${table.address}->'latitude') = 'number'
            and jsonb_typeof(${table.address}->'longitude') = 'number'
            and (${table.address}->>'latitude')::numeric between -90 and 90
            and (${table.address}->>'longitude')::numeric between -180 and 180
          )
        )`,
    ),
    check(
      'petition_reception_points_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
    check(
      'petition_reception_points_revision_check',
      sql`${table.revision} >= 0`,
    ),
    check(
      'petition_reception_points_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const petitionReceptionSchedules = pgTable(
  'petition_reception_schedules',
  {
    id: uuid().primaryKey(),
    receptionPointId: uuid()
      .notNull()
      .references(() => petitionReceptionPoints.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    displayDays: varchar({ length: 300 }).notNull(),
    displayTime: varchar({ length: 300 }).notNull(),
    normalizedDay: petitionReceptionDay(),
    startsAt: varchar({ length: 5 }),
    endsAt: varchar({ length: 5 }),
    position: integer().notNull(),
  },
  (table) => [
    uniqueIndex('petition_reception_schedules_position_unique').on(
      table.receptionPointId,
      table.position,
    ),
    check(
      'petition_reception_schedules_display_check',
      sql`length(btrim(${table.displayDays})) between 1 and 300
        and ${table.displayDays} = btrim(${table.displayDays})
        and length(btrim(${table.displayTime})) between 1 and 300
        and ${table.displayTime} = btrim(${table.displayTime})`,
    ),
    check(
      'petition_reception_schedules_normalized_check',
      sql`(
        ${table.normalizedDay} is null
        and ${table.startsAt} is null
        and ${table.endsAt} is null
      ) or (
        ${table.normalizedDay} is not null
        and ${table.startsAt} ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'
        and ${table.endsAt} ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'
        and ${table.endsAt} > ${table.startsAt}
      )`,
    ),
    check(
      'petition_reception_schedules_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
  ],
)

export const petitionReceptionContacts = pgTable(
  'petition_reception_contacts',
  {
    id: uuid().primaryKey(),
    receptionPointId: uuid()
      .notNull()
      .references(() => petitionReceptionPoints.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    kind: petitionReceptionContactKind().notNull(),
    value: varchar({ length: 320 }).notNull(),
    position: integer().notNull(),
  },
  (table) => [
    uniqueIndex('petition_reception_contacts_position_unique').on(
      table.receptionPointId,
      table.position,
    ),
    check(
      'petition_reception_contacts_value_check',
      sql`length(btrim(${table.value})) between 1 and 320
        and ${table.value} = btrim(${table.value})`,
    ),
    check(
      'petition_reception_contacts_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
  ],
)

export const petitions = pgTable(
  'petitions',
  {
    id: uuid().primaryKey(),
    number: integer().notNull(),
    source: petitionSource().notNull(),
    lifecycle: petitionLifecycle().notNull(),
    categoryId: uuid()
      .notNull()
      .references(() => petitionCategories.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    title: varchar({ length: 300 }).notNull(),
    authorActorId: uuid().notNull(),
    authorDisplayName: varchar({ length: 300 }).notNull(),
    authorEmail: varchar({ length: 320 }),
    authorPhone: varchar({ length: 100 }),
    submittedByActorId: uuid().notNull(),
    submittedByDisplayName: varchar({ length: 300 }).notNull(),
    submittedByEmail: varchar({ length: 320 }),
    submittedByPhone: varchar({ length: 100 }),
    body: jsonb('body_json').$type<TiptapDocument>().notNull(),
    bodyHtml: text().notNull(),
    bodyText: text().notNull(),
    response: jsonb('response_json').$type<TiptapDocument>(),
    responseHtml: text(),
    responseText: text(),
    responsibleKind: petitionResponsibleKind(),
    responsibleReferenceId: uuid(),
    responsibleCommunityUnitId: uuid().references(
      () => communityStructureUnits.id,
      { onDelete: 'restrict', onUpdate: 'restrict' },
    ),
    responsibleEnterpriseId: uuid().references(() => enterprises.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    responsibleTitle: varchar({ length: 500 }),
    responsiblePublicPath: varchar({ length: 500 }),
    responsibleIsHistorical: boolean(),
    requiredSignatureCount: integer().notNull(),
    signatureDurationDays: integer().notNull(),
    publishedAt: timestamp({ withTimezone: true, mode: 'date' }),
    signatureDeadlineAt: timestamp({ withTimezone: true, mode: 'date' }),
    answeredAt: timestamp({ withTimezone: true, mode: 'date' }),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('petitions_number_unique').on(table.number),
    index('petitions_public_lifecycle_published_index').on(
      table.lifecycle,
      table.publishedAt,
      table.id,
    ),
    index('petitions_author_created_index').on(
      table.authorActorId,
      table.createdAt,
      table.id,
    ),
    index('petitions_admin_updated_index').on(table.updatedAt, table.id),
    index('petitions_category_filter_index').on(table.categoryId, table.id),
    index('petitions_responsible_filter_index').on(
      table.responsibleReferenceId,
      table.id,
    ),
    check('petitions_number_check', sql`${table.number} > 0`),
    check(
      'petitions_title_check',
      sql`length(btrim(${table.title})) between 1 and 300
        and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'petitions_actor_snapshot_check',
      sql`length(btrim(${table.authorDisplayName})) between 1 and 300
        and ${table.authorDisplayName} = btrim(${table.authorDisplayName})
        and length(btrim(${table.submittedByDisplayName})) between 1 and 300
        and ${table.submittedByDisplayName} = btrim(${table.submittedByDisplayName})
        and (${table.authorEmail} is null or ${table.authorEmail} = btrim(${table.authorEmail}))
        and (${table.authorPhone} is null or ${table.authorPhone} = btrim(${table.authorPhone}))
        and (${table.submittedByEmail} is null or ${table.submittedByEmail} = btrim(${table.submittedByEmail}))
        and (${table.submittedByPhone} is null or ${table.submittedByPhone} = btrim(${table.submittedByPhone}))`,
    ),
    check(
      'petitions_source_actor_check',
      sql`${table.source} <> 'citizen' or (
        ${table.authorActorId} = ${table.submittedByActorId}
        and ${table.authorDisplayName} = ${table.submittedByDisplayName}
        and ${table.authorEmail} is not distinct from ${table.submittedByEmail}
        and ${table.authorPhone} is not distinct from ${table.submittedByPhone}
      )`,
    ),
    check(
      'petitions_body_check',
      sql`jsonb_typeof(${table.body}) = 'object'
        and length(btrim(${table.bodyText})) > 0
        and octet_length(${table.bodyHtml}) <= 1000000`,
    ),
    check(
      'petitions_response_check',
      sql`(
        ${table.response} is null
        and ${table.responseHtml} is null
        and ${table.responseText} is null
      ) or (
        jsonb_typeof(${table.response}) = 'object'
        and ${table.responseHtml} is not null
        and octet_length(${table.responseHtml}) <= 1000000
        and ${table.responseText} is not null
      )`,
    ),
    check(
      'petitions_responsible_check',
      sql`(
        ${table.responsibleKind} is null
        and ${table.responsibleReferenceId} is null
        and ${table.responsibleCommunityUnitId} is null
        and ${table.responsibleEnterpriseId} is null
        and ${table.responsibleTitle} is null
        and ${table.responsiblePublicPath} is null
        and ${table.responsibleIsHistorical} is null
      ) or (
        ${table.responsibleKind} = 'community-structure-unit'
        and ${table.responsibleReferenceId} is not null
        and ${table.responsibleTitle} is not null
        and ${table.responsibleIsHistorical} is not null
        and ${table.responsibleEnterpriseId} is null
        and (
          (not ${table.responsibleIsHistorical} and ${table.responsibleCommunityUnitId} = ${table.responsibleReferenceId})
          or (${table.responsibleIsHistorical} and ${table.responsibleCommunityUnitId} is null)
        )
      ) or (
        ${table.responsibleKind} = 'enterprise'
        and ${table.responsibleReferenceId} is not null
        and ${table.responsibleTitle} is not null
        and ${table.responsibleIsHistorical} is not null
        and ${table.responsibleCommunityUnitId} is null
        and (
          (not ${table.responsibleIsHistorical} and ${table.responsibleEnterpriseId} = ${table.responsibleReferenceId})
          or (${table.responsibleIsHistorical} and ${table.responsibleEnterpriseId} is null)
        )
      )`,
    ),
    check(
      'petitions_responsible_snapshot_check',
      sql`${table.responsibleTitle} is null or (
        length(btrim(${table.responsibleTitle})) between 1 and 500
        and ${table.responsibleTitle} = btrim(${table.responsibleTitle})
        and (${table.responsiblePublicPath} is null or left(${table.responsiblePublicPath}, 1) = '/')
      )`,
    ),
    check(
      'petitions_threshold_check',
      sql`${table.requiredSignatureCount} > 0
        and ${table.signatureDurationDays} between 1 and 3650`,
    ),
    check(
      'petitions_lifecycle_timeline_check',
      sql`(
        ${table.lifecycle} in ('pending-moderation', 'rejected')
        and ${table.publishedAt} is null
        and ${table.signatureDeadlineAt} is null
      ) or (
        ${table.lifecycle} in ('collecting', 'insufficient-support', 'awaiting-response', 'answered')
        and ${table.publishedAt} is not null
        and ${table.signatureDeadlineAt} > ${table.publishedAt}
      )`,
    ),
    check(
      'petitions_answer_check',
      sql`(
        ${table.lifecycle} = 'answered'
        and ${table.answeredAt} is not null
        and ${table.answeredAt} >= ${table.signatureDeadlineAt}
        and ${table.response} is not null
        and ${table.responsibleKind} is not null
      ) or (
        ${table.lifecycle} <> 'answered'
        and ${table.answeredAt} is null
      )`,
    ),
    check('petitions_revision_check', sql`${table.revision} >= 0`),
    check(
      'petitions_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}
        and (${table.publishedAt} is null or ${table.publishedAt} >= ${table.createdAt})
        and (${table.answeredAt} is null or ${table.answeredAt} >= ${table.publishedAt})`,
    ),
  ],
)

/**
 * Import-only immutable source evidence. Product repositories deliberately use
 * `petitions.number` and never expose these legacy values as business truth.
 */
export const petitionLegacyProvenance = pgTable(
  'petition_legacy_provenance',
  {
    petitionId: uuid()
      .primaryKey()
      .references(() => petitions.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    legacyNumber: integer(),
    legacyNumberBackup: integer(),
  },
  (table) => [
    check(
      'petition_legacy_provenance_number_check',
      sql`(${table.legacyNumber} is null or ${table.legacyNumber} > 0)
        and (${table.legacyNumberBackup} is null or ${table.legacyNumberBackup} > 0)`,
    ),
  ],
)

export const petitionSettingsNews = pgTable(
  'petition_settings_news',
  {
    settingsSingleton: boolean()
      .notNull()
      .references(() => petitionSettings.singleton, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    newsArticleId: uuid()
      .notNull()
      .references(() => newsArticles.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    position: integer().notNull(),
  },
  (table) => [
    primaryKey({
      name: 'petition_settings_news_primary',
      columns: [table.settingsSingleton, table.newsArticleId],
    }),
    uniqueIndex('petition_settings_news_position_unique').on(
      table.settingsSingleton,
      table.position,
    ),
    check(
      'petition_settings_news_singleton_check',
      sql`${table.settingsSingleton} = true`,
    ),
    check(
      'petition_settings_news_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
  ],
)

export const petitionSettingsDocuments = pgTable(
  'petition_settings_documents',
  {
    settingsSingleton: boolean()
      .notNull()
      .references(() => petitionSettings.singleton, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    documentId: uuid()
      .notNull()
      .references(() => documents.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    position: integer().notNull(),
  },
  (table) => [
    primaryKey({
      name: 'petition_settings_documents_primary',
      columns: [table.settingsSingleton, table.documentId],
    }),
    uniqueIndex('petition_settings_documents_position_unique').on(
      table.settingsSingleton,
      table.position,
    ),
    check(
      'petition_settings_documents_singleton_check',
      sql`${table.settingsSingleton} = true`,
    ),
    check(
      'petition_settings_documents_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
  ],
)

export const petitionFiles = pgTable(
  'petition_files',
  {
    id: uuid().primaryKey(),
    petitionId: uuid()
      .notNull()
      .references(() => petitions.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    objectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    role: petitionFileRole().notNull(),
    title: varchar({ length: 300 }),
    position: integer().notNull(),
    originalName: varchar({ length: 1_024 }).notNull(),
    mediaType: varchar({ length: 255 }).notNull(),
    byteSize: integer().notNull(),
  },
  (table) => [
    uniqueIndex('petition_files_object_unique').on(
      table.petitionId,
      table.objectId,
    ),
    uniqueIndex('petition_files_role_position_unique').on(
      table.petitionId,
      table.role,
      table.position,
    ),
    index('petition_files_object_index').on(table.objectId, table.petitionId),
    check(
      'petition_files_position_check',
      sql`${table.position} between 0 and 1000000
        and (${table.role} <> 'cover' or ${table.position} = 0)`,
    ),
    check(
      'petition_files_media_check',
      sql`${table.mediaType} ~* '^[a-z0-9!#$&^_.+-]+/[a-z0-9!#$&^_.+-]+$'
        and (${table.role} not in ('cover', 'gallery') or ${table.mediaType} like 'image/%')`,
    ),
    check(
      'petition_files_snapshot_check',
      sql`length(btrim(${table.originalName})) between 1 and 1024
        and ${table.originalName} = btrim(${table.originalName})
        and ${table.byteSize} between 1 and 10485760
        and (${table.title} is null or (
          length(btrim(${table.title})) between 1 and 300
          and ${table.title} = btrim(${table.title})
        ))`,
    ),
  ],
)

export const petitionVotes = pgTable(
  'petition_votes',
  {
    petitionId: uuid()
      .notNull()
      .references(() => petitions.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    actorId: uuid().notNull(),
    actorSnapshot: jsonb('actor_snapshot')
      .$type<PetitionActorSnapshot>()
      .notNull(),
    signedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    consentVersion: varchar({ length: 100 }),
    imported: boolean().notNull(),
  },
  (table) => [
    primaryKey({
      name: 'petition_votes_primary',
      columns: [table.petitionId, table.actorId],
    }),
    index('petition_votes_actor_signed_index').on(
      table.actorId,
      table.signedAt,
      table.petitionId,
    ),
    index('petition_votes_petition_signed_index').on(
      table.petitionId,
      table.signedAt,
      table.actorId,
    ),
    check(
      'petition_votes_snapshot_check',
      sql`jsonb_typeof(${table.actorSnapshot}) = 'object'
        and ${table.actorSnapshot} ? 'actorId'
        and jsonb_typeof(${table.actorSnapshot}->'actorId') = 'string'
        and ${table.actorSnapshot}->>'actorId' = ${table.actorId}::text`,
    ),
    check(
      'petition_votes_consent_check',
      sql`(${table.imported} and (${table.consentVersion} is null or length(btrim(${table.consentVersion})) > 0))
        or (not ${table.imported} and length(btrim(${table.consentVersion})) between 1 and 100)`,
    ),
  ],
)

/** Lifecycle and actor values are immutable snapshots, not identity FKs. */
export const petitionLifecycleEvents = pgTable(
  'petition_lifecycle_events',
  {
    id: uuid().primaryKey(),
    petitionId: uuid()
      .notNull()
      .references(() => petitions.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    position: integer().notNull(),
    fromLifecycle: petitionLifecycle(),
    toLifecycle: petitionLifecycle().notNull(),
    actor: jsonb('actor_snapshot').$type<PetitionActorSnapshot>().notNull(),
    reason: varchar({ length: 1_000 }),
    imported: boolean().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('petition_lifecycle_events_position_unique').on(
      table.petitionId,
      table.position,
    ),
    index('petition_lifecycle_events_time_index').on(
      table.petitionId,
      table.createdAt,
      table.id,
    ),
    check(
      'petition_lifecycle_events_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
    check(
      'petition_lifecycle_events_snapshot_check',
      sql`jsonb_typeof(${table.actor}) = 'object'
        and ${table.actor} ? 'actorId'
        and jsonb_typeof(${table.actor}->'actorId') = 'string'
        and ((${table.position} = 0 and ${table.fromLifecycle} is null)
          or (${table.position} > 0 and ${table.fromLifecycle} is not null))`,
    ),
    check(
      'petition_lifecycle_events_transition_check',
      sql`${table.fromLifecycle} is null or ${table.fromLifecycle} <> ${table.toLifecycle}`,
    ),
    check(
      'petition_lifecycle_events_reason_check',
      sql`${table.reason} is null or (
        length(btrim(${table.reason})) between 1 and 1000
        and ${table.reason} = btrim(${table.reason})
      )`,
    ),
  ],
)

export const petitionNotificationDeliveries = pgTable(
  'petition_notification_deliveries',
  {
    id: uuid().primaryKey(),
    petitionId: uuid()
      .notNull()
      .references(() => petitions.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    templateKey: varchar({ length: 200 }).notNull(),
    state: petitionNotificationState().notNull(),
    attemptCount: integer().notNull(),
    nextAttemptAt: timestamp({ withTimezone: true, mode: 'date' }),
    deliveredAt: timestamp({ withTimezone: true, mode: 'date' }),
    lastErrorCode: varchar({ length: 200 }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('petition_notification_deliveries_queue_index').on(
      table.state,
      table.nextAttemptAt,
      table.id,
    ),
    index('petition_notification_deliveries_petition_index').on(
      table.petitionId,
      table.createdAt,
      table.id,
    ),
    check(
      'petition_notification_deliveries_template_check',
      sql`length(btrim(${table.templateKey})) between 1 and 200
        and ${table.templateKey} = btrim(${table.templateKey})`,
    ),
    check(
      'petition_notification_deliveries_attempt_check',
      sql`${table.attemptCount} >= 0`,
    ),
    check(
      'petition_notification_deliveries_state_check',
      sql`(
        ${table.state} = 'pending'
        and ${table.nextAttemptAt} is not null
        and ${table.deliveredAt} is null
        and ${table.lastErrorCode} is null
      ) or (
        ${table.state} = 'delivered'
        and ${table.nextAttemptAt} is null
        and ${table.deliveredAt} is not null
        and ${table.lastErrorCode} is null
      ) or (
        ${table.state} in ('failed', 'cancelled')
        and ${table.nextAttemptAt} is null
        and ${table.deliveredAt} is null
      )`,
    ),
    check(
      'petition_notification_deliveries_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}
        and (${table.nextAttemptAt} is null or ${table.nextAttemptAt} >= ${table.createdAt})
        and (${table.deliveredAt} is null or ${table.deliveredAt} >= ${table.createdAt})`,
    ),
    check(
      'petition_notification_deliveries_error_check',
      sql`${table.lastErrorCode} is null or (
        length(btrim(${table.lastErrorCode})) between 1 and 200
        and ${table.lastErrorCode} = btrim(${table.lastErrorCode})
      )`,
    ),
  ],
)

export const petitionOutboxIntents = pgTable(
  'petition_outbox_intents',
  {
    id: uuid().primaryKey(),
    petitionId: uuid()
      .notNull()
      .references(() => petitions.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    kind: petitionOutboxKind().notNull(),
    templateKey: varchar({ length: 200 }).notNull(),
    recipientActorId: uuid(),
    lifecycleEventId: uuid().references(() => petitionLifecycleEvents.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    availableAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    processedAt: timestamp({ withTimezone: true, mode: 'date' }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('petition_outbox_intents_available_index').on(
      table.availableAt,
      table.id,
    ),
    index('petition_outbox_intents_deadline_queue_index')
      .on(table.availableAt, table.id)
      .where(
        sql`${table.kind} = 'deadline-evaluation' and ${table.processedAt} is null`,
      ),
    index('petition_outbox_intents_petition_index').on(
      table.petitionId,
      table.createdAt,
      table.id,
    ),
    check(
      'petition_outbox_intents_template_check',
      sql`length(btrim(${table.templateKey})) between 1 and 200
        and ${table.templateKey} = btrim(${table.templateKey})`,
    ),
    check(
      'petition_outbox_intents_shape_check',
      sql`(${table.kind} = 'deadline-evaluation' and ${table.recipientActorId} is null and ${table.lifecycleEventId} is not null)
        or ${table.kind} = 'notification'`,
    ),
    check(
      'petition_outbox_intents_timestamp_check',
      sql`${table.availableAt} >= ${table.createdAt}
        and (${table.processedAt} is null or ${table.processedAt} >= ${table.createdAt})`,
    ),
  ],
)
