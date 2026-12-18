import { createHash } from 'node:crypto'

import type {
  CalendarSearchMutation,
  CalendarSearchPublisher,
} from '@dosvit/calendar/server'
import {
  createCalendarSearchProjectionRequestedEvent,
  createCalendarSearchRebuildRequestedEvent,
} from '@dosvit/job-events'

type CalendarSearchJobEvent =
  | ReturnType<typeof createCalendarSearchProjectionRequestedEvent>
  | ReturnType<typeof createCalendarSearchRebuildRequestedEvent>

export type CalendarSearchEventSender = (
  event: CalendarSearchJobEvent,
) => Promise<unknown>

export type CalendarSearchPublishFailureLog = {
  readonly event: 'calendar.search-publish.failed'
  readonly municipalityId: string
  readonly requestId: string
  readonly action: CalendarSearchMutation['action']
  readonly targetId: string
}

export type CalendarSearchPublishFailureLogSink = (
  entry: CalendarSearchPublishFailureLog,
) => void

const defaultFailureLogSink: CalendarSearchPublishFailureLogSink = (entry) => {
  console.error(JSON.stringify(entry))
}

const bounded = (value: string, maximumLength: number): string =>
  value.slice(0, maximumLength)

const mutationDigest = (mutation: CalendarSearchMutation): string =>
  createHash('sha256')
    .update('calendar-search-mutation-v1')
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
  mutation: CalendarSearchMutation,
): CalendarSearchPublishFailureLog => ({
  event: 'calendar.search-publish.failed',
  municipalityId: bounded(mutation.municipalityId, 36),
  requestId: bounded(mutation.requestId, 128),
  action: mutation.action,
  targetId: bounded(mutation.targetId, 36),
})

/** Delivery gaps are repaired by periodic full rebuilding. */
export const createInngestCalendarSearchPublisher = (
  send: CalendarSearchEventSender,
  writeFailureLog: CalendarSearchPublishFailureLogSink = defaultFailureLogSink,
): CalendarSearchPublisher => {
  const publish = async (
    mutation: CalendarSearchMutation,
    createEvent: (digest: string) => CalendarSearchJobEvent,
  ): Promise<void> => {
    try {
      await send(createEvent(mutationDigest(mutation)))
    } catch {
      try {
        writeFailureLog(failureLog(mutation))
      } catch {
        // Diagnostics cannot change the committed feature mutation outcome.
      }
    }
  }

  return {
    requestEventProjection: (mutation) =>
      publish(mutation, (digest) =>
        createCalendarSearchProjectionRequestedEvent({
          municipalityId: mutation.municipalityId,
          recordId: mutation.targetId,
          idempotencyKey: `mutation:${digest}`,
        }),
      ),
    requestFullRebuild: (mutation) =>
      publish(mutation, (digest) =>
        createCalendarSearchRebuildRequestedEvent({
          municipalityId: mutation.municipalityId,
          generation: `mutation_${digest.slice(0, 20)}`,
          idempotencyKey: `mutation:${digest}`,
        }),
      ),
  }
}
