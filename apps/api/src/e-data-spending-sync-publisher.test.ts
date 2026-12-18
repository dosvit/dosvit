import { describe, expect, it, vi } from 'vitest'

import {
  createInngestEDataSpendingSyncPublisher,
  type EDataSpendingSyncEventSender,
} from './e-data-spending-sync-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'

describe('E-data Spending synchronization publisher', () => {
  it('sends only stable tenant/source-scoped opaque job data', async () => {
    const send = vi.fn<EDataSpendingSyncEventSender>(async () => undefined)
    const publisher = createInngestEDataSpendingSyncPublisher(send)

    await publisher.requestSync({
      municipalityId,
      sourceKind: 'contract',
      idempotencyKey: 'request-e-data-001',
    })

    expect(send).toHaveBeenCalledOnce()
    const event = send.mock.calls[0]?.[0]
    if (!event) {
      throw new Error('Synchronization event was not sent.')
    }
    expect(event).toMatchObject({
      name: 'dosvit/e-data-spending.sync-requested',
      data: { municipalityId, sourceKind: 'contract' },
    })
    expect(event.data).not.toHaveProperty('ownerEdrpou')
    expect(event.data).toMatchObject({
      idempotencyKey: expect.stringMatching(/^manual:[a-f0-9]{64}$/u),
    })
  })

  it('propagates delivery failure so the request cannot claim a queued job', async () => {
    const publisher = createInngestEDataSpendingSyncPublisher(async () => {
      throw new Error('transport unavailable')
    })
    await expect(
      publisher.requestSync({
        municipalityId,
        sourceKind: 'transaction',
        idempotencyKey: 'request-e-data-002',
      }),
    ).rejects.toThrow('transport unavailable')
  })
})
