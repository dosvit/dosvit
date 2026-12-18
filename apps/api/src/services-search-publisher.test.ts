import {
  jobEventNames,
  servicesSearchProjectionRequestedDataSchema,
  servicesSearchRebuildRequestedDataSchema,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  createInngestServicesSearchPublisher,
  type ServicesSearchEventSender,
  type ServicesSearchPublishFailureLog,
} from './services-search-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const serviceId = '10000000-0000-4000-8000-000000000001'

describe('Services Inngest publisher', () => {
  it('sends stable tenant-scoped item and rebuild requests', async () => {
    const events: Parameters<ServicesSearchEventSender>[0][] = []
    const publisher = createInngestServicesSearchPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-services-update',
      action: 'update',
      targetId: serviceId,
    } as const

    await publisher.requestItemProjection(mutation)
    await publisher.requestItemProjection(mutation)
    await publisher.requestItemProjection({
      ...mutation,
      municipalityId: secondMunicipalityId,
    })
    await publisher.requestServicesRebuild(mutation)

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.servicesSearchProjectionRequested,
      data: {
        municipalityId,
        recordId: serviceId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      servicesSearchProjectionRequestedDataSchema.parse(events[0]?.data),
    ).toEqual(events[0]?.data)
    expect(events[2]?.id).not.toBe(events[0]?.id)
    expect(events[3]).toMatchObject({
      name: jobEventNames.servicesSearchRebuildRequested,
      data: {
        municipalityId,
        generation: expect.stringMatching(/^mutation_[0-9a-f]{16}$/u),
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      servicesSearchRebuildRequestedDataSchema.parse(events[3]?.data),
    ).toEqual(events[3]?.data)
  })

  it('absorbs transport failure and logs only bounded context', async () => {
    const logs: ServicesSearchPublishFailureLog[] = []
    const send = vi.fn(async () => {
      throw new Error('secret-provider-token')
    })
    const publisher = createInngestServicesSearchPublisher(send, (entry) =>
      logs.push(entry),
    )

    await expect(
      publisher.requestServicesRebuild({
        municipalityId,
        requestId: `request-${'x'.repeat(200)}`,
        action: 'update',
        targetId: serviceId,
      }),
    ).resolves.toBeUndefined()

    expect(logs).toEqual([
      {
        event: 'services.search-publish.failed',
        operation: 'rebuild',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'update',
        targetId: serviceId,
      },
    ])
    expect(JSON.stringify(logs)).not.toContain('secret-provider-token')
  })
})
