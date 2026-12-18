import type {
  JobAdminReferences,
  JobAdminStatistics,
  JobApplicationAdminDetail,
  JobApplicationAdminList,
  JobApplicationAdminListInput,
  JobApplicationMineDetail,
  JobApplicationMineListInput,
  JobApplicationStatus,
  JobApplicationSummaryList,
  JobCategory,
  JobCategoryWrite,
  JobSettings,
  JobSettingsWrite,
  JobVacancyAdminDetail,
  JobVacancyAdminListInput,
  JobVacancyDetail,
  JobVacancyFacets,
  JobVacancyList,
  JobVacancyPublicListInput,
} from '@dosvit/contracts/jobs'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'

import type {
  JobApplicationRecord,
  JobAuditEvent,
  JobOutboxIntent,
  JobReminderRecord,
  JobsRepositorySeed,
  JobVacancyRecord,
  PreparedJobApplication,
  PreparedJobVacancy,
  PreparedJobVacancyUpdate,
} from './model'

export type JobCategoryUpdateInput = JobCategoryWrite & {
  readonly id: string
  readonly expectedRevision: number
}

export type JobDownload = {
  readonly url: string
  readonly filename: string
  readonly mediaType: 'application/pdf'
  readonly expiresAt: string
}

export type JobsMutation = {
  readonly actor: {
    readonly actorId: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type JobsFailure = {
  readonly kind:
    | 'not-found'
    | 'forbidden'
    | 'revision-conflict'
    | 'invalid-state'
    | 'profile-ineligible'
    | 'already-applied'
    | 'vacancy-closed'
    | 'category-conflict'
    | 'inactive-category'
    | 'reference-not-found'
    | 'file-invalid'
    | 'nested-id-conflict'
    | 'body-empty'
}

export type JobsResult<T> =
  | { readonly kind: 'ok'; readonly value: T }
  | JobsFailure

/** Transaction-bound sink supplied by the platform audit subsystem. */
export type JobsAuditWriter = {
  append(event: JobAuditEvent): Promise<unknown>
}

/**
 * Protocol-neutral Jobs persistence boundary. Each production mutation must
 * commit the business row, redacted audit, and outbox intent atomically.
 */
export type JobsRepository = {
  readonly municipalityId: string
  listPublicVacancies(
    input: JobVacancyPublicListInput,
    now: Date,
  ): Promise<JobVacancyList>
  findPublicVacancy(
    id: string,
    actorId: string | null,
    now: Date,
  ): Promise<JobVacancyDetail | null>
  publicFacets(now: Date): Promise<JobVacancyFacets>
  listMine(
    actorId: string,
    input: JobApplicationMineListInput,
    now: Date,
  ): Promise<JobApplicationSummaryList>
  findMine(
    actorId: string,
    id: string,
    now: Date,
  ): Promise<JobsResult<JobApplicationMineDetail>>
  createMine(
    input: PreparedJobApplication,
    mutation: JobsMutation,
  ): Promise<JobsResult<JobApplicationMineDetail>>
  createForMember(
    memberProfileId: string,
    initialStatus: JobApplicationStatus,
    input: PreparedJobApplication,
    mutation: JobsMutation,
  ): Promise<JobsResult<JobApplicationAdminDetail>>
  downloadCompetitionResult(
    relationId: string,
    now: Date,
  ): Promise<JobDownload | null>
  downloadOwnResume(
    actorId: string,
    relationId: string,
    now: Date,
  ): Promise<JobsResult<JobDownload>>
  adminReferences(): Promise<JobAdminReferences>
  getSettings(): Promise<JobSettings>
  updateSettings(
    expectedRevision: number,
    input: JobSettingsWrite,
    mutation: JobsMutation,
  ): Promise<JobsResult<JobSettings>>
  listAdminVacancies(
    input: JobVacancyAdminListInput,
    now: Date,
  ): Promise<JobVacancyList>
  findAdminVacancy(id: string, now: Date): Promise<JobVacancyAdminDetail | null>
  createVacancy(
    input: PreparedJobVacancy,
    mutation: JobsMutation,
  ): Promise<JobsResult<JobVacancyAdminDetail>>
  updateVacancy(
    input: PreparedJobVacancyUpdate,
    mutation: JobsMutation,
  ): Promise<JobsResult<JobVacancyAdminDetail>>
  transitionVacancy(
    id: string,
    expectedRevision: number,
    command: 'publish' | 'archive' | 'restore',
    mutation: JobsMutation,
  ): Promise<JobsResult<JobVacancyAdminDetail>>
  listAdminApplications(
    input: JobApplicationAdminListInput,
    now: Date,
  ): Promise<JobApplicationAdminList>
  findAdminApplication(
    id: string,
    now: Date,
  ): Promise<JobApplicationAdminDetail | null>
  updateApplicationStatus(
    id: string,
    expectedRevision: number,
    status: JobApplicationStatus,
    mutation: JobsMutation,
  ): Promise<JobsResult<JobApplicationAdminDetail>>
  updateApplicationNotes(
    id: string,
    expectedRevision: number,
    internalNotes: TiptapDocument,
    internalNotesHtml: string,
    mutation: JobsMutation,
  ): Promise<JobsResult<JobApplicationAdminDetail>>
  downloadApplicationResume(
    relationId: string,
    now: Date,
  ): Promise<JobDownload | null>
  listCategories(includeInactive: boolean): Promise<JobCategory[]>
  createCategory(
    input: JobCategoryWrite,
    mutation: JobsMutation,
  ): Promise<JobsResult<JobCategory>>
  updateCategory(
    input: JobCategoryUpdateInput,
    mutation: JobsMutation,
  ): Promise<JobsResult<JobCategory>>
  setCategoryActive(
    id: string,
    expectedRevision: number,
    active: boolean,
    mutation: JobsMutation,
  ): Promise<JobsResult<JobCategory>>
  statistics(now: Date): Promise<JobAdminStatistics>
  /** Idempotently records reminder intents for due published vacancies. */
  scheduleDueReminders(now: Date): Promise<number>
}

export type InMemoryJobsRepository = JobsRepository & {
  listRetainedVacancies(): readonly JobVacancyRecord[]
  listRetainedApplications(): readonly JobApplicationRecord[]
  listAuditEvents(): readonly JobAuditEvent[]
  listOutboxIntents(): readonly JobOutboxIntent[]
  listReminders(): readonly JobReminderRecord[]
  snapshot(): JobsRepositorySeed
}
