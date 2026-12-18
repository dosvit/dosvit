import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Client } from 'pg'
import { DocumentsLegacyImportError } from './documents/documents-error'
import {
  type DocumentsAssignmentVerifier,
  runDocumentsMigration,
} from './documents/documents-migration'
import type { DocumentsObjectTransfer } from './documents/documents-object-transfer'
import { parseDocumentsSourceExportJson } from './documents/documents-source'
import {
  loadConfiguredMigrationObjectTransfer,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import { syncPlatformLegacyRedirects } from './platform-legacy-redirects'
import { createPostgresAssignmentVerifier } from './postgres-platform-runtime'
import { createDocumentsS3ObjectTransfer } from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new DocumentsLegacyImportError(code, message)

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_ENV_REQUIRED',
      `Required Documents migration variable is missing: ${name}`,
    )
  }
  return value
}

const readManifest = async () => {
  try {
    return parseMigrationManifest(
      JSON.parse(
        await readFile(
          requiredEnvironment('DOSVIT_DOCUMENTS_MANIFEST_PATH'),
          'utf8',
        ),
      ),
    )
  } catch (error) {
    if (error instanceof DocumentsLegacyImportError) throw error
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_MANIFEST_UNREADABLE',
      'Documents manifest is not readable as the strict schema',
    )
  }
}

const loadAssignmentVerifier = async (
  modulePath: string,
): Promise<DocumentsAssignmentVerifier> => {
  if (!isAbsolute(modulePath)) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_ASSIGNMENT_VERIFIER_MODULE_INVALID',
      'Documents assignment-verifier module path must be absolute',
    )
  }
  let module: Record<string, unknown>
  try {
    module = (await import(pathToFileURL(modulePath).href)) as Record<
      string,
      unknown
    >
  } catch {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_ASSIGNMENT_VERIFIER_MODULE_UNREADABLE',
      'Documents assignment-verifier module could not be loaded',
    )
  }
  const create = module.createDocumentsAssignmentVerifier
  if (typeof create !== 'function') {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_ASSIGNMENT_VERIFIER_MODULE_INVALID',
      'Module must export createDocumentsAssignmentVerifier',
    )
  }
  const verifier: unknown = await create()
  if (typeof verifier !== 'function') {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_ASSIGNMENT_VERIFIER_MODULE_INVALID',
      'Documents assignment-verifier factory returned an invalid boundary',
    )
  }
  return verifier as DocumentsAssignmentVerifier
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_DOCUMENTS_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_DOCUMENTS_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_DOCUMENTS'
  ) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_DOCUMENTS_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_DOCUMENTS',
    )
  }
  const source = parseDocumentsSourceExportJson(
    await readFile(requiredEnvironment('DOSVIT_DOCUMENTS_EXPORT_PATH'), 'utf8'),
  )
  const manifest = await readManifest()
  const objectTransfer = source.source.records.files.some(
    (file) => file.sourceObject !== null,
  )
    ? await loadConfiguredMigrationObjectTransfer<DocumentsObjectTransfer>({
        modulePath:
          process.env.DOSVIT_DOCUMENTS_OBJECT_TRANSFER_MODULE_PATH?.trim(),
        factoryName: 'createDocumentsObjectTransfer',
        createRepositoryTransfer: () =>
          createDocumentsS3ObjectTransfer({ environment: process.env }),
        createError,
        code: 'DOCUMENTS_OBJECT_TRANSFER_MODULE_INVALID',
        feature: 'Documents',
        copierMethods: ['inspect', 'copy', 'remove'],
      })
    : undefined
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_DOCUMENTS_TENANT_DATABASE_URL')
      : undefined
  const platformUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_PLATFORM_DATABASE_URL')
      : undefined
  const configuredAssignmentVerifierPath =
    process.env.DOSVIT_DOCUMENTS_ASSIGNMENT_VERIFIER_MODULE_PATH?.trim()
  const assignmentVerifier =
    mode === 'apply' && configuredAssignmentVerifierPath
      ? await loadAssignmentVerifier(configuredAssignmentVerifierPath)
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-documents-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-documents-platform-redirect-migration',
      })
    : undefined
  await Promise.all([client?.connect(), platformClient?.connect()])
  try {
    const output = await runDocumentsMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      manifest,
      ...(client ? { client } : {}),
      ...(objectTransfer ? { objectTransfer } : {}),
      ...(assignmentVerifier
        ? { assignmentVerifier }
        : platformClient
          ? {
              assignmentVerifier:
                createPostgresAssignmentVerifier(platformClient),
            }
          : {}),
      ...(platformClient
        ? {
            platformLegacyRedirectWriter: (redirects) =>
              syncPlatformLegacyRedirects(platformClient, redirects),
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
          sourceCounts: output.plan.sourceCounts,
          routes: output.plan.routes,
          legacyRedirects: {
            planned: output.plan.legacyRedirects.length,
            ...output.legacyRedirects,
          },
          governanceDecisions: output.plan.governanceDecisions,
          objectTransfer: {
            verified: output.objectTransfer.verified,
            copied: output.objectTransfer.copied,
            replacedOrphans: output.objectTransfer.replacedOrphans,
            unchanged: output.objectTransfer.unchanged,
          },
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
      error instanceof DocumentsLegacyImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'DOCUMENTS_IMPORT_FAILED',
            message: 'Documents migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
