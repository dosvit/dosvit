import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { EconomicProfileImportError } from './economic-profile/economic-profile-error'
import { runEconomicProfileMigration } from './economic-profile/economic-profile-migration'
import type { EconomicProfileObjectTransfer } from './economic-profile/economic-profile-object-transfer'
import { parseEconomicProfileSourceExportJson } from './economic-profile/economic-profile-source'
import {
  loadConfiguredMigrationObjectTransfer,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import { createEconomicProfileS3ObjectTransfer } from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new EconomicProfileImportError(code, message)

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_ENV_REQUIRED',
      `Required Economic Profile migration variable is missing: ${name}`,
    )
  }
  return value
}

const readManifest = async () => {
  try {
    return parseMigrationManifest(
      JSON.parse(
        await readFile(
          requiredEnvironment('DOSVIT_ECONOMIC_PROFILE_MANIFEST_PATH'),
          'utf8',
        ),
      ),
    )
  } catch (error) {
    if (error instanceof EconomicProfileImportError) throw error
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_MANIFEST_UNREADABLE',
      'Economic Profile manifest is not readable as the strict migration schema',
    )
  }
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_ECONOMIC_PROFILE_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_ECONOMIC_PROFILE_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_ECONOMIC_PROFILE'
  ) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_ECONOMIC_PROFILE_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_ECONOMIC_PROFILE',
    )
  }
  const source = parseEconomicProfileSourceExportJson(
    await readFile(
      requiredEnvironment('DOSVIT_ECONOMIC_PROFILE_EXPORT_PATH'),
      'utf8',
    ),
  )
  const manifest = await readManifest()
  const objectTransfer =
    source.source.assets.files.length > 0
      ? await loadConfiguredMigrationObjectTransfer<EconomicProfileObjectTransfer>(
          {
            modulePath:
              process.env.DOSVIT_ECONOMIC_PROFILE_OBJECT_TRANSFER_MODULE_PATH?.trim(),
            factoryName: 'createEconomicProfileObjectTransfer',
            createRepositoryTransfer: () =>
              createEconomicProfileS3ObjectTransfer({
                environment: process.env,
              }),
            createError,
            code: 'ECONOMIC_PROFILE_OBJECT_TRANSFER_MODULE_INVALID',
            feature: 'Economic Profile',
            copierMethods: ['inspect', 'copy', 'remove'],
          },
        )
      : undefined
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_ECONOMIC_PROFILE_TENANT_DATABASE_URL')
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-economic-profile-legacy-migration',
      })
    : undefined
  await client?.connect()
  try {
    const output = await runEconomicProfileMigration({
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
          sourceVersion: source.source.manifest.sourceVersion,
          sourceCommit: source.source.manifest.sourceCommit,
          featureEnabled: output.plan.featureEnabled,
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
          sourceManifests: output.plan.sourceManifests,
          objectTransfer: output.objectTransfer,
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
      error instanceof EconomicProfileImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'ECONOMIC_PROFILE_IMPORT_FAILED',
            message:
              'Economic Profile migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
