import {
  jobEventNames,
  publicDiscussionsSearchProjectionRequestedDataSchema,
  publicDiscussionsSearchRebuildRequestedDataSchema,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  createInngestPublicDiscussionsSearchPublisher,
  type PublicDiscussionsSearchEventSender,
  type PublicDiscussionsSearchPublishFailureLog,
} from './public-discussions-search-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const actId = '86000000-0000-4000-8000-000000000101'
const consultationId = '86000000-0000-4000-8000-000000000201'

describe('Public Discussions Inngest publisher', () => {
  it('sends stable tenant-scoped content-free projection and rebuild requests', async () => {
    const events: Parameters<PublicDiscussionsSearchEventSender>[0][] = []
    const publisher = createInngestPublicDiscussionsSearchPublisher(
      async (event) => {
        events.push(event)
      },
    )
    const actMutation = {
      municipalityId,
      requestId: 'request-public-discussion-act-visibility',
      action: 'visibility',
      targetId: actId,
    } as const
    const consultationMutation = {
      municipalityId,
      requestId: 'request-public-discussion-consultation-update',
      action: 'update',
      targetId: consultationId,
    } as const

    await publisher.requestActProjection(actMutation)
    await publisher.requestActProjection(actMutation)
    await publisher.requestActProjection({
      ...actMutation,
      municipalityId: secondMunicipalityId,
    })
    await publisher.requestConsultationProjection(consultationMutation)
    await publisher.requestConsultationProjection(consultationMutation)
    await publisher.requestFullRebuild({
      ...actMutation,
      action: 'update-category',
    })
    await publisher.requestFullRebuild({
      ...actMutation,
      action: 'update-category',
    })

    const actEvent = events[0]
    const repeatedActEvent = events[1]
    const secondTenantEvent = events[2]
    const consultationEvent = events[3]
    const repeatedConsultationEvent = events[4]
    const rebuildEvent = events[5]
    const repeatedRebuildEvent = events[6]
    if (
      !actEvent ||
      !repeatedActEvent ||
      !secondTenantEvent ||
      !consultationEvent ||
      !repeatedConsultationEvent ||
      !rebuildEvent ||
      !repeatedRebuildEvent
    ) {
      throw new Error(
        'Public Discussions publisher did not emit every expected event.',
      )
    }

    expect(actEvent).toEqual(repeatedActEvent)
    expect(actEvent).toMatchObject({
      name: jobEventNames.publicDiscussionsSearchProjectionRequested,
      data: {
        municipalityId,
        kind: 'act',
        recordId: actId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      publicDiscussionsSearchProjectionRequestedDataSchema.parse(actEvent.data),
    ).toEqual(actEvent.data)
    expect(Object.keys(actEvent.data).sort()).toEqual([
      'idempotencyKey',
      'kind',
      'municipalityId',
      'recordId',
    ])
    expect(
      publicDiscussionsSearchProjectionRequestedDataSchema.safeParse({
        ...actEvent.data,
        title: 'Це поле не повинно пройти сувору схему.',
      }).success,
    ).toBe(false)
    expect(
      publicDiscussionsSearchProjectionRequestedDataSchema.safeParse({
        ...actEvent.data,
        kind: 'comment',
      }).success,
    ).toBe(false)
    expect(secondTenantEvent.id).not.toBe(actEvent.id)

    expect(consultationEvent).toEqual(repeatedConsultationEvent)
    expect(consultationEvent).toMatchObject({
      name: jobEventNames.publicDiscussionsSearchProjectionRequested,
      data: {
        municipalityId,
        kind: 'consultation',
        recordId: consultationId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(consultationEvent.id).not.toBe(actEvent.id)

    expect(rebuildEvent).toEqual(repeatedRebuildEvent)
    expect(rebuildEvent.id).not.toBe(actEvent.id)
    expect(rebuildEvent).toMatchObject({
      name: jobEventNames.publicDiscussionsSearchRebuildRequested,
      data: {
        municipalityId,
        generation: expect.stringMatching(/^mutation_[0-9a-f]{16}$/u),
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      publicDiscussionsSearchRebuildRequestedDataSchema.parse(
        rebuildEvent.data,
      ),
    ).toEqual(rebuildEvent.data)
    expect(Object.keys(rebuildEvent.data).sort()).toEqual([
      'generation',
      'idempotencyKey',
      'municipalityId',
    ])

    const serialized = JSON.stringify(events)
    expect(serialized).not.toContain(actMutation.requestId)
    expect(serialized).not.toContain(actMutation.action)
    expect(serialized).not.toContain(consultationMutation.requestId)
    expect(serialized).not.toContain('update-category')
  })

  it('absorbs transport failures and logs only bounded nonsecret context', async () => {
    const logs: PublicDiscussionsSearchPublishFailureLog[] = []
    const send = vi.fn(async () => {
      throw new Error(
        'secret-provider-token and confidential Public Discussions content',
      )
    })
    const publisher = createInngestPublicDiscussionsSearchPublisher(
      send,
      (entry) => logs.push(entry),
    )
    const requestId = `request-${'x'.repeat(200)}`

    await expect(
      publisher.requestActProjection({
        municipalityId,
        requestId,
        action: 'archive',
        targetId: actId,
      }),
    ).resolves.toBeUndefined()
    await expect(
      publisher.requestConsultationProjection({
        municipalityId,
        requestId,
        action: 'update',
        targetId: consultationId,
      }),
    ).resolves.toBeUndefined()
    await expect(
      publisher.requestFullRebuild({
        municipalityId,
        requestId,
        action: 'deactivate-tag',
        targetId: actId,
      }),
    ).resolves.toBeUndefined()

    expect(send).toHaveBeenCalledTimes(3)
    expect(logs).toEqual([
      {
        event: 'public-discussions.search-publish.failed',
        operation: 'act-projection',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'archive',
        targetId: actId,
      },
      {
        event: 'public-discussions.search-publish.failed',
        operation: 'consultation-projection',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'update',
        targetId: consultationId,
      },
      {
        event: 'public-discussions.search-publish.failed',
        operation: 'rebuild',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'deactivate-tag',
        targetId: actId,
      },
    ])
    const serialized = JSON.stringify(logs)
    expect(serialized).not.toContain('secret-provider-token')
    expect(serialized).not.toContain('confidential Public Discussions content')
  })

  it('keeps a failed diagnostic sink from changing the committed mutation outcome', async () => {
    const publisher = createInngestPublicDiscussionsSearchPublisher(
      async () => {
        throw new Error('transport unavailable')
      },
      () => {
        throw new Error('log sink unavailable')
      },
    )

    await expect(
      publisher.requestConsultationProjection({
        municipalityId,
        requestId: 'request-public-discussions-diagnostic-failure',
        action: 'archive',
        targetId: consultationId,
      }),
    ).resolves.toBeUndefined()
  })
})
