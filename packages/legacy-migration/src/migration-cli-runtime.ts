import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'

import type {
  MigrationDiagnostic,
  MigrationDiagnosticDetails,
  MigrationDiagnosticSink,
} from './migration-diagnostics'
import type { MigrationFailure, ReconciliationReport } from './migration-model'

export type MigrationCliFailureSummary = Pick<
  MigrationFailure,
  'phase' | 'code' | 'message'
>

const migrationCliReconciliation = (
  report: ReconciliationReport,
): ReconciliationReport => ({
  verdict: report.verdict,
  comparisons: report.comparisons.map((comparison) => ({
    name: comparison.name,
    expected: comparison.expected,
    actual: comparison.actual,
    matches: comparison.matches,
  })),
})

const migrationCliDiagnosticDetails = (
  diagnostic: MigrationDiagnostic,
): MigrationDiagnosticDetails[MigrationDiagnostic['event']] => {
  switch (diagnostic.event) {
    case 'run.started': {
      const details =
        diagnostic.details as MigrationDiagnosticDetails['run.started']
      return { mode: details.mode }
    }
    case 'checkpoint.loaded': {
      const details =
        diagnostic.details as MigrationDiagnosticDetails['checkpoint.loaded']
      return { revision: details.revision, status: details.status }
    }
    case 'extract.completed': {
      const details =
        diagnostic.details as MigrationDiagnosticDetails['extract.completed']
      return {
        recordCount: details.recordCount,
        hasNextPage: details.hasNextPage,
      }
    }
    case 'transform.completed': {
      const details =
        diagnostic.details as MigrationDiagnosticDetails['transform.completed']
      return {
        sourceRecordCount: details.sourceRecordCount,
        targetRecordCount: details.targetRecordCount,
      }
    }
    case 'load.completed': {
      const details =
        diagnostic.details as MigrationDiagnosticDetails['load.completed']
      return {
        inserted: details.inserted,
        updated: details.updated,
        unchanged: details.unchanged,
      }
    }
    case 'checkpoint.saved': {
      const details =
        diagnostic.details as MigrationDiagnosticDetails['checkpoint.saved']
      return { revision: details.revision, status: details.status }
    }
    case 'reconciliation.completed': {
      const details =
        diagnostic.details as MigrationDiagnosticDetails['reconciliation.completed']
      return migrationCliReconciliation(details)
    }
    case 'run.completed': {
      const details =
        diagnostic.details as MigrationDiagnosticDetails['run.completed']
      return { status: details.status }
    }
    case 'run.failed': {
      const details =
        diagnostic.details as MigrationDiagnosticDetails['run.failed']
      return {
        phase: details.phase,
        code: details.code,
        message: details.message,
      }
    }
  }
}

/**
 * Projects the typed, operational diagnostic contract before serialization.
 * Source records, exception payloads, and accidental runtime properties never
 * cross this CLI boundary.
 */
export const serializeMigrationCliDiagnostic = (
  diagnostic: MigrationDiagnostic,
): string =>
  JSON.stringify({
    type: 'migration-diagnostic',
    timestamp: diagnostic.timestamp,
    runId: diagnostic.runId,
    scopeId: diagnostic.scopeId,
    municipalityKey: diagnostic.municipalityKey,
    featureKey: diagnostic.featureKey,
    event: diagnostic.event,
    details: migrationCliDiagnosticDetails(diagnostic),
  })

export const migrationCliFailureSummary = (
  failure: MigrationFailure | null,
): MigrationCliFailureSummary | null =>
  failure
    ? {
        phase: failure.phase,
        code: failure.code,
        message: failure.message,
      }
    : null

type MigrationCliDiagnosticWriter = (ndjson: string) => void | Promise<void>

export const createMigrationCliDiagnosticSink =
  (
    write: MigrationCliDiagnosticWriter = (ndjson) => {
      process.stderr.write(ndjson)
    },
  ): MigrationDiagnosticSink =>
  async (diagnostic) => {
    await write(`${serializeMigrationCliDiagnostic(diagnostic)}\n`)
  }

export const migrationCliDiagnosticSink = createMigrationCliDiagnosticSink()

