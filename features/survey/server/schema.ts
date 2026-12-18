import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { documents } from '@dosvit/documents/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const surveyLifecycle = pgEnum('survey_lifecycle', [
  'draft',
  'scheduled',
  'active',
  'finished',
  'archived',
])

export const surveyLifecycleBoundary = pgEnum('survey_lifecycle_boundary', [
  'start',
  'finish',
])

export const surveyNotificationIntentKind = pgEnum(
  'survey_notification_intent_kind',
  ['opened', 'finished', 'comment-reply'],
)

export const surveyVisibility = pgEnum('survey_visibility', [
  'public',
  'hidden',
])

export const surveyQuestionType = pgEnum('survey_question_type', [
  'single',
  'multiple',
  'text',
])

export const surveyAgeBand = pgEnum('survey_age_band', [
  'UP_TO_18',
  '19_TO_25',
  '26_TO_40',
  '41_TO_60',
  'OVER_60',
  'UNDISCLOSED',
])

export const surveyGenderResponse = pgEnum('survey_gender_response', [
  'FEMALE',
  'MALE',
  'OTHER',
  'UNDISCLOSED',
])

export const surveyCommentModeration = pgEnum('survey_comment_moderation', [
  'visible',
  'hidden',
])

export const surveyCommentReaction = pgEnum('survey_comment_reaction', [
  'like',
  'dislike',
])

export const surveySettings = pgTable(
  'survey_settings',
  {
    singleton: boolean().primaryKey().default(true),
    about: jsonb('about_json').$type<TiptapDocument>().notNull(),
    aboutHtml: text().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check('survey_settings_singleton_check', sql`${table.singleton} = true`),
    check('survey_settings_revision_check', sql`${table.revision} >= 0`),
    check(
      'survey_settings_about_object_check',
      sql`jsonb_typeof(${table.about}) = 'object'`,
    ),
    check(
      'survey_settings_html_size_check',
      sql`octet_length(${table.aboutHtml}) <= 1000000`,
    ),
  ],
)

export const surveyCategories = pgTable(
  'survey_categories',
  {
    id: uuid().primaryKey(),
    slug: varchar({ length: 160 }).notNull(),
    name: varchar({ length: 200 }).notNull(),
    color: varchar({ length: 7 }),
    isActive: boolean().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('survey_categories_slug_unique').on(table.slug),
    index('survey_categories_active_name_index').on(
      table.isActive,
      table.name,
      table.id,
    ),
    check(
      'survey_categories_slug_check',
      sql`${table.slug} = lower(btrim(${table.slug})) and ${table.slug} ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'`,
    ),
    check(
      'survey_categories_name_check',
      sql`length(btrim(${table.name})) > 0 and ${table.name} = btrim(${table.name})`,
    ),
    check(
      'survey_categories_color_check',
      sql`${table.color} is null or ${table.color} ~ '^#[0-9a-f]{6}$'`,
    ),
    check('survey_categories_revision_check', sql`${table.revision} >= 0`),
    check(
      'survey_categories_archive_state_check',
      sql`(
        (${table.isActive} and ${table.archivedAt} is null)
        or
        (not ${table.isActive} and ${table.archivedAt} is not null)
      )`,
    ),
  ],
)

