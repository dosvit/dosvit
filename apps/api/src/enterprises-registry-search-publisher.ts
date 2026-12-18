import { createHash } from 'node:crypto'
import type {
  EnterprisesRegistrySearchMutation,
  EnterprisesRegistrySearchPublisher,
} from '@dosvit/enterprises-registry/server'
import {
  createEnterprisesRegistrySearchProjectionRequestedEvent,
  createEnterprisesRegistrySearchRebuildRequestedEvent,
} from '@dosvit/job-events'

type EnterprisesRegistrySearchJobEvent =
  | ReturnType<typeof createEnterprisesRegistrySearchProjectionRequestedEvent>
  | ReturnType<typeof createEnterprisesRegistrySearchRebuildRequestedEvent>

export type EnterprisesRegistrySearchEventSender = (
  event: EnterprisesRegistrySearchJobEvent,
) => Promise<unknown>

export type EnterprisesRegistrySearchPublishFailureLog = {
  readonly event: 'enterprises-registry.search-publish.failed'
  readonly operation: 'enterprise-projection' | 'rebuild'
  readonly municipalityId: string
  readonly requestId: string
  readonly action: EnterprisesRegistrySearchMutation['action']
  readonly targetId: string
}

export type EnterprisesRegistrySearchPublishFailureLogSink = (
  entry: EnterprisesRegistrySearchPublishFailureLog,
) => void

const defaultFailureLogSink: EnterprisesRegistrySearchPublishFailureLogSink = (
  entry,
) => {
  console.error(JSON.stringify(entry))
}

const bounded = (value: string, maximumLength: number): string =>
  value.slice(0, maximumLength)

const mutationDigest = (
  operation: EnterprisesRegistrySearchPublishFailureLog['operation'],
  mutation: EnterprisesRegistrySearchMutation,
): string =>
  createHash('sha256')
    .update('enterprises-registry-search-mutation-v1')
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
  operation: EnterprisesRegistrySearchPublishFailureLog['operation'],
  mutation: EnterprisesRegistrySearchMutation,
): EnterprisesRegistrySearchPublishFailureLog => ({
  event: 'enterprises-registry.search-publish.failed',
  operation,
  municipalityId: bounded(mutation.municipalityId, 36),
  requestId: bounded(mutation.requestId, 128),
  action: mutation.action,
  targetId: bounded(mutation.targetId, 36),
})

/** Delivery gaps are repaired by the periodic authoritative rebuild. */
export const createInngestEnterprisesRegistrySearchPublisher = (
  send: EnterprisesRegistrySearchEventSender,
  writeFailureLog: EnterprisesRegistrySearchPublishFailureLogSink = defaultFailureLogSink,
): EnterprisesRegistrySearchPublisher => {
  const publishFailure = (
    operation: EnterprisesRegistrySearchPublishFailureLog['operation'],
    mutation: EnterprisesRegistrySearchMutation,
  ): void => {
    try {
      writeFailureLog(failureLog(operation, mutation))
    } catch {
      // Diagnostics cannot change the committed feature mutation outcome.
    }
  }

  return {
    requestEnterpriseProjection: async (mutation) => {
      const digest = mutationDigest('enterprise-projection', mutation)
      try {
        await send(
          createEnterprisesRegistrySearchProjectionRequestedEvent({
            municipalityId: mutation.municipalityId,
            recordId: mutation.targetId,
            idempotencyKey: `mutation:${digest}`,
          }),
        )
      } catch {
        publishFailure('enterprise-projection', mutation)
      }
    },
    requestEnterprisesRegistryRebuild: async (mutation) => {
      const digest = mutationDigest('rebuild', mutation)
      try {
        await send(
          createEnterprisesRegistrySearchRebuildRequestedEvent({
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
