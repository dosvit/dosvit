import {
  jobEventNames,
  surveySearchProjectionRequestedDataSchema,
  surveySearchRebuildRequestedDataSchema,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  createInngestSurveySearchPublisher,
  type SurveySearchEventSender,
  type SurveySearchPublishFailureLog,
} from './survey-search-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const surveyId = '84000000-0000-4000-8000-000000000101'

describe('Survey Inngest publisher', () => {
  it('sends stable tenant-scoped content-free projection and rebuild requests', async () => {
    const events: Parameters<SurveySearchEventSender>[0][] = []
    const publisher = createInngestSurveySearchPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-survey-hide',
      action: 'hide',
      targetId: surveyId,
    } as const

    await publisher.requestSurveyProjection(mutation)
    await publisher.requestSurveyProjection(mutation)
    await publisher.requestSurveyProjection({
      ...mutation,
      municipalityId: secondMunicipalityId,
    })
    await publisher.requestFullRebuild({
      ...mutation,
      action: 'update-category',
    })
    await publisher.requestFullRebuild({
      ...mutation,
      action: 'update-category',
    })

    const projectionEvent = events[0]
    const repeatedProjectionEvent = events[1]
    const secondTenantEvent = events[2]
    const rebuildEvent = events[3]
    const repeatedRebuildEvent = events[4]
    if (
      !projectionEvent ||
      !repeatedProjectionEvent ||
      !secondTenantEvent ||
      !rebuildEvent ||
      !repeatedRebuildEvent
    ) {
      throw new Error('Survey publisher did not emit every expected event.')
    }

    expect(projectionEvent).toEqual(repeatedProjectionEvent)
    expect(projectionEvent).toMatchObject({
      name: jobEventNames.surveySearchProjectionRequested,
      data: {
        municipalityId,
        recordId: surveyId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      surveySearchProjectionRequestedDataSchema.parse(projectionEvent.data),
    ).toEqual(projectionEvent.data)
    expect(Object.keys(projectionEvent.data).sort()).toEqual([
      'idempotencyKey',
      'municipalityId',
      'recordId',
    ])
    expect(
      surveySearchProjectionRequestedDataSchema.safeParse({
        ...projectionEvent.data,
        title: 'Це поле не повинно пройти сувору схему.',
      }).success,
    ).toBe(false)
    expect(
      surveySearchProjectionRequestedDataSchema.safeParse({
        ...projectionEvent.data,
        recordId: 'legacy-survey-id',
      }).success,
    ).toBe(false)
    expect(secondTenantEvent.id).not.toBe(projectionEvent.id)

    expect(rebuildEvent).toEqual(repeatedRebuildEvent)
    expect(rebuildEvent.id).not.toBe(projectionEvent.id)
    expect(rebuildEvent).toMatchObject({
      name: jobEventNames.surveySearchRebuildRequested,
      data: {
        municipalityId,
        generation: expect.stringMatching(/^mutation_[0-9a-f]{16}$/u),
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      surveySearchRebuildRequestedDataSchema.parse(rebuildEvent.data),
    ).toEqual(rebuildEvent.data)
    expect(Object.keys(rebuildEvent.data).sort()).toEqual([
      'generation',
      'idempotencyKey',
      'municipalityId',
    ])
    expect(
      surveySearchRebuildRequestedDataSchema.safeParse({
        ...rebuildEvent.data,
        description: 'Це поле не повинно пройти сувору схему.',
      }).success,
    ).toBe(false)

    const serialized = JSON.stringify(events)
    expect(serialized).not.toContain(mutation.requestId)
    expect(serialized).not.toContain(mutation.action)
    expect(serialized).not.toContain('update-category')
  })

  it('absorbs transport failures and logs only bounded nonsecret context', async () => {
    const logs: SurveySearchPublishFailureLog[] = []
    const send = vi.fn(async () => {
      throw new Error('secret-provider-token and confidential Survey content')
    })
    const publisher = createInngestSurveySearchPublisher(send, (entry) =>
      logs.push(entry),
    )
    const requestId = `request-${'x'.repeat(200)}`

    await expect(
      publisher.requestSurveyProjection({
        municipalityId,
        requestId,
        action: 'update-draft',
        targetId: surveyId,
      }),
    ).resolves.toBeUndefined()
    await expect(
      publisher.requestFullRebuild({
        municipalityId,
        requestId,
        action: 'archive-category',
        targetId: surveyId,
      }),
    ).resolves.toBeUndefined()

    expect(send).toHaveBeenCalledTimes(2)
    expect(logs).toEqual([
      {
        event: 'survey.search-publish.failed',
        operation: 'survey-projection',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'update-draft',
        targetId: surveyId,
      },
      {
        event: 'survey.search-publish.failed',
        operation: 'rebuild',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'archive-category',
        targetId: surveyId,
      },
    ])
    const serialized = JSON.stringify(logs)
    expect(serialized).not.toContain('secret-provider-token')
    expect(serialized).not.toContain('confidential Survey content')
  })

  it('keeps a failed diagnostic sink from changing the committed mutation outcome', async () => {
    const publisher = createInngestSurveySearchPublisher(
      async () => {
        throw new Error('transport unavailable')
      },
      () => {
        throw new Error('log sink unavailable')
      },
    )

    await expect(
      publisher.requestSurveyProjection({
        municipalityId,
        requestId: 'request-survey-diagnostic-failure',
        action: 'archive',
        targetId: surveyId,
      }),
    ).resolves.toBeUndefined()
  })
})
