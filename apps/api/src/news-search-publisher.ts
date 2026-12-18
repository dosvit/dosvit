import { createHash } from 'node:crypto'

import {
  createNewsSearchProjectionRequestedEvent,
  createNewsSearchRebuildRequestedEvent,
} from '@dosvit/job-events'
import type {
  NewsSearchMutation,
  NewsSearchPublisher,
} from '@dosvit/news/server'

type NewsSearchJobEvent =
  | ReturnType<typeof createNewsSearchProjectionRequestedEvent>
  | ReturnType<typeof createNewsSearchRebuildRequestedEvent>

export type NewsSearchEventSender = (
  event: NewsSearchJobEvent,
) => Promise<unknown>

export type NewsSearchPublishFailureLog = {
  readonly event: 'news.search-publish.failed'
  readonly municipalityId: string
  readonly requestId: string
  readonly action: NewsSearchMutation['action']
  readonly targetId: string
}

export type NewsSearchPublishFailureLogSink = (
  entry: NewsSearchPublishFailureLog,
) => void

const defaultFailureLogSink: NewsSearchPublishFailureLogSink = (entry) => {
  console.error(JSON.stringify(entry))
}

const bounded = (value: string, maximumLength: number): string =>
  value.slice(0, maximumLength)

const mutationDigest = (mutation: NewsSearchMutation): string =>
  createHash('sha256')
    .update('news-search-mutation-v1')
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
  mutation: NewsSearchMutation,
): NewsSearchPublishFailureLog => ({
  event: 'news.search-publish.failed',
  municipalityId: bounded(mutation.municipalityId, 36),
  requestId: bounded(mutation.requestId, 128),
  action: mutation.action,
  targetId: bounded(mutation.targetId, 36),
})

/**
 * Waits for event acceptance, but never changes the outcome of an already
 * committed News mutation. Periodic rebuilding repairs delivery gaps.
 */
export const createInngestNewsSearchPublisher = (
  send: NewsSearchEventSender,
  writeFailureLog: NewsSearchPublishFailureLogSink = defaultFailureLogSink,
): NewsSearchPublisher => {
  const publish = async (
    mutation: NewsSearchMutation,
    createEvent: (digest: string) => NewsSearchJobEvent,
  ): Promise<void> => {
    try {
      await send(createEvent(mutationDigest(mutation)))
    } catch {
      try {
        writeFailureLog(failureLog(mutation))
      } catch {
        // Diagnostics cannot change the committed mutation outcome.
      }
    }
  }

  return {
    requestArticleProjection: (mutation) =>
      publish(mutation, (digest) =>
        createNewsSearchProjectionRequestedEvent({
          municipalityId: mutation.municipalityId,
          recordId: mutation.targetId,
          idempotencyKey: `mutation:${digest}`,
        }),
      ),
    requestFullRebuild: (mutation) =>
      publish(mutation, (digest) =>
        createNewsSearchRebuildRequestedEvent({
          municipalityId: mutation.municipalityId,
          generation: `mutation_${digest.slice(0, 20)}`,
          idempotencyKey: `mutation:${digest}`,
        }),
      ),
  }
}
