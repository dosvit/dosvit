import { createHash } from 'node:crypto'

import type {
  DocumentsSearchMutation,
  DocumentsSearchPublisher,
} from '@dosvit/documents/server'
import {
  createDocumentsSearchProjectionRequestedEvent,
  createDocumentsSearchRebuildRequestedEvent,
} from '@dosvit/job-events'

type DocumentsSearchJobEvent =
  | ReturnType<typeof createDocumentsSearchProjectionRequestedEvent>
  | ReturnType<typeof createDocumentsSearchRebuildRequestedEvent>

type DocumentsSearchPublishMutation = Omit<
  DocumentsSearchMutation,
  'targetId'
> & {
  readonly targetId?: string
}

export type DocumentsSearchEventSender = (
  event: DocumentsSearchJobEvent,
) => Promise<unknown>

export type DocumentsSearchPublishFailureLog = {
  readonly event: 'documents.search-publish.failed'
  readonly municipalityId: string
  readonly requestId: string
  readonly action: DocumentsSearchMutation['action']
  readonly targetId: string | null
}

export type DocumentsSearchPublishFailureLogSink = (
  entry: DocumentsSearchPublishFailureLog,
) => void

const defaultFailureLogSink: DocumentsSearchPublishFailureLogSink = (entry) => {
  console.error(JSON.stringify(entry))
}

const bounded = (value: string, maximumLength: number): string =>
  value.slice(0, maximumLength)

const mutationDigest = (mutation: DocumentsSearchPublishMutation): string =>
  createHash('sha256')
    .update('documents-search-mutation-v1')
    .update('\0')
    .update(mutation.municipalityId)
    .update('\0')
    .update(mutation.requestId)
    .update('\0')
    .update(mutation.action)
    .update('\0')
    .update(mutation.targetId ?? '')
    .digest('hex')

const failureLog = (
  mutation: DocumentsSearchPublishMutation,
): DocumentsSearchPublishFailureLog => ({
  event: 'documents.search-publish.failed',
  municipalityId: bounded(mutation.municipalityId, 36),
  requestId: bounded(mutation.requestId, 128),
  action: mutation.action,
  targetId: mutation.targetId ? bounded(mutation.targetId, 36) : null,
})

/** Delivery gaps are repaired by periodic full rebuilding. */
export const createInngestDocumentsSearchPublisher = (
  send: DocumentsSearchEventSender,
  writeFailureLog: DocumentsSearchPublishFailureLogSink = defaultFailureLogSink,
): DocumentsSearchPublisher => ({
  requestDocumentProjection: async (mutation) => {
    try {
      await send(
        createDocumentsSearchProjectionRequestedEvent({
          municipalityId: mutation.municipalityId,
          recordId: mutation.targetId,
          idempotencyKey: `mutation:${mutationDigest(mutation)}`,
        }),
      )
    } catch {
      try {
        writeFailureLog(failureLog(mutation))
      } catch {
        // Diagnostics cannot change the committed feature mutation outcome.
      }
    }
  },
  requestDocumentsRebuild: async (mutation) => {
    try {
      const digest = mutationDigest(mutation)
      await send(
        createDocumentsSearchRebuildRequestedEvent({
          municipalityId: mutation.municipalityId,
          generation: `mutation_${digest.slice(0, 20)}`,
          idempotencyKey: `mutation:${digest}`,
        }),
      )
    } catch {
      try {
        writeFailureLog(failureLog(mutation))
      } catch {
        // Diagnostics cannot change the committed feature mutation outcome.
      }
    }
  },
})
