import { createHash } from 'node:crypto'

import {
  createStaticPageSearchProjectionRequestedEvent,
  createStaticPagesSearchRebuildRequestedEvent,
} from '@dosvit/job-events'
import type {
  StaticPagesSearchMutation,
  StaticPagesSearchPublisher,
} from '@dosvit/static-pages/server'
import { Inngest } from 'inngest'

export const apiInngestAppId = 'dosvit-api'

type StaticPagesSearchJobEvent =
  | ReturnType<typeof createStaticPageSearchProjectionRequestedEvent>
  | ReturnType<typeof createStaticPagesSearchRebuildRequestedEvent>

export type StaticPagesSearchEventSender = (
  event: StaticPagesSearchJobEvent,
) => Promise<unknown>

export type StaticPagesSearchPublishFailureLog = {
  readonly event: 'static-pages.search-publish.failed'
  readonly municipalityId: string
  readonly requestId: string
  readonly action: StaticPagesSearchMutation['action']
  readonly targetId: string
}

export type StaticPagesSearchPublishFailureLogSink = (
  entry: StaticPagesSearchPublishFailureLog,
) => void

const defaultFailureLogSink: StaticPagesSearchPublishFailureLogSink = (
  entry,
) => {
  console.error(JSON.stringify(entry))
}

const bounded = (value: string, maximumLength: number): string =>
  value.slice(0, maximumLength)

const mutationDigest = (mutation: StaticPagesSearchMutation): string =>
  createHash('sha256')
    .update('static-pages-search-mutation-v1')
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
  mutation: StaticPagesSearchMutation,
): StaticPagesSearchPublishFailureLog => ({
  event: 'static-pages.search-publish.failed',
  municipalityId: bounded(mutation.municipalityId, 36),
  requestId: bounded(mutation.requestId, 128),
  action: mutation.action,
  targetId: bounded(mutation.targetId, 36),
})

/**
 * The adapter waits for event acceptance, but never rejects after a committed
 * feature mutation. Rebuild jobs remain the repair path for delivery gaps.
 */
export const createInngestStaticPagesSearchPublisher = (
  send: StaticPagesSearchEventSender,
  writeFailureLog: StaticPagesSearchPublishFailureLogSink = defaultFailureLogSink,
): StaticPagesSearchPublisher => {
  const publish = async (
    mutation: StaticPagesSearchMutation,
    createEvent: (digest: string) => StaticPagesSearchJobEvent,
  ): Promise<void> => {
    try {
      await send(createEvent(mutationDigest(mutation)))
    } catch {
      try {
        writeFailureLog(failureLog(mutation))
      } catch {
        // Diagnostics must not change the already-committed mutation outcome.
      }
    }
  }

  return {
    requestPageProjection: (mutation) =>
      publish(mutation, (digest) =>
        createStaticPageSearchProjectionRequestedEvent({
          municipalityId: mutation.municipalityId,
          recordId: mutation.targetId,
          idempotencyKey: `mutation:${digest}`,
        }),
      ),
    requestFullRebuild: (mutation) =>
      publish(mutation, (digest) =>
        createStaticPagesSearchRebuildRequestedEvent({
          municipalityId: mutation.municipalityId,
          generation: `mutation_${digest.slice(0, 20)}`,
          idempotencyKey: `mutation:${digest}`,
        }),
      ),
  }
}

const apiAppVersionPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u

export const createApiInngestClient = (
  environment: Record<string, string | undefined> = process.env,
): Inngest => {
  const appVersion = environment.DOSVIT_API_APP_VERSION ?? 'local-dev'
  if (!apiAppVersionPattern.test(appVersion)) {
    throw new Error(
      'DOSVIT_API_APP_VERSION must be 1-128 letters, digits, dots, underscores, or hyphens.',
    )
  }

  return new Inngest({
    id: apiInngestAppId,
    appVersion,
  }).setEnvVars(environment)
}
