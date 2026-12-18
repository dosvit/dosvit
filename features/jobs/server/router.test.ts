import type { JobApplicationCreate } from '@dosvit/contracts/jobs'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { jobsFeatureDefinition } from '../definition'
import type { JobsServerContext } from './context'
import { createInMemoryJobsRepository } from './in-memory-repository'
import type { InMemoryJobsRepository } from './repository'
import { jobsRouter } from './router'
import { createJobsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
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

const actorWith = (
  actorId: string,
  scopes: readonly string[],
  actorOrganizationId = organizationId,
) => ({
  actorId,
  displayName: `Поточний актор ${actorId.slice(-3)}`,
  subject: `subject_${actorId}`,
  organizationId: actorOrganizationId,
  scopes,
})

const application = (text: string): JobApplicationCreate => ({
  vacancyId: fixture.ids.openVacancy,
  resume: {
    kind: 'text',
    document: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text }],
        },
      ],
    },
  },
  accompanyingText: 'Повністю вигаданий супровідний текст.',
})

let idSequence = 1
let repository: InMemoryJobsRepository
let context: JobsServerContext

beforeEach(() => {
  idSequence = 1
  repository = createInMemoryJobsRepository(fixture, {
    generateId: () =>
      `97000000-0000-4000-8000-${String(idSequence++).padStart(12, '0')}`,
  })
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [jobsFeatureDefinition.key],
    },
    requestId: 'request_jobs_router_test',
    now,
    jobsRepository: repository,
  }
})

describe('Jobs schema-first router', () => {
  it('enforces authentication, municipality membership, and narrow admin scopes', async () => {
    await expect(
      call(jobsRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(
      call(jobsRouter.applications.mine, {}, { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [], 'org_other_municipality'),
    }
    await expect(
      call(jobsRouter.applications.mine, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      call(jobsRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = { ...context, actor: actorWith(fixture.ids.staff, []) }
    await expect(
      call(jobsRouter.applications.mine, {}, { context }),
    ).resolves.toMatchObject({ total: 0 })
    await expect(
      call(jobsRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        jobsFeatureDefinition.permissions.read,
      ]),
    }
    await expect(
      call(jobsRouter.admin.references, {}, { context }),
    ).resolves.toMatchObject({ categories: expect.any(Array) })
    await expect(
      call(
        jobsRouter.admin.statistics,
        {},
        {
          context,
        },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('fails closed when disabled while retaining municipality rows', async () => {
    const disabled = createJobsTestFixture(
      '00000000-0000-4000-8000-000000000201',
      'Вигадана громада Обрій',
      {
        id: '00000000-0000-4000-8000-000000009201',
        label: 'Неіснуючий округ Обрію',
      },
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const disabledRepository = createInMemoryJobsRepository(disabled)
    const disabledContext: JobsServerContext = {
      ...context,
      actor: actorWith(disabled.ids.staff, [
        jobsFeatureDefinition.permissions.read,
      ]),
      municipality: {
        id: disabled.municipalityId,
        organizationId,
        enabledFeatureKeys: [],
      },
      jobsRepository: disabledRepository,
    }

    await expect(
      call(jobsRouter.vacancies.list, {}, { context: disabledContext }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(jobsRouter.applications.mine, {}, { context: disabledContext }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(jobsRouter.admin.vacancies.list, {}, { context: disabledContext }),
    ).rejects.toMatchObject({ code: 'FEATURE_DISABLED' })
    expect(disabledRepository.listRetainedVacancies()).toHaveLength(2)
    expect(disabledRepository.listRetainedApplications()).toHaveLength(1)
  })

  it('exposes only public vacancy projections and derives hasApplied for members', async () => {
    const list = await call(jobsRouter.vacancies.list, {}, { context })
    expect(list.items.map(({ id }) => id)).not.toContain(
      fixture.ids.draftVacancy,
    )
    await expect(
      call(
        jobsRouter.vacancies.get,
        { id: fixture.ids.draftVacancy },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, []),
    }
    const detail = await call(
      jobsRouter.vacancies.get,
      { id: fixture.ids.openVacancy },
      { context },
    )
    expect(detail).toMatchObject({
      id: fixture.ids.openVacancy,
      hasApplied: true,
      acceptingApplications: true,
    })
    expect(detail).not.toHaveProperty('applicationCount')

    const openVacancy = fixture.vacancies.find(
      ({ id }) => id === fixture.ids.openVacancy,
    )
    if (!openVacancy?.legacyId) {
      throw new Error('Jobs fixture legacy vacancy alias is missing.')
    }
    await expect(
      call(jobsRouter.vacancies.get, { id: openVacancy.legacyId }, { context }),
    ).resolves.toMatchObject({ id: fixture.ids.openVacancy })
  })

  it('derives citizen identity/state, sanitizes content, and rejects duplicates', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, []),
    }
    const created = await call(
      jobsRouter.applications.create,
      application('<script>alert(1)</script> Вигадане резюме.'),
      { context },
    )
    expect(created).toMatchObject({
      source: 'citizen',
      status: 'new',
      resumeKind: 'text',
    })
    expect(created).not.toHaveProperty('applicant')
    expect(created.resumeHtml).toContain('&lt;script&gt;')
    expect(created.resumeHtml).not.toContain('<script>')
    const retained = repository
      .listRetainedApplications()
      .find(({ id }) => id === created.id)
    expect(retained).toMatchObject({
      applicant: { actorId: fixture.ids.staff },
      submittedByActorId: fixture.ids.staff,
      source: 'citizen',
      status: 'new',
    })

    await expect(
      call(jobsRouter.applications.create, application('Ще одне резюме.'), {
        context,
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('keeps represented-member creation and workflow access behind the application scope', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, [
        jobsFeatureDefinition.permissions.applications,
      ]),
    }
    const created = await call(
      jobsRouter.admin.applications.create,
      {
        ...application('Вигадане резюме, подане адміністратором.'),
        memberProfileId: fixture.ids.staffProfile,
        initialStatus: 'new',
      },
      { context },
    )
    expect(created).toMatchObject({
      source: 'admin',
      status: 'new',
      applicant: { actorId: fixture.ids.staff },
    })
    expect(repository.listAuditEvents().at(-1)).toMatchObject({
      details: { representedActorId: fixture.ids.staff },
    })

    const updated = await call(
      jobsRouter.admin.applications.updateStatus,
      { id: created.id, expectedRevision: 0, status: 'in-work' },
      { context },
    )
    expect(updated).toMatchObject({ status: 'in-work', revision: 1 })
    await expect(
      call(
        jobsRouter.admin.applications.updateStatus,
        { id: created.id, expectedRevision: 1, status: 'winner' },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })
})
