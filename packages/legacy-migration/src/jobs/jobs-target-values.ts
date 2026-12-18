import {
  jobAddressFieldRequirementsSchema,
  jobAddressRequirementModeSchema,
  jobAddressSchema,
  jobApplicantSnapshotSchema,
  jobApplicationSourceSchema,
  jobApplicationStatusSchema,
  jobAppointmentTypeSchema,
  jobCivilServiceCategorySchema,
  jobEmploymentTypeSchema,
  jobVacancyStateSchema,
} from '@dosvit/contracts/jobs'
import { tiptapDocumentSchema } from '@dosvit/contracts/rich-text'
import type { Client, QueryResultRow } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { JobsMigrationValue } from './jobs-model'

export type JobsTargetRow = {
  readonly targetId: string
  readonly value: JobsMigrationValue
}

const targetInvalid = (message: string): never => {
  throw new MigrationOperationalError('JOBS_TARGET_VALUE_INVALID', message)
}

const timestamp = (value: unknown, field: string): string => {
  const parsed = value instanceof Date ? value : new Date(String(value))
  if (Number.isNaN(parsed.valueOf())) {
    return targetInvalid(`Jobs target ${field} is not a valid timestamp`)
  }
  return parsed.toISOString()
}

const nullableTimestamp = (value: unknown, field: string): string | null =>
  value === null ? null : timestamp(value, field)

const safeInteger = (value: unknown, field: string): number => {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isSafeInteger(parsed)) {
    return targetInvalid(`Jobs target ${field} is not a safe integer`)
  }
  return parsed
}

const parseJson = <Output>(
  schema: {
    readonly safeParse: (value: unknown) => { success: boolean; data?: Output }
  },
  value: unknown,
  field: string,
): Output => {
  const parsed = schema.safeParse(value)
  if (!parsed.success || parsed.data === undefined) {
    return targetInvalid(`Jobs target ${field} has an invalid JSON shape`)
  }
  return parsed.data
}

type SettingsRow = {
  readonly address_mode: string
  readonly address_fields_json: unknown
  readonly require_birth_date: boolean
  readonly require_phone: boolean
  readonly require_email: boolean
  readonly revision: number
  readonly created_at: unknown
  readonly updated_at: unknown
}

const settingsValue = (row: SettingsRow): JobsMigrationValue => ({
  kind: 'settings',
  addressMode: parseJson(
    jobAddressRequirementModeSchema,
    row.address_mode,
    'settings.addressMode',
  ),
  addressFields: parseJson(
    jobAddressFieldRequirementsSchema,
    row.address_fields_json,
    'settings.addressFields',
  ),
  requireBirthDate: row.require_birth_date,
  requirePhone: row.require_phone,
  requireEmail: row.require_email,
  revision: safeInteger(row.revision, 'settings.revision'),
  createdAt: timestamp(row.created_at, 'settings.createdAt'),
  updatedAt: timestamp(row.updated_at, 'settings.updatedAt'),
})

type CategoryRow = {
  readonly id: string
  readonly name: string
  readonly color: string
  readonly is_active: boolean
  readonly revision: number
  readonly created_at: unknown
  readonly updated_at: unknown
}

const categoryValue = (row: CategoryRow): JobsMigrationValue => ({
  kind: 'category',
  name: row.name,
  color: row.color,
  isActive: row.is_active,
  revision: safeInteger(row.revision, 'category.revision'),
  createdAt: timestamp(row.created_at, 'category.createdAt'),
  updatedAt: timestamp(row.updated_at, 'category.updatedAt'),
})

