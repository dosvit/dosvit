import { createHash } from 'node:crypto'
import type {
  BroadcastsSearchMutation,
  BroadcastsSearchPublisher,
} from '@dosvit/broadcasts/server'
import { createBroadcastsSearchProjectionRequestedEvent } from '@dosvit/job-events'

type BroadcastsSearchJobEvent = ReturnType<
  typeof createBroadcastsSearchProjectionRequestedEvent
>

export type BroadcastsSearchEventSender = (
  event: BroadcastsSearchJobEvent,
) => Promise<unknown>

export type BroadcastsSearchPublishFailureLog = {
  readonly event: 'broadcasts.search-publish.failed'
  readonly municipalityId: string
  readonly requestId: string
  readonly action: BroadcastsSearchMutation['action']
  readonly targetId: string
}

export type BroadcastsSearchPublishFailureLogSink = (
  entry: BroadcastsSearchPublishFailureLog,
) => void

const defaultFailureLogSink: BroadcastsSearchPublishFailureLogSink = (
  entry,
) => {
  console.error(JSON.stringify(entry))
}

const bounded = (value: string, maximumLength: number): string =>
  value.slice(0, maximumLength)

const mutationDigest = (mutation: BroadcastsSearchMutation): string =>
  createHash('sha256')
    .update('broadcasts-search-mutation-v1')
    .update('\0')
    .update(mutation.municipalityId)
    .update('\0')
    .update(mutation.requestId)
    .update('\0')
    .update(mutation.action)
    .update('\0')
    .update(mutation.targetId)
    .digest('hex')

/** Delivery gaps are repaired by the periodic authoritative rebuild. */
export const createInngestBroadcastsSearchPublisher = (
  send: BroadcastsSearchEventSender,
  writeFailureLog: BroadcastsSearchPublishFailureLogSink = defaultFailureLogSink,
): BroadcastsSearchPublisher => ({
  requestVideoProjection: async (mutation) => {
    const digest = mutationDigest(mutation)
    try {
      await send(
        createBroadcastsSearchProjectionRequestedEvent({
          municipalityId: mutation.municipalityId,
          recordId: mutation.targetId,
          idempotencyKey: `mutation:${digest}`,
        }),
      )
    } catch {
      try {
        writeFailureLog({
          event: 'broadcasts.search-publish.failed',
          municipalityId: bounded(mutation.municipalityId, 36),
          requestId: bounded(mutation.requestId, 128),
          action: mutation.action,
          targetId: bounded(mutation.targetId, 36),
        })
      } catch {
        // Diagnostics cannot change the committed feature mutation outcome.
      }
    }
  },
})
