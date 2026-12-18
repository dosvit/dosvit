import { createHash } from 'node:crypto'
import type {
  InvestmentProjectsSearchMutation,
  InvestmentProjectsSearchPublisher,
} from '@dosvit/invest-projects/server'
import {
  createInvestmentProjectsSearchProjectionRequestedEvent,
  createInvestmentProjectsSearchRebuildRequestedEvent,
} from '@dosvit/job-events'

type InvestmentProjectsSearchJobEvent =
  | ReturnType<typeof createInvestmentProjectsSearchProjectionRequestedEvent>
  | ReturnType<typeof createInvestmentProjectsSearchRebuildRequestedEvent>

export type InvestmentProjectsSearchEventSender = (
  event: InvestmentProjectsSearchJobEvent,
) => Promise<unknown>

export type InvestmentProjectsSearchPublishFailureLog = {
  readonly event: 'invest-projects.search-publish.failed'
  readonly operation: 'project-projection' | 'rebuild'
  readonly municipalityId: string
  readonly requestId: string
  readonly action: InvestmentProjectsSearchMutation['action']
  readonly targetId: string
}

export type InvestmentProjectsSearchPublishFailureLogSink = (
  entry: InvestmentProjectsSearchPublishFailureLog,
) => void

const defaultFailureLogSink: InvestmentProjectsSearchPublishFailureLogSink = (
  entry,
) => {
  console.error(JSON.stringify(entry))
}

const bounded = (value: string, maximumLength: number): string =>
  value.slice(0, maximumLength)

const mutationDigest = (
  operation: InvestmentProjectsSearchPublishFailureLog['operation'],
  mutation: InvestmentProjectsSearchMutation,
): string =>
  createHash('sha256')
    .update('investment-projects-search-mutation-v1')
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
  operation: InvestmentProjectsSearchPublishFailureLog['operation'],
  mutation: InvestmentProjectsSearchMutation,
): InvestmentProjectsSearchPublishFailureLog => ({
  event: 'invest-projects.search-publish.failed',
  operation,
  municipalityId: bounded(mutation.municipalityId, 36),
  requestId: bounded(mutation.requestId, 128),
  action: mutation.action,
  targetId: bounded(mutation.targetId, 36),
})

/** Delivery gaps are repaired by the periodic authoritative rebuild. */
export const createInngestInvestmentProjectsSearchPublisher = (
  send: InvestmentProjectsSearchEventSender,
  writeFailureLog: InvestmentProjectsSearchPublishFailureLogSink = defaultFailureLogSink,
): InvestmentProjectsSearchPublisher => {
  const publishFailure = (
    operation: InvestmentProjectsSearchPublishFailureLog['operation'],
    mutation: InvestmentProjectsSearchMutation,
  ): void => {
    try {
      writeFailureLog(failureLog(operation, mutation))
    } catch {
      // Diagnostics cannot change the committed feature mutation outcome.
    }
  }

  return {
    requestProjectProjection: async (mutation) => {
      const digest = mutationDigest('project-projection', mutation)
      try {
        await send(
          createInvestmentProjectsSearchProjectionRequestedEvent({
            municipalityId: mutation.municipalityId,
            recordId: mutation.targetId,
            idempotencyKey: `mutation:${digest}`,
          }),
        )
      } catch {
        publishFailure('project-projection', mutation)
      }
    },
    requestInvestmentProjectsRebuild: async (mutation) => {
      const digest = mutationDigest('rebuild', mutation)
      try {
        await send(
          createInvestmentProjectsSearchRebuildRequestedEvent({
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
