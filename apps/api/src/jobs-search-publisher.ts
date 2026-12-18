import { createHash } from 'node:crypto'
import {
  createJobsSearchProjectionRequestedEvent,
  createJobsSearchRebuildRequestedEvent,
} from '@dosvit/job-events'
import type {
  JobsSearchMutation,
  JobsSearchPublisher,
} from '@dosvit/jobs-feature/server'

type JobsSearchJobEvent =
  | ReturnType<typeof createJobsSearchProjectionRequestedEvent>
  | ReturnType<typeof createJobsSearchRebuildRequestedEvent>

export type JobsSearchEventSender = (
  event: JobsSearchJobEvent,
) => Promise<unknown>

export type JobsSearchPublishFailureLog = {
  readonly event: 'jobs.search-publish.failed'
  readonly operation: 'vacancy-projection' | 'rebuild'
  readonly municipalityId: string
  readonly requestId: string
  readonly action: JobsSearchMutation['action']
  readonly targetId: string
}

export type JobsSearchPublishFailureLogSink = (
  entry: JobsSearchPublishFailureLog,
) => void

const defaultFailureLogSink: JobsSearchPublishFailureLogSink = (entry) => {
  console.error(JSON.stringify(entry))
}

const bounded = (value: string, maximumLength: number): string =>
  value.slice(0, maximumLength)

const mutationDigest = (
  operation: JobsSearchPublishFailureLog['operation'],
  mutation: JobsSearchMutation,
): string =>
  createHash('sha256')
    .update('jobs-search-mutation-v1')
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
  operation: JobsSearchPublishFailureLog['operation'],
  mutation: JobsSearchMutation,
): JobsSearchPublishFailureLog => ({
  event: 'jobs.search-publish.failed',
  operation,
  municipalityId: bounded(mutation.municipalityId, 36),
  requestId: bounded(mutation.requestId, 128),
  action: mutation.action,
  targetId: bounded(mutation.targetId, 36),
})

/** Delivery gaps are repaired by the periodic authoritative rebuild. */
export const createInngestJobsSearchPublisher = (
  send: JobsSearchEventSender,
  writeFailureLog: JobsSearchPublishFailureLogSink = defaultFailureLogSink,
): JobsSearchPublisher => {
  const publishFailure = (
    operation: JobsSearchPublishFailureLog['operation'],
    mutation: JobsSearchMutation,
  ): void => {
    try {
      writeFailureLog(failureLog(operation, mutation))
    } catch {
      // Diagnostics cannot change the committed feature mutation outcome.
    }
  }

  return {
    requestVacancyProjection: async (mutation) => {
      const digest = mutationDigest('vacancy-projection', mutation)
      try {
        await send(
          createJobsSearchProjectionRequestedEvent({
            municipalityId: mutation.municipalityId,
            recordId: mutation.targetId,
            idempotencyKey: `mutation:${digest}`,
          }),
        )
      } catch {
        publishFailure('vacancy-projection', mutation)
      }
    },
    requestJobsRebuild: async (mutation) => {
      const digest = mutationDigest('rebuild', mutation)
      try {
        await send(
          createJobsSearchRebuildRequestedEvent({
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
