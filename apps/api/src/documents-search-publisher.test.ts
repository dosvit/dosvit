import {
  documentsSearchProjectionRequestedDataSchema,
  documentsSearchRebuildRequestedDataSchema,
  jobEventNames,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  createInngestDocumentsSearchPublisher,
  type DocumentsSearchEventSender,
  type DocumentsSearchPublishFailureLog,
} from './documents-search-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const documentId = '10000000-0000-4000-8000-000000000001'

describe('Documents Inngest publisher', () => {
  it('sends a stable tenant-scoped projection request', async () => {
    const events: Parameters<DocumentsSearchEventSender>[0][] = []
    const publisher = createInngestDocumentsSearchPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-documents-publish',
      action: 'publish',
      targetId: documentId,
    } as const

    await publisher.requestDocumentProjection(mutation)
    await publisher.requestDocumentProjection(mutation)
    await publisher.requestDocumentProjection({
      ...mutation,
      municipalityId: secondMunicipalityId,
    })

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.documentsSearchProjectionRequested,
      data: {
        municipalityId,
        recordId: documentId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      documentsSearchProjectionRequestedDataSchema.parse(events[0]?.data),
    ).toEqual(events[0]?.data)
    expect(events[2]?.id).not.toBe(events[0]?.id)
  })

  it('absorbs transport failure and logs only bounded context', async () => {
    const logs: DocumentsSearchPublishFailureLog[] = []
    const send = vi.fn(async () => {
      throw new Error('secret-provider-token')
    })
    const publisher = createInngestDocumentsSearchPublisher(send, (entry) =>
      logs.push(entry),
    )

    await expect(
      publisher.requestDocumentProjection({
        municipalityId,
        requestId: `request-${'x'.repeat(200)}`,
        action: 'update',
        targetId: documentId,
      }),
    ).resolves.toBeUndefined()

    expect(logs).toEqual([
      {
        event: 'documents.search-publish.failed',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'update',
        targetId: documentId,
      },
    ])
    expect(JSON.stringify(logs)).not.toContain('secret-provider-token')
  })

  it('sends a stable full rebuild after dictionary and bulk changes', async () => {
    const events: Parameters<DocumentsSearchEventSender>[0][] = []
    const publisher = createInngestDocumentsSearchPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-documents-dictionary',
      action: 'dictionary',
      targetId: documentId,
    } as const

    await publisher.requestDocumentsRebuild?.(mutation)
    await publisher.requestDocumentsRebuild?.(mutation)

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.documentsSearchRebuildRequested,
      data: {
        municipalityId,
        generation: expect.stringMatching(/^mutation_[0-9a-f]{20}$/u),
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      documentsSearchRebuildRequestedDataSchema.parse(events[0]?.data),
    ).toEqual(events[0]?.data)
  })
})
