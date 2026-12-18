import { createHash } from 'node:crypto'

import type { EDataSpendingSyncPublisher } from '@dosvit/e-data-spending/server'
import { createEDataSpendingSyncRequestedEvent } from '@dosvit/job-events'

type EDataSpendingSyncEvent = ReturnType<
  typeof createEDataSpendingSyncRequestedEvent
>

export type EDataSpendingSyncEventSender = (
  event: EDataSpendingSyncEvent,
) => Promise<unknown>

const synchronizationKey = (input: {
  readonly municipalityId: string
  readonly sourceKind: string
  readonly idempotencyKey: string
}): string =>
  `manual:${createHash('sha256')
    .update('e-data-spending-sync-v1')
    .update('\0')
    .update(input.municipalityId)
    .update('\0')
    .update(input.sourceKind)
    .update('\0')
    .update(input.idempotencyKey)
    .digest('hex')}`

export const createInngestEDataSpendingSyncPublisher = (
  send: EDataSpendingSyncEventSender,
): EDataSpendingSyncPublisher => ({
  requestSync: async (input) => {
    await send(
      createEDataSpendingSyncRequestedEvent({
        municipalityId: input.municipalityId,
        sourceKind: input.sourceKind,
        idempotencyKey: synchronizationKey(input),
      }),
    )
  },
})
