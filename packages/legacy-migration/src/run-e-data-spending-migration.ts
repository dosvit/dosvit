import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { EDataSpendingLegacyImportError } from './e-data-spending/e-data-spending-error'
import { runEDataSpendingLegacyMigration } from './e-data-spending/e-data-spending-migration'
import { parseEDataSpendingSourceExportJson } from './e-data-spending/e-data-spending-source'
import {
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_ENV_REQUIRED',
      `Required E-data Spending migration variable is missing: ${name}`,
    )
  }
  return value
}

const readManifest = async () => {
  try {
    return parseMigrationManifest(
      JSON.parse(
        await readFile(
          requiredEnvironment('DOSVIT_E_DATA_SPENDING_MANIFEST_PATH'),
          'utf8',
        ),
      ),
    )
  } catch (error) {
    if (error instanceof EDataSpendingLegacyImportError) throw error
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_MANIFEST_UNREADABLE',
      'E-data Spending manifest could not be read as the strict migration schema',
    )
  }
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_E_DATA_SPENDING_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_E_DATA_SPENDING_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_E_DATA_SPENDING'
  ) {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_APPLY_CONFIRMATION_REQUIRED',
      'E-data Spending apply requires the exact one-municipality confirmation',
    )
  }
  const source = parseEDataSpendingSourceExportJson(
    await readFile(
      requiredEnvironment('DOSVIT_E_DATA_SPENDING_EXPORT_PATH'),
      'utf8',
    ),
  )
  const manifest = await readManifest()
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_E_DATA_SPENDING_TENANT_DATABASE_URL')
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-e-data-spending-legacy-migration',
      })
    : undefined
  await client?.connect()
  try {
    const output = await runEDataSpendingLegacyMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      manifest,
      ...(client ? { client } : {}),
    })
    console.log(
      JSON.stringify(
        {
          status: output.result.status,
          manifestChecksum: output.result.scope.manifestChecksum,
          failure: migrationCliFailureSummary(output.result.failure),
          sourceChecksum: source.rawChecksum,
          sourceVersion: output.plan.sourceVersion,
          featureEnabled: output.plan.featureEnabled,
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
          exactSums: output.plan.exactSums,
          issueCounts: Object.fromEntries(
            [...new Set(output.plan.issues.map(({ code }) => code))].map(
              (code) => [
                code,
                output.plan.issues.filter((issue) => issue.code === code)
                  .length,
              ],
            ),
          ),
          issues: output.plan.issues,
          evidence: output.result.evidence,
          load: output.result.load,
          reconciliation: output.result.reconciliation,
        },
        null,
        2,
      ),
    )
    if (output.result.status === 'failed' || output.blockers.length > 0) {
      process.exitCode = 1
    }
  } finally {
    await client?.end()
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const failure =
      error instanceof EDataSpendingLegacyImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'E_DATA_SPENDING_IMPORT_FAILED',
            message:
              'E-data Spending migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