export type MigrationCliErrorFactory = (code: string, message: string) => Error

export const requiredMigrationEnvironment = (
  name: string,
  createError: MigrationCliErrorFactory,
  code: string,
  feature: string,
): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw createError(
      code,
      `Required ${feature} migration variable is missing: ${name}`,
    )
  }
  return value
}

export const readMigrationJson = async (
  path: string,
  kind: string,
  createError: MigrationCliErrorFactory,
  code: string,
  feature: string,
): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as unknown
  } catch {
    throw createError(code, `${feature} ${kind} is not readable JSON`)
  }
}

export const loadMigrationRuntimeModule = async (
  modulePath: string,
  createError: MigrationCliErrorFactory,
  code: string,
  feature: string,
): Promise<Record<string, unknown>> => {
  if (!isAbsolute(modulePath)) {
    throw createError(code, `${feature} runtime module path must be absolute`)
  }
  try {
    return (await import(pathToFileURL(modulePath).href)) as Record<
      string,
      unknown
    >
  } catch {
    throw createError(code, `${feature} runtime module could not be loaded`)
  }
}

export const migrationRuntimeFactoryResult = async (
  module: Record<string, unknown>,
  exportName: string,
  createError: MigrationCliErrorFactory,
  code: string,
  feature: string,
  input?: unknown,
): Promise<unknown> => {
  const factory = module[exportName]
  if (typeof factory !== 'function') {
    throw createError(
      code,
      `${feature} runtime module must export ${exportName}`,
    )
  }
  return factory(input)
}

const callable = (owner: unknown, key: string): boolean =>
  typeof owner === 'object' &&
  owner !== null &&
  key in owner &&
  typeof (owner as Record<string, unknown>)[key] === 'function'

export const loadMigrationObjectTransfer = async <Transfer>(input: {
  readonly modulePath: string
  readonly factoryName: string
  readonly createError: MigrationCliErrorFactory
  readonly code: string
  readonly feature: string
  readonly copierMethods?: readonly string[] | undefined
}): Promise<Transfer> => {
  const module = await loadMigrationRuntimeModule(
    input.modulePath,
    input.createError,
    input.code,
    input.feature,
  )
  const transfer = await migrationRuntimeFactoryResult(
    module,
    input.factoryName,
    input.createError,
    input.code,
    input.feature,
  )
  const copierMethods = input.copierMethods ?? [
    'inspect',
    'hasCommittedMetadata',
    'copy',
    'remove',
  ]
  if (
    typeof transfer !== 'object' ||
    transfer === null ||
    !('reader' in transfer) ||
    !callable(transfer.reader, 'read') ||
    !('copier' in transfer) ||
    !copierMethods.every((method) => callable(transfer.copier, method))
  ) {
    throw input.createError(
      input.code,
      `${input.feature} object-transfer factory returned an invalid boundary`,
    )
  }
  return transfer as Transfer
}

/** Uses an explicit operator module only when configured; S3 is the default. */
export const loadConfiguredMigrationObjectTransfer = async <Transfer>(input: {
  readonly modulePath?: string | undefined
  readonly factoryName: string
  readonly createRepositoryTransfer: () => Transfer
  readonly createError: MigrationCliErrorFactory
  readonly code: string
  readonly feature: string
  readonly copierMethods?: readonly string[] | undefined
}): Promise<Transfer> => {
  if (!input.modulePath) return input.createRepositoryTransfer()
  return loadMigrationObjectTransfer<Transfer>({
    modulePath: input.modulePath,
    factoryName: input.factoryName,
    createError: input.createError,
    code: input.code,
    feature: input.feature,
    ...(input.copierMethods ? { copierMethods: input.copierMethods } : {}),
  })
}

export const assertMigrationRuntimeShape = (input: {
  readonly runtime: unknown
  readonly methods: readonly string[]
  readonly createError: MigrationCliErrorFactory
  readonly code: string
  readonly feature: string
}): void => {
  if (
    typeof input.runtime !== 'object' ||
    input.runtime === null ||
    !input.methods.every((method) => callable(input.runtime, method))
  ) {
    throw input.createError(
      input.code,
      `${input.feature} runtime factory returned an invalid boundary`,
    )
  }
}
