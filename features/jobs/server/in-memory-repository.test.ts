import {
  jobApplicationAdminListInputSchema,
  jobApplicationMineListInputSchema,
  jobVacancyAdminListInputSchema,
  jobVacancyPublicListInputSchema,
} from '@dosvit/contracts/jobs'
import { beforeEach, describe, expect, it } from 'vitest'

import { createInMemoryJobsRepository } from './in-memory-repository'
import type {
  JobApplicationRecord,
  JobsTestFixture,
  JobVacancyRecord,
  PreparedJobApplication,
  PreparedJobVacancy,
} from './model'
import type { InMemoryJobsRepository, JobsMutation } from './repository'
import { createJobsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const now = new Date('2026-08-01T12:00:00.000Z')
const fixture = createJobsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  {
    id: '00000000-0000-4000-8000-000000009001',
    label: 'Неіснуючий тестовий округ',
  },
  new Date('2026-01-01T00:00:00.000Z'),
)

let idSequence = 1
let repository: InMemoryJobsRepository

const mutationFor = (actorId: string, occurredAt = now): JobsMutation => ({
  actor: {
    actorId,
    municipalityId,
    subject: `subject_${actorId}`,
    organizationId: 'org_test_hromada',
    displayName: `Поточний актор ${actorId.slice(-3)}`,
  },
  requestId: `request_jobs_${idSequence}`,
  occurredAt,
})

const preparedVacancy = (record: JobVacancyRecord): PreparedJobVacancy => ({
  title: record.title,
  categoryId: record.categoryId,
  owner: structuredClone(record.owner),
  contact: structuredClone(record.contact),
  territorialUnitId: record.territorialUnitId,
  education: record.education,
  experience: structuredClone(record.experience),
  experienceHtml: record.experienceHtml,
  experienceText: record.experienceText,
  languageProficiency: record.languageProficiency,
  appointmentType: record.appointmentType,
  appointmentNote: record.appointmentNote,
  legislationKnowledge: structuredClone(record.legislationKnowledge),
  legislationKnowledgeHtml: record.legislationKnowledgeHtml,
  legislationKnowledgeText: record.legislationKnowledgeText,
  additionalRequirements: record.additionalRequirements.map((item) => ({
    ...item,
  })),
  responsibilities: record.responsibilities.map((item) => ({ ...item })),
  employmentType: record.employmentType,
  civilServiceCategory: record.civilServiceCategory,
  salaryAmount: record.salaryAmount,
  salaryNote: record.salaryNote,
  requiredDocuments: record.requiredDocuments.map((item) => ({ ...item })),
  applicationsCloseAt: record.applicationsCloseAt,
  competitionAt: record.competitionAt,
  competitionAddress: structuredClone(record.competitionAddress),
  competitionResultObjectId: record.competitionResult?.objectId ?? null,
})

const textApplication = (): PreparedJobApplication => {
  const application = fixture.applications.find(
    ({ resume }) => resume.kind === 'text',
  )
  if (application?.resume.kind !== 'text') {
    throw new Error('Text resume fixture is missing.')
  }
  return {
    vacancyId: fixture.ids.openVacancy,
    resume: {
      kind: 'text',
      document: structuredClone(application.resume.document),
      html: application.resume.html,
      text: application.resume.text,
    },
    accompanyingText: 'Новий вигаданий супровідний текст.',
  }
}

beforeEach(() => {
  idSequence = 1
  repository = createInMemoryJobsRepository(fixture, {
    generateId: () =>
      `99000000-0000-4000-8000-${String(idSequence++).padStart(12, '0')}`,
  })
})

