import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import {
  loadConfiguredMigrationObjectTransfer,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
  readMigrationJson,
  requiredMigrationEnvironment,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import { parsePetitionsTransformDecisionsJson } from './petitions/petitions-decisions'
import { PetitionsImportError } from './petitions/petitions-error'
import { runPetitionsMigration } from './petitions/petitions-migration'
import type { PetitionsObjectTransfer } from './petitions/petitions-object-transfer'
import { parsePetitionsSourceExportJson } from './petitions/petitions-source'
import { syncPlatformLegacyRedirects } from './platform-legacy-redirects'
import {
  createPetitionsS3ObjectTransfer,
  createStoredObjectMetadataExists,
} from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new PetitionsImportError(code, message)
const requiredEnvironment = (name: string): string =>
  requiredMigrationEnvironment(
    name,
    createError,
    'PETITIONS_ENV_REQUIRED',
    'Petitions',
  )

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_PETITIONS_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_PETITIONS_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_PETITIONS'
  ) {
    throw new PetitionsImportError(
      'PETITIONS_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_PETITIONS_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_PETITIONS',
    )
  }
  const [rawSource, rawDecisions] = await Promise.all([
    readFile(requiredEnvironment('DOSVIT_PETITIONS_EXPORT_PATH'), 'utf8'),
    readFile(requiredEnvironment('DOSVIT_PETITIONS_DECISIONS_PATH'), 'utf8'),
  ])
  const source = parsePetitionsSourceExportJson(rawSource)
  const decisions = parsePetitionsTransformDecisionsJson(rawDecisions)
  const manifest = parseMigrationManifest(
    await readMigrationJson(
      requiredEnvironment('DOSVIT_PETITIONS_MANIFEST_PATH'),
      'manifest',
      createError,
      'PETITIONS_INPUT_UNREADABLE',
      'Petitions',
    ),
  )
  const hasObjects = source.source.records.files.some(
    ({ sourceObject }) => sourceObject !== null,
  )
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_PETITIONS_TENANT_DATABASE_URL')
      : undefined
  const platformUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_PLATFORM_DATABASE_URL')
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-petitions-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-petitions-platform-redirect-migration',
      })
    : undefined
  await Promise.all([client?.connect(), platformClient?.connect()])
  try {
    const objectTransfer = hasObjects
      ? await loadConfiguredMigrationObjectTransfer<PetitionsObjectTransfer>({
          modulePath:
            process.env.DOSVIT_PETITIONS_OBJECT_TRANSFER_MODULE_PATH?.trim(),
          factoryName: 'createPetitionsObjectTransfer',
          createRepositoryTransfer: () =>
            createPetitionsS3ObjectTransfer({
              environment: process.env,
              ...(client
                ? { metadataExists: createStoredObjectMetadataExists(client) }
                : {}),
            }),
          createError,
          code: 'PETITIONS_RUNTIME_MODULE_INVALID',
          feature: 'Petitions',
        })
      : undefined
    const output = await runPetitionsMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      decisions,
      manifest,
      ...(client ? { client } : {}),
      ...(platformClient
        ? {
            platformLegacyRedirectWriter: (redirects) =>
              syncPlatformLegacyRedirects(platformClient, redirects),
          }
        : {}),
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
          sourceAdapter: output.plan.sourceAdapter,
          featureEnabled: output.plan.featureEnabled,
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
          routes: output.plan.routes,
          legacyRedirects: {
            planned: output.plan.legacyRedirects.length,
            ...output.legacyRedirects,
          },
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
      error instanceof PetitionsImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'PETITIONS_IMPORT_FAILED',
            message: 'Petitions migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
