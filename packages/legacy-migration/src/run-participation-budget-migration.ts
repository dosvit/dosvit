import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import {
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'

import { parseMigrationManifest } from './migration-manifest'
import { ParticipationBudgetImportError } from './participation-budget/participation-budget-error'
import { runParticipationBudgetMigration } from './participation-budget/participation-budget-migration'
import { parseParticipationBudgetSourceExportJson } from './participation-budget/participation-budget-source'

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_ENV_REQUIRED',
      `Required Participation Budget migration variable is missing: ${name}`,
    )
  }
  return value
}

const readManifest = async () => {
  try {
    return parseMigrationManifest(
      JSON.parse(
        await readFile(
          requiredEnvironment('DOSVIT_PARTICIPATION_BUDGET_MANIFEST_PATH'),
          'utf8',
        ),
      ),
    )
  } catch (error) {
    if (error instanceof ParticipationBudgetImportError) throw error
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_MANIFEST_UNREADABLE',
      'Participation Budget manifest is not readable as the strict migration schema',
    )
  }
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_PARTICIPATION_BUDGET_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_PARTICIPATION_BUDGET_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_PARTICIPATION_BUDGET'
  ) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_PARTICIPATION_BUDGET_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_PARTICIPATION_BUDGET',
    )
  }
  const source = parseParticipationBudgetSourceExportJson(
    await readFile(
      requiredEnvironment('DOSVIT_PARTICIPATION_BUDGET_EXPORT_PATH'),
      'utf8',
    ),
  )
  const manifest = await readManifest()
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_PARTICIPATION_BUDGET_TENANT_DATABASE_URL')
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-participation-budget-legacy-migration',
      })
    : undefined
  await client?.connect()
  try {
    const output = await runParticipationBudgetMigration({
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
          municipalityKey: manifest.municipalityKey,
          sourceChecksum: source.rawChecksum,
          sourceVersion: output.plan.sourceVersion,
          sourceCommit: output.plan.sourceCommit,
          assignmentState: output.plan.coreAssignment.state,
          featureEnabled: output.plan.featureEnabled,
          providerStatus: source.source.manifest.providerState.status,
          historyCoverage: source.source.manifest.historyCoverage,
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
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
      error instanceof ParticipationBudgetImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'PARTICIPATION_BUDGET_IMPORT_FAILED',
            message:
              'Participation Budget migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
