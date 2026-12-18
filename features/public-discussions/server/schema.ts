import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type {
  PublicDiscussionAddress,
  PublicDiscussionLifecycle,
  PublicDiscussionVisibility,
} from '@dosvit/contracts/public-discussions'
import type { TiptapManagedDocument } from '@dosvit/contracts/rich-text'
import { documents } from '@dosvit/documents/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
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

export const publicDiscussionLifecycle = pgEnum('public_discussion_lifecycle', [
  'draft',
  'scheduled',
  'open',
  'closed',
  'archived',
] as const satisfies readonly [
  PublicDiscussionLifecycle,
  PublicDiscussionLifecycle,
  PublicDiscussionLifecycle,
  PublicDiscussionLifecycle,
  PublicDiscussionLifecycle,
])

export const publicDiscussionActLifecycleBoundary = pgEnum(
  'public_discussion_act_lifecycle_boundary',
  ['open', 'close'],
)

export const publicDiscussionNotificationIntentKind = pgEnum(
  'public_discussion_notification_intent_kind',
  ['opened', 'closed', 'comment-reply'],
)

export const publicDiscussionVisibility = pgEnum(
  'public_discussion_visibility',
  ['public', 'hidden'] as const satisfies readonly [
    PublicDiscussionVisibility,
    PublicDiscussionVisibility,
  ],
)

export const publicDiscussionReferenceKind = pgEnum(
  'public_discussion_reference_kind',
  ['community-structure-unit', 'enterprise'],
)

export const publicDiscussionReaction = pgEnum('public_discussion_reaction', [
  'like',
  'dislike',
])

export const publicDiscussionCommentModeration = pgEnum(
  'public_discussion_comment_moderation',
  ['visible', 'hidden'],
)

export type PublicDiscussionContentOwnerKind =
  | 'about'
  | 'act-intro'
  | 'section'
  | 'consultation'

const dictionaryColumns = () => ({
  id: uuid().primaryKey(),
  name: varchar({ length: 200 }).notNull(),
  color: varchar({ length: 7 }),
  isActive: boolean().notNull(),
  revision: integer().notNull(),
  createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
})

const dictionaryChecks = <
  Table extends {
    readonly name: AnyPgColumn
    readonly color: AnyPgColumn
    readonly isActive: AnyPgColumn
    readonly revision: AnyPgColumn
  },
>(
  prefix: string,
  table: Table,
) => [
  uniqueIndex(`${prefix}_name_unique`).on(sql`lower(${table.name})`),
  index(`${prefix}_active_name_index`).on(
    table.isActive,
    table.name,
    table.revision,
  ),
  check(
    `${prefix}_name_check`,
    sql`length(btrim(${table.name})) between 1 and 200 and ${table.name} = btrim(${table.name})`,
  ),
  check(
    `${prefix}_color_check`,
    sql`${table.color} is null or ${table.color} ~ '^#[0-9a-f]{6}$'`,
  ),
  check(`${prefix}_revision_check`, sql`${table.revision} >= 0`),
]

