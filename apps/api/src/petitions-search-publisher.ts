import { createHash } from 'node:crypto'
import {
  createPetitionsSearchProjectionRequestedEvent,
  createPetitionsSearchRebuildRequestedEvent,
} from '@dosvit/job-events'
import type {
  PetitionsSearchMutation,
  PetitionsSearchPublisher,
} from '@dosvit/petitions/server'

type PetitionsSearchJobEvent =
  | ReturnType<typeof createPetitionsSearchProjectionRequestedEvent>
  | ReturnType<typeof createPetitionsSearchRebuildRequestedEvent>

export type PetitionsSearchEventSender = (
  event: PetitionsSearchJobEvent,
) => Promise<unknown>

export type PetitionsSearchPublishFailureLog = {
  readonly event: 'petitions.search-publish.failed'
  readonly operation: 'petition-projection' | 'rebuild'
  readonly municipalityId: string
  readonly requestId: string
  readonly action: PetitionsSearchMutation['action']
  readonly targetId: string
}

export type PetitionsSearchPublishFailureLogSink = (
  entry: PetitionsSearchPublishFailureLog,
) => void

const defaultFailureLogSink: PetitionsSearchPublishFailureLogSink = (entry) => {
  console.error(JSON.stringify(entry))
}

const bounded = (value: string, maximumLength: number): string =>
  value.slice(0, maximumLength)

const mutationDigest = (
  operation: PetitionsSearchPublishFailureLog['operation'],
  mutation: PetitionsSearchMutation,
): string =>
  createHash('sha256')
    .update('petitions-search-mutation-v1')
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
  operation: PetitionsSearchPublishFailureLog['operation'],
  mutation: PetitionsSearchMutation,
): PetitionsSearchPublishFailureLog => ({
  event: 'petitions.search-publish.failed',
  operation,
  municipalityId: bounded(mutation.municipalityId, 36),
  requestId: bounded(mutation.requestId, 128),
  action: mutation.action,
  targetId: bounded(mutation.targetId, 36),
})

/** Delivery gaps are repaired by the periodic authoritative rebuild. */
export const createInngestPetitionsSearchPublisher = (
  send: PetitionsSearchEventSender,
  writeFailureLog: PetitionsSearchPublishFailureLogSink = defaultFailureLogSink,
): PetitionsSearchPublisher => {
  const publishFailure = (
    operation: PetitionsSearchPublishFailureLog['operation'],
    mutation: PetitionsSearchMutation,
  ): void => {
    try {
      writeFailureLog(failureLog(operation, mutation))
    } catch {
      // Diagnostics cannot change the committed feature mutation outcome.
    }
  }

  return {
    requestPetitionProjection: async (mutation) => {
      const digest = mutationDigest('petition-projection', mutation)
      try {
        await send(
          createPetitionsSearchProjectionRequestedEvent({
            municipalityId: mutation.municipalityId,
            recordId: mutation.targetId,
            idempotencyKey: `mutation:${digest}`,
          }),
        )
      } catch {
        publishFailure('petition-projection', mutation)
      }
    },
    requestPetitionsRebuild: async (mutation) => {
      const digest = mutationDigest('rebuild', mutation)
      try {
        await send(
          createPetitionsSearchRebuildRequestedEvent({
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
