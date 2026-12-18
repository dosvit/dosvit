import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type {
  AppealAddress,
  AppealSource,
  AppealStatus,
  AppealStatusBehavior,
  AppealType,
} from '@dosvit/contracts/appeals'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { documents } from '@dosvit/documents/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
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

import type { AppealActorSnapshot, AppealSettingsRecord } from './model'

export const appealType = pgEnum('appeal_type', [
  'proposal',
  'complaint',
  'application',
] as const satisfies readonly [AppealType, AppealType, AppealType])

export const appealSource = pgEnum('appeal_source', [
  'citizen',
  'admin',
] as const satisfies readonly [AppealSource, AppealSource])

export const appealStatusBehavior = pgEnum('appeal_status_behavior', [
  'submitted',
  'in-review',
  'action-required',
  'resolved',
  'rejected',
  'legacy-other',
] as const satisfies readonly [
  AppealStatusBehavior,
  AppealStatusBehavior,
  AppealStatusBehavior,
  AppealStatusBehavior,
  AppealStatusBehavior,
  AppealStatusBehavior,
])

export const appealResponsibleKind = pgEnum('appeal_responsible_kind', [
  'community-structure-unit',
  'enterprise',
])

export const appealFileRole = pgEnum('appeal_file_role', [
  'cover',
  'gallery',
  'video',
  'document',
])

export const appealFileMediaType = pgEnum('appeal_file_media_type', [
  'image/jpeg',
  'image/png',
  'video/mp4',
  'application/pdf',
])

export const appealNotificationState = pgEnum('appeal_notification_state', [
  'pending',
  'delivered',
  'failed',
  'cancelled',
])

