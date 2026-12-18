import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import {
  jobApplicationResumeFiles,
  jobApplicationSource,
  jobApplicationStatus,
  jobApplications,
  jobCategories,
  jobOutboxIntents,
  jobOutboxKind,
  jobReminderState,
  jobReminders,
  jobRequirementKind,
  jobResumeKind,
  jobSettings,
  jobVacancies,
  jobVacancyCompetitionResults,
  jobVacancyRequirements,
  jobVacancyState,
} from './schema'

const checkNames = (
  table: Parameters<typeof getTableConfig>[0],
): readonly string[] => getTableConfig(table).checks.map((check) => check.name)

const indexNames = (
  table: Parameters<typeof getTableConfig>[0],
): readonly string[] =>
  getTableConfig(table).indexes.flatMap((index) =>
    index.config.name ? [index.config.name] : [],
  )

describe('Jobs Drizzle schema', () => {
  it('defines the exact vacancy and application workflow values', () => {
    expect(jobVacancyState.enumValues).toEqual([
      'draft',
      'published',
      'archived',
    ])
    expect(jobApplicationSource.enumValues).toEqual(['citizen', 'admin'])
    expect(jobApplicationStatus.enumValues).toEqual([
      'new',
      'in-work',
      'rejected',
      'participation',
      'winner',
    ])
    expect(jobResumeKind.enumValues).toEqual(['text', 'file'])
    expect(jobRequirementKind.enumValues).toEqual([
      'additional-requirement',
      'responsibility',
      'required-document',
    ])
  })

  it('keeps settings singleton and active category names unique', () => {
    expect(checkNames(jobSettings)).toEqual(
      expect.arrayContaining([
        'job_settings_singleton_check',
        'job_settings_address_mode_check',
        'job_settings_address_fields_check',
        'job_settings_revision_check',
      ]),
    )
    expect(indexNames(jobCategories)).toContain(
      'job_categories_active_name_unique',
    )
    expect(checkNames(jobCategories)).toEqual(
      expect.arrayContaining([
        'job_categories_name_check',
        'job_categories_color_check',
        'job_categories_revision_check',
      ]),
    )
  })

  it('constrains organization polymorphism, rich text, money, and lifecycle', () => {
    expect(indexNames(jobVacancies)).toEqual(
      expect.arrayContaining([
        'job_vacancies_legacy_id_unique',
        'job_vacancies_public_index',
        'job_vacancies_territorial_unit_index',
      ]),
    )
    expect(checkNames(jobVacancies)).toEqual(
      expect.arrayContaining([
        'job_vacancies_owner_check',
        'job_vacancies_contact_check',
        'job_vacancies_rich_text_check',
        'job_vacancies_salary_check',
        'job_vacancies_competition_dates_check',
        'job_vacancies_archive_check',
        'job_vacancies_revision_check',
      ]),
    )
    expect(indexNames(jobVacancyRequirements)).toContain(
      'job_vacancy_requirements_kind_position_unique',
    )
  })

  it('keeps uploaded objects one-to-one with their feature relations', () => {
    expect(indexNames(jobVacancyCompetitionResults)).toEqual(
      expect.arrayContaining([
        'job_vacancy_competition_results_vacancy_unique',
        'job_vacancy_competition_results_object_unique',
      ]),
    )
    expect(indexNames(jobApplicationResumeFiles)).toEqual(
      expect.arrayContaining([
        'job_application_resume_files_application_unique',
        'job_application_resume_files_object_unique',
      ]),
    )
    expect(
      getTableConfig(jobVacancyCompetitionResults).foreignKeys,
    ).toHaveLength(2)
    expect(getTableConfig(jobApplicationResumeFiles).foreignKeys).toHaveLength(
      2,
    )
  })

  it('protects applicant snapshots and one application per vacancy/member', () => {
    expect(indexNames(jobApplications)).toEqual(
      expect.arrayContaining([
        'job_applications_legacy_id_unique',
        'job_applications_vacancy_applicant_unique',
        'job_applications_applicant_index',
      ]),
    )
    expect(checkNames(jobApplications)).toEqual(
      expect.arrayContaining([
        'job_applications_snapshot_check',
        'job_applications_source_actor_check',
        'job_applications_resume_check',
        'job_applications_internal_notes_check',
        'job_applications_revision_check',
      ]),
    )
  })

  it('stores an idempotent outbox and reminder schedule', () => {
    expect(jobOutboxKind.enumValues).toEqual([
      'application-notification',
      'stale-vacancy-reminder',
    ])
    expect(jobReminderState.enumValues).toEqual([
      'pending',
      'delivered',
      'failed',
    ])
    expect(indexNames(jobOutboxIntents)).toContain(
      'job_outbox_intents_idempotency_unique',
    )
    expect(indexNames(jobReminders)).toContain(
      'job_reminders_idempotency_unique',
    )
    expect(checkNames(jobReminders)).toEqual(
      expect.arrayContaining([
        'job_reminders_state_check',
        'job_reminders_timestamp_check',
      ]),
    )
  })

  it('uses the selected municipality database instead of tenant columns', () => {
    for (const table of [
      jobSettings,
      jobCategories,
      jobVacancies,
      jobVacancyRequirements,
      jobVacancyCompetitionResults,
      jobApplications,
      jobApplicationResumeFiles,
      jobOutboxIntents,
      jobReminders,
    ]) {
      expect(
        getTableConfig(table).columns.map((column) => column.name),
      ).not.toContain('municipality_id')
    }
  })
})