export const publicDiscussionsSettings = pgTable(
  'public_discussions_settings',
  {
    key: varchar({ length: 32 }).primaryKey(),
    about: jsonb('about_json').$type<TiptapManagedDocument>().notNull(),
    aboutHtml: text().notNull(),
    sourceHtmlSha256: varchar('source_html_sha256', { length: 64 }),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'public_discussions_settings_singleton_check',
      sql`${table.key} = 'default'`,
    ),
    check(
      'public_discussions_settings_about_check',
      sql`jsonb_typeof(${table.about}) = 'object'`,
    ),
    check(
      'public_discussions_settings_html_size_check',
      sql`octet_length(${table.aboutHtml}) <= 1000000`,
    ),
    check(
      'public_discussions_settings_source_html_sha256_check',
      sql`${table.sourceHtmlSha256} is null or ${table.sourceHtmlSha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'public_discussions_settings_revision_check',
      sql`${table.revision} >= 0`,
    ),
  ],
)

export const publicDiscussionCategories = pgTable(
  'public_discussion_categories',
  dictionaryColumns(),
  (table) => dictionaryChecks('public_discussion_categories', table),
)

export const publicDiscussionTypes = pgTable(
  'public_discussion_types',
  dictionaryColumns(),
  (table) => dictionaryChecks('public_discussion_types', table),
)

export const publicDiscussionTags = pgTable(
  'public_discussion_tags',
  dictionaryColumns(),
  (table) => dictionaryChecks('public_discussion_tags', table),
)

export const publicDiscussionActs = pgTable(
  'public_discussion_acts',
  {
    id: uuid().primaryKey(),
    legacyId: varchar({ length: 200 }),
    title: varchar({ length: 200 }).notNull(),
    lifecycle: publicDiscussionLifecycle().notNull(),
    visibility: publicDiscussionVisibility().notNull(),
    intro: jsonb('intro_json').$type<TiptapManagedDocument>().notNull(),
    introHtml: text().notNull(),
    sourceHtmlSha256: varchar('source_html_sha256', { length: 64 }),
    categoryId: uuid()
      .notNull()
      .references(() => publicDiscussionCategories.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    typeId: uuid()
      .notNull()
      .references(() => publicDiscussionTypes.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    authorKind: publicDiscussionReferenceKind().notNull(),
    authorCommunityUnitId: uuid().references(() => communityStructureUnits.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    authorEnterpriseId: uuid().references(() => enterprises.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    initiatorKind: publicDiscussionReferenceKind().notNull(),
    initiatorCommunityUnitId: uuid().references(
      () => communityStructureUnits.id,
      { onDelete: 'restrict', onUpdate: 'restrict' },
    ),
    initiatorEnterpriseId: uuid().references(() => enterprises.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    opensAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    closesAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
    closedAt: timestamp({ withTimezone: true, mode: 'date' }),
    closeReason: varchar({ length: 500 }),
  },
  (table) => [
    uniqueIndex('public_discussion_acts_legacy_id_unique')
      .on(table.legacyId)
      .where(sql`${table.legacyId} is not null`),
    index('public_discussion_acts_public_index').on(
      table.visibility,
      table.lifecycle,
      table.opensAt,
      table.closesAt,
      table.id,
    ),
    index('public_discussion_acts_admin_index').on(
      table.lifecycle,
      table.updatedAt,
      table.id,
    ),
    index('public_discussion_acts_category_index').on(
      table.categoryId,
      table.opensAt,
      table.id,
    ),
    index('public_discussion_acts_type_index').on(
      table.typeId,
      table.opensAt,
      table.id,
    ),
    check(
      'public_discussion_acts_title_check',
      sql`length(btrim(${table.title})) between 1 and 200 and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'public_discussion_acts_intro_check',
      sql`jsonb_typeof(${table.intro}) = 'object' and octet_length(${table.introHtml}) <= 1000000`,
    ),
    check(
      'public_discussion_acts_source_html_sha256_check',
      sql`${table.sourceHtmlSha256} is null or ${table.sourceHtmlSha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'public_discussion_acts_interval_check',
      sql`${table.closesAt} > ${table.opensAt}`,
    ),
    check(
      'public_discussion_acts_author_check',
      sql`(
        (${table.authorKind} = 'community-structure-unit'
          and ${table.authorCommunityUnitId} is not null
          and ${table.authorEnterpriseId} is null)
        or
        (${table.authorKind} = 'enterprise'
          and ${table.authorCommunityUnitId} is null
          and ${table.authorEnterpriseId} is not null)
      )`,
    ),
    check(
      'public_discussion_acts_initiator_check',
      sql`(
        (${table.initiatorKind} = 'community-structure-unit'
          and ${table.initiatorCommunityUnitId} is not null
          and ${table.initiatorEnterpriseId} is null)
        or
        (${table.initiatorKind} = 'enterprise'
          and ${table.initiatorCommunityUnitId} is null
          and ${table.initiatorEnterpriseId} is not null)
      )`,
    ),
    check('public_discussion_acts_revision_check', sql`${table.revision} >= 0`),
    check(
      'public_discussion_acts_archive_check',
      sql`(
        (${table.lifecycle} = 'archived' and ${table.archivedAt} is not null)
        or
        (${table.lifecycle} <> 'archived' and ${table.archivedAt} is null)
      )`,
    ),
    check(
      'public_discussion_acts_closed_check',
      sql`${table.lifecycle} <> 'closed' or ${table.closedAt} is not null`,
    ),
  ],
)

/**
 * Durable work due when a clock-derived Act lifecycle crosses a boundary.
 * Editorial lifecycle remains on the aggregate; this table only guarantees
 * downstream side effects such as search refreshes.
 */
export const publicDiscussionActLifecycleIntents = pgTable(
  'public_discussion_act_lifecycle_intents',
  {
    actId: uuid()
      .notNull()
      .references(() => publicDiscussionActs.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    boundary: publicDiscussionActLifecycleBoundary().notNull(),
    dueAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    processedAt: timestamp({ withTimezone: true, mode: 'date' }),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'public_discussion_act_lifecycle_intents_primary',
      columns: [table.actId, table.boundary],
    }),
    index('public_discussion_act_lifecycle_intents_due_index')
      .on(table.dueAt, table.actId, table.boundary)
      .where(sql`${table.processedAt} is null`),
    check(
      'public_discussion_act_lifecycle_intents_revision_check',
      sql`${table.revision} >= 0`,
    ),
  ],
)

export const publicDiscussionActTags = pgTable(
  'public_discussion_act_tags',
  {
    actId: uuid()
      .notNull()
      .references(() => publicDiscussionActs.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    tagId: uuid()
      .notNull()
      .references(() => publicDiscussionTags.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
  },
  (table) => [
    primaryKey({
      columns: [table.actId, table.tagId],
      name: 'public_discussion_act_tags_primary',
    }),
    index('public_discussion_act_tags_tag_index').on(table.tagId, table.actId),
  ],
)

export const publicDiscussionActDocuments = pgTable(
  'public_discussion_act_documents',
  {
    actId: uuid()
      .notNull()
      .references(() => publicDiscussionActs.id, {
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
      columns: [table.actId, table.documentId],
      name: 'public_discussion_act_documents_primary',
    }),
    uniqueIndex('public_discussion_act_documents_position_unique').on(
      table.actId,
      table.position,
    ),
    index('public_discussion_act_documents_document_index').on(
      table.documentId,
      table.actId,
    ),
    check(
      'public_discussion_act_documents_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
  ],
)

export const publicDiscussionSections = pgTable(
  'public_discussion_sections',
  {
    id: uuid().primaryKey(),
    actId: uuid()
      .notNull()
      .references(() => publicDiscussionActs.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    anchorKey: varchar({ length: 100 }).notNull(),
    title: varchar({ length: 300 }),
    content: jsonb('content_json').$type<TiptapManagedDocument>().notNull(),
    contentHtml: text().notNull(),
    sourceHtmlSha256: varchar('source_html_sha256', { length: 64 }),
    position: integer().notNull(),
  },
  (table) => [
    uniqueIndex('public_discussion_sections_anchor_unique').on(
      table.actId,
      table.anchorKey,
    ),
    uniqueIndex('public_discussion_sections_position_unique').on(
      table.actId,
      table.position,
    ),
    index('public_discussion_sections_act_index').on(
      table.actId,
      table.position,
      table.id,
    ),
    check(
      'public_discussion_sections_anchor_check',
      sql`${table.anchorKey} = lower(btrim(${table.anchorKey})) and ${table.anchorKey} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
    check(
      'public_discussion_sections_title_check',
      sql`${table.title} is null or (length(btrim(${table.title})) between 1 and 300 and ${table.title} = btrim(${table.title}))`,
    ),
    check(
      'public_discussion_sections_content_check',
      sql`jsonb_typeof(${table.content}) = 'object' and octet_length(${table.contentHtml}) <= 1000000`,
    ),
    check(
      'public_discussion_sections_source_html_sha256_check',
      sql`${table.sourceHtmlSha256} is null or ${table.sourceHtmlSha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'public_discussion_sections_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
  ],
)

export const publicDiscussionComments = pgTable(
  'public_discussion_comments',
  {
    id: uuid().primaryKey(),
    actId: uuid().references(() => publicDiscussionActs.id, {
      onDelete: 'cascade',
      onUpdate: 'restrict',
    }),
    sectionId: uuid().references(() => publicDiscussionSections.id, {
      onDelete: 'cascade',
      onUpdate: 'restrict',
    }),
    parentId: uuid().references(
      (): AnyPgColumn => publicDiscussionComments.id,
      { onDelete: 'restrict', onUpdate: 'restrict' },
    ),
    actorId: uuid().notNull(),
    actorDisplayName: varchar({ length: 300 }).notNull(),
    message: text().notNull(),
    moderation: publicDiscussionCommentModeration().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('public_discussion_comments_act_index').on(
      table.actId,
      table.parentId,
      table.createdAt,
      table.id,
    ),
    index('public_discussion_comments_section_index').on(
      table.sectionId,
      table.parentId,
      table.createdAt,
      table.id,
    ),
    index('public_discussion_comments_actor_index').on(
      table.actorId,
      table.createdAt,
      table.id,
    ),
    check(
      'public_discussion_comments_target_check',
      sql`(
        (${table.actId} is not null and ${table.sectionId} is null)
        or
        (${table.actId} is null and ${table.sectionId} is not null)
      )`,
    ),
    check(
      'public_discussion_comments_actor_name_check',
      sql`length(btrim(${table.actorDisplayName})) between 1 and 300 and ${table.actorDisplayName} = btrim(${table.actorDisplayName})`,
    ),
    check(
      'public_discussion_comments_message_check',
      sql`length(btrim(${table.message})) between 1 and 5000 and ${table.message} = btrim(${table.message})`,
    ),
  ],
)

/** Actor-addressed, transactionally durable notification work. */
export const publicDiscussionNotificationIntents = pgTable(
  'public_discussion_notification_intents',
  {
    id: uuid().primaryKey(),
    sourceKey: varchar({ length: 128 }).notNull(),
    kind: publicDiscussionNotificationIntentKind().notNull(),
    actId: uuid()
      .notNull()
      .references(() => publicDiscussionActs.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    commentId: uuid().references(() => publicDiscussionComments.id, {
      onDelete: 'cascade',
      onUpdate: 'restrict',
    }),
    recipientActorId: uuid().notNull(),
    revision: integer().notNull(),
    availableAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    processedAt: timestamp({ withTimezone: true, mode: 'date' }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('public_discussion_notification_intents_source_unique').on(
      table.sourceKey,
    ),
    index('public_discussion_notification_intents_due_index')
      .on(table.availableAt, table.id)
      .where(sql`${table.processedAt} is null`),
    index('public_discussion_notification_intents_actor_index').on(
      table.recipientActorId,
      table.createdAt,
    ),
    check(
      'public_discussion_notification_intents_source_key_check',
      sql`${table.sourceKey} ~ '^[A-Za-z0-9][A-Za-z0-9:._-]*$'`,
    ),
    check(
      'public_discussion_notification_intents_revision_check',
      sql`${table.revision} >= 0`,
    ),
    check(
      'public_discussion_notification_intents_shape_check',
      sql`(
        ${table.kind} = 'comment-reply' and ${table.commentId} is not null
      ) or (
        ${table.kind} in ('opened', 'closed') and ${table.commentId} is null
      )`,
    ),
    check(
      'public_discussion_notification_intents_timestamps_check',
      sql`${table.updatedAt} >= ${table.createdAt}
        and ${table.availableAt} >= ${table.createdAt}
        and (${table.processedAt} is null or ${table.processedAt} >= ${table.createdAt})`,
    ),
  ],
)

export const publicDiscussionActReactions = pgTable(
  'public_discussion_act_reactions',
  {
    actId: uuid()
      .notNull()
      .references(() => publicDiscussionActs.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    actorId: uuid().notNull(),
    reaction: publicDiscussionReaction().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.actId, table.actorId],
      name: 'public_discussion_act_reactions_primary',
    }),
    index('public_discussion_act_reactions_actor_index').on(
      table.actorId,
      table.actId,
    ),
  ],
)

export const publicDiscussionSectionReactions = pgTable(
  'public_discussion_section_reactions',
  {
    sectionId: uuid()
      .notNull()
      .references(() => publicDiscussionSections.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    actorId: uuid().notNull(),
    reaction: publicDiscussionReaction().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.sectionId, table.actorId],
      name: 'public_discussion_section_reactions_primary',
    }),
    index('public_discussion_section_reactions_actor_index').on(
      table.actorId,
      table.sectionId,
    ),
  ],
)

export const publicDiscussionCommentReactions = pgTable(
  'public_discussion_comment_reactions',
  {
    commentId: uuid()
      .notNull()
      .references(() => publicDiscussionComments.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    actorId: uuid().notNull(),
    reaction: publicDiscussionReaction().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.commentId, table.actorId],
      name: 'public_discussion_comment_reactions_primary',
    }),
    index('public_discussion_comment_reactions_actor_index').on(
      table.actorId,
      table.commentId,
    ),
  ],
)

export const publicDiscussionConsultations = pgTable(
  'public_discussion_consultations',
  {
    id: uuid().primaryKey(),
    legacyId: varchar({ length: 200 }),
    title: varchar({ length: 200 }).notNull(),
    description: jsonb('description_json')
      .$type<TiptapManagedDocument>()
      .notNull(),
    descriptionHtml: text().notNull(),
    sourceHtmlSha256: varchar('source_html_sha256', { length: 64 }),
    startsAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    visibility: publicDiscussionVisibility().notNull(),
    initiatorKind: publicDiscussionReferenceKind(),
    initiatorCommunityUnitId: uuid().references(
      () => communityStructureUnits.id,
      { onDelete: 'restrict', onUpdate: 'restrict' },
    ),
    initiatorEnterpriseId: uuid().references(() => enterprises.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    address: jsonb('address_json').$type<PublicDiscussionAddress>().notNull(),
    addressNote: varchar({ length: 200 }),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('public_discussion_consultations_legacy_unique')
      .on(table.legacyId)
      .where(sql`${table.legacyId} is not null`),
    index('public_discussion_consultations_public_index').on(
      table.visibility,
      table.archivedAt,
      table.startsAt,
      table.id,
    ),
    index('public_discussion_consultations_admin_index').on(
      table.updatedAt,
      table.id,
    ),
    check(
      'public_discussion_consultations_title_check',
      sql`length(btrim(${table.title})) between 1 and 200 and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'public_discussion_consultations_description_check',
      sql`jsonb_typeof(${table.description}) = 'object' and octet_length(${table.descriptionHtml}) <= 1000000`,
    ),
    check(
      'public_discussion_consultations_source_html_sha256_check',
      sql`${table.sourceHtmlSha256} is null or ${table.sourceHtmlSha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'public_discussion_consultations_initiator_check',
      sql`(
        (${table.initiatorKind} is null
          and ${table.initiatorCommunityUnitId} is null
          and ${table.initiatorEnterpriseId} is null)
        or
        (${table.initiatorKind} = 'community-structure-unit'
          and ${table.initiatorCommunityUnitId} is not null
          and ${table.initiatorEnterpriseId} is null)
        or
        (${table.initiatorKind} = 'enterprise'
          and ${table.initiatorCommunityUnitId} is null
          and ${table.initiatorEnterpriseId} is not null)
      )`,
    ),
    check(
      'public_discussion_consultations_address_check',
      sql`jsonb_typeof(${table.address}) = 'object'`,
    ),
    check(
      'public_discussion_consultations_revision_check',
      sql`${table.revision} >= 0`,
    ),
  ],
)

/** Durable refresh work for the upcoming-to-past Consultation boundary. */
export const publicDiscussionConsultationLifecycleIntents = pgTable(
  'public_discussion_consultation_lifecycle_intents',
  {
    consultationId: uuid()
      .primaryKey()
      .references(() => publicDiscussionConsultations.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    dueAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    processedAt: timestamp({ withTimezone: true, mode: 'date' }),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('public_discussion_consultation_lifecycle_intents_due_index')
      .on(table.dueAt, table.consultationId)
      .where(sql`${table.processedAt} is null`),
    check(
      'public_discussion_consultation_lifecycle_intents_revision_check',
      sql`${table.revision} >= 0`,
    ),
  ],
)

export const publicDiscussionConsultationActs = pgTable(
  'public_discussion_consultation_acts',
  {
    consultationId: uuid()
      .notNull()
      .references(() => publicDiscussionConsultations.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    actId: uuid()
      .notNull()
      .references(() => publicDiscussionActs.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    position: integer().notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.consultationId, table.actId],
      name: 'public_discussion_consultation_acts_primary',
    }),
    uniqueIndex('public_discussion_consultation_acts_position_unique').on(
      table.consultationId,
      table.position,
    ),
    index('public_discussion_consultation_acts_act_index').on(
      table.actId,
      table.consultationId,
    ),
    check(
      'public_discussion_consultation_acts_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
  ],
)

/**
 * Polymorphic ownership is intentional: migrated About, intro, section, and
 * consultation documents share one deterministic object-occurrence contract.
 */
export const publicDiscussionContentObjects = pgTable(
  'public_discussion_content_objects',
  {
    ownerKind: varchar('owner_kind', { length: 20 })
      .$type<PublicDiscussionContentOwnerKind>()
      .notNull(),
    ownerId: varchar('owner_id', { length: 200 }).notNull(),
    objectId: uuid('object_id')
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    position: integer().notNull(),
  },
  (table) => [
    primaryKey({
      name: 'public_discussion_content_objects_primary',
      columns: [table.ownerKind, table.ownerId, table.position],
    }),
    index('public_discussion_content_objects_object_index').on(
      table.objectId,
      table.ownerKind,
      table.ownerId,
    ),
    check(
      'public_discussion_content_objects_owner_kind_check',
      sql`${table.ownerKind} in ('about', 'act-intro', 'section', 'consultation')`,
    ),
    check(
      'public_discussion_content_objects_owner_id_check',
      sql`length(btrim(${table.ownerId})) between 1 and 200 and ${table.ownerId} = btrim(${table.ownerId})`,
    ),
    check(
      'public_discussion_content_objects_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
  ],
)
