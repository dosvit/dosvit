import {
  broadcastsSearchProjectionRequestedDataSchema,
  jobEventNames,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  type BroadcastsSearchEventSender,
  type BroadcastsSearchPublishFailureLog,
  createInngestBroadcastsSearchPublisher,
} from './broadcasts-search-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const broadcastId = '81000000-0000-4000-8000-000000000011'

describe('Broadcasts Inngest publisher', () => {
  it('sends stable tenant-scoped content-free requests', async () => {
    const events: Parameters<BroadcastsSearchEventSender>[0][] = []
    const publisher = createInngestBroadcastsSearchPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-broadcasts-update',
      action: 'update',
      targetId: broadcastId,
    } as const

    await publisher.requestVideoProjection(mutation)
    await publisher.requestVideoProjection(mutation)
    await publisher.requestVideoProjection({
      ...mutation,
      municipalityId: secondMunicipalityId,
    })

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.broadcastsSearchProjectionRequested,
      data: {
        municipalityId,
        recordId: broadcastId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      broadcastsSearchProjectionRequestedDataSchema.parse(events[0]?.data),
    ).toEqual(events[0]?.data)
    expect(events[2]?.id).not.toBe(events[0]?.id)
  })

  it('absorbs transport failure and logs only bounded context', async () => {
    const logs: BroadcastsSearchPublishFailureLog[] = []
    const send = vi.fn(async () => {
      throw new Error('secret-provider-token')
    })
    const publisher = createInngestBroadcastsSearchPublisher(send, (entry) =>
      logs.push(entry),
    )

    await expect(
      publisher.requestVideoProjection({
        municipalityId,
        requestId: `request-${'x'.repeat(200)}`,
        action: 'update',
        targetId: broadcastId,
      }),
    ).resolves.toBeUndefined()

    expect(logs).toEqual([
      {
        event: 'broadcasts.search-publish.failed',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'update',
        targetId: broadcastId,
      },
    ])
    expect(JSON.stringify(logs)).not.toContain('secret-provider-token')
  })
})
