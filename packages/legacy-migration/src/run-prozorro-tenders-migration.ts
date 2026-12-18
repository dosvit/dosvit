import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import {
  loadMigrationRuntimeModule,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
  migrationRuntimeFactoryResult,
  readMigrationJson,
  requiredMigrationEnvironment,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import { createPostgresAssignmentVerifier } from './postgres-platform-runtime'
import { parseProzorroTendersTransformDecisionsJson } from './prozorro-tenders/prozorro-tenders-decisions'
import { ProzorroTendersImportError } from './prozorro-tenders/prozorro-tenders-error'
import {
  type ProzorroTendersAssignmentVerifier,
  runProzorroTendersMigration,
} from './prozorro-tenders/prozorro-tenders-migration'
import { parseProzorroTendersSourceExportJson } from './prozorro-tenders/prozorro-tenders-source'

const createError = (code: string, message: string): Error =>
  new ProzorroTendersImportError(code, message)
const requiredEnvironment = (name: string): string =>
  requiredMigrationEnvironment(
    name,
    createError,
    'PROZORRO_TENDERS_ENV_REQUIRED',
    'Prozorro Tenders',
  )

const loadAssignmentVerifier = async (
  modulePath: string,
): Promise<ProzorroTendersAssignmentVerifier> => {
  const module = await loadMigrationRuntimeModule(
    modulePath,
    createError,
    'PROZORRO_TENDERS_RUNTIME_MODULE_INVALID',
    'Prozorro Tenders',
  )
  const verifier = await migrationRuntimeFactoryResult(
    module,
    'createProzorroTendersAssignmentVerifier',
    createError,
    'PROZORRO_TENDERS_RUNTIME_MODULE_INVALID',
    'Prozorro Tenders',
  )
  if (typeof verifier !== 'function') {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_RUNTIME_MODULE_INVALID',
      'Prozorro Tenders assignment factory must return a function',
    )
  }
  return verifier as ProzorroTendersAssignmentVerifier
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_PROZORRO_TENDERS_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_PROZORRO_TENDERS_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_PROZORRO_TENDERS'
  ) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires the exact one-municipality Prozorro Tenders confirmation',
    )
  }
  const [rawSource, rawDecisions] = await Promise.all([
    readFile(
      requiredEnvironment('DOSVIT_PROZORRO_TENDERS_EXPORT_PATH'),
      'utf8',
    ),
    readFile(
      requiredEnvironment('DOSVIT_PROZORRO_TENDERS_DECISIONS_PATH'),
      'utf8',
    ),
  ])
  const source = parseProzorroTendersSourceExportJson(rawSource)
  const decisions = parseProzorroTendersTransformDecisionsJson(rawDecisions)
  const manifest = parseMigrationManifest(
    await readMigrationJson(
      requiredEnvironment('DOSVIT_PROZORRO_TENDERS_MANIFEST_PATH'),
      'manifest',
      createError,
      'PROZORRO_TENDERS_INPUT_UNREADABLE',
      'Prozorro Tenders',
    ),
  )
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_PROZORRO_TENDERS_TENANT_DATABASE_URL')
      : undefined
  const configuredRuntimePath =
    process.env.DOSVIT_PROZORRO_TENDERS_RUNTIME_MODULE_PATH?.trim()
  const platformUrl =
    mode === 'apply' && !configuredRuntimePath
      ? requiredEnvironment('DOSVIT_PLATFORM_DATABASE_URL')
      : undefined
  const assignmentVerifier =
    mode === 'apply' && configuredRuntimePath
      ? await loadAssignmentVerifier(configuredRuntimePath)
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-prozorro-tenders-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-prozorro-tenders-platform-migration',
      })
    : undefined
  await Promise.all([client?.connect(), platformClient?.connect()])
  try {
    const output = await runProzorroTendersMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      decisions,
      manifest,
      ...(client ? { client } : {}),
      ...(assignmentVerifier
        ? { assignmentVerifier }
        : platformClient
          ? {
              assignmentVerifier:
                createPostgresAssignmentVerifier(platformClient),
            }
          : {}),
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
          coreAssignment: output.plan.coreAssignment,
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
          statusCounts: output.plan.statusCounts,
          edrpouCounts: output.plan.edrpouCounts,
          exactValueSums: output.plan.exactValueSums,
          publicRoutes: output.plan.publicRoutes,
          references: output.plan.references,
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
    await Promise.all([client?.end(), platformClient?.end()])
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const failure =
      error instanceof ProzorroTendersImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'PROZORRO_TENDERS_IMPORT_FAILED',
            message:
              'Prozorro Tenders migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
