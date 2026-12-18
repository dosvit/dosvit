import { randomBytes } from 'node:crypto'

import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import { createProzorroTendersSyncRequestedEvent } from '@dosvit/job-events'
import { prozorroTendersFeatureDefinition } from '@dosvit/prozorro-tenders/definition'
import { z } from 'zod'

import { createJobsInngestClient } from './client'
import { prozorroTendersSyncRequestedEvent } from './events'
import { readJobsWorkerConfig } from './worker-config'

export type ProzorroSyncArguments = {
  readonly idempotencyKey?: string
  readonly lookbackHours?: number
  readonly municipalityId: string
}

export const parseProzorroSyncArguments = (
  arguments_: readonly string[],
): ProzorroSyncArguments => {
  const supported = new Set([
    '--idempotency-key',
    '--lookback-hours',
    '--municipality-id',
  ])
  const values = new Map<string, string>()
  for (let index = 0; index < arguments_.length; index += 2) {
    const name = arguments_[index]
    const value = arguments_[index + 1]
    if (!name || !supported.has(name) || !value || values.has(name)) {
      throw new Error(
        'Usage: --municipality-id UUID [--lookback-hours 1..8760] [--idempotency-key value]',
      )
    }
    values.set(name, value)
  }
  const municipalityId = values.get('--municipality-id')
  if (!municipalityId) {
    throw new Error(
      'Usage: --municipality-id UUID [--lookback-hours 1..8760] [--idempotency-key value]',
    )
  }
  z.string().uuid().parse(municipalityId)
  const lookback = values.get('--lookback-hours')
  const lookbackHours = lookback === undefined ? undefined : Number(lookback)
  if (
    lookbackHours !== undefined &&
    (!Number.isInteger(lookbackHours) ||
      lookbackHours < 1 ||
      lookbackHours > 24 * 365)
  ) {
    throw new Error('--lookback-hours must be an integer from 1 to 8760.')
  }
  const idempotencyKey = values.get('--idempotency-key')
  return {
    municipalityId,
    ...(lookbackHours === undefined ? {} : { lookbackHours }),
    ...(idempotencyKey ? { idempotencyKey } : {}),
  }
}

const createManualIdempotencyKey = (): string =>
  `manual:${Date.now().toString(36)}:${randomBytes(4).toString('hex')}`

export const requestProzorroSync = async (
  arguments_: ProzorroSyncArguments,
  environment: Record<string, string | undefined> = process.env,
): Promise<{ readonly eventId: string; readonly municipalityId: string }> => {
  const workerConfig = readJobsWorkerConfig(environment)
  const runtime = createLocalMunicipalityDatabaseRuntime({
    applicationName: 'dosvit-prozorro-sync-request',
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
    if (
      !municipality.enabledFeatures.some(
        (feature) => feature.key === prozorroTendersFeatureDefinition.key,
      )
    ) {
      throw new Error('Prozorro Tenders is disabled for this municipality.')
    }
    const event = createProzorroTendersSyncRequestedEvent({
      municipalityId: municipality.id,
      idempotencyKey: arguments_.idempotencyKey ?? createManualIdempotencyKey(),
      ...(arguments_.lookbackHours === undefined
        ? {}
        : { lookbackHours: arguments_.lookbackHours }),
    })
    const client = createJobsInngestClient(workerConfig.appVersion, environment)
    await client.send({
      ...prozorroTendersSyncRequestedEvent.create(event.data),
      id: event.id,
    })
    return { eventId: event.id, municipalityId: municipality.id }
  } finally {
    await runtime.close()
  }
}

if (import.meta.main) {
  const result = await requestProzorroSync(
    parseProzorroSyncArguments(process.argv.slice(2)),
  )
  console.info('Prozorro Tenders synchronization requested.', result)
}
