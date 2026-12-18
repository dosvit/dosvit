import { createHash } from 'node:crypto'

import type {
  DocumentsBulkMutation,
  DocumentsBulkPublisher,
} from '@dosvit/documents/server'
import { createDocumentsBulkRequestedEvent } from '@dosvit/job-events'

type DocumentsBulkJobEvent = ReturnType<
  typeof createDocumentsBulkRequestedEvent
>

export type DocumentsBulkEventSender = (
  event: DocumentsBulkJobEvent,
) => Promise<unknown>

const mutationDigest = (mutation: DocumentsBulkMutation): string =>
  createHash('sha256')
    .update('documents-bulk-mutation-v1')
    .update('\0')
    .update(mutation.municipalityId)
    .update('\0')
    .update(mutation.runId)
    .update('\0')
    .update(mutation.idempotencyKey)
    .digest('hex')

/**
 * Bulk delivery errors intentionally propagate. The durable run already
 * exists, so the client can retry the same start input and republish it.
 */
export const createInngestDocumentsBulkPublisher = (
  send: DocumentsBulkEventSender,
): DocumentsBulkPublisher => ({
  requestBulkRun: async (mutation) => {
    await send(
      createDocumentsBulkRequestedEvent({
        municipalityId: mutation.municipalityId,
        runId: mutation.runId,
        idempotencyKey: `bulk:${mutationDigest(mutation)}`,
      }),
    )
  },
})
