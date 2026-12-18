import {
  appealsSearchProjectionRequestedDataSchema,
  appealsSearchRebuildRequestedDataSchema,
  jobEventNames,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  type AppealsSearchEventSender,
  type AppealsSearchPublishFailureLog,
  createInngestAppealsSearchPublisher,
} from './appeals-search-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const appealId = '91000000-0000-4000-8000-000000000501'

describe('Appeals Inngest publisher', () => {
  it('sends stable tenant-scoped content-free projection and rebuild requests', async () => {
    const events: Parameters<AppealsSearchEventSender>[0][] = []
    const publisher = createInngestAppealsSearchPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-appeals-transition',
      action: 'transition',
      targetId: appealId,
    } as const

    await publisher.requestAppealProjection(mutation)
    await publisher.requestAppealProjection(mutation)
    await publisher.requestAppealProjection({
      ...mutation,
      municipalityId: secondMunicipalityId,
    })
    await publisher.requestAppealsRebuild({
      ...mutation,
      action: 'update-status',
    })

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.appealsSearchProjectionRequested,
      data: {
        municipalityId,
        recordId: appealId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      appealsSearchProjectionRequestedDataSchema.parse(events[0]?.data),
    ).toEqual(events[0]?.data)
    expect(events[2]?.id).not.toBe(events[0]?.id)
    expect(events[3]).toMatchObject({
      name: jobEventNames.appealsSearchRebuildRequested,
      data: {
        municipalityId,
        generation: expect.stringMatching(/^mutation_[0-9a-f]{16}$/u),
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      appealsSearchRebuildRequestedDataSchema.parse(events[3]?.data),
    ).toEqual(events[3]?.data)
  })

  it('absorbs transport failure without logging appeal content or member data', async () => {
    const logs: AppealsSearchPublishFailureLog[] = []
    const send = vi.fn(async () => {
      throw new Error('secret-provider-token')
    })
    const publisher = createInngestAppealsSearchPublisher(send, (entry) =>
      logs.push(entry),
    )

    await expect(
      publisher.requestAppealProjection({
        municipalityId,
        requestId: `request-${'x'.repeat(200)}`,
        action: 'transition',
        targetId: appealId,
      }),
    ).resolves.toBeUndefined()

    expect(logs).toEqual([
      {
        event: 'appeals.search-publish.failed',
        operation: 'appeal-projection',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'transition',
        targetId: appealId,
      },
    ])
    expect(JSON.stringify(logs)).not.toContain('secret-provider-token')
  })
})
