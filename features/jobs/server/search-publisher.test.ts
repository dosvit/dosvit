import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { jobsFeatureDefinition } from '../definition'
import type { JobsSearchPublisher, JobsServerContext } from './context'
import { createInMemoryJobsRepository } from './in-memory-repository'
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

const createProjectionPublisherMock = () =>
  vi.fn<JobsSearchPublisher['requestVacancyProjection']>(async () => undefined)
const createRebuildPublisherMock = () =>
  vi.fn<JobsSearchPublisher['requestJobsRebuild']>(async () => undefined)

let context: JobsServerContext
let requestVacancyProjection: ReturnType<typeof createProjectionPublisherMock>
let requestJobsRebuild: ReturnType<typeof createRebuildPublisherMock>

beforeEach(() => {
  requestVacancyProjection = createProjectionPublisherMock()
  requestJobsRebuild = createRebuildPublisherMock()
  context = {
    actor: {
      actorId: fixture.ids.staff,
      displayName: 'Вигадана адміністраторка Jobs',
      subject: 'subject_jobs_staff',
      organizationId,
      scopes: [
        jobsFeatureDefinition.permissions.publish,
        jobsFeatureDefinition.permissions.dictionaries,
      ],
    },
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [jobsFeatureDefinition.key],
    },
    requestId: 'request_jobs_search_test',
    now,
    jobsRepository: createInMemoryJobsRepository(fixture, {
      generateId: (() => {
        let sequence = 1
        return () =>
          `97000000-0000-4000-8000-${String(sequence++).padStart(12, '0')}`
      })(),
    }),
    jobsSearchPublisher: {
      requestVacancyProjection,
      requestJobsRebuild,
    },
  }
})

describe('Jobs search mutation signaling', () => {
  it('requests vacancy sync only after a successful lifecycle change', async () => {
    await call(
      jobsRouter.admin.vacancies.publish,
      {
        id: fixture.ids.draftVacancy,
        expectedRevision: 0,
      },
      { context },
    )

    expect(requestVacancyProjection).toHaveBeenCalledOnce()
    expect(requestVacancyProjection).toHaveBeenCalledWith({
      municipalityId,
      requestId: 'request_jobs_search_test',
      action: 'transition-vacancy',
      targetId: fixture.ids.draftVacancy,
    })

    await expect(
      call(
        jobsRouter.admin.vacancies.archive,
        {
          id: fixture.ids.draftVacancy,
          expectedRevision: 0,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(requestVacancyProjection).toHaveBeenCalledOnce()
  })

  it('requests a full rebuild for category label changes only after success', async () => {
    const saved = await call(
      jobsRouter.admin.categories.update,
      {
        id: fixture.ids.activeCategory,
        expectedRevision: 0,
        name: 'Оновлена вигадана категорія вакансій',
        color: '#2468a2',
      },
      { context },
    )

    expect(requestJobsRebuild).toHaveBeenCalledOnce()
    expect(requestJobsRebuild).toHaveBeenCalledWith({
      municipalityId,
      requestId: 'request_jobs_search_test',
      action: 'update-category',
      targetId: saved.id,
    })

    await expect(
      call(
        jobsRouter.admin.categories.update,
        {
          id: fixture.ids.activeCategory,
          expectedRevision: 0,
          name: 'Застаріла вигадана категорія',
          color: '#2468a2',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(requestJobsRebuild).toHaveBeenCalledOnce()
  })
})