type VacancyRow = {
  readonly id: string
  readonly legacy_id: string
  readonly title: string
  readonly state: string
  readonly category_id: string
  readonly owner_kind: string
  readonly owner_community_unit_id: string | null
  readonly owner_enterprise_id: string | null
  readonly contact_kind: string | null
  readonly contact_community_unit_id: string | null
  readonly contact_enterprise_id: string | null
  readonly territorial_unit_id: string | null
  readonly education: string | null
  readonly experience_json: unknown
  readonly experience_html: string
  readonly experience_text: string
  readonly language_proficiency: string | null
  readonly appointment_type: string
  readonly appointment_note: string | null
  readonly legislation_knowledge_json: unknown
  readonly legislation_knowledge_html: string
  readonly legislation_knowledge_text: string
  readonly employment_type: string
  readonly civil_service_category: string
  readonly salary_amount: string
  readonly salary_note: string | null
  readonly applications_close_at: unknown | null
  readonly competition_at: unknown | null
  readonly competition_address_json: unknown | null
  readonly revision: number
  readonly archived_at: unknown | null
  readonly created_at: unknown
  readonly updated_at: unknown
}

const organizationReference = (
  kind: string,
  communityUnitId: string | null,
  enterpriseId: string | null,
  field: string,
): Extract<JobsMigrationValue, { readonly kind: 'vacancy' }>['owner'] => {
  if (
    kind === 'community-structure-unit' &&
    communityUnitId !== null &&
    enterpriseId === null
  ) {
    return { kind, id: communityUnitId }
  }
  if (
    kind === 'enterprise' &&
    enterpriseId !== null &&
    communityUnitId === null
  ) {
    return { kind, id: enterpriseId }
  }
  return targetInvalid(`Jobs target ${field} reference is inconsistent`)
}

const contactReference = (
  row: VacancyRow,
): Extract<JobsMigrationValue, { readonly kind: 'vacancy' }>['contact'] => {
  if (
    row.contact_kind === null &&
    row.contact_community_unit_id === null &&
    row.contact_enterprise_id === null
  ) {
    return null
  }
  if (row.contact_kind === null) {
    return targetInvalid('Jobs target vacancy contact discriminator is missing')
  }
  return organizationReference(
    row.contact_kind,
    row.contact_community_unit_id,
    row.contact_enterprise_id,
    'vacancy.contact',
  )
}

const vacancyValue = (row: VacancyRow): JobsMigrationValue => ({
  kind: 'vacancy',
  legacyId: row.legacy_id,
  title: row.title,
  state: parseJson(jobVacancyStateSchema, row.state, 'vacancy.state'),
  categoryId: row.category_id,
  owner: organizationReference(
    row.owner_kind,
    row.owner_community_unit_id,
    row.owner_enterprise_id,
    'vacancy.owner',
  ),
  contact: contactReference(row),
  territorialUnitId: row.territorial_unit_id,
  education: row.education,
  experience: parseJson(
    tiptapDocumentSchema,
    row.experience_json,
    'vacancy.experience',
  ) as unknown as JsonValue,
  experienceHtml: row.experience_html,
  experienceText: row.experience_text,
  languageProficiency: row.language_proficiency,
  appointmentType: parseJson(
    jobAppointmentTypeSchema,
    row.appointment_type,
    'vacancy.appointmentType',
  ),
  appointmentNote: row.appointment_note,
  legislationKnowledge: parseJson(
    tiptapDocumentSchema,
    row.legislation_knowledge_json,
    'vacancy.legislationKnowledge',
  ) as unknown as JsonValue,
  legislationKnowledgeHtml: row.legislation_knowledge_html,
  legislationKnowledgeText: row.legislation_knowledge_text,
  employmentType: parseJson(
    jobEmploymentTypeSchema,
    row.employment_type,
    'vacancy.employmentType',
  ),
  civilServiceCategory: parseJson(
    jobCivilServiceCategorySchema,
    row.civil_service_category,
    'vacancy.civilServiceCategory',
  ),
  salaryAmount: row.salary_amount,
  salaryNote: row.salary_note,
  applicationsCloseAt: nullableTimestamp(
    row.applications_close_at,
    'vacancy.applicationsCloseAt',
  ),
  competitionAt: nullableTimestamp(row.competition_at, 'vacancy.competitionAt'),
  competitionAddress:
    row.competition_address_json === null
      ? null
      : parseJson(
          jobAddressSchema,
          row.competition_address_json,
          'vacancy.competitionAddress',
        ),
  revision: safeInteger(row.revision, 'vacancy.revision'),
  archivedAt: nullableTimestamp(row.archived_at, 'vacancy.archivedAt'),
  createdAt: timestamp(row.created_at, 'vacancy.createdAt'),
  updatedAt: timestamp(row.updated_at, 'vacancy.updatedAt'),
})

