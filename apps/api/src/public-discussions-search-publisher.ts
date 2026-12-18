import { createHash } from 'node:crypto'
import {
  createPublicDiscussionsSearchProjectionRequestedEvent,
  createPublicDiscussionsSearchRebuildRequestedEvent,
} from '@dosvit/job-events'
import type {
  PublicDiscussionsSearchMutation,
  PublicDiscussionsSearchPublisher,
} from '@dosvit/public-discussions/server'

type PublicDiscussionsSearchJobEvent =
  | ReturnType<typeof createPublicDiscussionsSearchProjectionRequestedEvent>
  | ReturnType<typeof createPublicDiscussionsSearchRebuildRequestedEvent>

export type PublicDiscussionsSearchEventSender = (
  event: PublicDiscussionsSearchJobEvent,
) => Promise<unknown>

export type PublicDiscussionsSearchPublishFailureLog = {
  readonly event: 'public-discussions.search-publish.failed'
  readonly operation: 'act-projection' | 'consultation-projection' | 'rebuild'
  readonly municipalityId: string
  readonly requestId: string
  readonly action: PublicDiscussionsSearchMutation['action']
  readonly targetId: string
}

export type PublicDiscussionsSearchPublishFailureLogSink = (
  entry: PublicDiscussionsSearchPublishFailureLog,
) => void

const defaultFailureLogSink: PublicDiscussionsSearchPublishFailureLogSink = (
  entry,
) => {
  console.error(JSON.stringify(entry))
}

const bounded = (value: string, maximumLength: number): string =>
  value.slice(0, maximumLength)

const mutationDigest = (
  operation: PublicDiscussionsSearchPublishFailureLog['operation'],
  mutation: PublicDiscussionsSearchMutation,
): string =>
  createHash('sha256')
    .update('public-discussions-search-mutation-v1')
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
  operation: PublicDiscussionsSearchPublishFailureLog['operation'],
  mutation: PublicDiscussionsSearchMutation,
): PublicDiscussionsSearchPublishFailureLog => ({
  event: 'public-discussions.search-publish.failed',
  operation,
  municipalityId: bounded(mutation.municipalityId, 36),
  requestId: bounded(mutation.requestId, 128),
  action: mutation.action,
  targetId: bounded(mutation.targetId, 36),
})

/** Delivery gaps are repaired by the periodic authoritative rebuild. */
export const createInngestPublicDiscussionsSearchPublisher = (
  send: PublicDiscussionsSearchEventSender,
  writeFailureLog: PublicDiscussionsSearchPublishFailureLogSink = defaultFailureLogSink,
): PublicDiscussionsSearchPublisher => {
  const publishFailure = (
    operation: PublicDiscussionsSearchPublishFailureLog['operation'],
    mutation: PublicDiscussionsSearchMutation,
  ): void => {
    try {
      writeFailureLog(failureLog(operation, mutation))
    } catch {
      // Diagnostics cannot change the committed feature mutation outcome.
    }
  }

  return {
    requestActProjection: async (mutation) => {
      const digest = mutationDigest('act-projection', mutation)
      try {
        await send(
          createPublicDiscussionsSearchProjectionRequestedEvent({
            municipalityId: mutation.municipalityId,
            kind: 'act',
            recordId: mutation.targetId,
            idempotencyKey: `mutation:${digest}`,
          }),
        )
      } catch {
        publishFailure('act-projection', mutation)
      }
    },
    requestConsultationProjection: async (mutation) => {
      const digest = mutationDigest('consultation-projection', mutation)
      try {
        await send(
          createPublicDiscussionsSearchProjectionRequestedEvent({
            municipalityId: mutation.municipalityId,
            kind: 'consultation',
            recordId: mutation.targetId,
            idempotencyKey: `mutation:${digest}`,
          }),
        )
      } catch {
        publishFailure('consultation-projection', mutation)
      }
    },
    requestFullRebuild: async (mutation) => {
      const digest = mutationDigest('rebuild', mutation)
      try {
        await send(
          createPublicDiscussionsSearchRebuildRequestedEvent({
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