describe('in-memory Jobs repository', () => {
  it('keeps drafts private and derives public application state and facets', async () => {
    const list = await repository.listPublicVacancies(
      jobVacancyPublicListInputSchema.parse({}),
      now,
    )
    expect(list.items.map(({ id }) => id)).toEqual(
      expect.arrayContaining([
        fixture.ids.openVacancy,
        fixture.ids.closedVacancy,
        fixture.ids.archivedVacancy,
      ]),
    )
    expect(list.items.map(({ id }) => id)).not.toContain(
      fixture.ids.draftVacancy,
    )
    expect(
      list.items.find(({ id }) => id === fixture.ids.openVacancy),
    ).toMatchObject({ acceptingApplications: true })
    expect(
      list.items.find(({ id }) => id === fixture.ids.closedVacancy),
    ).toMatchObject({ acceptingApplications: false })

    await expect(
      repository.findPublicVacancy(fixture.ids.draftVacancy, null, now),
    ).resolves.toBeNull()
    await expect(repository.publicFacets(now)).resolves.toMatchObject({
      salaryMax: '3000000000',
      states: expect.arrayContaining(['published', 'archived']),
    })
  })

  it('keeps application content owner/staff-only and authorizes files by relation', async () => {
    const fileApplication = fixture.applications.find(
      ({ id }) => id === fixture.ids.fileApplication,
    )
    if (fileApplication?.resume.kind !== 'file') {
      throw new Error('File application fixture is missing.')
    }
    const ownerId = fileApplication.applicant.actorId

    await expect(
      repository.findMine(ownerId, fileApplication.id, now),
    ).resolves.toMatchObject({ kind: 'ok', value: { resumeKind: 'file' } })
    await expect(
      repository.findMine(fixture.ids.owner, fileApplication.id, now),
    ).resolves.toEqual({ kind: 'forbidden' })
    await expect(
      repository.downloadOwnResume(
        ownerId,
        fileApplication.resume.file.relationId,
        now,
      ),
    ).resolves.toMatchObject({
      kind: 'ok',
      value: { filename: 'fictional-resume.pdf' },
    })
    await expect(
      repository.downloadOwnResume(
        fixture.ids.owner,
        fileApplication.resume.file.relationId,
        now,
      ),
    ).resolves.toEqual({ kind: 'forbidden' })

    const archived = fixture.vacancies.find(
      ({ id }) => id === fixture.ids.archivedVacancy,
    )
    if (!archived?.competitionResult) {
      throw new Error('Public competition result is missing.')
    }
    await expect(
      repository.downloadCompetitionResult(
        archived.competitionResult.relationId,
        now,
      ),
    ).resolves.toMatchObject({ filename: 'fictional-competition-result.pdf' })
    await expect(
      repository.downloadCompetitionResult(fixture.ids.resultObject, now),
    ).resolves.toBeNull()
  })

  it('serializes duplicate submissions and writes redacted audit/outbox state', async () => {
    await expect(
      repository.createMine(textApplication(), mutationFor(fixture.ids.owner)),
    ).resolves.toEqual({ kind: 'already-applied' })

    const [first, second] = await Promise.all([
      repository.createMine(textApplication(), mutationFor(fixture.ids.staff)),
      repository.createMine(textApplication(), mutationFor(fixture.ids.staff)),
    ])
    expect([first.kind, second.kind].sort()).toEqual(['already-applied', 'ok'])
    expect(
      repository
        .listRetainedApplications()
        .filter(({ applicant }) => applicant.actorId === fixture.ids.staff),
    ).toHaveLength(1)
    expect(repository.listAuditEvents()).toHaveLength(1)
    expect(repository.listAuditEvents()[0]).not.toHaveProperty('resume')
    expect(repository.listOutboxIntents().at(-1)).toMatchObject({
      kind: 'application-notification',
      templateKey: 'jobs-new-application',
    })
  })

  it('enforces optimistic vacancy and application transitions', async () => {
    const published = await repository.transitionVacancy(
      fixture.ids.draftVacancy,
      0,
      'publish',
      mutationFor(fixture.ids.staff),
    )
    expect(published).toMatchObject({
      kind: 'ok',
      value: { state: 'published', revision: 1 },
    })
    await expect(
      repository.transitionVacancy(
        fixture.ids.draftVacancy,
        0,
        'archive',
        mutationFor(fixture.ids.staff),
      ),
    ).resolves.toEqual({ kind: 'revision-conflict' })

    const fresh = await repository.createMine(
      textApplication(),
      mutationFor(fixture.ids.staff),
    )
    if (fresh.kind !== 'ok') throw new Error('Application creation failed.')
    await expect(
      repository.updateApplicationStatus(
        fresh.value.id,
        0,
        'winner',
        mutationFor(fixture.ids.staff),
      ),
    ).resolves.toEqual({ kind: 'invalid-state' })
    await expect(
      repository.updateApplicationStatus(
        fresh.value.id,
        0,
        'in-work',
        mutationFor(fixture.ids.staff),
      ),
    ).resolves.toMatchObject({
      kind: 'ok',
      value: { status: 'in-work', revision: 1 },
    })
  })

  it('validates references, nested identities, files, and inactive categories', async () => {
    const draft = fixture.vacancies.find(
      ({ id }) => id === fixture.ids.draftVacancy,
    )
    if (!draft) throw new Error('Draft vacancy is missing.')
    const input = preparedVacancy(draft)

    await expect(
      repository.createVacancy(
        {
          ...input,
          owner: {
            kind: 'enterprise',
            id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
          },
        },
        mutationFor(fixture.ids.staff),
      ),
    ).resolves.toEqual({ kind: 'reference-not-found' })
    await expect(
      repository.createVacancy(
        {
          ...input,
          additionalRequirements: input.additionalRequirements.map(
            ({ text, position }) => ({ text, position }),
          ),
          responsibilities: input.responsibilities.map(
            ({ text, position }) => ({ text, position }),
          ),
          requiredDocuments: input.requiredDocuments.map(
            ({ text, position }) => ({ text, position }),
          ),
          competitionResultObjectId: fixture.ids.wrongFeatureObject,
        },
        mutationFor(fixture.ids.staff),
      ),
    ).resolves.toEqual({ kind: 'file-invalid' })

    const activeCategory = fixture.categories.find(
      ({ id }) => id === fixture.ids.activeCategory,
    )
    if (!activeCategory) throw new Error('Active category is missing.')
    await expect(
      repository.setCategoryActive(
        activeCategory.id,
        activeCategory.revision,
        false,
        mutationFor(fixture.ids.staff),
      ),
    ).resolves.toMatchObject({ kind: 'ok', value: { isActive: false } })
    await expect(
      repository.createVacancy(input, mutationFor(fixture.ids.staff)),
    ).resolves.toEqual({ kind: 'inactive-category' })
  })

  it('preserves an existing competition result when an update omits the field', async () => {
    const vacancy = fixture.vacancies.find(
      ({ competitionResult }) => competitionResult !== null,
    )
    if (!vacancy?.competitionResult) {
      throw new Error('Vacancy with a competition result is missing.')
    }
    const { competitionResultObjectId: _preserved, ...input } =
      preparedVacancy(vacancy)

    await expect(
      repository.updateVacancy(
        {
          ...input,
          id: vacancy.id,
          expectedRevision: vacancy.revision,
          title: `${vacancy.title} — уточнено`,
        },
        mutationFor(fixture.ids.staff),
      ),
    ).resolves.toMatchObject({
      kind: 'ok',
      value: {
        competitionResult: {
          relationId: vacancy.competitionResult.relationId,
        },
      },
    })
  })

  it('filters applications, derives statistics, and paginates bounded inputs', async () => {
    const adminList = await repository.listAdminApplications(
      jobApplicationAdminListInputSchema.parse({ statuses: ['winner'] }),
      now,
    )
    expect(adminList).toMatchObject({
      page: 1,
      pageSize: 50,
      total: 1,
      items: [{ status: 'winner' }],
    })
    const mine = await repository.listMine(
      fixture.ids.owner,
      jobApplicationMineListInputSchema.parse({}),
      now,
    )
    expect(mine.total).toBe(1)
    const vacancies = await repository.listAdminVacancies(
      jobVacancyAdminListInputSchema.parse({ acceptingApplications: true }),
      now,
    )
    expect(
      vacancies.items.every(
        ({ acceptingApplications }) => acceptingApplications,
      ),
    ).toBe(true)
    await expect(repository.statistics(now)).resolves.toMatchObject({
      vacancies: 4,
      applications: 5,
      byApplicationStatus: expect.arrayContaining([
        expect.objectContaining({ key: 'winner', count: 1 }),
      ]),
    })
  })

  it('schedules one durable stale-vacancy reminder per policy identity', async () => {
    const seedWithoutReminders: JobsTestFixture = {
      ...fixture,
      reminders: [],
      outboxIntents: [],
    }
    const reminders = createInMemoryJobsRepository(seedWithoutReminders, {
      generateId: () =>
        `98000000-0000-4000-8000-${String(idSequence++).padStart(12, '0')}`,
    })
    await expect(reminders.scheduleDueReminders(now)).resolves.toBe(1)
    await expect(reminders.scheduleDueReminders(now)).resolves.toBe(0)
    expect(reminders.listReminders()).toHaveLength(1)
    expect(reminders.listOutboxIntents()).toHaveLength(1)
    expect(reminders.listOutboxIntents()[0]).toMatchObject({
      kind: 'stale-vacancy-reminder',
      idempotencyKey: expect.stringContaining('stale-competition-v1'),
    })
  })

  it('preserves source rows when snapshots are read and mutated externally', () => {
    const snapshot = repository.snapshot()
    const first = snapshot.applications[0] as JobApplicationRecord | undefined
    expect(first).toBeDefined()
    if (first?.resume.kind === 'text') {
      ;(first.resume.document.content as unknown[]).length = 0
    }
    expect(repository.listRetainedApplications()).toEqual(fixture.applications)
  })
})
