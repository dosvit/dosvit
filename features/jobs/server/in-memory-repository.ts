import type {
  JobApplicationStatus,
  JobCategory,
  JobCategoryWrite,
  JobOrganizationReferenceWrite,
  JobSettings,
  JobVacancyRequirement,
} from '@dosvit/contracts/jobs'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'

import {
  acceptsApplications,
  ageOn,
  canTransitionApplication,
  canTransitionVacancy,
  isPublicVacancyState,
  JOBS_REMINDER_POLICY_VERSION,
  jobsReminderIdempotencyKey,
  memberProfileEligible,
  staleVacancyReminderDueAt,
  validJobsPdf,
} from './job-policy'
import {
  type JobsProjectionData,
  projectApplicationAdmin,
  projectApplicationMine,
  projectApplicationSummary,
  projectVacancyAdmin,
  projectVacancyCard,
  projectVacancyDetail,
} from './job-projections'
import {
  filterAdminApplications,
  filterAdminVacancies,
  filterPublicVacancies,
  pageOf,
} from './job-query'
import type {
  JobApplicationRecord,
  JobAuditAction,
  JobAuditEvent,
  JobFileLinkRecord,
  JobOutboxIntent,
  JobReminderRecord,
  JobStoredObjectRecord,
  JobsRepositorySeed,
  JobVacancyRecord,
  PreparedJobApplication,
  PreparedJobVacancy,
  PreparedJobVacancyUpdate,
} from './model'
import type {
  InMemoryJobsRepository,
  JobCategoryUpdateInput,
  JobDownload,
  JobsFailure,
  JobsMutation,
  JobsResult,
} from './repository'

type InMemoryJobsOptions = {
  readonly generateId?: () => string
  readonly objectDownloadUrl?: (
    object: JobStoredObjectRecord,
    expiresAt: Date,
  ) => string
}

const ok = <T>(value: T): JobsResult<T> => ({ kind: 'ok', value })
const failure = (kind: JobsFailure['kind']): JobsFailure => ({ kind })

const emptyDocument = (): TiptapDocument => ({
  type: 'doc',
  content: [{ type: 'paragraph' }],
})

const normalizeName = (value: string): string =>
  value.trim().toLocaleLowerCase('uk-UA')

const replaceById = <T extends { readonly id: string }>(
  items: readonly T[],
  value: T,
): T[] => items.map((item) => (item.id === value.id ? value : item))

const ownerLabel = (
  owner: ReturnType<typeof projectVacancyCard>['owner'],
): string =>
  owner.kind === 'community-structure-unit'
    ? owner.unit.label
    : owner.enterprise.title

