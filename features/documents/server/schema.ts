import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type {
  DocumentBulkStartInput,
  DocumentBulkStatus,
  DocumentLifecycleState,
} from '@dosvit/contracts/documents'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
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

export const documentLifecycleState = pgEnum('document_lifecycle_state', [
  'draft',
  'published',
  'archived',
] as const satisfies readonly [
  DocumentLifecycleState,
  DocumentLifecycleState,
  DocumentLifecycleState,
])

export const documentFileRole = pgEnum('document_file_role', [
  'main',
  'attachment',
])

export const documentBulkRunState = pgEnum('document_bulk_run_state', [
  'queued',
  'running',
  'completed',
  'completed-with-errors',
] as const satisfies readonly DocumentBulkStatus['state'][])

export const documentBulkRowState = pgEnum('document_bulk_row_state', [
  'waiting',
  'creating',
  'succeeded',
  'failed',
] as const satisfies readonly DocumentBulkStatus['rows'][number]['state'][])

export const documentTypes = pgTable(
  'document_types',
  {
    id: uuid().primaryKey(),
    title: varchar({ length: 200 }).notNull(),
    color: varchar({ length: 7 }),
    sortOrder: integer().notNull(),
    isActive: boolean().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('document_types_order_index').on(
      table.sortOrder,
      table.title,
      table.id,
    ),
    check('document_types_title_check', sql`length(btrim(${table.title})) > 0`),
    check(
      'document_types_color_check',
      sql`${table.color} is null or ${table.color} ~ '^#[0-9a-f]{6}$'`,
    ),
    check('document_types_sort_check', sql`${table.sortOrder} >= 0`),
  ],
)

export const documentBusinessStatuses = pgTable(
  'document_statuses',
  {
    id: uuid().primaryKey(),
    title: varchar({ length: 200 }).notNull(),
    color: varchar({ length: 7 }),
    isActive: boolean().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('document_statuses_title_index').on(table.title, table.id),
    check(
      'document_statuses_title_check',
      sql`length(btrim(${table.title})) > 0`,
    ),
    check(
      'document_statuses_color_check',
      sql`${table.color} is null or ${table.color} ~ '^#[0-9a-f]{6}$'`,
    ),
  ],
)

export const documentCategories = pgTable(
  'document_categories',
  {
    id: uuid().primaryKey(),
    title: varchar({ length: 200 }).notNull(),
    sortOrder: integer().notNull(),
    isActive: boolean().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('document_categories_order_index').on(
      table.sortOrder,
      table.title,
      table.id,
    ),
    check(
      'document_categories_title_check',
      sql`length(btrim(${table.title})) > 0`,
    ),
    check('document_categories_sort_check', sql`${table.sortOrder} >= 0`),
  ],
)

export const documentTags = pgTable(
  'document_tags',
  {
    id: uuid().primaryKey(),
    title: varchar({ length: 200 }).notNull(),
    color: varchar({ length: 7 }),
    isActive: boolean().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('document_tags_title_index').on(table.title, table.id),
    check('document_tags_title_check', sql`length(btrim(${table.title})) > 0`),
    check(
      'document_tags_color_check',
      sql`${table.color} is null or ${table.color} ~ '^#[0-9a-f]{6}$'`,
    ),
  ],
)

export const documentKeywords = pgTable(
  'document_keywords',
  {
    id: uuid().primaryKey(),
    title: varchar({ length: 200 }).notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('document_keywords_title_index').on(table.title, table.id),
    check(
      'document_keywords_title_check',
      sql`length(btrim(${table.title})) > 0`,
    ),
  ],
)

