import { createHash } from 'node:crypto'
import type {
  AppealsSearchMutation,
  AppealsSearchPublisher,
} from '@dosvit/appeals/server'
import {
  createAppealsSearchProjectionRequestedEvent,
  createAppealsSearchRebuildRequestedEvent,
} from '@dosvit/job-events'

type AppealsSearchJobEvent =
  | ReturnType<typeof createAppealsSearchProjectionRequestedEvent>
  | ReturnType<typeof createAppealsSearchRebuildRequestedEvent>

export type AppealsSearchEventSender = (
  event: AppealsSearchJobEvent,
) => Promise<unknown>

export type AppealsSearchPublishFailureLog = {
  readonly event: 'appeals.search-publish.failed'
  readonly operation: 'appeal-projection' | 'rebuild'
  readonly municipalityId: string
  readonly requestId: string
  readonly action: AppealsSearchMutation['action']
  readonly targetId: string
}

export type AppealsSearchPublishFailureLogSink = (
  entry: AppealsSearchPublishFailureLog,
) => void

const defaultFailureLogSink: AppealsSearchPublishFailureLogSink = (entry) => {
  console.error(JSON.stringify(entry))
}

const bounded = (value: string, maximumLength: number): string =>
  value.slice(0, maximumLength)

const mutationDigest = (
  operation: AppealsSearchPublishFailureLog['operation'],
  mutation: AppealsSearchMutation,
): string =>
  createHash('sha256')
    .update('appeals-search-mutation-v1')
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
  operation: AppealsSearchPublishFailureLog['operation'],
  mutation: AppealsSearchMutation,
): AppealsSearchPublishFailureLog => ({
  event: 'appeals.search-publish.failed',
  operation,
  municipalityId: bounded(mutation.municipalityId, 36),
  requestId: bounded(mutation.requestId, 128),
  action: mutation.action,
  targetId: bounded(mutation.targetId, 36),
})

/** Delivery gaps are repaired by the periodic authoritative rebuild. */
export const createInngestAppealsSearchPublisher = (
  send: AppealsSearchEventSender,
  writeFailureLog: AppealsSearchPublishFailureLogSink = defaultFailureLogSink,
): AppealsSearchPublisher => {
  const publishFailure = (
    operation: AppealsSearchPublishFailureLog['operation'],
    mutation: AppealsSearchMutation,
  ): void => {
    try {
      writeFailureLog(failureLog(operation, mutation))
    } catch {
      // Diagnostics cannot change the committed feature mutation outcome.
    }
  }

  return {
    requestAppealProjection: async (mutation) => {
      const digest = mutationDigest('appeal-projection', mutation)
      try {
        await send(
          createAppealsSearchProjectionRequestedEvent({
            municipalityId: mutation.municipalityId,
            recordId: mutation.targetId,
            idempotencyKey: `mutation:${digest}`,
          }),
        )
      } catch {
        publishFailure('appeal-projection', mutation)
      }
    },
    requestAppealsRebuild: async (mutation) => {
      const digest = mutationDigest('rebuild', mutation)
      try {
        await send(
          createAppealsSearchRebuildRequestedEvent({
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