export const createInMemoryJobsRepository = (
  seed: JobsRepositorySeed,
  options: InMemoryJobsOptions = {},
): InMemoryJobsRepository => {
  const generateId = options.generateId ?? (() => crypto.randomUUID())
  const objectDownloadUrl =
    options.objectDownloadUrl ??
    ((object: JobStoredObjectRecord, expiresAt: Date) =>
      `https://objects.jobs.example.test/${encodeURIComponent(object.id)}?expires=${expiresAt.getTime()}`)
  const municipalityId = seed.municipalityId
  let settings: JobSettings = structuredClone(seed.settings)
  let categories: JobCategory[] = seed.categories.map((item) =>
    structuredClone(item),
  )
  let vacancies: JobVacancyRecord[] = seed.vacancies.map((item) =>
    structuredClone(item),
  )
  let applications: JobApplicationRecord[] = seed.applications.map((item) =>
    structuredClone(item),
  )
  const members = seed.members.map((item) => structuredClone(item))
  const storedObjects = seed.storedObjects.map((item) => structuredClone(item))
  const communityStructureUnits = seed.communityStructureUnits.map((item) =>
    structuredClone(item),
  )
  const enterprises = seed.enterprises.map((item) => structuredClone(item))
  const territorialUnits = seed.territorialUnits.map((item) =>
    structuredClone(item),
  )
  const auditEvents: JobAuditEvent[] = (seed.auditEvents ?? []).map((item) =>
    structuredClone(item),
  )
  const outboxIntents: JobOutboxIntent[] = (seed.outboxIntents ?? []).map(
    (item) => structuredClone(item),
  )
  const reminders: JobReminderRecord[] = (seed.reminders ?? []).map((item) =>
    structuredClone(item),
  )

  const projectionData = (): JobsProjectionData => ({
    categories,
    communityStructureUnits,
    enterprises,
    territorialUnits,
  })

  const mutationAllowed = (mutation: JobsMutation): boolean =>
    mutation.actor.municipalityId === municipalityId

  const vacancyById = (id: string): JobVacancyRecord | undefined =>
    vacancies.find((item) => item.id === id)

  const applicationById = (id: string): JobApplicationRecord | undefined =>
    applications.find((item) => item.id === id)

  const applicationCount = (vacancyId: string): number =>
    applications.filter((item) => item.vacancyId === vacancyId).length

  const projectAdminVacancy = (vacancy: JobVacancyRecord, now: Date) =>
    projectVacancyAdmin(
      vacancy,
      projectionData(),
      now,
      applicationCount(vacancy.id),
    )

  const requiredVacancy = (id: string): JobVacancyRecord => {
    const vacancy = vacancyById(id)
    if (!vacancy) throw new Error(`Jobs vacancy ${id} is missing.`)
    return vacancy
  }

  const writeAudit = (
    action: JobAuditAction,
    target: JobAuditEvent['target'],
    mutation: JobsMutation,
    details: Partial<JobAuditEvent['details']> = {},
  ): void => {
    auditEvents.push({
      id: generateId(),
      featureKey: 'jobs',
      action,
      actor: {
        id: mutation.actor.actorId,
        municipalityId,
        subject: mutation.actor.subject,
        organizationId: mutation.actor.organizationId,
      },
      requestId: mutation.requestId,
      target,
      details: {
        previousRevision: null,
        revision: null,
        previousState: null,
        state: null,
        previousStatus: null,
        status: null,
        representedActorId: null,
        ...details,
      },
      occurredAt: mutation.occurredAt.toISOString(),
    })
  }

  const categoryAvailable = (
    categoryId: string,
    existingCategoryId: string | null = null,
  ): JobsFailure | null => {
    const category = categories.find(({ id }) => id === categoryId)
    if (!category) return failure('reference-not-found')
    if (!category.isActive && category.id !== existingCategoryId) {
      return failure('inactive-category')
    }
    return null
  }

  const organizationAvailable = (
    reference: JobOrganizationReferenceWrite,
  ): boolean => {
    if (reference.kind === 'community-structure-unit') {
      return communityStructureUnits.some(({ id }) => id === reference.id)
    }
    return enterprises.some(
      ({ id, status }) => id === reference.id && status === 'active',
    )
  }

  const referencesAvailable = (
    input: Pick<PreparedJobVacancy, 'owner' | 'contact' | 'territorialUnitId'>,
  ): boolean =>
    organizationAvailable(input.owner) &&
    (input.contact === null || organizationAvailable(input.contact)) &&
    (input.territorialUnitId === null ||
      territorialUnits.some(({ id }) => id === input.territorialUnitId))

  const allNestedIds = (): Set<string> =>
    new Set(
      vacancies.flatMap((vacancy) => [
        ...vacancy.additionalRequirements.map(({ id }) => id),
        ...vacancy.responsibilities.map(({ id }) => id),
        ...vacancy.requiredDocuments.map(({ id }) => id),
      ]),
    )

  const materializeRows = (
    rows: PreparedJobVacancy['responsibilities'],
    existing: readonly JobVacancyRequirement[],
  ): JobsResult<readonly JobVacancyRequirement[]> => {
    const existingIds = new Set(existing.map(({ id }) => id))
    const reserved = allNestedIds()
    const result: JobVacancyRequirement[] = []
    for (const row of rows) {
      if (row.id && reserved.has(row.id) && !existingIds.has(row.id)) {
        return failure('nested-id-conflict')
      }
      result.push({
        id: row.id ?? generateId(),
        text: row.text,
        position: row.position,
      })
    }
    return ok(result.sort((left, right) => left.position - right.position))
  }

  const objectById = (id: string): JobStoredObjectRecord | undefined =>
    storedObjects.find((object) => object.id === id)

  const objectInUse = (objectId: string, exceptVacancyId?: string): boolean =>
    vacancies.some(
      (vacancy) =>
        vacancy.id !== exceptVacancyId &&
        vacancy.competitionResult?.objectId === objectId,
    ) ||
    applications.some(
      (application) =>
        application.resume.kind === 'file' &&
        application.resume.file.objectId === objectId,
    )

  const competitionResult = (
    objectId: string | null | undefined,
    current: JobFileLinkRecord | null,
    vacancyId?: string,
  ): JobsResult<JobFileLinkRecord | null> => {
    if (objectId === undefined) {
      return ok(current ? structuredClone(current) : null)
    }
    if (objectId === null) return ok(null)
    if (current?.objectId === objectId) return ok(structuredClone(current))
    const object = objectById(objectId)
    if (
      !validJobsPdf(object, municipalityId) ||
      objectInUse(objectId, vacancyId)
    ) {
      return failure('file-invalid')
    }
    return ok({
      relationId: generateId(),
      objectId,
      originalName: object.originalName,
      mediaType: 'application/pdf',
      byteSize: object.byteSize,
    })
  }

  const buildVacancy = (
    input: PreparedJobVacancy | PreparedJobVacancyUpdate,
    mutation: JobsMutation,
    current: JobVacancyRecord | null,
  ): JobsResult<JobVacancyRecord> => {
    const categoryFailure = categoryAvailable(
      input.categoryId,
      current?.categoryId ?? null,
    )
    if (categoryFailure) return categoryFailure
    if (!referencesAvailable(input)) return failure('reference-not-found')

    const additional = materializeRows(
      input.additionalRequirements,
      current?.additionalRequirements ?? [],
    )
    if (additional.kind !== 'ok') return additional
    const responsibilities = materializeRows(
      input.responsibilities,
      current?.responsibilities ?? [],
    )
    if (responsibilities.kind !== 'ok') return responsibilities
    const documents = materializeRows(
      input.requiredDocuments,
      current?.requiredDocuments ?? [],
    )
    if (documents.kind !== 'ok') return documents
    const result = competitionResult(
      input.competitionResultObjectId,
      current?.competitionResult ?? null,
      current?.id,
    )
    if (result.kind !== 'ok') return result

    const timestamp = mutation.occurredAt.toISOString()
    return ok({
      id: current?.id ?? generateId(),
      legacyId: current?.legacyId ?? null,
      title: input.title,
      state: current?.state ?? 'draft',
      categoryId: input.categoryId,
      owner: structuredClone(input.owner),
      contact: structuredClone(input.contact),
      territorialUnitId: input.territorialUnitId,
      education: input.education,
      experience: structuredClone(input.experience),
      experienceHtml: input.experienceHtml,
      experienceText: input.experienceText,
      languageProficiency: input.languageProficiency,
      appointmentType: input.appointmentType,
      appointmentNote: input.appointmentNote,
      legislationKnowledge: structuredClone(input.legislationKnowledge),
      legislationKnowledgeHtml: input.legislationKnowledgeHtml,
      legislationKnowledgeText: input.legislationKnowledgeText,
      additionalRequirements: additional.value,
      responsibilities: responsibilities.value,
      employmentType: input.employmentType,
      civilServiceCategory: input.civilServiceCategory,
      salaryAmount: input.salaryAmount,
      salaryNote: input.salaryNote,
      requiredDocuments: documents.value,
      applicationsCloseAt: input.applicationsCloseAt,
      competitionAt: input.competitionAt,
      competitionAddress: structuredClone(input.competitionAddress),
      competitionResult: result.value,
      revision: (current?.revision ?? -1) + 1,
      archivedAt: current?.archivedAt ?? null,
      createdAt: current?.createdAt ?? timestamp,
      updatedAt: timestamp,
    })
  }

  const createApplicationRecord = (
    applicantActorId: string,
    source: 'citizen' | 'admin',
    initialStatus: JobApplicationStatus,
    input: PreparedJobApplication,
    mutation: JobsMutation,
  ): JobsResult<JobApplicationRecord> => {
    if (!mutationAllowed(mutation)) return failure('forbidden')
    if (source === 'citizen' && mutation.actor.actorId !== applicantActorId) {
      return failure('forbidden')
    }
    const vacancy = vacancyById(input.vacancyId)
    if (!vacancy) return failure('not-found')
    if (!acceptsApplications(vacancy, mutation.occurredAt)) {
      return failure('vacancy-closed')
    }
    if (
      applications.some(
        (item) =>
          item.vacancyId === vacancy.id &&
          item.applicant.actorId === applicantActorId,
      )
    ) {
      return failure('already-applied')
    }
    const profile = members.find(({ actorId }) => actorId === applicantActorId)
    if (!memberProfileEligible(profile, settings) || !profile) {
      return failure('profile-ineligible')
    }

    let resume: JobApplicationRecord['resume']
    if (input.resume.kind === 'text') {
      if (!input.resume.text) return failure('body-empty')
      resume = {
        kind: 'text',
        document: structuredClone(input.resume.document),
        html: input.resume.html,
        text: input.resume.text,
      }
    } else {
      const object = objectById(input.resume.objectId)
      if (
        !validJobsPdf(object, municipalityId) ||
        objectInUse(input.resume.objectId)
      ) {
        return failure('file-invalid')
      }
      resume = {
        kind: 'file',
        file: {
          relationId: generateId(),
          objectId: object.id,
          originalName: object.originalName,
          mediaType: 'application/pdf',
          byteSize: object.byteSize,
        },
      }
    }

    const timestamp = mutation.occurredAt.toISOString()
    const { profileId: _profileId, ...applicantProfile } =
      structuredClone(profile)
    return ok({
      id: generateId(),
      legacyId: null,
      vacancyId: vacancy.id,
      applicant: {
        ...applicantProfile,
        ageAtSubmission: ageOn(profile.birthDate, mutation.occurredAt),
      },
      submittedByActorId: mutation.actor.actorId,
      source,
      status: initialStatus,
      resume,
      accompanyingText: input.accompanyingText,
      internalNotes: emptyDocument(),
      internalNotesHtml: '<p></p>',
      anonymizedAt: null,
      revision: 0,
      submittedAt: timestamp,
      updatedAt: timestamp,
    })
  }

  const commitApplicationCreate = (
    record: JobApplicationRecord,
    mutation: JobsMutation,
  ): void => {
    applications = [...applications, record]
    writeAudit(
      'jobs.application.created',
      { type: 'application', id: record.id },
      mutation,
      {
        revision: record.revision,
        status: record.status,
        representedActorId:
          record.applicant.actorId === mutation.actor.actorId
            ? null
            : record.applicant.actorId,
      },
    )
    outboxIntents.push({
      id: generateId(),
      kind: 'application-notification',
      aggregateId: record.id,
      idempotencyKey: `jobs:application:${record.id}:created`,
      templateKey: 'jobs-new-application',
      availableAt: record.submittedAt,
      createdAt: record.submittedAt,
    })
  }

  const downloadFor = (
    file: JobFileLinkRecord,
    now: Date,
  ): JobDownload | null => {
    const object = objectById(file.objectId)
    if (!validJobsPdf(object, municipalityId)) return null
    const expiresAt = new Date(now.getTime() + 5 * 60 * 1_000)
    return {
      url: objectDownloadUrl(object, expiresAt),
      filename: object.originalName,
      mediaType: 'application/pdf',
      expiresAt: expiresAt.toISOString(),
    }
  }

  return {
    municipalityId,

    async listPublicVacancies(input, now) {
      const filtered = filterPublicVacancies(vacancies, input)
      const page = pageOf(filtered, input.page, input.pageSize)
      return {
        ...page,
        items: page.items.map((vacancy) =>
          projectVacancyCard(vacancy, projectionData(), now),
        ),
      }
    },

    async findPublicVacancy(id, actorId, now) {
      const vacancy = vacancies.find(
        (item) => item.id === id || item.legacyId === id,
      )
      if (!vacancy || !isPublicVacancyState(vacancy.state)) return null
      const hasApplied =
        actorId !== null &&
        applications.some(
          (application) =>
            application.vacancyId === vacancy.id &&
            application.applicant.actorId === actorId,
        )
      return projectVacancyDetail(vacancy, projectionData(), now, hasApplied)
    },

    async publicFacets(now) {
      const publicVacancies = vacancies.filter(({ state }) =>
        isPublicVacancyState(state),
      )
      const cards = publicVacancies.map((vacancy) =>
        projectVacancyCard(vacancy, projectionData(), now),
      )
      const unique = <T>(values: readonly T[], key: (value: T) => string) => [
        ...new Map(values.map((value) => [key(value), value])).values(),
      ]
      const salaries = publicVacancies.map(({ salaryAmount }) =>
        BigInt(salaryAmount),
      )
      const salaryMin = salaries.reduce<bigint | null>(
        (minimum, salary) =>
          minimum === null || salary < minimum ? salary : minimum,
        null,
      )
      const salaryMax = salaries.reduce<bigint | null>(
        (maximum, salary) =>
          maximum === null || salary > maximum ? salary : maximum,
        null,
      )
      return {
        categories: unique(
          cards.map(({ category }) => category),
          ({ id }) => id,
        ),
        employmentTypes: unique(
          cards.map(({ employmentType }) => employmentType),
          (value) => value,
        ),
        territorialUnits: unique(
          cards.flatMap(({ territorialUnit }) =>
            territorialUnit ? [territorialUnit] : [],
          ),
          ({ id }) => id,
        ),
        owners: unique(
          cards.map(({ owner }) => owner),
          (owner) =>
            owner.kind === 'community-structure-unit'
              ? owner.unit.id
              : owner.enterprise.id,
        ),
        states: unique(
          cards.map(({ state }) => state as 'published' | 'archived'),
          (value) => value,
        ),
        salaryMin: salaryMin?.toString() ?? null,
        salaryMax: salaryMax?.toString() ?? null,
      }
    },

    async listMine(actorId, input, now) {
      const filtered = applications
        .filter(
          (application) =>
            application.applicant.actorId === actorId &&
            (input.statuses.length === 0 ||
              input.statuses.includes(application.status)),
        )
        .sort(
          (left, right) =>
            Date.parse(right.submittedAt) - Date.parse(left.submittedAt),
        )
      const page = pageOf(filtered, input.page, input.pageSize)
      return {
        ...page,
        items: page.items.map((application) =>
          projectApplicationSummary(
            application,
            requiredVacancy(application.vacancyId),
            projectionData(),
            now,
          ),
        ),
      }
    },

    async findMine(actorId, id, now) {
      const application = applicationById(id)
      if (!application) return failure('not-found')
      if (application.applicant.actorId !== actorId) return failure('forbidden')
      return ok(
        projectApplicationMine(
          application,
          requiredVacancy(application.vacancyId),
          projectionData(),
          now,
        ),
      )
    },

    async createMine(input, mutation) {
      const result = createApplicationRecord(
        mutation.actor.actorId,
        'citizen',
        'new',
        input,
        mutation,
      )
      if (result.kind !== 'ok') return result
      commitApplicationCreate(result.value, mutation)
      return ok(
        projectApplicationMine(
          result.value,
          requiredVacancy(result.value.vacancyId),
          projectionData(),
          mutation.occurredAt,
        ),
      )
    },

    async createForMember(memberProfileId, initialStatus, input, mutation) {
      const profile = members.find(
        (member) => member.profileId === memberProfileId,
      )
      if (!profile) return failure('profile-ineligible')
      const result = createApplicationRecord(
        profile.actorId,
        'admin',
        initialStatus,
        input,
        mutation,
      )
      if (result.kind !== 'ok') return result
      commitApplicationCreate(result.value, mutation)
      return ok(
        projectApplicationAdmin(
          result.value,
          requiredVacancy(result.value.vacancyId),
          projectionData(),
          mutation.occurredAt,
        ),
      )
    },

    async downloadCompetitionResult(relationId, now) {
      const vacancy = vacancies.find(
        (item) =>
          isPublicVacancyState(item.state) &&
          item.competitionResult?.relationId === relationId,
      )
      return vacancy?.competitionResult
        ? downloadFor(vacancy.competitionResult, now)
        : null
    },

    async downloadOwnResume(actorId, relationId, now) {
      const application = applications.find(
        (item) =>
          item.resume.kind === 'file' &&
          item.resume.file.relationId === relationId,
      )
      if (application?.resume.kind !== 'file') {
        return failure('not-found')
      }
      if (application.applicant.actorId !== actorId) return failure('forbidden')
      const download = downloadFor(application.resume.file, now)
      return download ? ok(download) : failure('file-invalid')
    },

    async adminReferences() {
      return {
        categories: categories.map((item) => structuredClone(item)),
        communityStructureUnits: communityStructureUnits.map((item) =>
          structuredClone(item),
        ),
        enterprises: enterprises.map((item) => structuredClone(item)),
        territorialUnits: territorialUnits.map((item) => structuredClone(item)),
      }
    },

    async getSettings() {
      return structuredClone(settings)
    },

    async updateSettings(expectedRevision, input, mutation) {
      if (!mutationAllowed(mutation)) return failure('forbidden')
      if (settings.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      const previousRevision = settings.revision
      settings = {
        ...structuredClone(input),
        revision: previousRevision + 1,
        createdAt: settings.createdAt,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      writeAudit(
        'jobs.settings.updated',
        { type: 'settings', id: 'singleton' },
        mutation,
        { previousRevision, revision: settings.revision },
      )
      return ok(structuredClone(settings))
    },

    async listAdminVacancies(input, now) {
      const filtered = filterAdminVacancies(vacancies, input, now)
      const page = pageOf(filtered, input.page, input.pageSize)
      return {
        ...page,
        items: page.items.map((vacancy) =>
          projectVacancyCard(vacancy, projectionData(), now),
        ),
      }
    },

    async findAdminVacancy(id, now) {
      const vacancy = vacancyById(id)
      return vacancy ? projectAdminVacancy(vacancy, now) : null
    },

    async createVacancy(input, mutation) {
      if (!mutationAllowed(mutation)) return failure('forbidden')
      const result = buildVacancy(input, mutation, null)
      if (result.kind !== 'ok') return result
      vacancies = [...vacancies, result.value]
      writeAudit(
        'jobs.vacancy.created',
        { type: 'vacancy', id: result.value.id },
        mutation,
        { revision: result.value.revision, state: result.value.state },
      )
      return ok(projectAdminVacancy(result.value, mutation.occurredAt))
    },

    async updateVacancy(input, mutation) {
      if (!mutationAllowed(mutation)) return failure('forbidden')
      const current = vacancyById(input.id)
      if (!current) return failure('not-found')
      if (current.revision !== input.expectedRevision) {
        return failure('revision-conflict')
      }
      const result = buildVacancy(input, mutation, current)
      if (result.kind !== 'ok') return result
      vacancies = replaceById(vacancies, result.value)
      writeAudit(
        'jobs.vacancy.updated',
        { type: 'vacancy', id: result.value.id },
        mutation,
        {
          previousRevision: current.revision,
          revision: result.value.revision,
          previousState: current.state,
          state: result.value.state,
        },
      )
      return ok(projectAdminVacancy(result.value, mutation.occurredAt))
    },

    async transitionVacancy(id, expectedRevision, command, mutation) {
      if (!mutationAllowed(mutation)) return failure('forbidden')
      const current = vacancyById(id)
      if (!current) return failure('not-found')
      if (current.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      if (!canTransitionVacancy(current.state, command)) {
        return failure('invalid-state')
      }
      if (
        (command === 'publish' || command === 'restore') &&
        categoryAvailable(current.categoryId)
      ) {
        return failure('inactive-category')
      }
      const nextState = command === 'archive' ? 'archived' : 'published'
      const timestamp = mutation.occurredAt.toISOString()
      const updated: JobVacancyRecord = {
        ...current,
        state: nextState,
        revision: current.revision + 1,
        archivedAt: nextState === 'archived' ? timestamp : null,
        updatedAt: timestamp,
      }
      vacancies = replaceById(vacancies, updated)
      writeAudit(
        command === 'publish'
          ? 'jobs.vacancy.published'
          : command === 'archive'
            ? 'jobs.vacancy.archived'
            : 'jobs.vacancy.restored',
        { type: 'vacancy', id },
        mutation,
        {
          previousRevision: current.revision,
          revision: updated.revision,
          previousState: current.state,
          state: updated.state,
        },
      )
      return ok(projectAdminVacancy(updated, mutation.occurredAt))
    },

    async listAdminApplications(input, now) {
      const filtered = filterAdminApplications(applications, vacancies, input)
      const page = pageOf(filtered, input.page, input.pageSize)
      return {
        ...page,
        items: page.items.map((application) =>
          projectApplicationAdmin(
            application,
            requiredVacancy(application.vacancyId),
            projectionData(),
            now,
          ),
        ),
      }
    },

    async findAdminApplication(id, now) {
      const application = applicationById(id)
      return application
        ? projectApplicationAdmin(
            application,
            requiredVacancy(application.vacancyId),
            projectionData(),
            now,
          )
        : null
    },

    async updateApplicationStatus(id, expectedRevision, status, mutation) {
      if (!mutationAllowed(mutation)) return failure('forbidden')
      const current = applicationById(id)
      if (!current) return failure('not-found')
      if (current.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      if (!canTransitionApplication(current.status, status)) {
        return failure('invalid-state')
      }
      const updated: JobApplicationRecord = {
        ...current,
        status,
        revision: current.revision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      applications = replaceById(applications, updated)
      writeAudit(
        'jobs.application.status-updated',
        { type: 'application', id },
        mutation,
        {
          previousRevision: current.revision,
          revision: updated.revision,
          previousStatus: current.status,
          status: updated.status,
        },
      )
      return ok(
        projectApplicationAdmin(
          updated,
          requiredVacancy(updated.vacancyId),
          projectionData(),
          mutation.occurredAt,
        ),
      )
    },

    async updateApplicationNotes(
      id,
      expectedRevision,
      internalNotes,
      internalNotesHtml,
      mutation,
    ) {
      if (!mutationAllowed(mutation)) return failure('forbidden')
      const current = applicationById(id)
      if (!current) return failure('not-found')
      if (current.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      const updated: JobApplicationRecord = {
        ...current,
        internalNotes: structuredClone(internalNotes),
        internalNotesHtml,
        revision: current.revision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      applications = replaceById(applications, updated)
      writeAudit(
        'jobs.application.notes-updated',
        { type: 'application', id },
        mutation,
        {
          previousRevision: current.revision,
          revision: updated.revision,
          previousStatus: current.status,
          status: current.status,
        },
      )
      return ok(
        projectApplicationAdmin(
          updated,
          requiredVacancy(updated.vacancyId),
          projectionData(),
          mutation.occurredAt,
        ),
      )
    },

    async downloadApplicationResume(relationId, now) {
      const application = applications.find(
        (item) =>
          item.resume.kind === 'file' &&
          item.resume.file.relationId === relationId,
      )
      return application?.resume.kind === 'file'
        ? downloadFor(application.resume.file, now)
        : null
    },

    async listCategories(includeInactive) {
      return categories
        .filter(({ isActive }) => includeInactive || isActive)
        .sort((left, right) => left.name.localeCompare(right.name, 'uk-UA'))
        .map((item) => structuredClone(item))
    },

    async createCategory(input: JobCategoryWrite, mutation: JobsMutation) {
      if (!mutationAllowed(mutation)) return failure('forbidden')
      if (
        categories.some(
          ({ name, isActive }) =>
            isActive && normalizeName(name) === normalizeName(input.name),
        )
      ) {
        return failure('category-conflict')
      }
      const timestamp = mutation.occurredAt.toISOString()
      const category: JobCategory = {
        id: generateId(),
        name: input.name,
        color: input.color,
        isActive: true,
        revision: 0,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      categories = [...categories, category]
      writeAudit(
        'jobs.category.created',
        { type: 'category', id: category.id },
        mutation,
        { revision: 0 },
      )
      return ok(structuredClone(category))
    },

    async updateCategory(
      input: JobCategoryUpdateInput,
      mutation: JobsMutation,
    ) {
      if (!mutationAllowed(mutation)) return failure('forbidden')
      const current = categories.find(({ id }) => id === input.id)
      if (!current) return failure('not-found')
      if (current.revision !== input.expectedRevision) {
        return failure('revision-conflict')
      }
      if (
        categories.some(
          ({ id, name, isActive }) =>
            id !== input.id &&
            isActive &&
            normalizeName(name) === normalizeName(input.name),
        )
      ) {
        return failure('category-conflict')
      }
      const updated: JobCategory = {
        ...current,
        name: input.name,
        color: input.color,
        revision: current.revision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      categories = replaceById(categories, updated)
      writeAudit(
        'jobs.category.updated',
        { type: 'category', id: updated.id },
        mutation,
        { previousRevision: current.revision, revision: updated.revision },
      )
      return ok(structuredClone(updated))
    },

    async setCategoryActive(id, expectedRevision, active, mutation) {
      if (!mutationAllowed(mutation)) return failure('forbidden')
      const current = categories.find((category) => category.id === id)
      if (!current) return failure('not-found')
      if (current.revision !== expectedRevision) {
        return failure('revision-conflict')
      }
      if (current.isActive === active) return failure('invalid-state')
      if (
        active &&
        categories.some(
          (category) =>
            category.id !== id &&
            category.isActive &&
            normalizeName(category.name) === normalizeName(current.name),
        )
      ) {
        return failure('category-conflict')
      }
      const updated: JobCategory = {
        ...current,
        isActive: active,
        revision: current.revision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      categories = replaceById(categories, updated)
      writeAudit(
        active ? 'jobs.category.reactivated' : 'jobs.category.deactivated',
        { type: 'category', id },
        mutation,
        { previousRevision: current.revision, revision: updated.revision },
      )
      return ok(structuredClone(updated))
    },

    async statistics(now) {
      const cards = vacancies.map((vacancy) =>
        projectVacancyCard(vacancy, projectionData(), now),
      )
      const counts = <T>(
        values: readonly T[],
        key: (value: T) => string,
        label: (value: T) => string,
      ) =>
        [
          ...values
            .reduce((map, value) => {
              const valueKey = key(value)
              const current = map.get(valueKey)
              map.set(valueKey, {
                key: valueKey,
                label: label(value),
                count: (current?.count ?? 0) + 1,
              })
              return map
            }, new Map<string, { key: string; label: string; count: number }>())
            .values(),
        ].sort((left, right) => left.label.localeCompare(right.label, 'uk-UA'))
      const statusLabels: Readonly<Record<JobApplicationStatus, string>> = {
        new: 'Нові',
        'in-work': 'У роботі',
        rejected: 'Відхилені',
        participation: 'Допущені до участі',
        winner: 'Переможці',
      }
      return {
        vacancies: vacancies.length,
        publishedVacancies: vacancies.filter(
          ({ state }) => state === 'published',
        ).length,
        acceptingApplications: vacancies.filter((vacancy) =>
          acceptsApplications(vacancy, now),
        ).length,
        applications: applications.length,
        byCategory: counts(
          cards,
          ({ category }) => category.id,
          ({ category }) => category.name,
        ),
        byLocality: counts(
          cards.filter(({ territorialUnit }) => territorialUnit !== null),
          ({ territorialUnit }) => territorialUnit?.id ?? 'none',
          ({ territorialUnit }) => territorialUnit?.label ?? 'Без території',
        ),
        byOwner: counts(
          cards,
          ({ owner }) =>
            owner.kind === 'community-structure-unit'
              ? owner.unit.id
              : owner.enterprise.id,
          ({ owner }) => ownerLabel(owner),
        ),
        byApplicationStatus: counts(
          applications,
          ({ status }) => status,
          ({ status }) => statusLabels[status],
        ),
      }
    },

    async scheduleDueReminders(now) {
      let scheduled = 0
      for (const vacancy of vacancies) {
        const dueAt = staleVacancyReminderDueAt(vacancy)
        if (
          !dueAt ||
          !vacancy.competitionAt ||
          dueAt.getTime() > now.getTime()
        ) {
          continue
        }
        const key = jobsReminderIdempotencyKey({
          municipalityId,
          vacancyId: vacancy.id,
          competitionAt: vacancy.competitionAt,
        })
        if (reminders.some(({ idempotencyKey }) => idempotencyKey === key)) {
          continue
        }
        const timestamp = now.toISOString()
        reminders.push({
          id: generateId(),
          vacancyId: vacancy.id,
          policyVersion: JOBS_REMINDER_POLICY_VERSION,
          idempotencyKey: key,
          state: 'pending',
          dueAt: dueAt.toISOString(),
          deliveredAt: null,
        })
        outboxIntents.push({
          id: generateId(),
          kind: 'stale-vacancy-reminder',
          aggregateId: vacancy.id,
          idempotencyKey: key,
          templateKey: 'jobs-stale-vacancy-reminder',
          availableAt: timestamp,
          createdAt: timestamp,
        })
        scheduled += 1
      }
      return scheduled
    },

    listRetainedVacancies: () => structuredClone(vacancies),
    listRetainedApplications: () => structuredClone(applications),
    listAuditEvents: () => structuredClone(auditEvents),
    listOutboxIntents: () => structuredClone(outboxIntents),
    listReminders: () => structuredClone(reminders),
    snapshot: () => ({
      municipalityId,
      settings: structuredClone(settings),
      categories: structuredClone(categories),
      vacancies: structuredClone(vacancies),
      applications: structuredClone(applications),
      members: structuredClone(members),
      storedObjects: structuredClone(storedObjects),
      communityStructureUnits: structuredClone(communityStructureUnits),
      enterprises: structuredClone(enterprises),
      territorialUnits: structuredClone(territorialUnits),
      auditEvents: structuredClone(auditEvents),
      outboxIntents: structuredClone(outboxIntents),
      reminders: structuredClone(reminders),
    }),
  }
}
