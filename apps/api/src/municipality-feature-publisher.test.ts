import {
  jobEventNames,
  municipalityFeatureChangedDataSchema,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  createInngestMunicipalityFeaturePublisher,
  type MunicipalityFeatureEventSender,
  type MunicipalityFeaturePublishFailureLog,
} from './municipality-feature-publisher'

const change = {
  municipalityId: '00000000-0000-4000-8000-000000000001',
  requestId: 'request-feature-toggle',
  featureKey: 'news',
  enabled: false,
  occurredAt: new Date('2026-08-01T09:00:00.000Z'),
} as const

describe('municipality feature Inngest publisher', () => {
  it('emits a deterministic shared event for repeated delivery attempts', async () => {
    const events: Parameters<MunicipalityFeatureEventSender>[0][] = []
    const publisher = createInngestMunicipalityFeaturePublisher(
      vi.fn(async (event) => events.push(event)),
    )

    await publisher.requestFeatureChanged(change)
    await publisher.requestFeatureChanged(change)

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.municipalityFeatureChanged,
      data: {
        municipalityId: change.municipalityId,
        featureKey: 'news',
        enabled: false,
        occurredAt: change.occurredAt.toISOString(),
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(municipalityFeatureChangedDataSchema.parse(events[0]?.data)).toEqual(
      events[0]?.data,
    )
  })

  it('keeps a committed mutation successful when event delivery fails', async () => {
    const logs: MunicipalityFeaturePublishFailureLog[] = []
    const publisher = createInngestMunicipalityFeaturePublisher(
      async () => {
        throw new Error('secret delivery failure')
      },
      (entry) => logs.push(entry),
    )

    await expect(
      publisher.requestFeatureChanged({
        ...change,
        requestId: `request-${'x'.repeat(200)}`,
      }),
    ).resolves.toBeUndefined()
    expect(logs).toEqual([
      {
        event: 'municipality-feature.publish.failed',
        municipalityId: change.municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        featureKey: 'news',
        enabled: false,
      },
    ])
    expect(JSON.stringify(logs)).not.toContain('secret')
  })
})
