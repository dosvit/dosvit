import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { parseGenderEqualityTransformDecisionsJson } from './gender-equality/gender-equality-decisions'
import { GenderEqualityImportError } from './gender-equality/gender-equality-error'
import {
  type GenderEqualityAssignmentVerifier,
  runGenderEqualityMigration,
} from './gender-equality/gender-equality-migration'
import { parseGenderEqualitySourceExportJson } from './gender-equality/gender-equality-source'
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

const createError = (code: string, message: string): Error =>
  new GenderEqualityImportError(code, message)
const requiredEnvironment = (name: string): string =>
  requiredMigrationEnvironment(
    name,
    createError,
    'GENDER_EQUALITY_ENV_REQUIRED',
    'Gender Equality',
  )

const loadAssignmentVerifier = async (
  modulePath: string,
): Promise<GenderEqualityAssignmentVerifier> => {
  const module = await loadMigrationRuntimeModule(
    modulePath,
    createError,
    'GENDER_EQUALITY_RUNTIME_MODULE_INVALID',
    'Gender Equality',
  )
  const verifier = await migrationRuntimeFactoryResult(
    module,
    'createGenderEqualityAssignmentVerifier',
    createError,
    'GENDER_EQUALITY_RUNTIME_MODULE_INVALID',
    'Gender Equality',
  )
  if (typeof verifier !== 'function') {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_RUNTIME_MODULE_INVALID',
      'Gender Equality assignment factory must return a function',
    )
  }
  return verifier as GenderEqualityAssignmentVerifier
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_GENDER_EQUALITY_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_GENDER_EQUALITY_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_GENDER_EQUALITY'
  ) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires the exact one-municipality Gender Equality confirmation',
    )
  }
  const [rawSource, rawDecisions] = await Promise.all([
    readFile(requiredEnvironment('DOSVIT_GENDER_EQUALITY_EXPORT_PATH'), 'utf8'),
    readFile(
      requiredEnvironment('DOSVIT_GENDER_EQUALITY_DECISIONS_PATH'),
      'utf8',
    ),
  ])
  const source = parseGenderEqualitySourceExportJson(rawSource)
  const decisions = parseGenderEqualityTransformDecisionsJson(rawDecisions)
  const manifest = parseMigrationManifest(
    await readMigrationJson(
      requiredEnvironment('DOSVIT_GENDER_EQUALITY_MANIFEST_PATH'),
      'manifest',
      createError,
      'GENDER_EQUALITY_INPUT_UNREADABLE',
      'Gender Equality',
    ),
  )
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_GENDER_EQUALITY_TENANT_DATABASE_URL')
      : undefined
  const configuredRuntimePath =
    process.env.DOSVIT_GENDER_EQUALITY_RUNTIME_MODULE_PATH?.trim()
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
        application_name: 'dosvit-gender-equality-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-gender-equality-platform-migration',
      })
    : undefined
  await Promise.all([client?.connect(), platformClient?.connect()])
  try {
    const output = await runGenderEqualityMigration({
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
      error instanceof GenderEqualityImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'GENDER_EQUALITY_IMPORT_FAILED',
            message:
              'Gender Equality migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
