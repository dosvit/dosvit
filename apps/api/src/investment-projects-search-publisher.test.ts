import {
  investmentProjectsSearchProjectionRequestedDataSchema,
  investmentProjectsSearchRebuildRequestedDataSchema,
  jobEventNames,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  createInngestInvestmentProjectsSearchPublisher,
  type InvestmentProjectsSearchEventSender,
  type InvestmentProjectsSearchPublishFailureLog,
} from './investment-projects-search-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const projectId = '81000000-0000-4000-8000-000000000011'

describe('Investment Projects Inngest publisher', () => {
  it('sends stable tenant-scoped content-free projection and rebuild requests', async () => {
    const events: Parameters<InvestmentProjectsSearchEventSender>[0][] = []
    const publisher = createInngestInvestmentProjectsSearchPublisher(
      async (event) => {
        events.push(event)
      },
    )
    const mutation = {
      municipalityId,
      requestId: 'request-invest-projects-publish',
      action: 'transition-project',
      targetId: projectId,
    } as const

    await publisher.requestProjectProjection(mutation)
    await publisher.requestProjectProjection(mutation)
    await publisher.requestProjectProjection({
      ...mutation,
      municipalityId: secondMunicipalityId,
    })
    await publisher.requestInvestmentProjectsRebuild({
      ...mutation,
      action: 'update-category',
    })

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.investmentProjectsSearchProjectionRequested,
      data: {
        municipalityId,
        recordId: projectId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      investmentProjectsSearchProjectionRequestedDataSchema.parse(
        events[0]?.data,
      ),
    ).toEqual(events[0]?.data)
    expect(events[2]?.id).not.toBe(events[0]?.id)
    expect(events[3]).toMatchObject({
      name: jobEventNames.investmentProjectsSearchRebuildRequested,
      data: {
        municipalityId,
        generation: expect.stringMatching(/^mutation_[0-9a-f]{16}$/u),
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      investmentProjectsSearchRebuildRequestedDataSchema.parse(events[3]?.data),
    ).toEqual(events[3]?.data)
  })

  it('absorbs transport failure without logging project or object content', async () => {
    const logs: InvestmentProjectsSearchPublishFailureLog[] = []
    const send = vi.fn(async () => {
      throw new Error('secret-provider-token')
    })
    const publisher = createInngestInvestmentProjectsSearchPublisher(
      send,
      (entry) => logs.push(entry),
    )

    await expect(
      publisher.requestProjectProjection({
        municipalityId,
        requestId: `request-${'x'.repeat(200)}`,
        action: 'update-project',
        targetId: projectId,
      }),
    ).resolves.toBeUndefined()

    expect(logs).toEqual([
      {
        event: 'invest-projects.search-publish.failed',
        operation: 'project-projection',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'update-project',
        targetId: projectId,
      },
    ])
    expect(JSON.stringify(logs)).not.toContain('secret-provider-token')
  })
})
