import { randomBytes } from 'node:crypto'

import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import { createEnterprisesRegistrySearchRebuildRequestedEvent } from '@dosvit/job-events'

import { createJobsInngestClient } from './client'
import { enterprisesRegistrySearchRebuildRequestedEvent } from './events'
import { readJobsWorkerConfig } from './worker-config'

export type EnterprisesRegistryRebuildArguments = {
  readonly generation?: string
  readonly idempotencyKey?: string
  readonly municipalityId?: string
}

const supportedArguments = new Set([
  '--generation',
  '--idempotency-key',
  '--municipality-id',
])

export const parseEnterprisesRegistryRebuildArguments = (
  arguments_: readonly string[],
): EnterprisesRegistryRebuildArguments => {
  const values = new Map<string, string>()
  for (let index = 0; index < arguments_.length; index += 2) {
    const name = arguments_[index]
    const value = arguments_[index + 1]
    if (!name || !supportedArguments.has(name) || !value) {
      throw new Error(
        'Usage: --municipality-id UUID [--generation value] [--idempotency-key value]',
      )
    }
    if (values.has(name)) throw new Error(`Duplicate argument ${name}.`)
    values.set(name, value)
  }

  const generation = values.get('--generation')
  const idempotencyKey = values.get('--idempotency-key')
  const municipalityId = values.get('--municipality-id')
  return {
    ...(generation ? { generation } : {}),
    ...(idempotencyKey ? { idempotencyKey } : {}),
    ...(municipalityId ? { municipalityId } : {}),
  }
}

const createManualGeneration = (): string =>
  `manual_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`

export const requestEnterprisesRegistryRebuild = async (
  arguments_: EnterprisesRegistryRebuildArguments,
  environment: Record<string, string | undefined> = process.env,
): Promise<{ readonly eventId: string; readonly municipalityId: string }> => {
  const workerConfig = readJobsWorkerConfig(environment)
  const runtime = createLocalMunicipalityDatabaseRuntime({
    applicationName: 'dosvit-jobs-enterprises-registry-rebuild-request',
    config: loadLocalDatabaseConfig(environment),
  })

  try {
    const municipality = arguments_.municipalityId
      ? await runtime.resolveReadyMunicipalityById(arguments_.municipalityId)
      : (await runtime.listReadyMunicipalities())[0]
    if (!municipality) {
      throw new Error(
        arguments_.municipalityId
          ? `Ready municipality ${arguments_.municipalityId} was not found.`
          : 'No ready municipality exists to initiate the fleet rebuild.',
      )
    }

    const generation = arguments_.generation ?? createManualGeneration()
    const event = createEnterprisesRegistrySearchRebuildRequestedEvent({
      municipalityId: municipality.id,
      generation,
      idempotencyKey: arguments_.idempotencyKey ?? `manual:${generation}`,
    })
    const client = createJobsInngestClient(workerConfig.appVersion, environment)
    await client.send({
      ...enterprisesRegistrySearchRebuildRequestedEvent.create(event.data),
      id: event.id,
    })
    return { eventId: event.id, municipalityId: municipality.id }
  } finally {
    await runtime.close()
  }
}

if (import.meta.main) {
  const result = await requestEnterprisesRegistryRebuild(
    parseEnterprisesRegistryRebuildArguments(process.argv.slice(2)),
  )
  console.info('Enterprises Registry search rebuild requested.', result)
}
