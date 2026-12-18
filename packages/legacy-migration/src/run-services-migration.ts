import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import {
  loadConfiguredMigrationObjectTransfer,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import { createServicesS3ObjectTransfer } from './s3-object-transfer/feature-object-transfer-factories'
import { ServicesImportError } from './services/services-error'
import { runServicesMigration } from './services/services-migration'
import type { ServicesObjectTransfer } from './services/services-object-transfer'
import { parseServicesSourceExportJson } from './services/services-source'

const createError = (code: string, message: string): Error =>
  new ServicesImportError(code, message)

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new ServicesImportError(
      'SERVICES_ENV_REQUIRED',
      `Required Services migration environment variable is missing: ${name}`,
    )
  }
  return value
}

const readManifest = async () => {
  try {
    return parseMigrationManifest(
      JSON.parse(
        await readFile(
          requiredEnvironment('DOSVIT_SERVICES_MANIFEST_PATH'),
          'utf8',
        ),
      ),
    )
  } catch (error) {
    if (error instanceof ServicesImportError) {
      throw error
    }
    throw new ServicesImportError(
      'SERVICES_MANIFEST_UNREADABLE',
      'Services manifest could not be read as the strict migration schema',
    )
  }
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_SERVICES_MIGRATION_MODE === 'apply' ? 'apply' : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_SERVICES_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_SERVICES'
  ) {
    throw new ServicesImportError(
      'SERVICES_APPLY_CONFIRMATION_REQUIRED',
      'Services apply requires DOSVIT_SERVICES_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_SERVICES',
    )
  }

  const source = parseServicesSourceExportJson(
    await readFile(requiredEnvironment('DOSVIT_SERVICES_EXPORT_PATH'), 'utf8'),
  )
  const manifest = await readManifest()
  const objectTransfer =
    source.source.records.files.length > 0
      ? await loadConfiguredMigrationObjectTransfer<ServicesObjectTransfer>({
          modulePath:
            process.env.DOSVIT_SERVICES_OBJECT_TRANSFER_MODULE_PATH?.trim(),
          factoryName: 'createServicesObjectTransfer',
          createRepositoryTransfer: () =>
            createServicesS3ObjectTransfer({ environment: process.env }),
          createError,
          code: 'SERVICES_OBJECT_TRANSFER_MODULE_INVALID',
          feature: 'Services',
          copierMethods: ['inspect', 'copy', 'remove'],
        })
      : undefined
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_SERVICES_TENANT_DATABASE_URL')
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-services-legacy-migration',
      })
    : undefined
  if (client) {
    await client.connect()
  }

  try {
    const output = await runServicesMigration({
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
          routes: output.plan.routes,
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
      error instanceof ServicesImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'SERVICES_IMPORT_FAILED',
            message: 'Services migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
