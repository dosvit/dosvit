import {
  jobEventNames,
  jobsSearchProjectionRequestedDataSchema,
  jobsSearchRebuildRequestedDataSchema,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  createInngestJobsSearchPublisher,
  type JobsSearchEventSender,
  type JobsSearchPublishFailureLog,
} from './jobs-search-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const vacancyId = '97000000-0000-4000-8000-000000000101'

describe('Jobs Inngest publisher', () => {
  it('sends stable tenant-scoped content-free projection and rebuild requests', async () => {
    const events: Parameters<JobsSearchEventSender>[0][] = []
    const publisher = createInngestJobsSearchPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-jobs-publish',
      action: 'transition-vacancy',
      targetId: vacancyId,
    } as const

    await publisher.requestVacancyProjection(mutation)
    await publisher.requestVacancyProjection(mutation)
    await publisher.requestVacancyProjection({
      ...mutation,
      municipalityId: secondMunicipalityId,
    })
    await publisher.requestJobsRebuild({
      ...mutation,
      action: 'update-category',
    })

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.jobsSearchProjectionRequested,
      data: {
        municipalityId,
        recordId: vacancyId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      jobsSearchProjectionRequestedDataSchema.parse(events[0]?.data),
    ).toEqual(events[0]?.data)
    expect(events[2]?.id).not.toBe(events[0]?.id)
    expect(events[3]).toMatchObject({
      name: jobEventNames.jobsSearchRebuildRequested,
      data: {
        municipalityId,
        generation: expect.stringMatching(/^mutation_[0-9a-f]{16}$/u),
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(jobsSearchRebuildRequestedDataSchema.parse(events[3]?.data)).toEqual(
      events[3]?.data,
    )
  })

  it('absorbs transport failure without logging vacancy or applicant content', async () => {
    const logs: JobsSearchPublishFailureLog[] = []
    const send = vi.fn(async () => {
      throw new Error('secret-provider-token')
    })
    const publisher = createInngestJobsSearchPublisher(send, (entry) =>
      logs.push(entry),
    )

    await expect(
      publisher.requestVacancyProjection({
        municipalityId,
        requestId: `request-${'x'.repeat(200)}`,
        action: 'update-vacancy',
        targetId: vacancyId,
      }),
    ).resolves.toBeUndefined()

    expect(logs).toEqual([
      {
        event: 'jobs.search-publish.failed',
        operation: 'vacancy-projection',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'update-vacancy',
        targetId: vacancyId,
      },
    ])
    expect(JSON.stringify(logs)).not.toContain('secret-provider-token')
  })
})
