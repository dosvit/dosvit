import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { CoreShellImportError } from './core-shell/core-shell-error'
import {
  emptyCoreShellExceptions,
  parseCoreShellExceptions,
} from './core-shell/core-shell-exceptions'
import {
  createCoreShellManifest,
  runCoreShellMigration,
} from './core-shell/core-shell-migration'
import { parseMysqlCoreExport } from './core-shell/mysql-core-export'
import {
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new CoreShellImportError(
      'CORE_ENV_REQUIRED',
      `Required Core shell environment variable is missing: ${name}`,
    )
  }
  return value
}

const readExceptions = async () => {
  const path = process.env.DOSVIT_CORE_EXCEPTIONS_PATH?.trim()
  if (!path) {
    return emptyCoreShellExceptions
  }
  try {
    return parseCoreShellExceptions(JSON.parse(await readFile(path, 'utf8')))
  } catch (error) {
    if (error instanceof CoreShellImportError) {
      throw error
    }
    throw new CoreShellImportError(
      'CORE_EXCEPTIONS_UNREADABLE',
      'Core shell exception file could not be read as JSON',
    )
  }
}

const readManifest = async (exportChecksum: string) => {
  const manifestPath = process.env.DOSVIT_CORE_MANIFEST_PATH?.trim()
  if (!manifestPath) {
    if (process.env.DOSVIT_CORE_MIGRATION_MODE === 'apply') {
      throw new CoreShellImportError(
        'CORE_MANIFEST_REQUIRED',
        'Core shell apply requires a version-controlled manifest path',
      )
    }
    return createCoreShellManifest({
      sourceDatabase: requiredEnvironment('DOSVIT_CORE_SOURCE_DATABASE'),
      sourceVersion: requiredEnvironment('DOSVIT_CORE_SOURCE_VERSION'),
      exportChecksum,
    })
  }

  let manifest: ReturnType<typeof parseMigrationManifest>
  try {
    manifest = parseMigrationManifest(
      JSON.parse(await readFile(manifestPath, 'utf8')),
    )
  } catch {
    throw new CoreShellImportError(
      'CORE_MANIFEST_UNREADABLE',
      'Core shell manifest could not be read as the strict migration schema',
    )
  }
  const isCoreManifest =
    manifest.municipalityId === '00000000-0000-4000-8000-00000000c0e0' &&
    manifest.municipalityKey === 'core-platform' &&
    manifest.featureKey === 'core-shell' &&
    manifest.importerVersion === 'core-shell/1' &&
    manifest.batchSize === 10_000
  if (!isCoreManifest) {
    throw new CoreShellImportError(
      'CORE_MANIFEST_SCOPE_INVALID',
      'Manifest is not for version 1 of the aggregate Core platform importer',
    )
  }
  if (manifest.source.exportChecksum !== exportChecksum) {
    throw new CoreShellImportError(
      'CORE_EXPORT_CHECKSUM_MISMATCH',
      'Core export bytes do not match the version-controlled manifest',
    )
  }
  return manifest
}

const main = async (): Promise<void> => {
  const exportPath = requiredEnvironment('DOSVIT_CORE_EXPORT_PATH')
  const mode =
    process.env.DOSVIT_CORE_MIGRATION_MODE === 'apply' ? 'apply' : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_CORE_APPLY_CONFIRM !== 'IMPORT_CURRENT_MUNICIPALITIES'
  ) {
    throw new CoreShellImportError(
      'CORE_APPLY_CONFIRMATION_REQUIRED',
      'Core shell apply requires DOSVIT_CORE_APPLY_CONFIRM=IMPORT_CURRENT_MUNICIPALITIES',
    )
  }

  const sql = await readFile(exportPath, 'utf8')
  const exportChecksum = createHash('sha256').update(sql).digest('hex')
  const source = parseMysqlCoreExport(sql)
  const exceptions = await readExceptions()
  const manifest = await readManifest(exportChecksum)

  const platformUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_PLATFORM_DATABASE_URL')
      : undefined
  const client = platformUrl
    ? new Client({ connectionString: platformUrl })
    : undefined
  if (client) {
    await client.connect()
  }
  try {
    const output = await runCoreShellMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      exceptions,
      manifest,
      ...(client ? { client } : {}),
    })
    console.log(
      JSON.stringify(
        {
          status: output.result.status,
          manifestChecksum: output.result.scope.manifestChecksum,
          failure: migrationCliFailureSummary(output.result.failure),
          sourceChecksum: exportChecksum,
          executionIdentity: output.executionIdentity,
          evidence: output.result.evidence,
          load: output.result.load,
          reconciliation: output.result.reconciliation,
          plannedCounts: output.plan.counts,
          issueCounts: output.issueCounts,
          unresolvedDecisions: output.plan.issues,
          excluded: output.plan.excluded,
        },
        null,
        2,
      ),
    )
    if (output.result.status === 'failed' || output.plan.issues.length > 0) {
      process.exitCode = 1
    }
  } finally {
    await client?.end()
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const failure =
      error instanceof CoreShellImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'CORE_IMPORT_FAILED',
            message: 'Core shell migration failed with an unexpected error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
