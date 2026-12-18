import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import {
  loadConfiguredMigrationObjectTransfer,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import { OpenBudgetImportError } from './open-budget/open-budget-error'
import { runOpenBudgetMigration } from './open-budget/open-budget-migration'
import type { OpenBudgetObjectTransfer } from './open-budget/open-budget-object-transfer'
import { parseOpenBudgetSourceExportJson } from './open-budget/open-budget-source'
import { createOpenBudgetS3ObjectTransfer } from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new OpenBudgetImportError(code, message)

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_ENV_REQUIRED',
      `Required Open Budget migration variable is missing: ${name}`,
    )
  }
  return value
}

const readManifest = async () => {
  try {
    return parseMigrationManifest(
      JSON.parse(
        await readFile(
          requiredEnvironment('DOSVIT_OPEN_BUDGET_MANIFEST_PATH'),
          'utf8',
        ),
      ),
    )
  } catch (error) {
    if (error instanceof OpenBudgetImportError) {
      throw error
    }
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_MANIFEST_UNREADABLE',
      'Open Budget manifest could not be read as the strict migration schema',
    )
  }
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_OPEN_BUDGET_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_OPEN_BUDGET_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_OPEN_BUDGET'
  ) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_APPLY_CONFIRMATION_REQUIRED',
      'Open Budget apply requires DOSVIT_OPEN_BUDGET_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_OPEN_BUDGET',
    )
  }
  const source = parseOpenBudgetSourceExportJson(
    await readFile(
      requiredEnvironment('DOSVIT_OPEN_BUDGET_EXPORT_PATH'),
      'utf8',
    ),
  )
  const manifest = await readManifest()
  const objectTransfer =
    source.source.records.files.length > 0
      ? await loadConfiguredMigrationObjectTransfer<OpenBudgetObjectTransfer>({
          modulePath:
            process.env.DOSVIT_OPEN_BUDGET_OBJECT_TRANSFER_MODULE_PATH?.trim(),
          factoryName: 'createOpenBudgetObjectTransfer',
          createRepositoryTransfer: () =>
            createOpenBudgetS3ObjectTransfer({ environment: process.env }),
          createError,
          code: 'OPEN_BUDGET_OBJECT_TRANSFER_MODULE_INVALID',
          feature: 'Open Budget',
          copierMethods: ['inspect', 'copy', 'remove'],
        })
      : undefined
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_OPEN_BUDGET_TENANT_DATABASE_URL')
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-open-budget-legacy-migration',
      })
    : undefined
  await client?.connect()
  try {
    const output = await runOpenBudgetMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      manifest,
      ...(client ? { client } : {}),
      ...(objectTransfer ? { objectTransfer } : {}),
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
          objectTransfer: {
            verified: output.objectTransfer.verified,
            copied: output.objectTransfer.copied,
            replacedOrphans: output.objectTransfer.replacedOrphans,
            unchanged: output.objectTransfer.unchanged,
          },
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
      error instanceof OpenBudgetImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'OPEN_BUDGET_IMPORT_FAILED',
            message:
              'Open Budget migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
