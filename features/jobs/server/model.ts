import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type {
  JobAddress,
  JobApplicantSnapshot,
  JobApplicationAdminDetail,
  JobApplicationSource,
  JobApplicationStatus,
  JobCategory,
  JobOrganizationReferenceWrite,
  JobSettings,
  JobStoredFile,
  JobTerritorialUnit,
  JobVacancyCreate,
  JobVacancyRequirement,
  JobVacancyState,
  JobVacancyUpdate,
} from '@dosvit/contracts/jobs'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'

export type JobStoredObjectRecord = {
  readonly id: string
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly objectKey: string
  readonly originalName: string
  readonly mediaType: string
  readonly byteSize: number
  readonly sha256: string
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
  /** Fictional and imported PDF evidence is verified before becoming ready. */
  readonly hasPdfSignature: boolean
}

export type JobFileLinkRecord = JobStoredFile & {
  readonly objectId: string
}

export type JobVacancyRecord = {
  readonly id: string
  readonly legacyId: string | null
  readonly title: string
  readonly state: JobVacancyState
  readonly categoryId: string
  readonly owner: JobOrganizationReferenceWrite
  readonly contact: JobOrganizationReferenceWrite | null
  readonly territorialUnitId: string | null
  readonly education: string | null
  readonly experience: TiptapDocument
  readonly experienceHtml: string
  readonly experienceText: string
  readonly languageProficiency: string | null
  readonly appointmentType: 'fixed-term' | 'indefinite'
  readonly appointmentNote: string | null
  readonly legislationKnowledge: TiptapDocument
  readonly legislationKnowledgeHtml: string
  readonly legislationKnowledgeText: string
  readonly additionalRequirements: readonly JobVacancyRequirement[]
  readonly responsibilities: readonly JobVacancyRequirement[]
  readonly employmentType:
    | 'full-time'
    | 'part-time'
    | 'internship'
    | 'remote'
    | 'project'
  readonly civilServiceCategory: 'a' | 'b' | 'c' | 'other'
  readonly salaryAmount: string
  readonly salaryNote: string | null
  readonly requiredDocuments: readonly JobVacancyRequirement[]
  readonly applicationsCloseAt: string | null
  readonly competitionAt: string | null
  readonly competitionAddress: JobAddress | null
  readonly competitionResult: JobFileLinkRecord | null
  readonly revision: number
  readonly archivedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export type JobMemberProfile = Omit<JobApplicantSnapshot, 'ageAtSubmission'> & {
  /** Municipality-local application profile identifier; never a Logto subject. */
  readonly profileId: string
}

export type JobProfileAddress = NonNullable<
  JobApplicantSnapshot['registrationAddress']
>

export type JobApplicationResumeRecord =
  | {
      readonly kind: 'text'
      readonly document: TiptapDocument
      readonly html: string
      readonly text: string
    }
  | {
      readonly kind: 'file'
      readonly file: JobFileLinkRecord
    }

export type JobApplicationRecord = {
  readonly id: string
  readonly legacyId: string | null
  readonly vacancyId: string
  readonly applicant: JobApplicantSnapshot
  readonly submittedByActorId: string
  readonly source: JobApplicationSource
  readonly status: JobApplicationStatus
  readonly resume: JobApplicationResumeRecord
  readonly accompanyingText: string | null
  readonly internalNotes: TiptapDocument
  readonly internalNotesHtml: string
  readonly anonymizedAt: string | null
  readonly revision: number
  readonly submittedAt: string
  readonly updatedAt: string
}

export type PreparedJobVacancy = Omit<
  JobVacancyCreate,
  'experience' | 'legislationKnowledge'
> & {
  readonly experience: TiptapDocument
  readonly experienceHtml: string
  readonly experienceText: string
  readonly legislationKnowledge: TiptapDocument
  readonly legislationKnowledgeHtml: string
  readonly legislationKnowledgeText: string
}

export type PreparedJobVacancyUpdate = Omit<
  PreparedJobVacancy,
  'competitionResultObjectId'
> &
  Pick<
    JobVacancyUpdate,
    'id' | 'expectedRevision' | 'competitionResultObjectId'
  >

export type PreparedJobApplicationResume =
  | {
      readonly kind: 'text'
      readonly document: TiptapDocument
      readonly html: string
      readonly text: string
    }
  | { readonly kind: 'file'; readonly objectId: string }

export type PreparedJobApplication = {
  readonly vacancyId: string
  readonly resume: PreparedJobApplicationResume
  readonly accompanyingText: string | null
}

export type JobAuditAction =
  | 'jobs.vacancy.created'
  | 'jobs.vacancy.updated'
  | 'jobs.vacancy.published'
  | 'jobs.vacancy.archived'
  | 'jobs.vacancy.restored'
  | 'jobs.application.created'
  | 'jobs.application.status-updated'
  | 'jobs.application.notes-updated'
  | 'jobs.category.created'
  | 'jobs.category.updated'
  | 'jobs.category.deactivated'
  | 'jobs.category.reactivated'
  | 'jobs.settings.updated'

export type JobAuditEvent = {
  readonly id: string
  readonly featureKey: 'jobs'
  readonly action: JobAuditAction
  readonly actor: {
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
  }
  readonly requestId: string
  readonly target: {
    readonly type: 'vacancy' | 'application' | 'category' | 'settings'
    readonly id: string
  }
  readonly details: {
    readonly previousRevision: number | null
    readonly revision: number | null
    readonly previousState: JobVacancyState | null
    readonly state: JobVacancyState | null
    readonly previousStatus: JobApplicationStatus | null
    readonly status: JobApplicationStatus | null
    readonly representedActorId: string | null
  }
  readonly occurredAt: string
}

export type JobOutboxIntent = {
  readonly id: string
  readonly kind: 'application-notification' | 'stale-vacancy-reminder'
  readonly aggregateId: string
  readonly idempotencyKey: string
  readonly templateKey: string
  readonly availableAt: string
  readonly createdAt: string
}

export type JobReminderRecord = {
  readonly id: string
  readonly vacancyId: string
  readonly policyVersion: string
  readonly idempotencyKey: string
  readonly state: 'pending' | 'delivered' | 'failed'
  readonly dueAt: string
  readonly deliveredAt: string | null
}

export type JobsRepositorySeed = {
  readonly municipalityId: string
  readonly settings: JobSettings
  readonly categories: readonly JobCategory[]
  readonly vacancies: readonly JobVacancyRecord[]
  readonly applications: readonly JobApplicationRecord[]
  readonly members: readonly JobMemberProfile[]
  readonly storedObjects: readonly JobStoredObjectRecord[]
  readonly communityStructureUnits: readonly CommunityStructureUnitReference[]
  readonly enterprises: readonly EnterpriseReference[]
  readonly territorialUnits: readonly JobTerritorialUnit[]
  readonly auditEvents?: readonly JobAuditEvent[]
  readonly outboxIntents?: readonly JobOutboxIntent[]
  readonly reminders?: readonly JobReminderRecord[]
}

export type JobsTestFixture = JobsRepositorySeed & {
  readonly featureEnabled: boolean
  readonly scenario: 'rich' | 'sparse' | 'disabled-retained'
  readonly ids: {
    readonly activeCategory: string
    readonly archivedCategory: string
    readonly openVacancy: string
    readonly closedVacancy: string
    readonly archivedVacancy: string
    readonly draftVacancy: string
    readonly textApplication: string
    readonly fileApplication: string
    readonly owner: string
    readonly ownerProfile: string
    readonly otherMember: string
    readonly otherMemberProfile: string
    readonly staff: string
    readonly staffProfile: string
    readonly resumeObject: string
    readonly resultObject: string
    readonly wrongFeatureObject: string
  }
}

export type JobApplicationProjection = JobApplicationAdminDetail