type RequirementRow = {
  readonly id: string
  readonly vacancy_id: string
  readonly kind: string
  readonly text: string
  readonly position: number
}

const requirementValue = (row: RequirementRow): JobsMigrationValue => {
  const kinds = [
    'additional-requirement',
    'responsibility',
    'required-document',
  ] as const
  const requirementKind = kinds.find((kind) => kind === row.kind)
  if (!requirementKind) {
    return targetInvalid('Jobs target requirement has an invalid kind')
  }
  return {
    kind: 'requirement',
    vacancyId: row.vacancy_id,
    requirementKind,
    text: row.text,
    position: safeInteger(row.position, 'requirement.position'),
  }
}

type StoredObjectRow = {
  readonly id: string
  readonly municipality_id: string
  readonly owner_feature: string
  readonly object_key: string
  readonly original_name: string
  readonly media_type: string
  readonly size_bytes: string
  readonly sha256: string
  readonly state: string
  readonly created_at: unknown
  readonly ready_at: unknown | null
}

const storedObjectValue = (row: StoredObjectRow): JobsMigrationValue => {
  if (
    row.owner_feature !== 'jobs' ||
    row.media_type !== 'application/pdf' ||
    row.state !== 'ready' ||
    row.ready_at === null
  ) {
    return targetInvalid('Jobs target Stored Object metadata is inconsistent')
  }
  return {
    kind: 'stored-object',
    municipalityId: row.municipality_id,
    ownerFeature: 'jobs',
    objectKey: row.object_key,
    originalName: row.original_name,
    mediaType: 'application/pdf',
    sizeBytes: safeInteger(row.size_bytes, 'storedObject.sizeBytes'),
    sha256: row.sha256,
    state: 'ready',
    hasPdfSignature: true,
    createdAt: timestamp(row.created_at, 'storedObject.createdAt'),
    readyAt: timestamp(row.ready_at, 'storedObject.readyAt'),
  }
}

type CompetitionResultRow = {
  readonly id: string
  readonly vacancy_id: string
  readonly object_id: string
  readonly original_name: string
  readonly media_type: string
  readonly byte_size: number
}

const competitionResultValue = (
  row: CompetitionResultRow,
): JobsMigrationValue => {
  if (row.media_type !== 'application/pdf') {
    return targetInvalid('Jobs target competition result is not a PDF')
  }
  return {
    kind: 'competition-result',
    vacancyId: row.vacancy_id,
    objectId: row.object_id,
    originalName: row.original_name,
    mediaType: 'application/pdf',
    byteSize: safeInteger(row.byte_size, 'competitionResult.byteSize'),
  }
}

type ApplicationRow = {
  readonly id: string
  readonly legacy_id: string
  readonly vacancy_id: string
  readonly applicant_actor_id: string
  readonly applicant_snapshot_json: unknown
  readonly submitted_by_actor_id: string
  readonly source: string
  readonly status: string
  readonly resume_kind: string
  readonly resume_document_json: unknown | null
  readonly resume_html: string | null
  readonly resume_text: string | null
  readonly accompanying_text: string | null
  readonly internal_notes_json: unknown
  readonly internal_notes_html: string
  readonly anonymized_at: unknown | null
  readonly revision: number
  readonly submitted_at: unknown
  readonly updated_at: unknown
}

