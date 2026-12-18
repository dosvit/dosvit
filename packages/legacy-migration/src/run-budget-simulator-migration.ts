import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { BudgetSimulatorImportError } from './budget-simulator/budget-simulator-error'
import { runBudgetSimulatorMigration } from './budget-simulator/budget-simulator-migration'
import { parseBudgetSimulatorSourceExportJson } from './budget-simulator/budget-simulator-source'
import {
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
  readMigrationJson,
  requiredMigrationEnvironment,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'

const createError = (code: string, message: string): Error =>
  new BudgetSimulatorImportError(code, message)
const requiredEnvironment = (name: string): string =>
  requiredMigrationEnvironment(
    name,
    createError,
    'BUDGET_SIMULATOR_ENV_REQUIRED',
    'Budget Simulator',
  )

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_BUDGET_SIMULATOR_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_BUDGET_SIMULATOR_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_BUDGET_SIMULATOR'
  ) {
    throw new BudgetSimulatorImportError(
      'BUDGET_SIMULATOR_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires the exact one-municipality Budget Simulator confirmation',
    )
  }
  const source = parseBudgetSimulatorSourceExportJson(
    await readFile(
      requiredEnvironment('DOSVIT_BUDGET_SIMULATOR_EXPORT_PATH'),
      'utf8',
    ),
  )
  const manifest = parseMigrationManifest(
    await readMigrationJson(
      requiredEnvironment('DOSVIT_BUDGET_SIMULATOR_MANIFEST_PATH'),
      'manifest',
      createError,
      'BUDGET_SIMULATOR_INPUT_UNREADABLE',
      'Budget Simulator',
    ),
  )
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_BUDGET_SIMULATOR_TENANT_DATABASE_URL')
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-budget-simulator-legacy-migration',
      })
    : undefined
  await client?.connect()
  try {
    const output = await runBudgetSimulatorMigration({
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
          sourceVersion: source.source.manifest.sourceVersion,
          featureEnabled: output.plan.featureEnabled,
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
          routes: output.plan.routes,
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
      error instanceof BudgetSimulatorImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'BUDGET_SIMULATOR_IMPORT_FAILED',
            message:
              'Budget Simulator migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
