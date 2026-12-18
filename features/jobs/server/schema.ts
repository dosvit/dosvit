import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type {
  JobAddress,
  JobApplicantSnapshot,
  JobApplicationSource,
  JobApplicationStatus,
  JobSettings,
  JobVacancyState,
} from '@dosvit/contracts/jobs'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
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

export const jobVacancyState = pgEnum('job_vacancy_state', [
  'draft',
  'published',
  'archived',
] as const satisfies readonly [
  JobVacancyState,
  JobVacancyState,
  JobVacancyState,
])

export const jobOrganizationKind = pgEnum('job_organization_kind', [
  'community-structure-unit',
  'enterprise',
])

export const jobAppointmentType = pgEnum('job_appointment_type', [
  'fixed-term',
  'indefinite',
])

export const jobEmploymentType = pgEnum('job_employment_type', [
  'full-time',
  'part-time',
  'internship',
  'remote',
  'project',
])

export const jobCivilServiceCategory = pgEnum('job_civil_service_category', [
  'a',
  'b',
  'c',
  'other',
])

export const jobRequirementKind = pgEnum('job_requirement_kind', [
  'additional-requirement',
  'responsibility',
  'required-document',
])

export const jobApplicationSource = pgEnum('job_application_source', [
  'citizen',
  'admin',
] as const satisfies readonly [JobApplicationSource, JobApplicationSource])

export const jobApplicationStatus = pgEnum('job_application_status', [
  'new',
  'in-work',
  'rejected',
  'participation',
  'winner',
] as const satisfies readonly [
  JobApplicationStatus,
  JobApplicationStatus,
  JobApplicationStatus,
  JobApplicationStatus,
  JobApplicationStatus,
])

export const jobResumeKind = pgEnum('job_resume_kind', ['text', 'file'])

export const jobOutboxKind = pgEnum('job_outbox_kind', [
  'application-notification',
  'stale-vacancy-reminder',
])

export const jobReminderState = pgEnum('job_reminder_state', [
  'pending',
  'delivered',
  'failed',
])