const applicationValue = (row: ApplicationRow): JobsMigrationValue => {
  if (row.resume_kind !== 'text' && row.resume_kind !== 'file') {
    return targetInvalid('Jobs target application has an invalid resume kind')
  }
  if (row.anonymized_at !== null) {
    return targetInvalid(
      'Imported Jobs application was unexpectedly anonymized',
    )
  }
  return {
    kind: 'application',
    legacyId: row.legacy_id,
    vacancyId: row.vacancy_id,
    applicantActorId: row.applicant_actor_id,
    applicantSnapshot: parseJson(
      jobApplicantSnapshotSchema,
      row.applicant_snapshot_json,
      'application.applicantSnapshot',
    ),
    submittedByActorId: row.submitted_by_actor_id,
    source: parseJson(
      jobApplicationSourceSchema,
      row.source,
      'application.source',
    ),
    status: parseJson(
      jobApplicationStatusSchema,
      row.status,
      'application.status',
    ),
    resumeKind: row.resume_kind,
    resumeDocument:
      row.resume_document_json === null
        ? null
        : (parseJson(
            tiptapDocumentSchema,
            row.resume_document_json,
            'application.resumeDocument',
          ) as unknown as JsonValue),
    resumeHtml: row.resume_html,
    resumeText: row.resume_text,
    accompanyingText: row.accompanying_text,
    internalNotes: parseJson(
      tiptapDocumentSchema,
      row.internal_notes_json,
      'application.internalNotes',
    ) as unknown as JsonValue,
    internalNotesHtml: row.internal_notes_html,
    anonymizedAt: null,
    revision: safeInteger(row.revision, 'application.revision'),
    submittedAt: timestamp(row.submitted_at, 'application.submittedAt'),
    updatedAt: timestamp(row.updated_at, 'application.updatedAt'),
  }
}

type ResumeFileRow = {
  readonly id: string
  readonly application_id: string
  readonly object_id: string
  readonly original_name: string
  readonly media_type: string
  readonly byte_size: number
}

const resumeFileValue = (row: ResumeFileRow): JobsMigrationValue => {
  if (row.media_type !== 'application/pdf') {
    return targetInvalid('Jobs target resume file is not a PDF')
  }
  return {
    kind: 'resume-file',
    applicationId: row.application_id,
    objectId: row.object_id,
    originalName: row.original_name,
    mediaType: 'application/pdf',
    byteSize: safeInteger(row.byte_size, 'resumeFile.byteSize'),
  }
}

const readSingle = async <Row extends QueryResultRow>(
  client: Client,
  text: string,
  values: readonly unknown[],
): Promise<Row | null> =>
  (await client.query<Row>({ text, values: [...values] })).rows[0] ?? null

const vacancySelect = `select id::text, legacy_id, title, state::text,
       category_id::text, owner_kind::text, owner_community_unit_id::text,
       owner_enterprise_id::text, contact_kind::text,
       contact_community_unit_id::text, contact_enterprise_id::text,
       territorial_unit_id::text, education, experience_json, experience_html,
       experience_text, language_proficiency, appointment_type::text,
       appointment_note, legislation_knowledge_json,
       legislation_knowledge_html, legislation_knowledge_text,
       employment_type::text, civil_service_category::text,
       salary_amount::text, salary_note, applications_close_at, competition_at,
       competition_address_json, revision, archived_at, created_at, updated_at
       from job_vacancies`

