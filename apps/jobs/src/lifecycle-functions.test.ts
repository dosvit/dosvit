import { jobEventNames } from '@dosvit/job-events'
import { InngestTestEngine, mockCtx } from '@inngest/test'
import { describe, expect, it, vi } from 'vitest'

import { createJobsInngestClient } from './client'
import {
  createScheduledLifecycleFunctions,
  jobsFunctionIds,
  publicDiscussionsSearchMutationConcurrency,
  surveySearchMutationConcurrency,
} from './functions'
import type { PublicDiscussionsLifecycleOperations } from './public-discussions-lifecycle-operations'
import type { SurveyLifecycleOperations } from './survey-lifecycle-operations'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const surveyId = '20000000-0000-4000-8000-000000000001'
const actId = '30000000-0000-4000-8000-000000000001'
const dueAt = '2026-08-01T10:00:00.000Z'
const dueTimestamp = new Date(dueAt).getTime()

const createSurveyOperations = (
  targets: Awaited<
    ReturnType<SurveyLifecycleOperations['reconcileFleet']>
  >['targets'],
) =>
  ({
    reconcileMunicipality:
      vi.fn<SurveyLifecycleOperations['reconcileMunicipality']>(),
    reconcileFleet: vi.fn<SurveyLifecycleOperations['reconcileFleet']>(
      async () => ({
        municipalitiesInspected: 1,
        enabledMunicipalities: 1,
        disabledMunicipalities: 0,
        missingMunicipalities: 0,
        inspectedIntents: targets.length,
        createdNotificationIntents: 0,
        unsupportedRecipientPolicies: 0,
        targets,
      }),
    ),
    acknowledge: vi.fn<SurveyLifecycleOperations['acknowledge']>(
      async (input) => ({
        requestedIntents: input.targets.length,
        acknowledgedIntents: input.targets.length,
        skippedIntents: 0,
        skippedMunicipalities: 0,
        staleIntents: 0,
      }),
    ),
  }) satisfies SurveyLifecycleOperations

const createPublicDiscussionsOperations = (
  targets: Awaited<
    ReturnType<PublicDiscussionsLifecycleOperations['reconcileFleet']>
  >['targets'],
) =>
  ({
    reconcileMunicipality:
      vi.fn<PublicDiscussionsLifecycleOperations['reconcileMunicipality']>(),
    reconcileFleet: vi.fn<
      PublicDiscussionsLifecycleOperations['reconcileFleet']
    >(async () => ({
      municipalitiesInspected: 1,
      enabledMunicipalities: 1,
      disabledMunicipalities: 0,
      missingMunicipalities: 0,
      inspectedIntents: targets.length,
      createdNotificationIntents: 0,
      unsupportedRecipientPolicies: 0,
      targets,
    })),
    acknowledge: vi.fn<PublicDiscussionsLifecycleOperations['acknowledge']>(
      async (input) => ({
        requestedIntents: input.targets.length,
        acknowledgedIntents: input.targets.length,
        skippedIntents: 0,
        skippedMunicipalities: 0,
        staleIntents: 0,
      }),
    ),
  }) satisfies PublicDiscussionsLifecycleOperations

const createFunctions = (input?: {
  surveyTargets?: Awaited<
    ReturnType<SurveyLifecycleOperations['reconcileFleet']>
  >['targets']
  publicDiscussionsTargets?: Awaited<
    ReturnType<PublicDiscussionsLifecycleOperations['reconcileFleet']>
  >['targets']
}) => {
  const surveyOperations = createSurveyOperations(input?.surveyTargets ?? [])
  const publicDiscussionsOperations = createPublicDiscussionsOperations(
    input?.publicDiscussionsTargets ?? [],
  )
  const functions = createScheduledLifecycleFunctions({
    client: createJobsInngestClient('lifecycle-test-build'),
    publicDiscussionsLifecycleOperations: publicDiscussionsOperations,
    surveyLifecycleOperations: surveyOperations,
  })
  return { ...functions, publicDiscussionsOperations, surveyOperations }
}

