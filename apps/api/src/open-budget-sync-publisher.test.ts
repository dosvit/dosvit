import { describe, expect, it, vi } from 'vitest'

import {
  createInngestOpenBudgetSyncPublisher,
  type OpenBudgetSyncEventSender,
} from './open-budget-sync-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'

describe('Open Budget synchronization publisher', () => {
  it('sends only stable tenant-scoped opaque job data', async () => {
    const events: Parameters<OpenBudgetSyncEventSender>[0][] = []
    const send = vi.fn<OpenBudgetSyncEventSender>(async (event) => {
      events.push(event)
    })
    const publisher = createInngestOpenBudgetSyncPublisher(send)

    await publisher.requestOfficialSync({
      municipalityId,
      idempotencyKey: 'request-open-budget-001',
    })

    expect(send).toHaveBeenCalledOnce()
    const event = send.mock.calls[0]?.[0]
    if (!event) throw new Error('Synchronization event was not sent.')
    expect(event).toMatchObject({
      name: 'dosvit/open-budget.sync-requested',
      data: { municipalityId },
    })
    expect(event.data).not.toHaveProperty('budgetId')
    expect(event.data.idempotencyKey).toMatch(/^manual:[a-f0-9]{64}$/u)
  })

  it('propagates delivery failure so the request cannot claim a queued job', async () => {
    const publisher = createInngestOpenBudgetSyncPublisher(async () => {
      throw new Error('transport unavailable')
    })
    await expect(
      publisher.requestOfficialSync({
        municipalityId,
        idempotencyKey: 'request-open-budget-002',
      }),
    ).rejects.toThrow('transport unavailable')
  })
})