export const readJobsTargetValue = async (
  client: Client,
  targetId: string,
  expected: JobsMigrationValue,
): Promise<JobsMigrationValue | null> => {
  if (expected.kind === 'settings') {
    const row = await readSingle<SettingsRow & QueryResultRow>(
      client,
      `select address_mode, address_fields_json, require_birth_date,
              require_phone, require_email, revision, created_at, updated_at
       from job_settings where singleton`,
      [],
    )
    return row ? settingsValue(row) : null
  }
  if (expected.kind === 'category') {
    const row = await readSingle<CategoryRow & QueryResultRow>(
      client,
      `select id::text, name, color, is_active, revision, created_at, updated_at
       from job_categories where id = $1`,
      [targetId],
    )
    return row ? categoryValue(row) : null
  }
  if (expected.kind === 'vacancy') {
    const row = await readSingle<VacancyRow & QueryResultRow>(
      client,
      `${vacancySelect} where id = $1`,
      [targetId],
    )
    return row ? vacancyValue(row) : null
  }
  if (expected.kind === 'requirement') {
    const row = await readSingle<RequirementRow & QueryResultRow>(
      client,
      `select id::text, vacancy_id::text, kind::text, text, position
       from job_vacancy_requirements where id = $1`,
      [targetId],
    )
    return row ? requirementValue(row) : null
  }
  if (expected.kind === 'stored-object') {
    const row = await readSingle<StoredObjectRow & QueryResultRow>(
      client,
      `select id::text, municipality_id::text, owner_feature, object_key,
              original_name, media_type, size_bytes::text, sha256, state::text,
              created_at, ready_at
       from stored_objects where id = $1`,
      [targetId],
    )
    return row ? storedObjectValue(row) : null
  }
  if (expected.kind === 'competition-result') {
    const row = await readSingle<CompetitionResultRow & QueryResultRow>(
      client,
      `select id::text, vacancy_id::text, object_id::text, original_name,
              media_type, byte_size
       from job_vacancy_competition_results where id = $1`,
      [targetId],
    )
    return row ? competitionResultValue(row) : null
  }
  if (expected.kind === 'application') {
    const row = await readSingle<ApplicationRow & QueryResultRow>(
      client,
      `select id::text, legacy_id, vacancy_id::text, applicant_actor_id::text,
              applicant_snapshot_json, submitted_by_actor_id::text,
              source::text, status::text, resume_kind::text,
              resume_document_json, resume_html, resume_text,
              accompanying_text, internal_notes_json, internal_notes_html,
              anonymized_at, revision, submitted_at, updated_at
       from job_applications where id = $1`,
      [targetId],
    )
    return row ? applicationValue(row) : null
  }
  const row = await readSingle<ResumeFileRow & QueryResultRow>(
    client,
    `select id::text, application_id::text, object_id::text, original_name,
            media_type, byte_size
     from job_application_resume_files where id = $1`,
    [targetId],
  )
  return row ? resumeFileValue(row) : null
}

export const readAllJobsTargetRows = async (
  client: Client,
  settingsTargetId: string,
): Promise<readonly JobsTargetRow[]> => {
  const settings = await client.query<SettingsRow & QueryResultRow>(
    `select address_mode, address_fields_json, require_birth_date,
            require_phone, require_email, revision, created_at, updated_at
     from job_settings where singleton`,
  )
  const categories = await client.query<CategoryRow & QueryResultRow>(
    `select id::text, name, color, is_active, revision, created_at, updated_at
     from job_categories`,
  )
  const storedObjects = await client.query<StoredObjectRow & QueryResultRow>(
    `select id::text, municipality_id::text, owner_feature, object_key,
            original_name, media_type, size_bytes::text, sha256, state::text,
            created_at, ready_at
     from stored_objects where owner_feature = 'jobs'`,
  )
  const vacancies = await client.query<VacancyRow & QueryResultRow>(
    vacancySelect,
  )
  const requirements = await client.query<RequirementRow & QueryResultRow>(
    `select id::text, vacancy_id::text, kind::text, text, position
     from job_vacancy_requirements`,
  )
  const competitionResults = await client.query<
    CompetitionResultRow & QueryResultRow
  >(
    `select id::text, vacancy_id::text, object_id::text, original_name,
            media_type, byte_size from job_vacancy_competition_results`,
  )
  const applications = await client.query<ApplicationRow & QueryResultRow>(
    `select id::text, legacy_id, vacancy_id::text, applicant_actor_id::text,
            applicant_snapshot_json, submitted_by_actor_id::text,
            source::text, status::text, resume_kind::text,
            resume_document_json, resume_html, resume_text,
            accompanying_text, internal_notes_json, internal_notes_html,
            anonymized_at, revision, submitted_at, updated_at
     from job_applications`,
  )
  const resumeFiles = await client.query<ResumeFileRow & QueryResultRow>(
    `select id::text, application_id::text, object_id::text, original_name,
            media_type, byte_size from job_application_resume_files`,
  )
  return [
    ...settings.rows.map((row) => ({
      targetId: settingsTargetId,
      value: settingsValue(row),
    })),
    ...categories.rows.map((row) => ({
      targetId: row.id,
      value: categoryValue(row),
    })),
    ...storedObjects.rows.map((row) => ({
      targetId: row.id,
      value: storedObjectValue(row),
    })),
    ...vacancies.rows.map((row) => ({
      targetId: row.id,
      value: vacancyValue(row),
    })),
    ...requirements.rows.map((row) => ({
      targetId: row.id,
      value: requirementValue(row),
    })),
    ...competitionResults.rows.map((row) => ({
      targetId: row.id,
      value: competitionResultValue(row),
    })),
    ...applications.rows.map((row) => ({
      targetId: row.id,
      value: applicationValue(row),
    })),
    ...resumeFiles.rows.map((row) => ({
      targetId: row.id,
      value: resumeFileValue(row),
    })),
  ]
}

