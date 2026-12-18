import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { describe, expect, it } from 'vitest'

import { createDrizzleJobsRepository } from './drizzle-repository'
import type {
  JobsTestFixture,
  JobVacancyRecord,
  PreparedJobApplication,
} from './model'
import type { JobsMutation } from './repository'
import {
  jobApplicationResumeFiles,
  jobApplications,
  jobCategories,
  jobOutboxIntents,
  jobReminders,
  jobSettings,
  jobVacancies,
  jobVacancyCompetitionResults,
  jobVacancyRequirements,
} from './schema'
import { createJobsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const occurredAt = new Date('2027-03-01T12:00:00.000Z')
const applicationAt = new Date('2026-08-01T12:00:00.000Z')
const fixture = createJobsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  {
    id: '00000000-0000-4000-8000-000000009001',
    label: 'Неіснуючий тестовий округ',
  },
  new Date('2026-01-01T00:00:00.000Z'),
)

const required = <Value>(value: Value | undefined, label: string): Value => {
  if (value === undefined) throw new Error(`Missing test ${label}.`)
  return value
}

const organizationColumns = (
  organization: JobVacancyRecord['contact'],
  prefix: 'owner' | 'contact',
): Record<string, string | null> => ({
  [`${prefix}Kind`]: organization?.kind ?? null,
  [`${prefix}CommunityUnitId`]:
    organization?.kind === 'community-structure-unit' ? organization.id : null,
  [`${prefix}EnterpriseId`]:
    organization?.kind === 'enterprise' ? organization.id : null,
})

