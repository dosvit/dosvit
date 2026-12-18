import { createHash } from 'node:crypto'
import { createOpenBudgetSyncRequestedEvent } from '@dosvit/job-events'
import type { OpenBudgetSyncPublisher } from '@dosvit/open-budget/server'

type OpenBudgetSyncEvent = ReturnType<typeof createOpenBudgetSyncRequestedEvent>

export type OpenBudgetSyncEventSender = (
  event: OpenBudgetSyncEvent,
) => Promise<unknown>

const synchronizationKey = (input: {
  readonly municipalityId: string
  readonly idempotencyKey: string
}): string =>
  `manual:${createHash('sha256')
    .update('open-budget-sync-v1')
    .update('\0')
    .update(input.municipalityId)
    .update('\0')
    .update(input.idempotencyKey)
    .digest('hex')}`

export const createInngestOpenBudgetSyncPublisher = (
  send: OpenBudgetSyncEventSender,
): OpenBudgetSyncPublisher => ({
  requestOfficialSync: async (input) => {
    await send(
      createOpenBudgetSyncRequestedEvent({
        municipalityId: input.municipalityId,
        idempotencyKey: synchronizationKey(input),
      }),
    )
  },
})