const sameValue = (
  left: JobsMigrationValue,
  right: JobsMigrationValue,
): boolean =>
  checksumJson(left as unknown as JsonValue) ===
  checksumJson(right as unknown as JsonValue)

export const writeJobsTargetRecord = async (
  client: Client,
  migrationRecord: MigrationRecord<JobsMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const existing = await readJobsTargetValue(
    client,
    migrationRecord.targetId,
    migrationRecord.value,
  )
  if (existing && sameValue(existing, migrationRecord.value)) {
    return 'unchanged'
  }
  const value = migrationRecord.value
  if (value.kind === 'settings') {
    await client.query({
      text: `insert into job_settings
               (singleton, address_mode, address_fields_json,
                require_birth_date, require_phone, require_email, revision,
                created_at, updated_at)
             values (true, $1, $2::jsonb, $3, $4, $5, $6,
                     $7::timestamptz, $8::timestamptz)
             on conflict (singleton) do update set
               address_mode = excluded.address_mode,
               address_fields_json = excluded.address_fields_json,
               require_birth_date = excluded.require_birth_date,
               require_phone = excluded.require_phone,
               require_email = excluded.require_email,
               revision = excluded.revision,
               created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        value.addressMode,
        JSON.stringify(value.addressFields),
        value.requireBirthDate,
        value.requirePhone,
        value.requireEmail,
        value.revision,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'category') {
    await client.query({
      text: `insert into job_categories
               (id, name, color, is_active, revision, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz)
             on conflict (id) do update set
               name = excluded.name, color = excluded.color,
               is_active = excluded.is_active, revision = excluded.revision,
               created_at = excluded.created_at, updated_at = excluded.updated_at`,
      values: [
        migrationRecord.targetId,
        value.name,
        value.color,
        value.isActive,
        value.revision,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'stored-object') {
    await client.query({
      text: `insert into stored_objects
               (id, municipality_id, owner_feature, object_key, original_name,
                media_type, size_bytes, sha256, state, created_at, ready_at,
                retired_at, deleted_at)
             values ($1, $2, 'jobs', $3, $4, 'application/pdf', $5, $6,
                     'ready', $7::timestamptz, $8::timestamptz, null, null)
             on conflict (id) do update set
               municipality_id = excluded.municipality_id,
               owner_feature = excluded.owner_feature,
               object_key = excluded.object_key,
               original_name = excluded.original_name,
               media_type = excluded.media_type,
               size_bytes = excluded.size_bytes,
               sha256 = excluded.sha256,
               state = excluded.state,
               created_at = excluded.created_at,
               ready_at = excluded.ready_at,
               retired_at = null, deleted_at = null`,
      values: [
        migrationRecord.targetId,
        value.municipalityId,
        value.objectKey,
        value.originalName,
        value.sizeBytes,
        value.sha256,
        value.createdAt,
        value.readyAt,
      ],
    })
  } else if (value.kind === 'vacancy') {
    const ownerCommunityUnitId =
      value.owner.kind === 'community-structure-unit' ? value.owner.id : null
    const ownerEnterpriseId =
      value.owner.kind === 'enterprise' ? value.owner.id : null
    const contactCommunityUnitId =
      value.contact?.kind === 'community-structure-unit'
        ? value.contact.id
        : null
    const contactEnterpriseId =
      value.contact?.kind === 'enterprise' ? value.contact.id : null
    await client.query({
      text: `insert into job_vacancies
               (id, legacy_id, title, state, category_id, owner_kind,
                owner_community_unit_id, owner_enterprise_id, contact_kind,
                contact_community_unit_id, contact_enterprise_id,
                territorial_unit_id, education, experience_json,
                experience_html, experience_text, language_proficiency,
                appointment_type, appointment_note,
                legislation_knowledge_json, legislation_knowledge_html,
                legislation_knowledge_text, employment_type,
                civil_service_category, salary_amount, salary_note,
                applications_close_at, competition_at,
                competition_address_json, revision, archived_at,
                created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
                     $12, $13, $14::jsonb, $15, $16, $17, $18, $19,
                     $20::jsonb, $21, $22, $23, $24, $25::bigint, $26,
                     $27::timestamptz, $28::timestamptz, $29::jsonb, $30,
                     $31::timestamptz, $32::timestamptz, $33::timestamptz)
             on conflict (id) do update set
               legacy_id = excluded.legacy_id, title = excluded.title,
               state = excluded.state, category_id = excluded.category_id,
               owner_kind = excluded.owner_kind,
               owner_community_unit_id = excluded.owner_community_unit_id,
               owner_enterprise_id = excluded.owner_enterprise_id,
               contact_kind = excluded.contact_kind,
               contact_community_unit_id = excluded.contact_community_unit_id,
               contact_enterprise_id = excluded.contact_enterprise_id,
               territorial_unit_id = excluded.territorial_unit_id,
               education = excluded.education,
               experience_json = excluded.experience_json,
               experience_html = excluded.experience_html,
               experience_text = excluded.experience_text,
               language_proficiency = excluded.language_proficiency,
               appointment_type = excluded.appointment_type,
               appointment_note = excluded.appointment_note,
               legislation_knowledge_json = excluded.legislation_knowledge_json,
               legislation_knowledge_html = excluded.legislation_knowledge_html,
               legislation_knowledge_text = excluded.legislation_knowledge_text,
               employment_type = excluded.employment_type,
               civil_service_category = excluded.civil_service_category,
               salary_amount = excluded.salary_amount,
               salary_note = excluded.salary_note,
               applications_close_at = excluded.applications_close_at,
               competition_at = excluded.competition_at,
               competition_address_json = excluded.competition_address_json,
               revision = excluded.revision, archived_at = excluded.archived_at,
               created_at = excluded.created_at, updated_at = excluded.updated_at`,
      values: [
        migrationRecord.targetId,
        value.legacyId,
        value.title,
        value.state,
        value.categoryId,
        value.owner.kind,
        ownerCommunityUnitId,
        ownerEnterpriseId,
        value.contact?.kind ?? null,
        contactCommunityUnitId,
        contactEnterpriseId,
        value.territorialUnitId,
        value.education,
        JSON.stringify(value.experience),
        value.experienceHtml,
        value.experienceText,
        value.languageProficiency,
        value.appointmentType,
        value.appointmentNote,
        JSON.stringify(value.legislationKnowledge),
        value.legislationKnowledgeHtml,
        value.legislationKnowledgeText,
        value.employmentType,
        value.civilServiceCategory,
        value.salaryAmount,
        value.salaryNote,
        value.applicationsCloseAt,
        value.competitionAt,
        value.competitionAddress === null
          ? null
          : JSON.stringify(value.competitionAddress),
        value.revision,
        value.archivedAt,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'requirement') {
    await client.query({
      text: `insert into job_vacancy_requirements
               (id, vacancy_id, kind, text, position)
             values ($1, $2, $3, $4, $5)
             on conflict (id) do update set
               vacancy_id = excluded.vacancy_id, kind = excluded.kind,
               text = excluded.text, position = excluded.position`,
      values: [
        migrationRecord.targetId,
        value.vacancyId,
        value.requirementKind,
        value.text,
        value.position,
      ],
    })
  } else if (value.kind === 'competition-result') {
    await client.query({
      text: `insert into job_vacancy_competition_results
               (id, vacancy_id, object_id, original_name, media_type, byte_size)
             values ($1, $2, $3, $4, 'application/pdf', $5)
             on conflict (id) do update set
               vacancy_id = excluded.vacancy_id,
               object_id = excluded.object_id,
               original_name = excluded.original_name,
               media_type = excluded.media_type,
               byte_size = excluded.byte_size`,
      values: [
        migrationRecord.targetId,
        value.vacancyId,
        value.objectId,
        value.originalName,
        value.byteSize,
      ],
    })
  } else if (value.kind === 'application') {
    await client.query({
      text: `insert into job_applications
               (id, legacy_id, vacancy_id, applicant_actor_id,
                applicant_snapshot_json, submitted_by_actor_id, source, status,
                resume_kind, resume_document_json, resume_html, resume_text,
                accompanying_text, internal_notes_json, internal_notes_html,
                anonymized_at, revision, submitted_at, updated_at)
             values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9,
                     $10::jsonb, $11, $12, $13, $14::jsonb, $15, null, $16,
                     $17::timestamptz, $18::timestamptz)
             on conflict (id) do update set
               legacy_id = excluded.legacy_id,
               vacancy_id = excluded.vacancy_id,
               applicant_actor_id = excluded.applicant_actor_id,
               applicant_snapshot_json = excluded.applicant_snapshot_json,
               submitted_by_actor_id = excluded.submitted_by_actor_id,
               source = excluded.source, status = excluded.status,
               resume_kind = excluded.resume_kind,
               resume_document_json = excluded.resume_document_json,
               resume_html = excluded.resume_html,
               resume_text = excluded.resume_text,
               accompanying_text = excluded.accompanying_text,
               internal_notes_json = excluded.internal_notes_json,
               internal_notes_html = excluded.internal_notes_html,
               anonymized_at = null, revision = excluded.revision,
               submitted_at = excluded.submitted_at,
               updated_at = excluded.updated_at`,
      values: [
        migrationRecord.targetId,
        value.legacyId,
        value.vacancyId,
        value.applicantActorId,
        JSON.stringify(value.applicantSnapshot),
        value.submittedByActorId,
        value.source,
        value.status,
        value.resumeKind,
        value.resumeDocument === null
          ? null
          : JSON.stringify(value.resumeDocument),
        value.resumeHtml,
        value.resumeText,
        value.accompanyingText,
        JSON.stringify(value.internalNotes),
        value.internalNotesHtml,
        value.revision,
        value.submittedAt,
        value.updatedAt,
      ],
    })
  } else {
    await client.query({
      text: `insert into job_application_resume_files
               (id, application_id, object_id, original_name, media_type,
                byte_size)
             values ($1, $2, $3, $4, 'application/pdf', $5)
             on conflict (id) do update set
               application_id = excluded.application_id,
               object_id = excluded.object_id,
               original_name = excluded.original_name,
               media_type = excluded.media_type,
               byte_size = excluded.byte_size`,
      values: [
        migrationRecord.targetId,
        value.applicationId,
        value.objectId,
        value.originalName,
        value.byteSize,
      ],
    })
  }
  return existing ? 'updated' : 'inserted'
}