export const jobSettings = pgTable(
  'job_settings',
  {
    singleton: boolean().primaryKey().default(true),
    addressMode: varchar({ length: 20 })
      .$type<JobSettings['addressMode']>()
      .notNull(),
    addressFields: jsonb('address_fields_json')
      .$type<JobSettings['addressFields']>()
      .notNull(),
    requireBirthDate: boolean().notNull(),
    requirePhone: boolean().notNull(),
    requireEmail: boolean().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check('job_settings_singleton_check', sql`${table.singleton} = true`),
    check(
      'job_settings_address_mode_check',
      sql`${table.addressMode} in ('registration', 'living', 'either', 'both', 'none')`,
    ),
    check(
      'job_settings_address_fields_check',
      sql`jsonb_typeof(${table.addressFields}) = 'object'`,
    ),
    check('job_settings_revision_check', sql`${table.revision} >= 0`),
    check(
      'job_settings_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const jobCategories = pgTable(
  'job_categories',
  {
    id: uuid().primaryKey(),
    name: varchar({ length: 200 }).notNull(),
    color: varchar({ length: 7 }).notNull(),
    isActive: boolean().notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('job_categories_active_name_unique')
      .on(sql`lower(btrim(${table.name}))`)
      .where(sql`${table.isActive}`),
    index('job_categories_active_name_index').on(
      table.isActive,
      table.name,
      table.id,
    ),
    check(
      'job_categories_name_check',
      sql`length(btrim(${table.name})) between 1 and 200 and ${table.name} = btrim(${table.name})`,
    ),
    check('job_categories_color_check', sql`${table.color} ~ '^#[0-9a-f]{6}$'`),
    check('job_categories_revision_check', sql`${table.revision} >= 0`),
    check(
      'job_categories_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const jobVacancies = pgTable(
  'job_vacancies',
  {
    id: uuid().primaryKey(),
    legacyId: varchar({ length: 500 }),
    title: varchar({ length: 300 }).notNull(),
    state: jobVacancyState().notNull(),
    categoryId: uuid()
      .notNull()
      .references(() => jobCategories.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    ownerKind: jobOrganizationKind().notNull(),
    ownerCommunityUnitId: uuid().references(() => communityStructureUnits.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    ownerEnterpriseId: uuid().references(() => enterprises.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    contactKind: jobOrganizationKind(),
    contactCommunityUnitId: uuid().references(
      () => communityStructureUnits.id,
      { onDelete: 'restrict', onUpdate: 'restrict' },
    ),
    contactEnterpriseId: uuid().references(() => enterprises.id, {
      onDelete: 'restrict',
      onUpdate: 'restrict',
    }),
    /** Platform-owned projection. Resolved within the selected tenant DB. */
    territorialUnitId: uuid(),
    education: varchar({ length: 300 }),
    experience: jsonb('experience_json').$type<TiptapDocument>().notNull(),
    experienceHtml: text().notNull(),
    experienceText: text().notNull(),
    languageProficiency: varchar({ length: 300 }),
    appointmentType: jobAppointmentType().notNull(),
    appointmentNote: varchar({ length: 200 }),
    legislationKnowledge: jsonb('legislation_knowledge_json')
      .$type<TiptapDocument>()
      .notNull(),
    legislationKnowledgeHtml: text().notNull(),
    legislationKnowledgeText: text().notNull(),
    employmentType: jobEmploymentType().notNull(),
    civilServiceCategory: jobCivilServiceCategory().notNull(),
    salaryAmount: bigint({ mode: 'bigint' }).notNull(),
    salaryNote: varchar({ length: 300 }),
    applicationsCloseAt: timestamp({ withTimezone: true, mode: 'date' }),
    competitionAt: timestamp({ withTimezone: true, mode: 'date' }),
    competitionAddress: jsonb('competition_address_json').$type<JobAddress>(),
    revision: integer().notNull(),
    archivedAt: timestamp({ withTimezone: true, mode: 'date' }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('job_vacancies_legacy_id_unique')
      .on(table.legacyId)
      .where(sql`${table.legacyId} is not null`),
    index('job_vacancies_public_index').on(
      table.state,
      table.applicationsCloseAt,
      table.id,
    ),
    index('job_vacancies_admin_index').on(
      table.state,
      table.updatedAt,
      table.id,
    ),
    index('job_vacancies_category_index').on(
      table.categoryId,
      table.state,
      table.id,
    ),
    index('job_vacancies_territorial_unit_index').on(
      table.territorialUnitId,
      table.state,
      table.id,
    ),
    check(
      'job_vacancies_title_check',
      sql`length(btrim(${table.title})) between 1 and 300 and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'job_vacancies_owner_check',
      sql`(
        ${table.ownerKind} = 'community-structure-unit'
        and ${table.ownerCommunityUnitId} is not null
        and ${table.ownerEnterpriseId} is null
      ) or (
        ${table.ownerKind} = 'enterprise'
        and ${table.ownerCommunityUnitId} is null
        and ${table.ownerEnterpriseId} is not null
      )`,
    ),
    check(
      'job_vacancies_contact_check',
      sql`(
        ${table.contactKind} is null
        and ${table.contactCommunityUnitId} is null
        and ${table.contactEnterpriseId} is null
      ) or (
        ${table.contactKind} = 'community-structure-unit'
        and ${table.contactCommunityUnitId} is not null
        and ${table.contactEnterpriseId} is null
      ) or (
        ${table.contactKind} = 'enterprise'
        and ${table.contactCommunityUnitId} is null
        and ${table.contactEnterpriseId} is not null
      )`,
    ),
    check(
      'job_vacancies_rich_text_check',
      sql`jsonb_typeof(${table.experience}) = 'object'
        and jsonb_typeof(${table.legislationKnowledge}) = 'object'
        and octet_length(${table.experienceHtml}) <= 1000000
        and octet_length(${table.experienceText}) <= 1000000
        and octet_length(${table.legislationKnowledgeHtml}) <= 1000000
        and octet_length(${table.legislationKnowledgeText}) <= 1000000`,
    ),
    check('job_vacancies_salary_check', sql`${table.salaryAmount} > 0`),
    check(
      'job_vacancies_competition_dates_check',
      sql`${table.applicationsCloseAt} is null
        or ${table.competitionAt} is null
        or ${table.competitionAt} >= ${table.applicationsCloseAt}`,
    ),
    check(
      'job_vacancies_competition_address_check',
      sql`${table.competitionAddress} is null or jsonb_typeof(${table.competitionAddress}) = 'object'`,
    ),
    check('job_vacancies_revision_check', sql`${table.revision} >= 0`),
    check(
      'job_vacancies_archive_check',
      sql`(${table.state} = 'archived') = (${table.archivedAt} is not null)`,
    ),
    check(
      'job_vacancies_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}
        and (${table.archivedAt} is null or ${table.archivedAt} >= ${table.createdAt})`,
    ),
  ],
)

export const jobVacancyRequirements = pgTable(
  'job_vacancy_requirements',
  {
    id: uuid().primaryKey(),
    vacancyId: uuid()
      .notNull()
      .references(() => jobVacancies.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    kind: jobRequirementKind().notNull(),
    text: varchar({ length: 500 }).notNull(),
    position: integer().notNull(),
  },
  (table) => [
    uniqueIndex('job_vacancy_requirements_kind_position_unique').on(
      table.vacancyId,
      table.kind,
      table.position,
    ),
    index('job_vacancy_requirements_order_index').on(
      table.vacancyId,
      table.kind,
      table.position,
      table.id,
    ),
    check(
      'job_vacancy_requirements_text_check',
      sql`length(btrim(${table.text})) between 1 and 500 and ${table.text} = btrim(${table.text})`,
    ),
    check(
      'job_vacancy_requirements_position_check',
      sql`${table.position} between 0 and 1000000`,
    ),
  ],
)

export const jobVacancyCompetitionResults = pgTable(
  'job_vacancy_competition_results',
  {
    id: uuid().primaryKey(),
    vacancyId: uuid()
      .notNull()
      .references(() => jobVacancies.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    objectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    originalName: varchar({ length: 1_024 }).notNull(),
    mediaType: varchar({ length: 255 }).notNull(),
    byteSize: integer().notNull(),
  },
  (table) => [
    uniqueIndex('job_vacancy_competition_results_vacancy_unique').on(
      table.vacancyId,
    ),
    uniqueIndex('job_vacancy_competition_results_object_unique').on(
      table.objectId,
    ),
    check(
      'job_vacancy_competition_results_snapshot_check',
      sql`length(btrim(${table.originalName})) between 1 and 1024
        and ${table.mediaType} = 'application/pdf'
        and ${table.byteSize} between 1 and 10485760`,
    ),
  ],
)

export const jobApplications = pgTable(
  'job_applications',
  {
    id: uuid().primaryKey(),
    legacyId: varchar({ length: 500 }),
    vacancyId: uuid()
      .notNull()
      .references(() => jobVacancies.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    applicantActorId: uuid().notNull(),
    applicantSnapshot: jsonb('applicant_snapshot_json')
      .$type<JobApplicantSnapshot>()
      .notNull(),
    submittedByActorId: uuid().notNull(),
    source: jobApplicationSource().notNull(),
    status: jobApplicationStatus().notNull(),
    resumeKind: jobResumeKind().notNull(),
    resumeDocument: jsonb('resume_document_json').$type<TiptapDocument>(),
    resumeHtml: text(),
    resumeText: text(),
    accompanyingText: text(),
    internalNotes: jsonb('internal_notes_json')
      .$type<TiptapDocument>()
      .notNull(),
    internalNotesHtml: text().notNull(),
    anonymizedAt: timestamp({ withTimezone: true, mode: 'date' }),
    revision: integer().notNull(),
    submittedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('job_applications_legacy_id_unique')
      .on(table.legacyId)
      .where(sql`${table.legacyId} is not null`),
    uniqueIndex('job_applications_vacancy_applicant_unique').on(
      table.vacancyId,
      table.applicantActorId,
    ),
    index('job_applications_applicant_index').on(
      table.applicantActorId,
      table.submittedAt,
      table.id,
    ),
    index('job_applications_admin_index').on(
      table.status,
      table.updatedAt,
      table.id,
    ),
    check(
      'job_applications_snapshot_check',
      sql`jsonb_typeof(${table.applicantSnapshot}) = 'object'
        and (${table.applicantSnapshot}->>'actorId')::uuid = ${table.applicantActorId}`,
    ),
    check(
      'job_applications_source_actor_check',
      sql`${table.source} <> 'citizen' or ${table.submittedByActorId} = ${table.applicantActorId}`,
    ),
    check(
      'job_applications_resume_check',
      sql`(
        ${table.resumeKind} = 'text'
        and ${table.resumeDocument} is not null
        and jsonb_typeof(${table.resumeDocument}) = 'object'
        and ${table.resumeHtml} is not null
        and ${table.resumeText} is not null
        and length(${table.resumeText}) > 0
        and octet_length(${table.resumeHtml}) <= 1000000
        and octet_length(${table.resumeText}) <= 1000000
      ) or (
        ${table.resumeKind} = 'file'
        and ${table.resumeDocument} is null
        and ${table.resumeHtml} is null
        and ${table.resumeText} is null
      )`,
    ),
    check(
      'job_applications_internal_notes_check',
      sql`jsonb_typeof(${table.internalNotes}) = 'object'
        and octet_length(${table.internalNotesHtml}) <= 1000000`,
    ),
    check('job_applications_revision_check', sql`${table.revision} >= 0`),
    check(
      'job_applications_timestamp_check',
      sql`${table.updatedAt} >= ${table.submittedAt}
        and (${table.anonymizedAt} is null or ${table.anonymizedAt} >= ${table.submittedAt})`,
    ),
  ],
)

export const jobApplicationResumeFiles = pgTable(
  'job_application_resume_files',
  {
    id: uuid().primaryKey(),
    applicationId: uuid()
      .notNull()
      .references(() => jobApplications.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    objectId: uuid()
      .notNull()
      .references(() => storedObjects.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    originalName: varchar({ length: 1_024 }).notNull(),
    mediaType: varchar({ length: 255 }).notNull(),
    byteSize: integer().notNull(),
  },
  (table) => [
    uniqueIndex('job_application_resume_files_application_unique').on(
      table.applicationId,
    ),
    uniqueIndex('job_application_resume_files_object_unique').on(
      table.objectId,
    ),
    check(
      'job_application_resume_files_snapshot_check',
      sql`length(btrim(${table.originalName})) between 1 and 1024
        and ${table.mediaType} = 'application/pdf'
        and ${table.byteSize} between 1 and 10485760`,
    ),
  ],
)

export const jobOutboxIntents = pgTable(
  'job_outbox_intents',
  {
    id: uuid().primaryKey(),
    kind: jobOutboxKind().notNull(),
    aggregateId: uuid().notNull(),
    idempotencyKey: varchar({ length: 1_000 }).notNull(),
    templateKey: varchar({ length: 200 }).notNull(),
    availableAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('job_outbox_intents_idempotency_unique').on(
      table.idempotencyKey,
    ),
    index('job_outbox_intents_delivery_index').on(
      table.availableAt,
      table.createdAt,
      table.id,
    ),
    check(
      'job_outbox_intents_key_check',
      sql`length(btrim(${table.idempotencyKey})) between 1 and 1000
        and length(btrim(${table.templateKey})) between 1 and 200`,
    ),
    check(
      'job_outbox_intents_timestamp_check',
      sql`${table.availableAt} >= ${table.createdAt}`,
    ),
  ],
)

export const jobReminders = pgTable(
  'job_reminders',
  {
    id: uuid().primaryKey(),
    vacancyId: uuid()
      .notNull()
      .references(() => jobVacancies.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    policyVersion: varchar({ length: 100 }).notNull(),
    idempotencyKey: varchar({ length: 1_000 }).notNull(),
    state: jobReminderState().notNull(),
    dueAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    deliveredAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('job_reminders_idempotency_unique').on(table.idempotencyKey),
    index('job_reminders_queue_index').on(table.state, table.dueAt, table.id),
    index('job_reminders_vacancy_index').on(table.vacancyId, table.id),
    check(
      'job_reminders_policy_check',
      sql`length(btrim(${table.policyVersion})) between 1 and 100`,
    ),
    check(
      'job_reminders_state_check',
      sql`(
        ${table.state} = 'pending' and ${table.deliveredAt} is null
      ) or (
        ${table.state} = 'failed' and ${table.deliveredAt} is null
      ) or (
        ${table.state} = 'delivered' and ${table.deliveredAt} is not null
      )`,
    ),
    check(
      'job_reminders_timestamp_check',
      sql`${table.deliveredAt} is null or ${table.deliveredAt} >= ${table.dueAt}`,
    ),
  ],
)
