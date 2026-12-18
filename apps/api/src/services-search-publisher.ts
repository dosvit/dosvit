import { createHash } from 'node:crypto'
import {
  createServicesSearchProjectionRequestedEvent,
  createServicesSearchRebuildRequestedEvent,
} from '@dosvit/job-events'
import type {
  ServicesSearchMutation,
  ServicesSearchPublisher,
} from '@dosvit/services/server'

type ServicesSearchJobEvent =
  | ReturnType<typeof createServicesSearchProjectionRequestedEvent>
  | ReturnType<typeof createServicesSearchRebuildRequestedEvent>

export type ServicesSearchEventSender = (
  event: ServicesSearchJobEvent,
) => Promise<unknown>

export type ServicesSearchPublishFailureLog = {
  readonly event: 'services.search-publish.failed'
  readonly operation: 'item-projection' | 'rebuild'
  readonly municipalityId: string
  readonly requestId: string
  readonly action: ServicesSearchMutation['action']
  readonly targetId: string
}

export type ServicesSearchPublishFailureLogSink = (
  entry: ServicesSearchPublishFailureLog,
) => void

const defaultFailureLogSink: ServicesSearchPublishFailureLogSink = (entry) => {
  console.error(JSON.stringify(entry))
}

const bounded = (value: string, maximumLength: number): string =>
  value.slice(0, maximumLength)

const mutationDigest = (
  operation: ServicesSearchPublishFailureLog['operation'],
  mutation: ServicesSearchMutation,
): string =>
  createHash('sha256')
    .update('services-search-mutation-v1')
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
  operation: ServicesSearchPublishFailureLog['operation'],
  mutation: ServicesSearchMutation,
): ServicesSearchPublishFailureLog => ({
  event: 'services.search-publish.failed',
  operation,
  municipalityId: bounded(mutation.municipalityId, 36),
  requestId: bounded(mutation.requestId, 128),
  action: mutation.action,
  targetId: bounded(mutation.targetId, 36),
})

/** Delivery gaps are repaired by the periodic authoritative rebuild. */
export const createInngestServicesSearchPublisher = (
  send: ServicesSearchEventSender,
  writeFailureLog: ServicesSearchPublishFailureLogSink = defaultFailureLogSink,
): ServicesSearchPublisher => {
  const publishFailure = (
    operation: ServicesSearchPublishFailureLog['operation'],
    mutation: ServicesSearchMutation,
  ): void => {
    try {
      writeFailureLog(failureLog(operation, mutation))
    } catch {
      // Diagnostics cannot change the committed feature mutation outcome.
    }
  }

  return {
    requestItemProjection: async (mutation) => {
      const digest = mutationDigest('item-projection', mutation)
      try {
        await send(
          createServicesSearchProjectionRequestedEvent({
            municipalityId: mutation.municipalityId,
            recordId: mutation.targetId,
            idempotencyKey: `mutation:${digest}`,
          }),
        )
      } catch {
        publishFailure('item-projection', mutation)
      }
    },
    requestServicesRebuild: async (mutation) => {
      const digest = mutationDigest('rebuild', mutation)
      try {
        await send(
          createServicesSearchRebuildRequestedEvent({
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
