import type { JobsTestFixture } from '@dosvit/jobs-feature/server/model'
import { deterministicTestObjectSha256 } from '@dosvit/stored-objects/test-fixture-content'

import { assertCanonicalRows } from './seed-verification'
import type {
  jobApplicationResumeFiles,
  jobApplications,
  jobCategories,
  jobOutboxIntents,
  jobReminders,
  jobSettings,
  jobVacancies,
  jobVacancyCompetitionResults,
  jobVacancyRequirements,
  storedObjects,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type JobsSeedRows = {
  readonly settings: readonly SelectRow<typeof jobSettings>[]
  readonly categories: readonly SelectRow<typeof jobCategories>[]
  readonly vacancies: readonly SelectRow<typeof jobVacancies>[]
  readonly requirements: readonly SelectRow<typeof jobVacancyRequirements>[]
  readonly competitionResults: readonly SelectRow<
    typeof jobVacancyCompetitionResults
  >[]
  readonly applications: readonly SelectRow<typeof jobApplications>[]
  readonly resumeFiles: readonly SelectRow<typeof jobApplicationResumeFiles>[]
  readonly outbox: readonly SelectRow<typeof jobOutboxIntents>[]
  readonly reminders: readonly SelectRow<typeof jobReminders>[]
  readonly objects: readonly SelectRow<typeof storedObjects>[]
}

const assertRowsMatch = (
  table: string,
  actual: readonly Readonly<Record<string, unknown>>[],
  expected: readonly Readonly<Record<string, unknown>>[],
): void => assertCanonicalRows('Jobs', table, actual, expected)

const organizationColumns = (
  organization: JobsTestFixture['vacancies'][number]['contact'],
  prefix: 'owner' | 'contact',
): Record<string, string | null> => ({
  [`${prefix}Kind`]: organization?.kind ?? null,
  [`${prefix}CommunityUnitId`]:
    organization?.kind === 'community-structure-unit' ? organization.id : null,
  [`${prefix}EnterpriseId`]:
    organization?.kind === 'enterprise' ? organization.id : null,
})

export const assertJobsSeed = (input: {
  readonly fixture: JobsTestFixture
  readonly rows: JobsSeedRows
}): void => {
  const { fixture, rows } = input
  const timestamp = fixture.settings.createdAt

  assertRowsMatch('settings', rows.settings, [
    {
      singleton: true,
      addressMode: fixture.settings.addressMode,
      addressFields: fixture.settings.addressFields,
      requireBirthDate: fixture.settings.requireBirthDate,
      requirePhone: fixture.settings.requirePhone,
      requireEmail: fixture.settings.requireEmail,
      revision: fixture.settings.revision,
      createdAt: fixture.settings.createdAt,
      updatedAt: fixture.settings.updatedAt,
    },
  ])
  assertRowsMatch('categories', rows.categories, fixture.categories)
  assertRowsMatch(
    'vacancies',
    rows.vacancies.map((vacancy) => ({
      ...vacancy,
      salaryAmount: vacancy.salaryAmount.toString(),
    })),
    fixture.vacancies.map((vacancy) => ({
      id: vacancy.id,
      legacyId: vacancy.legacyId,
      title: vacancy.title,
      state: vacancy.state,
      categoryId: vacancy.categoryId,
      ...organizationColumns(vacancy.owner, 'owner'),
      ...organizationColumns(vacancy.contact, 'contact'),
      territorialUnitId: vacancy.territorialUnitId,
      education: vacancy.education,
      experience: vacancy.experience,
      experienceHtml: vacancy.experienceHtml,
      experienceText: vacancy.experienceText,
      languageProficiency: vacancy.languageProficiency,
      appointmentType: vacancy.appointmentType,
      appointmentNote: vacancy.appointmentNote,
      legislationKnowledge: vacancy.legislationKnowledge,
      legislationKnowledgeHtml: vacancy.legislationKnowledgeHtml,
      legislationKnowledgeText: vacancy.legislationKnowledgeText,
      employmentType: vacancy.employmentType,
      civilServiceCategory: vacancy.civilServiceCategory,
      salaryAmount: vacancy.salaryAmount,
      salaryNote: vacancy.salaryNote,
      applicationsCloseAt: vacancy.applicationsCloseAt,
      competitionAt: vacancy.competitionAt,
      competitionAddress: vacancy.competitionAddress,
      revision: vacancy.revision,
      archivedAt: vacancy.archivedAt,
      createdAt: vacancy.createdAt,
      updatedAt: vacancy.updatedAt,
    })),
  )
  assertRowsMatch(
    'requirements',
    rows.requirements,
    fixture.vacancies.flatMap((vacancy) => [
      ...vacancy.additionalRequirements.map((requirement) => ({
        ...requirement,
        vacancyId: vacancy.id,
        kind: 'additional-requirement',
      })),
      ...vacancy.responsibilities.map((requirement) => ({
        ...requirement,
        vacancyId: vacancy.id,
        kind: 'responsibility',
      })),
      ...vacancy.requiredDocuments.map((requirement) => ({
        ...requirement,
        vacancyId: vacancy.id,
        kind: 'required-document',
      })),
    ]),
  )
  assertRowsMatch(
    'competition results',
    rows.competitionResults,
    fixture.vacancies.flatMap((vacancy) =>
      vacancy.competitionResult
        ? [
            {
              id: vacancy.competitionResult.relationId,
              vacancyId: vacancy.id,
              objectId: vacancy.competitionResult.objectId,
              originalName: vacancy.competitionResult.originalName,
              mediaType: vacancy.competitionResult.mediaType,
              byteSize: vacancy.competitionResult.byteSize,
            },
          ]
        : [],
    ),
  )
  assertRowsMatch(
    'applications',
    rows.applications,
    fixture.applications.map((application) => ({
      id: application.id,
      legacyId: application.legacyId,
      vacancyId: application.vacancyId,
      applicantActorId: application.applicant.actorId,
      applicantSnapshot: application.applicant,
      submittedByActorId: application.submittedByActorId,
      source: application.source,
      status: application.status,
      resumeKind: application.resume.kind,
      resumeDocument:
        application.resume.kind === 'text' ? application.resume.document : null,
      resumeHtml:
        application.resume.kind === 'text' ? application.resume.html : null,
      resumeText:
        application.resume.kind === 'text' ? application.resume.text : null,
      accompanyingText: application.accompanyingText,
      internalNotes: application.internalNotes,
      internalNotesHtml: application.internalNotesHtml,
      anonymizedAt: application.anonymizedAt,
      revision: application.revision,
      submittedAt: application.submittedAt,
      updatedAt: application.updatedAt,
    })),
  )
  assertRowsMatch(
    'resume files',
    rows.resumeFiles,
    fixture.applications.flatMap((application) =>
      application.resume.kind === 'file'
        ? [
            {
              id: application.resume.file.relationId,
              applicationId: application.id,
              objectId: application.resume.file.objectId,
              originalName: application.resume.file.originalName,
              mediaType: application.resume.file.mediaType,
              byteSize: application.resume.file.byteSize,
            },
          ]
        : [],
    ),
  )
  assertRowsMatch('outbox intents', rows.outbox, fixture.outboxIntents ?? [])
  assertRowsMatch('reminders', rows.reminders, fixture.reminders ?? [])
  assertRowsMatch(
    'stored objects',
    rows.objects,
    fixture.storedObjects
      .filter((object) => object.ownerFeature === 'jobs')
      .map((object) => ({
        id: object.id,
        municipalityId: object.municipalityId,
        ownerFeature: object.ownerFeature,
        objectKey: object.objectKey,
        originalName: object.originalName,
        mediaType: object.mediaType,
        sizeBytes: object.byteSize,
        sha256: deterministicTestObjectSha256({
          objectId: object.id,
          ownerFeature: object.ownerFeature,
          originalName: object.originalName,
          mediaType: object.mediaType,
          sizeBytes: object.byteSize,
        }),
        state: object.state,
        createdAt: timestamp,
        readyAt: object.state === 'ready' ? timestamp : null,
        retiredAt: object.state === 'retired' ? timestamp : null,
        deletedAt: object.state === 'deleted' ? timestamp : null,
      })),
  )
}
