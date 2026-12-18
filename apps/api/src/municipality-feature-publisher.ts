import { createHash } from 'node:crypto'

import { createMunicipalityFeatureChangedEvent } from '@dosvit/job-events'

export type MunicipalityFeatureChange = {
  readonly municipalityId: string
  readonly requestId: string
  readonly featureKey: string
  readonly enabled: boolean
  readonly occurredAt: Date
}

export type MunicipalityFeaturePublisher = {
  readonly requestFeatureChanged: (
    change: MunicipalityFeatureChange,
  ) => Promise<void>
}

type MunicipalityFeatureChangedJobEvent = ReturnType<
  typeof createMunicipalityFeatureChangedEvent
>

export type MunicipalityFeatureEventSender = (
  event: MunicipalityFeatureChangedJobEvent,
) => Promise<unknown>

export type MunicipalityFeaturePublishFailureLog = {
  readonly event: 'municipality-feature.publish.failed'
  readonly municipalityId: string
  readonly requestId: string
  readonly featureKey: string
  readonly enabled: boolean
}

export type MunicipalityFeaturePublishFailureLogSink = (
  entry: MunicipalityFeaturePublishFailureLog,
) => void

const defaultFailureLogSink: MunicipalityFeaturePublishFailureLogSink = (
  entry,
) => {
  console.error(JSON.stringify(entry))
}

const digestChange = (change: MunicipalityFeatureChange): string =>
  createHash('sha256')
    .update('municipality-feature-change-v1')
    .update('\0')
    .update(change.municipalityId)
    .update('\0')
    .update(change.requestId)
    .update('\0')
    .update(change.featureKey)
    .update('\0')
    .update(String(change.enabled))
    .digest('hex')

/**
 * Event delivery is best effort after the platform transaction commits.
 * Periodic rebuilds remain the repair path when Inngest is unavailable.
 */
export const createInngestMunicipalityFeaturePublisher = (
  send: MunicipalityFeatureEventSender,
  writeFailureLog: MunicipalityFeaturePublishFailureLogSink = defaultFailureLogSink,
): MunicipalityFeaturePublisher => ({
  async requestFeatureChanged(change) {
    try {
      const digest = digestChange(change)
      await send(
        createMunicipalityFeatureChangedEvent({
          municipalityId: change.municipalityId,
          featureKey: change.featureKey,
          enabled: change.enabled,
          occurredAt: change.occurredAt.toISOString(),
          idempotencyKey: `mutation:${digest}`,
        }),
      )
    } catch {
      try {
        writeFailureLog({
          event: 'municipality-feature.publish.failed',
          municipalityId: change.municipalityId.slice(0, 36),
          requestId: change.requestId.slice(0, 128),
          featureKey: change.featureKey.slice(0, 64),
          enabled: change.enabled,
        })
      } catch {
        // Diagnostics must not change the already-committed mutation outcome.
      }
    }
  },
})