export const documentConvocations = pgTable(
  'document_convocations',
  {
    id: uuid().primaryKey(),
    title: varchar({ length: 200 }).notNull(),
    sortOrder: integer(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('document_convocations_order_index').on(
      table.sortOrder,
      table.title,
      table.id,
    ),
    check(
      'document_convocations_title_check',
      sql`length(btrim(${table.title})) > 0`,
    ),
    check(
      'document_convocations_sort_check',
      sql`${table.sortOrder} is null or ${table.sortOrder} >= 0`,
    ),
  ],
)

export const documentSessions = pgTable(
  'document_sessions',
  {
    id: uuid().primaryKey(),
    convocationId: uuid().references(() => documentConvocations.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    title: varchar({ length: 200 }).notNull(),
    sortOrder: integer(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('document_sessions_order_index').on(
      table.convocationId,
      table.sortOrder,
      table.title,
      table.id,
    ),
    check(
      'document_sessions_title_check',
      sql`length(btrim(${table.title})) > 0`,
    ),
    check(
      'document_sessions_sort_check',
      sql`${table.sortOrder} is null or ${table.sortOrder} >= 0`,
    ),
  ],
)

export const documents = pgTable(
  'documents',
  {
    id: uuid().primaryKey(),
    number: varchar({ length: 35 }),
    title: varchar({ length: 400 }).notNull(),
    state: documentLifecycleState().notNull(),
    typeId: uuid()
      .notNull()
      .references(() => documentTypes.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    businessStatusId: uuid()
      .notNull()
      .references(() => documentBusinessStatuses.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    categoryId: uuid().references(() => documentCategories.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    sessionId: uuid().references(() => documentSessions.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    convocationId: uuid().references(() => documentConvocations.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    responsibleUnitId: uuid().references(() => communityStructureUnits.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    publicationDate: date({ mode: 'string' }).notNull(),
    acceptedOn: date({ mode: 'string' }),
    expiresOn: date({ mode: 'string' }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    index('documents_public_order_index').on(
      table.state,
      table.publicationDate,
      table.id,
    ),
    index('documents_type_filter_index').on(
      table.state,
      table.typeId,
      table.id,
    ),
    index('documents_status_filter_index').on(
      table.state,
      table.businessStatusId,
      table.id,
    ),
    index('documents_category_filter_index').on(
      table.state,
      table.categoryId,
      table.id,
    ),
    index('documents_session_filter_index').on(
      table.sessionId,
      table.convocationId,
      table.id,
    ),
    index('documents_responsible_unit_index').on(
      table.responsibleUnitId,
      table.id,
    ),
    index('documents_number_index').on(table.number, table.id),
    check(
      'documents_number_check',
      sql`${table.number} is null or length(btrim(${table.number})) > 0`,
    ),
    check('documents_title_check', sql`length(btrim(${table.title})) > 0`),
    check(
      'documents_date_order_check',
      sql`${table.acceptedOn} is null or ${table.expiresOn} is null or ${table.expiresOn} >= ${table.acceptedOn}`,
    ),
    check(
      'documents_lifecycle_check',
      sql`(
        (${table.state} in ('draft', 'published') and ${table.archivedAt} is null)
        or
        (${table.state} = 'archived' and ${table.archivedAt} is not null)
      )`,
    ),
  ],
)

export const documentTagLinks = pgTable(
  'document_tag_links',
  {
    documentId: uuid()
      .notNull()
      .references(() => documents.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    tagId: uuid()
      .notNull()
      .references(() => documentTags.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
  },
  (table) => [
    primaryKey({
      name: 'document_tag_links_primary',
      columns: [table.documentId, table.tagId],
    }),
    index('document_tag_links_tag_index').on(table.tagId, table.documentId),
  ],
)

export const documentKeywordLinks = pgTable(
  'document_keyword_links',
  {
    documentId: uuid()
      .notNull()
      .references(() => documents.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    keywordId: uuid()
      .notNull()
      .references(() => documentKeywords.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
  },
  (table) => [
    primaryKey({
      name: 'document_keyword_links_primary',
      columns: [table.documentId, table.keywordId],
    }),
    index('document_keyword_links_keyword_index').on(
      table.keywordId,
      table.documentId,
    ),
  ],
)

/**
 * Orientation is intentionally explicit: a row means source -> target.
 * Import symmetrization remains blocked on the beta.26 source sample gate.
 */
export const documentRelations = pgTable(
  'document_relations',
  {
    sourceDocumentId: uuid()
      .notNull()
      .references(() => documents.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    targetDocumentId: uuid()
      .notNull()
      .references(() => documents.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
  },
  (table) => [
    primaryKey({
      name: 'document_relations_primary',
      columns: [table.sourceDocumentId, table.targetDocumentId],
    }),
    index('document_relations_target_index').on(
      table.targetDocumentId,
      table.sourceDocumentId,
    ),
    check(
      'document_relations_not_self_check',
      sql`${table.sourceDocumentId} <> ${table.targetDocumentId}`,
    ),
  ],
)

export const documentAttachments = pgTable(
  'document_attachments',
  {
    id: uuid().primaryKey(),
    documentId: uuid()
      .notNull()
      .references(() => documents.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    storedObjectId: uuid().references(() => storedObjects.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    role: documentFileRole().notNull(),
    title: varchar({ length: 400 }),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('document_attachments_one_main_unique')
      .on(table.documentId)
      .where(sql`${table.role} = 'main'`),
    uniqueIndex('document_attachments_object_unique')
      .on(table.documentId, table.storedObjectId)
      .where(sql`${table.storedObjectId} is not null`),
    index('document_attachments_order_index').on(
      table.documentId,
      table.role,
      table.sortOrder,
      table.id,
    ),
    check(
      'document_attachments_title_check',
      sql`${table.title} is null or length(btrim(${table.title})) > 0`,
    ),
    check('document_attachments_sort_check', sql`${table.sortOrder} >= 0`),
  ],
)

export const documentArchives = pgTable(
  'document_archives',
  {
    id: uuid().primaryKey(),
    slug: varchar({ length: 160 }).notNull(),
    title: varchar({ length: 400 }).notNull(),
    year: integer(),
    state: documentLifecycleState().notNull(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('document_archives_slug_unique').on(table.slug),
    index('document_archives_public_order_index').on(
      table.state,
      table.sortOrder,
      table.id,
    ),
    check(
      'document_archives_slug_check',
      sql`${table.slug} = lower(btrim(${table.slug})) and ${table.slug} ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'`,
    ),
    check(
      'document_archives_title_check',
      sql`length(btrim(${table.title})) > 0`,
    ),
    check(
      'document_archives_year_check',
      sql`${table.year} is null or ${table.year} between 1900 and 2200`,
    ),
    check('document_archives_sort_check', sql`${table.sortOrder} >= 0`),
    check(
      'document_archives_lifecycle_check',
      sql`(
        (${table.state} in ('draft', 'published') and ${table.archivedAt} is null)
        or
        (${table.state} = 'archived' and ${table.archivedAt} is not null)
      )`,
    ),
  ],
)

export const documentArchiveDirectories = pgTable(
  'document_archive_directories',
  {
    id: uuid().primaryKey(),
    archiveId: uuid()
      .notNull()
      .references(() => documentArchives.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    parentId: uuid(),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    unique('document_archive_directories_archive_identity_unique').on(
      table.id,
      table.archiveId,
    ),
    foreignKey({
      name: 'document_archive_directories_parent_archive_fk',
      columns: [table.parentId, table.archiveId],
      foreignColumns: [table.id, table.archiveId],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('document_archive_directories_order_index').on(
      table.archiveId,
      table.parentId,
      table.sortOrder,
      table.id,
    ),
    check(
      'document_archive_directories_not_self_check',
      sql`${table.parentId} is null or ${table.parentId} <> ${table.id}`,
    ),
    check(
      'document_archive_directories_sort_check',
      sql`${table.sortOrder} >= 0`,
    ),
  ],
)

export const documentArchiveFiles = pgTable(
  'document_archive_files',
  {
    id: uuid().primaryKey(),
    archiveId: uuid()
      .notNull()
      .references(() => documentArchives.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    directoryId: uuid(),
    storedObjectId: uuid().references(() => storedObjects.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    sortOrder: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    foreignKey({
      name: 'document_archive_files_directory_archive_fk',
      columns: [table.directoryId, table.archiveId],
      foreignColumns: [
        documentArchiveDirectories.id,
        documentArchiveDirectories.archiveId,
      ],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    uniqueIndex('document_archive_files_object_unique')
      .on(table.archiveId, table.storedObjectId)
      .where(sql`${table.storedObjectId} is not null`),
    index('document_archive_files_order_index').on(
      table.archiveId,
      table.directoryId,
      table.sortOrder,
      table.id,
    ),
    check('document_archive_files_sort_check', sql`${table.sortOrder} >= 0`),
  ],
)

export const documentBulkRuns = pgTable(
  'document_bulk_runs',
  {
    id: uuid().primaryKey(),
    idempotencyKey: varchar({ length: 200 }).notNull(),
    state: documentBulkRunState().notNull(),
    input: jsonb().$type<DocumentBulkStartInput>().notNull(),
    actor: jsonb()
      .$type<{
        readonly id: string
        readonly municipalityId: string
        readonly subject: string
        readonly organizationId: string
        readonly displayName: string | null
      }>()
      .notNull(),
    requestId: varchar({ length: 500 }).notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    startedAt: timestamp({ withTimezone: true, mode: 'date' }),
    completedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('document_bulk_runs_idempotency_unique').on(
      table.idempotencyKey,
    ),
    index('document_bulk_runs_state_index').on(
      table.state,
      table.createdAt,
      table.id,
    ),
    check(
      'document_bulk_runs_idempotency_check',
      sql`${table.idempotencyKey} ~ '^[A-Za-z0-9][A-Za-z0-9:._-]*$'`,
    ),
    check(
      'document_bulk_runs_lifecycle_check',
      sql`(
        (${table.state} = 'queued' and ${table.startedAt} is null and ${table.completedAt} is null)
        or (${table.state} = 'running' and ${table.startedAt} is not null and ${table.completedAt} is null)
        or (${table.state} in ('completed', 'completed-with-errors') and ${table.startedAt} is not null and ${table.completedAt} is not null)
      )`,
    ),
  ],
)

export const documentBulkRows = pgTable(
  'document_bulk_rows',
  {
    runId: uuid()
      .notNull()
      .references(() => documentBulkRuns.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    position: integer().notNull(),
    state: documentBulkRowState().notNull(),
    documentId: uuid().references(() => documents.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    error: text(),
  },
  (table) => [
    primaryKey({
      name: 'document_bulk_rows_primary',
      columns: [table.runId, table.position],
    }),
    index('document_bulk_rows_state_index').on(
      table.runId,
      table.state,
      table.position,
    ),
    check('document_bulk_rows_position_check', sql`${table.position} >= 0`),
    check(
      'document_bulk_rows_result_check',
      sql`(
        (${table.state} in ('waiting', 'creating') and ${table.documentId} is null and ${table.error} is null)
        or (${table.state} = 'succeeded' and ${table.documentId} is not null and ${table.error} is null)
        or (${table.state} = 'failed' and ${table.documentId} is null and length(btrim(${table.error})) > 0)
      )`,
    ),
  ],
)