export const surveys = pgTable(
  'surveys',
  {
    id: uuid().primaryKey(),
    legacyId: varchar({ length: 200 }),
    title: varchar({ length: 100 }).notNull(),
    description: jsonb('description_json').$type<TiptapDocument>().notNull(),
    descriptionHtml: text().notNull(),
    categoryId: uuid()
      .notNull()
      .references(() => surveyCategories.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    lifecycle: surveyLifecycle().notNull(),
    visibility: surveyVisibility().notNull(),
    startsAt: timestamp({ withTimezone: true, mode: 'date' }),
    endsAt: timestamp({ withTimezone: true, mode: 'date' }),
    commentsEnabled: boolean().notNull(),
    collectsDemographics: boolean().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    finishedAt: timestamp({ withTimezone: true, mode: 'date' }),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
    manualFinishReason: varchar({ length: 500 }),
  },
  (table) => [
    index('surveys_public_lifecycle_index').on(
      table.visibility,
      table.lifecycle,
      table.startsAt,
      table.endsAt,
      table.id,
    ),
    index('surveys_category_lifecycle_index').on(
      table.categoryId,
      table.lifecycle,
      table.startsAt,
      table.id,
    ),
    index('surveys_admin_updated_index').on(
      table.lifecycle,
      table.updatedAt,
      table.id,
    ),
    check(
      'surveys_title_check',
      sql`length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'surveys_description_object_check',
      sql`jsonb_typeof(${table.description}) = 'object'`,
    ),
    check(
      'surveys_description_html_size_check',
      sql`octet_length(${table.descriptionHtml}) <= 1000000`,
    ),
    check('surveys_revision_check', sql`${table.revision} >= 0`),
    check(
      'surveys_schedule_check',
      sql`(
        (${table.lifecycle} = 'draft' and ${table.startsAt} is null and ${table.endsAt} is null)
        or
        (${table.lifecycle} <> 'draft' and ${table.startsAt} is not null and ${table.endsAt} is not null and ${table.endsAt} > ${table.startsAt})
      )`,
    ),
    check(
      'surveys_archive_state_check',
      sql`(
        (${table.lifecycle} = 'archived' and ${table.archivedAt} is not null and ${table.visibility} = 'hidden')
        or
        (${table.lifecycle} <> 'archived' and ${table.archivedAt} is null)
      )`,
    ),
    check(
      'surveys_finish_state_check',
      sql`${table.lifecycle} in ('finished', 'archived') or (${table.finishedAt} is null and ${table.manualFinishReason} is null)`,
    ),
  ],
)

/**
 * Durable work due when the clock-derived public lifecycle crosses a boundary.
 * These rows drive side effects such as search projection refreshes; they do
 * not replace the editorial lifecycle stored on the Survey aggregate.
 */
export const surveyLifecycleIntents = pgTable(
  'survey_lifecycle_intents',
  {
    surveyId: uuid()
      .notNull()
      .references(() => surveys.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    boundary: surveyLifecycleBoundary().notNull(),
    dueAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    processedAt: timestamp({ withTimezone: true, mode: 'date' }),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'survey_lifecycle_intents_primary',
      columns: [table.surveyId, table.boundary],
    }),
    index('survey_lifecycle_intents_due_index')
      .on(table.dueAt, table.surveyId, table.boundary)
      .where(sql`${table.processedAt} is null`),
    check(
      'survey_lifecycle_intents_revision_check',
      sql`${table.revision} >= 0`,
    ),
  ],
)

export const surveyDocuments = pgTable(
  'survey_documents',
  {
    surveyId: uuid()
      .notNull()
      .references(() => surveys.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    documentId: uuid()
      .notNull()
      .references(() => documents.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
  },
  (table) => [
    primaryKey({
      name: 'survey_documents_primary',
      columns: [table.surveyId, table.documentId],
    }),
    index('survey_documents_document_index').on(
      table.documentId,
      table.surveyId,
    ),
  ],
)

export const surveyAttachments = pgTable(
  'survey_attachments',
  {
    id: uuid().primaryKey(),
    surveyId: uuid()
      .notNull()
      .references(() => surveys.id, {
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
    position: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('survey_attachments_object_unique').on(
      table.surveyId,
      table.objectId,
    ),
    uniqueIndex('survey_attachments_position_unique').on(
      table.surveyId,
      table.position,
    ),
    check('survey_attachments_position_check', sql`${table.position} >= 0`),
    check(
      'survey_attachments_title_check',
      sql`${table.title} is null or (length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title}))`,
    ),
  ],
)

export const surveyQuestions = pgTable(
  'survey_questions',
  {
    id: uuid().primaryKey(),
    surveyId: uuid()
      .notNull()
      .references(() => surveys.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    type: surveyQuestionType().notNull(),
    title: varchar({ length: 500 }).notNull(),
    position: integer().notNull(),
    minimumSelections: integer(),
    maximumSelections: integer(),
    maximumLength: integer(),
  },
  (table) => [
    unique('survey_questions_survey_identity_unique').on(
      table.surveyId,
      table.id,
    ),
    uniqueIndex('survey_questions_position_unique').on(
      table.surveyId,
      table.position,
    ),
    check(
      'survey_questions_title_check',
      sql`length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})`,
    ),
    check('survey_questions_position_check', sql`${table.position} >= 0`),
    check(
      'survey_questions_policy_check',
      sql`(
        (${table.type} = 'single' and ${table.minimumSelections} is null and ${table.maximumSelections} is null and ${table.maximumLength} is null)
        or
        (${table.type} = 'multiple' and ${table.minimumSelections} is not null and ${table.maximumSelections} is not null and ${table.minimumSelections} >= 1 and ${table.maximumSelections} >= ${table.minimumSelections} and ${table.maximumLength} is null)
        or
        (${table.type} = 'text' and ${table.minimumSelections} is null and ${table.maximumSelections} is null and ${table.maximumLength} is not null and ${table.maximumLength} between 1 and 5000)
      )`,
    ),
  ],
)

export const surveyVariants = pgTable(
  'survey_variants',
  {
    id: uuid().primaryKey(),
    surveyId: uuid().notNull(),
    questionId: uuid().notNull(),
    title: varchar({ length: 300 }).notNull(),
    position: integer().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'survey_variants_question_ownership_fk',
      columns: [table.surveyId, table.questionId],
      foreignColumns: [surveyQuestions.surveyId, surveyQuestions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    unique('survey_variants_question_identity_unique').on(
      table.questionId,
      table.id,
    ),
    uniqueIndex('survey_variants_position_unique').on(
      table.questionId,
      table.position,
    ),
    check(
      'survey_variants_title_check',
      sql`length(btrim(${table.title})) > 0 and ${table.title} = btrim(${table.title})`,
    ),
    check('survey_variants_position_check', sql`${table.position} >= 0`),
  ],
)

export const surveySubmissions = pgTable(
  'survey_submissions',
  {
    id: uuid().primaryKey(),
    surveyId: uuid()
      .notNull()
      .references(() => surveys.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    actorId: uuid().notNull(),
    actorDisplayName: varchar({ length: 300 }).notNull(),
    submittedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    ageBand: surveyAgeBand(),
    gender: surveyGenderResponse(),
    consentVersion: varchar({ length: 100 }),
    demographicsCapturedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    unique('survey_submissions_survey_identity_unique').on(
      table.surveyId,
      table.id,
    ),
    uniqueIndex('survey_submissions_actor_unique').on(
      table.surveyId,
      table.actorId,
    ),
    index('survey_submissions_time_index').on(
      table.surveyId,
      table.submittedAt,
      table.id,
    ),
    check(
      'survey_submissions_demographics_snapshot_check',
      sql`(
        ${table.ageBand} is null and ${table.gender} is null and ${table.consentVersion} is null and ${table.demographicsCapturedAt} is null
      ) or (
        ${table.ageBand} is not null and ${table.gender} is not null and ${table.consentVersion} is not null and ${table.demographicsCapturedAt} is not null
      )`,
    ),
    check(
      'survey_submissions_actor_name_check',
      sql`length(btrim(${table.actorDisplayName})) between 1 and 300 and ${table.actorDisplayName} = btrim(${table.actorDisplayName})`,
    ),
  ],
)

export const surveyAnswers = pgTable(
  'survey_answers',
  {
    id: uuid().primaryKey(),
    surveyId: uuid().notNull(),
    submissionId: uuid().notNull(),
    questionId: uuid().notNull(),
    type: surveyQuestionType().notNull(),
    text: text(),
  },
  (table) => [
    foreignKey({
      name: 'survey_answers_submission_ownership_fk',
      columns: [table.surveyId, table.submissionId],
      foreignColumns: [surveySubmissions.surveyId, surveySubmissions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'survey_answers_question_ownership_fk',
      columns: [table.surveyId, table.questionId],
      foreignColumns: [surveyQuestions.surveyId, surveyQuestions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    unique('survey_answers_question_identity_unique').on(
      table.id,
      table.questionId,
    ),
    uniqueIndex('survey_answers_submission_question_unique').on(
      table.submissionId,
      table.questionId,
    ),
    check(
      'survey_answers_text_shape_check',
      sql`(
        (${table.type} = 'text' and ${table.text} is not null and length(btrim(${table.text})) > 0 and octet_length(${table.text}) <= 20000)
        or
        (${table.type} <> 'text' and ${table.text} is null)
      )`,
    ),
  ],
)

export const surveyAnswerVariants = pgTable(
  'survey_answer_variants',
  {
    answerId: uuid().notNull(),
    questionId: uuid().notNull(),
    variantId: uuid().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'survey_answer_variants_answer_question_fk',
      columns: [table.answerId, table.questionId],
      foreignColumns: [surveyAnswers.id, surveyAnswers.questionId],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'survey_answer_variants_variant_question_fk',
      columns: [table.questionId, table.variantId],
      foreignColumns: [surveyVariants.questionId, surveyVariants.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    primaryKey({
      name: 'survey_answer_variants_primary',
      columns: [table.answerId, table.variantId],
    }),
  ],
)

export const surveyComments = pgTable(
  'survey_comments',
  {
    id: uuid().primaryKey(),
    surveyId: uuid()
      .notNull()
      .references(() => surveys.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    parentId: uuid(),
    actorId: uuid().notNull(),
    actorDisplayName: varchar({ length: 300 }).notNull(),
    message: varchar({ length: 5_000 }).notNull(),
    moderation: surveyCommentModeration().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    unique('survey_comments_survey_identity_unique').on(
      table.surveyId,
      table.id,
    ),
    foreignKey({
      name: 'survey_comments_parent_survey_fk',
      columns: [table.surveyId, table.parentId],
      foreignColumns: [table.surveyId, table.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('survey_comments_public_index').on(
      table.surveyId,
      table.moderation,
      table.createdAt,
      table.id,
    ),
    check(
      'survey_comments_message_check',
      sql`length(btrim(${table.message})) > 0 and ${table.message} = btrim(${table.message})`,
    ),
    check('survey_comments_revision_check', sql`${table.revision} >= 0`),
    check(
      'survey_comments_not_self_check',
      sql`${table.parentId} is null or ${table.parentId} <> ${table.id}`,
    ),
  ],
)

/**
 * One immutable actor-addressed notification intent.
 *
 * Recipient contact data deliberately stays out of this table. The worker
 * resolves the municipality-local actor projection only while materializing
 * the shared delivery request, whose immutable recipient snapshot then owns
 * retries and suppression checks.
 */
export const surveyNotificationIntents = pgTable(
  'survey_notification_intents',
  {
    id: uuid().primaryKey(),
    sourceKey: varchar({ length: 128 }).notNull(),
    kind: surveyNotificationIntentKind().notNull(),
    surveyId: uuid()
      .notNull()
      .references(() => surveys.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    commentId: uuid().references(() => surveyComments.id, {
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
    uniqueIndex('survey_notification_intents_source_unique').on(
      table.sourceKey,
    ),
    index('survey_notification_intents_due_index')
      .on(table.availableAt, table.id)
      .where(sql`${table.processedAt} is null`),
    index('survey_notification_intents_actor_index').on(
      table.recipientActorId,
      table.createdAt,
    ),
    check(
      'survey_notification_intents_source_key_check',
      sql`${table.sourceKey} ~ '^[A-Za-z0-9][A-Za-z0-9:._-]*$'`,
    ),
    check(
      'survey_notification_intents_revision_check',
      sql`${table.revision} >= 0`,
    ),
    check(
      'survey_notification_intents_shape_check',
      sql`(
        ${table.kind} = 'comment-reply' and ${table.commentId} is not null
      ) or (
        ${table.kind} in ('opened', 'finished') and ${table.commentId} is null
      )`,
    ),
    check(
      'survey_notification_intents_timestamps_check',
      sql`${table.updatedAt} >= ${table.createdAt}
        and ${table.availableAt} >= ${table.createdAt}
        and (${table.processedAt} is null or ${table.processedAt} >= ${table.createdAt})`,
    ),
  ],
)

export const surveyCommentReactions = pgTable(
  'survey_comment_reactions',
  {
    commentId: uuid()
      .notNull()
      .references(() => surveyComments.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    actorId: uuid().notNull(),
    actorDisplayName: varchar({ length: 300 }).notNull(),
    reaction: surveyCommentReaction().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'survey_comment_reactions_primary',
      columns: [table.commentId, table.actorId],
    }),
    index('survey_comment_reactions_kind_index').on(
      table.commentId,
      table.reaction,
      table.actorId,
    ),
    check(
      'survey_comment_reactions_actor_name_check',
      sql`length(btrim(${table.actorDisplayName})) between 1 and 300 and ${table.actorDisplayName} = btrim(${table.actorDisplayName})`,
    ),
  ],
)