describe('scheduled lifecycle Inngest functions', () => {
  it('registers every-minute scans serialized with each feature search mutation', () => {
    const {
      surveyLifecycleReconciliation,
      publicDiscussionsLifecycleReconciliation,
    } = createFunctions()

    expect(surveyLifecycleReconciliation.opts).toMatchObject({
      id: jobsFunctionIds.surveyLifecycleReconciliation,
      triggers: [{ cron: '* * * * *' }],
      retries: 5,
      concurrency: surveySearchMutationConcurrency,
      timeouts: { start: '5m', finish: '20m' },
    })
    expect(publicDiscussionsLifecycleReconciliation.opts).toMatchObject({
      id: jobsFunctionIds.publicDiscussionsLifecycleReconciliation,
      triggers: [{ cron: '* * * * *' }],
      retries: 5,
      concurrency: publicDiscussionsSearchMutationConcurrency,
      timeouts: { start: '5m', finish: '20m' },
    })
  })

  it('batches deterministic Survey projection events before acknowledgement', async () => {
    const targets = Array.from({ length: 101 }, (_, index) => ({
      municipalityId,
      recordId:
        index === 0
          ? surveyId
          : `20000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
      boundary: index % 2 === 0 ? ('start' as const) : ('finish' as const),
      dueAt,
      revision: index + 1,
    }))
    const { surveyLifecycleReconciliation, surveyOperations } = createFunctions(
      { surveyTargets: targets },
    )
    const output = await new InngestTestEngine({
      function: surveyLifecycleReconciliation,
    }).execute({
      steps: [
        {
          id: 'request-survey-lifecycle-search-projections-1',
          handler: () => ({ ids: ['batch-1'] }),
        },
        {
          id: 'request-survey-lifecycle-search-projections-2',
          handler: () => ({ ids: ['batch-2'] }),
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.result).toMatchObject({
      requestedSearchProjections: 101,
      acknowledgedIntents: 101,
    })
    expect(output.ctx.step.sendEvent).toHaveBeenCalledTimes(2)
    expect(output.ctx.step.sendEvent).toHaveBeenNthCalledWith(
      1,
      'request-survey-lifecycle-search-projections-1',
      expect.arrayContaining([
        expect.objectContaining({
          id: `survey-project:${municipalityId}:lifecycle:${surveyId}:start:${dueTimestamp}:1`,
          name: jobEventNames.surveySearchProjectionRequested,
          data: {
            municipalityId,
            recordId: surveyId,
            idempotencyKey: `lifecycle:${surveyId}:start:${dueTimestamp}:1`,
          },
        }),
      ]),
    )
    expect(surveyOperations.acknowledge).toHaveBeenCalledWith({
      targets,
      processedAt: expect.any(Date),
    })
  })

  it('uses consultation start in Public Discussions event identity', async () => {
    const target = {
      municipalityId,
      kind: 'consultation' as const,
      recordId: actId,
      boundary: 'start' as const,
      dueAt,
      revision: 7,
    }
    const {
      publicDiscussionsLifecycleReconciliation,
      publicDiscussionsOperations,
    } = createFunctions({ publicDiscussionsTargets: [target] })
    const output = await new InngestTestEngine({
      function: publicDiscussionsLifecycleReconciliation,
    }).execute({
      steps: [
        {
          id: 'request-public-discussions-lifecycle-search-projections-1',
          handler: () => ({ ids: ['projection-event'] }),
        },
      ],
    })

    expect(output.error).toBeUndefined()
    expect(output.ctx.step.sendEvent).toHaveBeenCalledWith(
      'request-public-discussions-lifecycle-search-projections-1',
      [
        expect.objectContaining({
          id: `public-discussions-project:${municipalityId}:lifecycle:${actId}:start:${dueTimestamp}:7`,
          name: jobEventNames.publicDiscussionsSearchProjectionRequested,
          data: {
            municipalityId,
            kind: 'consultation',
            recordId: actId,
            idempotencyKey: `lifecycle:${actId}:start:${dueTimestamp}:7`,
          },
        }),
      ],
    )
    expect(publicDiscussionsOperations.acknowledge).toHaveBeenCalledOnce()
    expect(JSON.stringify(output.ctx.step.sendEvent.mock.calls)).not.toContain(
      'Private',
    )
  })

  it('keeps Survey intents pending when event publication fails', async () => {
    const target = {
      municipalityId,
      recordId: surveyId,
      boundary: 'finish' as const,
      dueAt,
      revision: 1,
    }
    const { surveyLifecycleReconciliation, surveyOperations } = createFunctions(
      { surveyTargets: [target] },
    )
    const failure = new Error('Inngest event publication unavailable')
    const output = await new InngestTestEngine({
      function: surveyLifecycleReconciliation,
      transformCtx: (context) => {
        const mocked = mockCtx(context)
        mocked.step.sendEvent = vi.fn(async () => {
          throw failure
        }) as typeof mocked.step.sendEvent
        return mocked
      },
    }).execute()

    expect(output.result).toBeUndefined()
    expect(output.error).toMatchObject({ message: failure.message })
    expect(surveyOperations.acknowledge).not.toHaveBeenCalled()
  })

  it('replays the same Survey event identity for an unacknowledged intent', async () => {
    const target = {
      municipalityId,
      recordId: surveyId,
      boundary: 'start' as const,
      dueAt,
      revision: 9,
    }
    const { surveyLifecycleReconciliation } = createFunctions({
      surveyTargets: [target],
    })
    const execute = () =>
      new InngestTestEngine({
        function: surveyLifecycleReconciliation,
      }).execute({
        steps: [
          {
            id: 'request-survey-lifecycle-search-projections-1',
            handler: () => ({ ids: ['projection-event'] }),
          },
        ],
      })

    const first = await execute()
    const replay = await execute()
    const firstPayload = first.ctx.step.sendEvent.mock.calls[0]?.[1]
    const replayPayload = replay.ctx.step.sendEvent.mock.calls[0]?.[1]

    expect(first.error).toBeUndefined()
    expect(replay.error).toBeUndefined()
    expect(JSON.stringify(replayPayload)).toBe(JSON.stringify(firstPayload))
  })
})
