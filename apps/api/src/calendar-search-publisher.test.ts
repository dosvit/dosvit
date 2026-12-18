import {
  calendarSearchProjectionRequestedDataSchema,
  calendarSearchRebuildRequestedDataSchema,
  jobEventNames,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  type CalendarSearchEventSender,
  type CalendarSearchPublishFailureLog,
  createInngestCalendarSearchPublisher,
} from './calendar-search-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const eventId = '10000000-0000-4000-8000-000000000001'
const typeId = '20000000-0000-4000-8000-000000000001'

describe('Calendar Inngest publisher', () => {
  it('sends a stable tenant-scoped event projection request', async () => {
    const events: Parameters<CalendarSearchEventSender>[0][] = []
    const publisher = createInngestCalendarSearchPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-calendar-publish',
      action: 'publish',
      targetId: eventId,
    } as const

    await publisher.requestEventProjection(mutation)
    await publisher.requestEventProjection(mutation)
    await publisher.requestEventProjection({
      ...mutation,
      municipalityId: secondMunicipalityId,
    })

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.calendarSearchProjectionRequested,
      data: {
        municipalityId,
        recordId: eventId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      calendarSearchProjectionRequestedDataSchema.parse(events[0]?.data),
    ).toEqual(events[0]?.data)
    expect(events[2]?.id).not.toBe(events[0]?.id)
  })

  it('sends a deterministic rebuild after a dictionary mutation', async () => {
    const events: Parameters<CalendarSearchEventSender>[0][] = []
    const publisher = createInngestCalendarSearchPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-calendar-type-update',
      action: 'update-type',
      targetId: typeId,
    } as const

    await publisher.requestFullRebuild(mutation)
    await publisher.requestFullRebuild(mutation)

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.calendarSearchRebuildRequested,
      data: {
        municipalityId,
        generation: expect.stringMatching(/^mutation_[0-9a-f]{20}$/u),
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      calendarSearchRebuildRequestedDataSchema.parse(events[0]?.data),
    ).toEqual(events[0]?.data)
  })

  it('absorbs transport failure and logs only bounded context', async () => {
    const logs: CalendarSearchPublishFailureLog[] = []
    const send = vi.fn(async () => {
      throw new Error('secret-provider-token')
    })
    const publisher = createInngestCalendarSearchPublisher(send, (entry) =>
      logs.push(entry),
    )

    await expect(
      publisher.requestEventProjection({
        municipalityId,
        requestId: `request-${'x'.repeat(200)}`,
        action: 'update',
        targetId: eventId,
      }),
    ).resolves.toBeUndefined()

    expect(logs).toEqual([
      {
        event: 'calendar.search-publish.failed',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'update',
        targetId: eventId,
      },
    ])
    expect(JSON.stringify(logs)).not.toContain('secret-provider-token')
  })
})
