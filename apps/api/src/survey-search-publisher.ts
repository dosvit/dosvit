import { createHash } from 'node:crypto'
import {
  createSurveySearchProjectionRequestedEvent,
  createSurveySearchRebuildRequestedEvent,
} from '@dosvit/job-events'
import type {
  SurveySearchMutation,
  SurveySearchPublisher,
} from '@dosvit/survey/server'

type SurveySearchJobEvent =
  | ReturnType<typeof createSurveySearchProjectionRequestedEvent>
  | ReturnType<typeof createSurveySearchRebuildRequestedEvent>

export type SurveySearchEventSender = (
  event: SurveySearchJobEvent,
) => Promise<unknown>

export type SurveySearchPublishFailureLog = {
  readonly event: 'survey.search-publish.failed'
  readonly operation: 'survey-projection' | 'rebuild'
  readonly municipalityId: string
  readonly requestId: string
  readonly action: SurveySearchMutation['action']
  readonly targetId: string
}

export type SurveySearchPublishFailureLogSink = (
  entry: SurveySearchPublishFailureLog,
) => void

const defaultFailureLogSink: SurveySearchPublishFailureLogSink = (entry) => {
  console.error(JSON.stringify(entry))
}

const bounded = (value: string, maximumLength: number): string =>
  value.slice(0, maximumLength)

const mutationDigest = (
  operation: SurveySearchPublishFailureLog['operation'],
  mutation: SurveySearchMutation,
): string =>
  createHash('sha256')
    .update('survey-search-mutation-v1')
    .update('\0')
    .update(operation)
    .update('\0')
    .update(mutation.municipalityId)
    .update('\0')
    .update(mutation.requestId)
    .update('\0')
    .update(mutation.action)
    .update('\0')
    .update(mutation.targetId)
    .digest('hex')

const failureLog = (
  operation: SurveySearchPublishFailureLog['operation'],
  mutation: SurveySearchMutation,
): SurveySearchPublishFailureLog => ({
  event: 'survey.search-publish.failed',
  operation,
  municipalityId: bounded(mutation.municipalityId, 36),
  requestId: bounded(mutation.requestId, 128),
  action: mutation.action,
  targetId: bounded(mutation.targetId, 36),
})

/** Delivery gaps are repaired by the periodic authoritative rebuild. */
export const createInngestSurveySearchPublisher = (
  send: SurveySearchEventSender,
  writeFailureLog: SurveySearchPublishFailureLogSink = defaultFailureLogSink,
): SurveySearchPublisher => {
  const publishFailure = (
    operation: SurveySearchPublishFailureLog['operation'],
    mutation: SurveySearchMutation,
  ): void => {
    try {
      writeFailureLog(failureLog(operation, mutation))
    } catch {
      // Diagnostics cannot change the committed feature mutation outcome.
    }
  }

  return {
    requestSurveyProjection: async (mutation) => {
      const digest = mutationDigest('survey-projection', mutation)
      try {
        await send(
          createSurveySearchProjectionRequestedEvent({
            municipalityId: mutation.municipalityId,
            recordId: mutation.targetId,
            idempotencyKey: `mutation:${digest}`,
          }),
        )
      } catch {
        publishFailure('survey-projection', mutation)
      }
    },
    requestFullRebuild: async (mutation) => {
      const digest = mutationDigest('rebuild', mutation)
      try {
        await send(
          createSurveySearchRebuildRequestedEvent({
            municipalityId: mutation.municipalityId,
            generation: `mutation_${digest.slice(0, 16)}`,
            idempotencyKey: `mutation:${digest}`,
          }),
        )
      } catch {
        publishFailure('rebuild', mutation)
      }
    },
  }
}
