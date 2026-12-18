import { communityStructureFeatureDefinition } from '@dosvit/community-structure/definition'
import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type {
  JobApplicationAdminDetail,
  JobApplicationMineDetail,
  JobApplicationSummary,
  JobCategory,
  JobOrganizationReference,
  JobStoredFile,
  JobTerritorialUnit,
  JobVacancyAdminDetail,
  JobVacancyCard,
  JobVacancyDetail,
} from '@dosvit/contracts/jobs'

import { acceptsApplications } from './job-policy'
import type { JobApplicationRecord, JobVacancyRecord } from './model'

export type JobsProjectionData = {
  readonly categories: readonly JobCategory[]
  readonly communityStructureUnits: readonly CommunityStructureUnitReference[]
  readonly enterprises: readonly EnterpriseReference[]
  readonly territorialUnits: readonly JobTerritorialUnit[]
}

const required = <T>(value: T | undefined, message: string): T => {
  if (value === undefined) throw new Error(message)
  return value
}

const organizationReference = (
  reference: JobVacancyRecord['owner'],
  data: JobsProjectionData,
): JobOrganizationReference => {
  if (reference.kind === 'community-structure-unit') {
    const unit = required(
      data.communityStructureUnits.find(({ id }) => id === reference.id),
      `Jobs unit reference ${reference.id} is missing.`,
    )
    return {
      kind: 'community-structure-unit',
      unit: structuredClone(unit),
      publicPath: `${communityStructureFeatureDefinition.publicPath}/unit/${unit.slug}`,
    }
  }
  const enterprise = required(
    data.enterprises.find(({ id }) => id === reference.id),
    `Jobs enterprise reference ${reference.id} is missing.`,
  )
  return {
    kind: 'enterprise',
    enterprise: structuredClone(enterprise),
    publicPath: enterprise.publicPath,
  }
}

const storedFile = (
  file: JobVacancyRecord['competitionResult'],
): JobStoredFile | null => {
  if (!file) return null
  const { objectId: _objectId, ...projection } = file
  return structuredClone(projection)
}

const vacancyBase = (
  record: JobVacancyRecord,
  data: JobsProjectionData,
  now: Date,
) => ({
  id: record.id,
  legacyId: record.legacyId,
  title: record.title,
  state: record.state,
  category: structuredClone(
    required(
      data.categories.find(({ id }) => id === record.categoryId),
      `Jobs category ${record.categoryId} is missing.`,
    ),
  ),
  owner: organizationReference(record.owner, data),
  territorialUnit:
    record.territorialUnitId === null
      ? null
      : structuredClone(
          required(
            data.territorialUnits.find(
              ({ id }) => id === record.territorialUnitId,
            ),
            `Jobs territorial unit ${record.territorialUnitId} is missing.`,
          ),
        ),
  employmentType: record.employmentType,
  salaryAmount: record.salaryAmount,
  applicationsCloseAt: record.applicationsCloseAt,
  acceptingApplications: acceptsApplications(record, now),
  publicPath: `/jobs/show/${record.id}`,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
})

export const projectVacancyCard = (
  record: JobVacancyRecord,
  data: JobsProjectionData,
  now: Date,
): JobVacancyCard => vacancyBase(record, data, now)

export const projectVacancyDetail = (
  record: JobVacancyRecord,
  data: JobsProjectionData,
  now: Date,
  hasApplied: boolean,
): JobVacancyDetail => ({
  ...vacancyBase(record, data, now),
  contact: record.contact ? organizationReference(record.contact, data) : null,
  education: record.education,
  experienceHtml: record.experienceHtml,
  languageProficiency: record.languageProficiency,
  appointmentType: record.appointmentType,
  appointmentNote: record.appointmentNote,
  legislationKnowledgeHtml: record.legislationKnowledgeHtml,
  additionalRequirements: record.additionalRequirements.map((item) => ({
    ...item,
  })),
  responsibilities: record.responsibilities.map((item) => ({ ...item })),
  civilServiceCategory: record.civilServiceCategory,
  salaryNote: record.salaryNote,
  requiredDocuments: record.requiredDocuments.map((item) => ({ ...item })),
  competitionAt: record.competitionAt,
  competitionAddress: structuredClone(record.competitionAddress),
  competitionResult: storedFile(record.competitionResult),
  hasApplied,
})

export const projectVacancyAdmin = (
  record: JobVacancyRecord,
  data: JobsProjectionData,
  now: Date,
  applicationCount: number,
): JobVacancyAdminDetail => ({
  ...projectVacancyDetail(record, data, now, false),
  experience: structuredClone(record.experience),
  legislationKnowledge: structuredClone(record.legislationKnowledge),
  applicationCount,
  revision: record.revision,
  archivedAt: record.archivedAt,
})

export const projectApplicationSummary = (
  record: JobApplicationRecord,
  vacancy: JobVacancyRecord,
  data: JobsProjectionData,
  now: Date,
): JobApplicationSummary => ({
  id: record.id,
  legacyId: record.legacyId,
  vacancy: projectVacancyCard(vacancy, data, now),
  source: record.source,
  status: record.status,
  submittedAt: record.submittedAt,
  updatedAt: record.updatedAt,
  revision: record.revision,
})

const resumeProjection = (record: JobApplicationRecord) => {
  if (record.resume.kind === 'text') {
    return {
      resumeKind: 'text' as const,
      resumeHtml: record.resume.html,
      resumeFile: null,
    }
  }
  const { objectId: _objectId, ...resumeFile } = record.resume.file
  return {
    resumeKind: 'file' as const,
    resumeHtml: null,
    resumeFile: structuredClone(resumeFile),
  }
}

export const projectApplicationMine = (
  record: JobApplicationRecord,
  vacancy: JobVacancyRecord,
  data: JobsProjectionData,
  now: Date,
): JobApplicationMineDetail => ({
  ...projectApplicationSummary(record, vacancy, data, now),
  ...resumeProjection(record),
  accompanyingText: record.accompanyingText,
})

export const projectApplicationAdmin = (
  record: JobApplicationRecord,
  vacancy: JobVacancyRecord,
  data: JobsProjectionData,
  now: Date,
): JobApplicationAdminDetail => ({
  ...projectApplicationMine(record, vacancy, data, now),
  applicant: structuredClone(record.applicant),
  internalNotes: structuredClone(record.internalNotes),
  internalNotesHtml: record.internalNotesHtml,
  anonymizedAt: record.anonymizedAt,
})
