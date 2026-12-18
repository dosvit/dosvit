import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import { createNotificationDeliveryRequestedEvent } from '@dosvit/job-events'
import { createDrizzleNotificationDeliveryRepository } from '@dosvit/notification-delivery/drizzle-repository'
import { z } from 'zod'

import { createJobsInngestClient } from './client'
import { notificationDeliveryRequestedEvent } from './events'
import { readJobsWorkerConfig } from './worker-config'

export type NotificationDeliveryArguments = {
  readonly municipalityId: string
  readonly requestId: string
  readonly idempotencyKey?: string
}

export const parseNotificationDeliveryArguments = (
  arguments_: readonly string[],
): NotificationDeliveryArguments => {
  const supported = new Set([
    '--idempotency-key',
    '--municipality-id',
    '--request-id',
  ])
  const values = new Map<string, string>()
  for (let index = 0; index < arguments_.length; index += 2) {
    const name = arguments_[index]
    const value = arguments_[index + 1]
    if (!name || !supported.has(name) || !value || values.has(name)) {
      throw new Error(
        'Usage: --municipality-id UUID --request-id UUID [--idempotency-key value]',
      )
    }
    values.set(name, value)
  }
  const municipalityId = values.get('--municipality-id')
  const requestId = values.get('--request-id')
  if (!municipalityId || !requestId) {
    throw new Error(
      'Usage: --municipality-id UUID --request-id UUID [--idempotency-key value]',
    )
  }
  z.string().uuid().parse(municipalityId)
  z.string().uuid().parse(requestId)
  const idempotencyKey = values.get('--idempotency-key')
  return {
    municipalityId,
    requestId,
    ...(idempotencyKey ? { idempotencyKey } : {}),
  }
}

export const requestNotificationDelivery = async (
  arguments_: NotificationDeliveryArguments,
  environment: Record<string, string | undefined> = process.env,
): Promise<{
  readonly eventId: string
  readonly municipalityId: string
  readonly requestId: string
}> => {
  const workerConfig = readJobsWorkerConfig(environment)
  const runtime = createLocalMunicipalityDatabaseRuntime({
    applicationName: 'dosvit-notification-delivery-request',
    config: loadLocalDatabaseConfig(environment),
  })
  try {
    const municipality = await runtime.resolveReadyMunicipalityById(
      arguments_.municipalityId,
    )
    if (!municipality) {
      throw new Error(
        `Ready municipality ${arguments_.municipalityId} was not found.`,
      )
    }
    const exists = await runtime.withTenantDatabase(
      municipality,
      async (database) =>
        createDrizzleNotificationDeliveryRepository(database, {
          municipalityId: municipality.id,
        }).find(arguments_.requestId),
    )
    if (!exists) {
      throw new Error('Notification request was not found.')
    }

    const event = createNotificationDeliveryRequestedEvent({
      municipalityId: municipality.id,
      requestId: arguments_.requestId,
      idempotencyKey:
        arguments_.idempotencyKey ?? `request:${arguments_.requestId}`,
    })
    const client = createJobsInngestClient(workerConfig.appVersion, environment)
    await client.send({
      ...notificationDeliveryRequestedEvent.create(event.data),
      id: event.id,
    })
    return {
      eventId: event.id,
      municipalityId: municipality.id,
      requestId: arguments_.requestId,
    }
  } finally {
    await runtime.close()
  }
}

if (import.meta.main) {
  const result = await requestNotificationDelivery(
    parseNotificationDeliveryArguments(process.argv.slice(2)),
  )
  console.info('Notification delivery requested.', result)
}
