import {
  documentsBulkRequestedDataSchema,
  jobEventNames,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  createInngestDocumentsBulkPublisher,
  type DocumentsBulkEventSender,
} from './documents-bulk-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const runId = '10000000-0000-4000-8000-000000000001'

describe('Documents bulk Inngest publisher', () => {
  it('sends a stable tenant-scoped run request', async () => {
    const events: Parameters<DocumentsBulkEventSender>[0][] = []
    const publisher = createInngestDocumentsBulkPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-documents-bulk',
      runId,
      idempotencyKey: 'documents-bulk:admin-input',
    }

    await publisher.requestBulkRun(mutation)
    await publisher.requestBulkRun(mutation)

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.documentsBulkRequested,
      data: {
        municipalityId,
        runId,
        idempotencyKey: expect.stringMatching(/^bulk:[0-9a-f]{64}$/u),
      },
    })
    expect(documentsBulkRequestedDataSchema.parse(events[0]?.data)).toEqual(
      events[0]?.data,
    )
  })

  it('propagates transport failure so the same durable start can be retried', async () => {
    const failure = new Error('Inngest unavailable')
    const publisher = createInngestDocumentsBulkPublisher(
      vi.fn(async () => {
        throw failure
      }),
    )

    await expect(
      publisher.requestBulkRun({
        municipalityId,
        requestId: 'request-documents-bulk',
        runId,
        idempotencyKey: 'documents-bulk:admin-input',
      }),
    ).rejects.toBe(failure)
  })
})