export const appealSettings = pgTable(
  'appeal_settings',
  {
    singleton: boolean().primaryKey().default(true),
    profileRequirements: jsonb('profile_requirements_json')
      .$type<AppealSettingsRecord['profileRequirements']>()
      .notNull(),
    rulesContent: jsonb('rules_content_json').$type<TiptapDocument>().notNull(),
    rulesContentHtml: text().notNull(),
    rulesVersion: varchar({ length: 100 }).notNull(),
    rulesEffectiveAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    termsContent: jsonb('terms_content_json').$type<TiptapDocument>().notNull(),
    termsContentHtml: text().notNull(),
    termsVersion: varchar({ length: 100 }).notNull(),
    termsEffectiveAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    reminderAfterHours: integer(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check('appeal_settings_singleton_check', sql`${table.singleton} = true`),
    check(
      'appeal_settings_profile_requirements_check',
      sql`jsonb_typeof(${table.profileRequirements}) = 'object'`,
    ),
    check(
      'appeal_settings_policy_content_check',
      sql`jsonb_typeof(${table.rulesContent}) = 'object'
        and jsonb_typeof(${table.termsContent}) = 'object'
        and octet_length(${table.rulesContentHtml}) <= 1000000
        and octet_length(${table.termsContentHtml}) <= 1000000`,
    ),
    check(
      'appeal_settings_policy_version_check',
      sql`length(btrim(${table.rulesVersion})) between 1 and 100
        and ${table.rulesVersion} = btrim(${table.rulesVersion})
        and length(btrim(${table.termsVersion})) between 1 and 100
        and ${table.termsVersion} = btrim(${table.termsVersion})`,
    ),
    check(
      'appeal_settings_reminder_check',
      sql`${table.reminderAfterHours} is null or ${table.reminderAfterHours} between 1 and 8760`,
    ),
    check('appeal_settings_revision_check', sql`${table.revision} >= 0`),
    check(
      'appeal_settings_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

/** Counters live apart from editable settings so their revisions stay independent. */
export const appealState = pgTable(
  'appeal_state',
  {
    singleton: boolean().primaryKey().default(true),
    numberSequence: integer().notNull(),
    workflowRevision: integer().notNull(),
  },
  (table) => [
    check('appeal_state_singleton_check', sql`${table.singleton} = true`),
    check(
      'appeal_state_number_sequence_check',
      sql`${table.numberSequence} >= 0`,
    ),
    check(
      'appeal_state_workflow_revision_check',
      sql`${table.workflowRevision} >= 0`,
    ),
  ],
)

export const appealTopics = pgTable(
  'appeal_topics',
  {
    id: uuid().primaryKey(),
    code: varchar({ length: 100 }).notNull(),
    label: varchar({ length: 200 }).notNull(),
    color: varchar({ length: 7 }),
    isActive: boolean().notNull(),
    position: integer().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('appeal_topics_code_unique').on(table.code),
    index('appeal_topics_active_position_index').on(
      table.isActive,
      table.position,
      table.id,
    ),
    check(
      'appeal_topics_code_check',
      sql`${table.code} = lower(btrim(${table.code}))
        and ${table.code} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
    check(
      'appeal_topics_label_check',
      sql`length(btrim(${table.label})) between 1 and 200
        and ${table.label} = btrim(${table.label})`,
    ),
    check(
      'appeal_topics_color_check',
      sql`${table.color} is null or ${table.color} ~ '^#[0-9a-f]{6}$'`,
    ),
    check(
      'appeal_topics_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
    check('appeal_topics_revision_check', sql`${table.revision} >= 0`),
    check(
      'appeal_topics_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const appealStatuses = pgTable(
  'appeal_statuses',
  {
    id: uuid().primaryKey(),
    code: varchar({ length: 100 }).notNull(),
    label: varchar({ length: 200 }).notNull(),
    color: varchar({ length: 7 }).notNull(),
    behavior: appealStatusBehavior().notNull(),
    isPublic: boolean().notNull(),
    isInitial: boolean().notNull(),
    isTerminal: boolean().notNull(),
    isActive: boolean().notNull(),
    position: integer().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('appeal_statuses_code_unique').on(table.code),
    uniqueIndex('appeal_statuses_active_initial_unique')
      .on(table.isInitial)
      .where(sql`${table.isActive} and ${table.isInitial}`),
    index('appeal_statuses_active_position_index').on(
      table.isActive,
      table.position,
      table.id,
    ),
    check(
      'appeal_statuses_code_check',
      sql`${table.code} = lower(btrim(${table.code}))
        and ${table.code} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
    check(
      'appeal_statuses_label_check',
      sql`length(btrim(${table.label})) between 1 and 200
        and ${table.label} = btrim(${table.label})`,
    ),
    check(
      'appeal_statuses_color_check',
      sql`${table.color} ~ '^#[0-9a-f]{6}$'`,
    ),
    check(
      'appeal_statuses_initial_check',
      sql`not ${table.isInitial} or (
        ${table.isActive}
        and not ${table.isTerminal}
        and ${table.behavior} <> 'legacy-other'
      )`,
    ),
    check(
      'appeal_statuses_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
    check('appeal_statuses_revision_check', sql`${table.revision} >= 0`),
    check(
      'appeal_statuses_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const appealStatusTransitions = pgTable(
  'appeal_status_transitions',
  {
    id: uuid().primaryKey(),
    fromStatusId: uuid()
      .notNull()
      .references(() => appealStatuses.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    toStatusId: uuid()
      .notNull()
      .references(() => appealStatuses.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    requiresResponse: boolean().notNull(),
    requiresResponsible: boolean().notNull(),
    isActive: boolean().notNull(),
    revision: integer().notNull(),
  },
  (table) => [
    uniqueIndex('appeal_status_transitions_edge_unique').on(
      table.fromStatusId,
      table.toStatusId,
    ),
    index('appeal_status_transitions_active_from_index').on(
      table.isActive,
      table.fromStatusId,
      table.toStatusId,
    ),
    check(
      'appeal_status_transitions_edge_check',
      sql`${table.fromStatusId} <> ${table.toStatusId}`,
    ),
    check(
      'appeal_status_transitions_revision_check',
      sql`${table.revision} >= 0`,
    ),
  ],
)

export const appeals = pgTable(
  'appeals',
  {
    id: uuid().primaryKey(),
    number: varchar({ length: 100 }).notNull(),
    source: appealSource().notNull(),
    type: appealType().notNull(),
    isPublic: boolean().notNull(),
    topicId: uuid()
      .notNull()
      .references(() => appealTopics.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    statusId: uuid()
      .notNull()
      .references(() => appealStatuses.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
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
    address: jsonb('address_json').$type<AppealAddress>(),
    responsibleKind: appealResponsibleKind(),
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
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('appeals_number_unique').on(table.number),
    index('appeals_public_status_created_index').on(
      table.isPublic,
      table.statusId,
      table.createdAt,
      table.id,
    ),
    index('appeals_author_created_index').on(
      table.authorActorId,
      table.createdAt,
      table.id,
    ),
    index('appeals_admin_updated_index').on(table.updatedAt, table.id),
    index('appeals_topic_filter_index').on(table.topicId, table.id),
    index('appeals_type_filter_index').on(table.type, table.id),
    index('appeals_responsible_filter_index').on(
      table.responsibleReferenceId,
      table.id,
    ),
    check(
      'appeals_number_check',
      sql`length(btrim(${table.number})) between 1 and 100
        and ${table.number} = btrim(${table.number})`,
    ),
    check(
      'appeals_actor_snapshot_check',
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
      'appeals_source_actor_check',
      sql`${table.source} <> 'citizen' or (
        ${table.authorActorId} = ${table.submittedByActorId}
        and ${table.authorDisplayName} = ${table.submittedByDisplayName}
        and ${table.authorEmail} is not distinct from ${table.submittedByEmail}
        and ${table.authorPhone} is not distinct from ${table.submittedByPhone}
      )`,
    ),
    check(
      'appeals_body_check',
      sql`jsonb_typeof(${table.body}) = 'object'
        and length(btrim(${table.bodyText})) > 0
        and octet_length(${table.bodyHtml}) <= 1000000`,
    ),
    check(
      'appeals_response_check',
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
      'appeals_address_check',
      sql`${table.address} is null or (
        jsonb_typeof(${table.address}) = 'object'
        and ${table.address} ? 'latitude'
        and ${table.address} ? 'longitude'
        and (
          (
            ${table.address}->'latitude' = 'null'::jsonb
            and ${table.address}->'longitude' = 'null'::jsonb
          ) or (
            jsonb_typeof(${table.address}->'latitude') = 'number'
            and jsonb_typeof(${table.address}->'longitude') = 'number'
            and (${table.address}->>'latitude')::numeric between -90 and 90
            and (${table.address}->>'longitude')::numeric between -180 and 180
          )
        )
      )`,
    ),
    check(
      'appeals_responsible_check',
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
          (
            not ${table.responsibleIsHistorical}
            and ${table.responsibleCommunityUnitId} = ${table.responsibleReferenceId}
          ) or (
            ${table.responsibleIsHistorical}
            and ${table.responsibleCommunityUnitId} is null
          )
        )
      ) or (
        ${table.responsibleKind} = 'enterprise'
        and ${table.responsibleReferenceId} is not null
        and ${table.responsibleTitle} is not null
        and ${table.responsibleIsHistorical} is not null
        and ${table.responsibleCommunityUnitId} is null
        and (
          (
            not ${table.responsibleIsHistorical}
            and ${table.responsibleEnterpriseId} = ${table.responsibleReferenceId}
          ) or (
            ${table.responsibleIsHistorical}
            and ${table.responsibleEnterpriseId} is null
          )
        )
      )`,
    ),
    check(
      'appeals_responsible_snapshot_check',
      sql`${table.responsibleTitle} is null or (
        length(btrim(${table.responsibleTitle})) between 1 and 500
        and ${table.responsibleTitle} = btrim(${table.responsibleTitle})
        and (
          ${table.responsiblePublicPath} is null
          or left(${table.responsiblePublicPath}, 1) = '/'
        )
      )`,
    ),
    check('appeals_revision_check', sql`${table.revision} >= 0`),
    check(
      'appeals_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const appealSettingsDocuments = pgTable(
  'appeal_settings_documents',
  {
    settingsSingleton: boolean()
      .notNull()
      .references(() => appealSettings.singleton, {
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
      name: 'appeal_settings_documents_primary',
      columns: [table.settingsSingleton, table.documentId],
    }),
    uniqueIndex('appeal_settings_documents_position_unique').on(
      table.settingsSingleton,
      table.position,
    ),
    index('appeal_settings_documents_document_index').on(table.documentId),
    check(
      'appeal_settings_documents_singleton_check',
      sql`${table.settingsSingleton} = true`,
    ),
    check(
      'appeal_settings_documents_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
  ],
)

export const appealFiles = pgTable(
  'appeal_files',
  {
    id: uuid().primaryKey(),
    appealId: uuid()
      .notNull()
      .references(() => appeals.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    objectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    role: appealFileRole().notNull(),
    title: varchar({ length: 300 }),
    position: integer().notNull(),
    originalName: varchar({ length: 1_024 }).notNull(),
    mediaType: appealFileMediaType().notNull(),
    byteSize: integer().notNull(),
  },
  (table) => [
    uniqueIndex('appeal_files_object_unique').on(
      table.appealId,
      table.objectId,
    ),
    uniqueIndex('appeal_files_role_position_unique').on(
      table.appealId,
      table.role,
      table.position,
    ),
    index('appeal_files_object_index').on(table.objectId, table.appealId),
    check(
      'appeal_files_position_check',
      sql`${table.position} between 0 and 1000000
        and (${table.role} <> 'cover' or ${table.position} = 0)`,
    ),
    check(
      'appeal_files_role_media_check',
      sql`(
        ${table.role} in ('cover', 'gallery')
        and ${table.mediaType} in ('image/jpeg', 'image/png')
      ) or (
        ${table.role} = 'video'
        and ${table.mediaType} = 'video/mp4'
      ) or (
        ${table.role} = 'document'
        and ${table.mediaType} = 'application/pdf'
      )`,
    ),
    check(
      'appeal_files_snapshot_check',
      sql`length(btrim(${table.originalName})) between 1 and 1024
        and ${table.originalName} = btrim(${table.originalName})
        and ${table.byteSize} between 1 and 10485760
        and (
          ${table.title} is null
          or (
            length(btrim(${table.title})) between 1 and 300
            and ${table.title} = btrim(${table.title})
          )
        )`,
    ),
  ],
)

/**
 * Status and actor values are snapshots, deliberately not foreign keys to
 * mutable dictionaries or identity projections. Repositories append rows.
 */
export const appealStatusEvents = pgTable(
  'appeal_status_events',
  {
    id: uuid().primaryKey(),
    appealId: uuid()
      .notNull()
      .references(() => appeals.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    position: integer().notNull(),
    fromStatus: jsonb('from_status_snapshot').$type<AppealStatus>(),
    toStatus: jsonb('to_status_snapshot').$type<AppealStatus>().notNull(),
    actor: jsonb('actor_snapshot').$type<AppealActorSnapshot>().notNull(),
    reason: varchar({ length: 1_000 }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    imported: boolean().notNull(),
  },
  (table) => [
    uniqueIndex('appeal_status_events_position_unique').on(
      table.appealId,
      table.position,
    ),
    index('appeal_status_events_time_index').on(
      table.appealId,
      table.createdAt,
      table.id,
    ),
    check(
      'appeal_status_events_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
    check(
      'appeal_status_events_snapshot_check',
      sql`jsonb_typeof(${table.toStatus}) = 'object'
        and jsonb_typeof(${table.actor}) = 'object'
        and (
          (${table.position} = 0 and ${table.fromStatus} is null)
          or (
            ${table.position} > 0
            and jsonb_typeof(${table.fromStatus}) = 'object'
          )
        )`,
    ),
    check(
      'appeal_status_events_reason_check',
      sql`${table.reason} is null or (
        length(btrim(${table.reason})) between 1 and 1000
        and ${table.reason} = btrim(${table.reason})
      )`,
    ),
  ],
)

export const appealNotificationDeliveries = pgTable(
  'appeal_notification_deliveries',
  {
    id: uuid().primaryKey(),
    appealId: uuid()
      .notNull()
      .references(() => appeals.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    templateKey: varchar({ length: 200 }).notNull(),
    state: appealNotificationState().notNull(),
    attemptCount: integer().notNull(),
    nextAttemptAt: timestamp({ withTimezone: true, mode: 'date' }),
    deliveredAt: timestamp({ withTimezone: true, mode: 'date' }),
    lastErrorCode: varchar({ length: 200 }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('appeal_notification_deliveries_queue_index').on(
      table.state,
      table.nextAttemptAt,
      table.id,
    ),
    index('appeal_notification_deliveries_appeal_index').on(
      table.appealId,
      table.createdAt,
      table.id,
    ),
    check(
      'appeal_notification_deliveries_template_check',
      sql`length(btrim(${table.templateKey})) between 1 and 200
        and ${table.templateKey} = btrim(${table.templateKey})`,
    ),
    check(
      'appeal_notification_deliveries_attempt_check',
      sql`${table.attemptCount} between 0 and 1000`,
    ),
    check(
      'appeal_notification_deliveries_state_check',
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
      'appeal_notification_deliveries_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}
        and (
          ${table.nextAttemptAt} is null
          or ${table.nextAttemptAt} >= ${table.createdAt}
        )
        and (
          ${table.deliveredAt} is null
          or ${table.deliveredAt} >= ${table.createdAt}
        )`,
    ),
    check(
      'appeal_notification_deliveries_error_check',
      sql`${table.lastErrorCode} is null or (
        length(btrim(${table.lastErrorCode})) between 1 and 200
        and ${table.lastErrorCode} = btrim(${table.lastErrorCode})
      )`,
    ),
  ],
)