const rowsFromFixture = (
  source: JobsTestFixture,
): Map<unknown, readonly unknown[]> =>
  new Map<unknown, readonly unknown[]>([
    [
      jobSettings,
      [
        {
          singleton: true,
          addressMode: source.settings.addressMode,
          addressFields: structuredClone(source.settings.addressFields),
          requireBirthDate: source.settings.requireBirthDate,
          requirePhone: source.settings.requirePhone,
          requireEmail: source.settings.requireEmail,
          revision: source.settings.revision,
          createdAt: new Date(source.settings.createdAt),
          updatedAt: new Date(source.settings.updatedAt),
        },
      ],
    ],
    [
      jobCategories,
      source.categories.map((category) => ({
        ...category,
        createdAt: new Date(category.createdAt),
        updatedAt: new Date(category.updatedAt),
      })),
    ],
    [
      jobVacancies,
      source.vacancies.map((vacancy) => ({
        id: vacancy.id,
        legacyId: vacancy.legacyId,
        title: vacancy.title,
        state: vacancy.state,
        categoryId: vacancy.categoryId,
        ...organizationColumns(vacancy.owner, 'owner'),
        ...organizationColumns(vacancy.contact, 'contact'),
        territorialUnitId: vacancy.territorialUnitId,
        education: vacancy.education,
        experience: structuredClone(vacancy.experience),
        experienceHtml: vacancy.experienceHtml,
        experienceText: vacancy.experienceText,
        languageProficiency: vacancy.languageProficiency,
        appointmentType: vacancy.appointmentType,
        appointmentNote: vacancy.appointmentNote,
        legislationKnowledge: structuredClone(vacancy.legislationKnowledge),
        legislationKnowledgeHtml: vacancy.legislationKnowledgeHtml,
        legislationKnowledgeText: vacancy.legislationKnowledgeText,
        employmentType: vacancy.employmentType,
        civilServiceCategory: vacancy.civilServiceCategory,
        salaryAmount: BigInt(vacancy.salaryAmount),
        salaryNote: vacancy.salaryNote,
        applicationsCloseAt: vacancy.applicationsCloseAt
          ? new Date(vacancy.applicationsCloseAt)
          : null,
        competitionAt: vacancy.competitionAt
          ? new Date(vacancy.competitionAt)
          : null,
        competitionAddress: structuredClone(vacancy.competitionAddress),
        revision: vacancy.revision,
        archivedAt: vacancy.archivedAt ? new Date(vacancy.archivedAt) : null,
        createdAt: new Date(vacancy.createdAt),
        updatedAt: new Date(vacancy.updatedAt),
      })),
    ],
    [
      jobVacancyRequirements,
      source.vacancies.flatMap((vacancy) => [
        ...vacancy.additionalRequirements.map((row) => ({
          ...row,
          vacancyId: vacancy.id,
          kind: 'additional-requirement',
        })),
        ...vacancy.responsibilities.map((row) => ({
          ...row,
          vacancyId: vacancy.id,
          kind: 'responsibility',
        })),
        ...vacancy.requiredDocuments.map((row) => ({
          ...row,
          vacancyId: vacancy.id,
          kind: 'required-document',
        })),
      ]),
    ],
    [
      jobVacancyCompetitionResults,
      source.vacancies.flatMap((vacancy) =>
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
    ],
    [
      jobApplications,
      source.applications.map((application) => ({
        id: application.id,
        legacyId: application.legacyId,
        vacancyId: application.vacancyId,
        applicantActorId: application.applicant.actorId,
        applicantSnapshot: structuredClone(application.applicant),
        submittedByActorId: application.submittedByActorId,
        source: application.source,
        status: application.status,
        resumeKind: application.resume.kind,
        resumeDocument:
          application.resume.kind === 'text'
            ? structuredClone(application.resume.document)
            : null,
        resumeHtml:
          application.resume.kind === 'text' ? application.resume.html : null,
        resumeText:
          application.resume.kind === 'text' ? application.resume.text : null,
        accompanyingText: application.accompanyingText,
        internalNotes: structuredClone(application.internalNotes),
        internalNotesHtml: application.internalNotesHtml,
        anonymizedAt: application.anonymizedAt
          ? new Date(application.anonymizedAt)
          : null,
        revision: application.revision,
        submittedAt: new Date(application.submittedAt),
        updatedAt: new Date(application.updatedAt),
      })),
    ],
    [
      jobApplicationResumeFiles,
      source.applications.flatMap((application) =>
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
    ],
    [
      jobOutboxIntents,
      (source.outboxIntents ?? []).map((intent) => ({
        ...intent,
        availableAt: new Date(intent.availableAt),
        createdAt: new Date(intent.createdAt),
      })),
    ],
    [
      jobReminders,
      (source.reminders ?? []).map((reminder) => ({
        ...reminder,
        dueAt: new Date(reminder.dueAt),
        deliveredAt: reminder.deliveredAt
          ? new Date(reminder.deliveredAt)
          : null,
      })),
    ],
    [
      storedObjects,
      source.storedObjects
        .filter(
          (object) =>
            object.municipalityId === source.municipalityId &&
            object.ownerFeature === 'jobs',
        )
        .map((object) => ({
          id: object.id,
          municipalityId: object.municipalityId,
          ownerFeature: object.ownerFeature,
          objectKey: object.objectKey,
          originalName: object.originalName,
          mediaType: object.mediaType,
          sizeBytes: object.byteSize,
          sha256: object.sha256,
          state: object.state,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          readyAt: new Date('2026-01-01T00:00:00.000Z'),
          retiredAt: null,
          deletedAt: null,
        })),
    ],
    [
      communityStructureUnits,
      source.communityStructureUnits.map((unit) => ({
        id: unit.id,
        slug: unit.slug,
        kind: unit.kind,
        title: unit.kind === 'department' ? unit.label : null,
        familyName: unit.kind === 'person' ? unit.label : null,
        givenName: null,
        patronymic: null,
        position: unit.position,
      })),
    ],
    [
      enterprises,
      source.enterprises.map((enterprise) => ({
        id: enterprise.id,
        slug: enterprise.slug,
        title: enterprise.title,
        status: enterprise.status,
      })),
    ],
  ])

type WriteRecord = {
  readonly table: unknown
  readonly values: unknown
}

const createDatabaseDouble = (
  rows: ReadonlyMap<unknown, readonly unknown[]>,
  retryCodes: readonly string[] = [],
) => {
  const transactionOptions: unknown[] = []
  const selectedTables: unknown[] = []
  const inserts: WriteRecord[] = []
  const updates: WriteRecord[] = []
  const deletes: unknown[] = []
  const sequence: string[] = []
  let serializableAttempt = 0

  const executor = {
    select() {
      let table: unknown
      const resolve = () => Promise.resolve(rows.get(table) ?? [])
      const builder = {
        from(nextTable: unknown) {
          table = nextTable
          selectedTables.push(nextTable)
          return builder
        },
        where() {
          return builder
        },
        orderBy() {
          return resolve()
        },
      }
      return builder
    },
    execute() {
      sequence.push('lock')
      return Promise.resolve({ rows: [] })
    },
    insert(table: unknown) {
      return {
        values(values: unknown) {
          sequence.push('insert')
          inserts.push({ table, values })
          return Promise.resolve()
        },
      }
    },
    update(table: unknown) {
      return {
        set(values: unknown) {
          sequence.push('update')
          updates.push({ table, values })
          return {
            where() {
              return Promise.resolve()
            },
          }
        },
      }
    },
    delete(table: unknown) {
      sequence.push('delete')
      deletes.push(table)
      return {
        where() {
          return Promise.resolve()
        },
      }
    },
  }

  const database = {
    transaction(
      operation: (transaction: typeof executor) => Promise<unknown>,
      options: { readonly isolationLevel?: string },
    ) {
      transactionOptions.push(options)
      if (options.isolationLevel === 'serializable') {
        const code = retryCodes[serializableAttempt]
        serializableAttempt += 1
        if (code) {
          return Promise.reject(Object.assign(new Error(code), { code }))
        }
      }
      return operation(executor)
    },
  } as unknown as NodePgDatabase<Record<string, never>>

  return {
    database,
    transactionOptions,
    selectedTables,
    inserts,
    updates,
    deletes,
    sequence,
  }
}

const mutationFor = (
  actorId: string,
  actorMunicipalityId = municipalityId,
  at = occurredAt,
): JobsMutation => ({
  actor: {
    actorId,
    municipalityId: actorMunicipalityId,
    subject: `subject_${actorId}`,
    organizationId: 'org_test_hromada',
    displayName: `Вигаданий актор ${actorId.slice(-3)}`,
  },
  requestId: 'request_jobs_drizzle_test',
  occurredAt: at,
})

const textApplication = (source: JobsTestFixture): PreparedJobApplication => {
  const application = source.applications.find(
    ({ resume }) => resume.kind === 'text',
  )
  if (application?.resume.kind !== 'text') {
    throw new Error('Text resume fixture is missing.')
  }
  return {
    vacancyId: source.ids.openVacancy,
    resume: {
      kind: 'text',
      document: structuredClone(application.resume.document),
      html: application.resume.html,
      text: application.resume.text,
    },
    accompanyingText: 'Нова повністю вигадана заява.',
  }
}

const createRepository = (
  double: ReturnType<typeof createDatabaseDouble>,
  source = fixture,
  input: {
    readonly auditEvents?: unknown[]
    readonly generateId?: () => string
  } = {},
) =>
  createDrizzleJobsRepository(double.database, {
    municipalityId: source.municipalityId,
    memberProfiles: source.members,
    territorialUnits: source.territorialUnits,
    isPdfSignatureVerified: (objectId) =>
      source.storedObjects.some(
        (object) => object.id === objectId && object.hasPdfSignature,
      ),
    createAuditWriter: () => ({
      append: async (event) => {
        double.sequence.push('audit')
        input.auditEvents?.push(event)
      },
    }),
    objectDownloadUrl: (objectId) => `https://signed.example.test/${objectId}`,
    ...(input.generateId ? { generateId: input.generateId } : {}),
  })

describe('Jobs Drizzle repository', () => {
  it('hydrates references, signed PDFs, and lossless salaries in repeatable reads', async () => {
    const double = createDatabaseDouble(rowsFromFixture(fixture))
    const repository = createRepository(double)
    const fileApplication = required(
      fixture.applications.find(({ id }) => id === fixture.ids.fileApplication),
      'file application',
    )
    if (fileApplication.resume.kind !== 'file') {
      throw new Error('File application fixture is not file-backed.')
    }

    const vacancy = await repository.findAdminVacancy(
      fixture.ids.openVacancy,
      occurredAt,
    )
    const download = await repository.downloadApplicationResume(
      fileApplication.resume.file.relationId,
      occurredAt,
    )

    expect(vacancy).toMatchObject({
      salaryAmount: '3000000000',
      owner: {
        kind: 'community-structure-unit',
        unit: { id: fixture.communityStructureUnits[0]?.id },
      },
      territorialUnit: { id: fixture.territorialUnits[0]?.id },
    })
    expect(download?.url).toBe(
      `https://signed.example.test/${fixture.ids.resumeObject}`,
    )
    expect(double.transactionOptions).toEqual([
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    ])
    expect(double.selectedTables).toEqual(
      expect.arrayContaining([
        jobSettings,
        jobVacancies,
        jobApplications,
        jobOutboxIntents,
        jobReminders,
        storedObjects,
        communityStructureUnits,
        enterprises,
      ]),
    )
  })

  it('serializes, audits, and atomically persists an application and outbox intent', async () => {
    const double = createDatabaseDouble(rowsFromFixture(fixture))
    const auditEvents: unknown[] = []
    let generated = 900
    const repository = createRepository(double, fixture, {
      auditEvents,
      generateId: () =>
        `99000000-0000-4000-8000-${String(generated++).padStart(12, '0')}`,
    })

    const result = await repository.createMine(
      textApplication(fixture),
      mutationFor(fixture.ids.staff, municipalityId, applicationAt),
    )

    expect(result).toMatchObject({
      kind: 'ok',
      value: {
        status: 'new',
        resumeKind: 'text',
      },
    })
    expect(auditEvents).toEqual([
      expect.objectContaining({ action: 'jobs.application.created' }),
    ])
    expect(double.transactionOptions).toEqual([
      { isolationLevel: 'serializable' },
    ])
    expect(double.inserts.map(({ table }) => table)).toEqual(
      expect.arrayContaining([jobApplications, jobOutboxIntents]),
    )
    expect(double.sequence.indexOf('audit')).toBeLessThan(
      double.sequence.indexOf('insert'),
    )
  })

  it('persists background reminders with their outbox intent and no audit', async () => {
    const double = createDatabaseDouble(rowsFromFixture(fixture))
    const auditEvents: unknown[] = []
    let generated = 950
    const repository = createRepository(double, fixture, {
      auditEvents,
      generateId: () =>
        `99000000-0000-4000-8000-${String(generated++).padStart(12, '0')}`,
    })

    await expect(repository.scheduleDueReminders(occurredAt)).resolves.toBe(1)

    expect(auditEvents).toHaveLength(0)
    expect(double.inserts.map(({ table }) => table)).toEqual([
      jobReminders,
      jobOutboxIntents,
    ])
    expect(double.transactionOptions).toEqual([
      { isolationLevel: 'serializable' },
    ])
  })

  it('returns domain failures without audit or durable feature writes', async () => {
    const double = createDatabaseDouble(rowsFromFixture(fixture))
    const auditEvents: unknown[] = []
    const repository = createRepository(double, fixture, { auditEvents })

    const result = await repository.createMine(
      textApplication(fixture),
      mutationFor(fixture.ids.staff, '00000000-0000-4000-8000-000000000999'),
    )

    expect(result).toEqual({ kind: 'forbidden' })
    expect(auditEvents).toHaveLength(0)
    expect(double.inserts).toHaveLength(0)
    expect(double.deletes).toHaveLength(0)
  })

  it('retries retryable PostgreSQL conflicts and bounds attempts at three', async () => {
    const retrying = createDatabaseDouble(rowsFromFixture(fixture), ['40001'])
    const repository = createRepository(retrying)

    await expect(
      repository.updateApplicationStatus(
        fixture.ids.textApplication,
        0,
        'in-work',
        mutationFor(fixture.ids.staff),
      ),
    ).resolves.toMatchObject({ kind: 'ok', value: { status: 'in-work' } })
    expect(retrying.transactionOptions).toHaveLength(2)
    expect(retrying.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: jobApplications,
          values: expect.objectContaining({ status: 'in-work', revision: 1 }),
        }),
      ]),
    )

    const exhausted = createDatabaseDouble(rowsFromFixture(fixture), [
      '40001',
      '40P01',
      '23505',
    ])
    await expect(
      createRepository(exhausted).updateApplicationStatus(
        fixture.ids.textApplication,
        0,
        'in-work',
        mutationFor(fixture.ids.staff),
      ),
    ).rejects.toMatchObject({ code: '23505' })
    expect(exhausted.transactionOptions).toHaveLength(3)
  })
})
