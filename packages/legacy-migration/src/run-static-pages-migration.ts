import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import {
  loadConfiguredMigrationObjectTransfer,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import { createStaticPagesS3ObjectTransfer } from './s3-object-transfer/feature-object-transfer-factories'
import { StaticPagesImportError } from './static-pages/static-pages-error'
import { runStaticPagesMigration } from './static-pages/static-pages-migration'
import type { StaticPagesObjectTransfer } from './static-pages/static-pages-object-transfer'
import { parseStaticPagesSourceExportJson } from './static-pages/static-pages-source'

const createError = (code: string, message: string): Error =>
  new StaticPagesImportError(code, message)

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_ENV_REQUIRED',
      `Required Static Pages migration environment variable is missing: ${name}`,
    )
  }
  return value
}

const readManifest = async () => {
  try {
    return parseMigrationManifest(
      JSON.parse(
        await readFile(
          requiredEnvironment('DOSVIT_STATIC_PAGES_MANIFEST_PATH'),
          'utf8',
        ),
      ),
    )
  } catch (error) {
    if (error instanceof StaticPagesImportError) {
      throw error
    }
    throw new StaticPagesImportError(
      'STATIC_PAGES_MANIFEST_UNREADABLE',
      'Static Pages manifest could not be read as the strict migration schema',
    )
  }
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_STATIC_PAGES_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_STATIC_PAGES_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_STATIC_PAGES'
  ) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_APPLY_CONFIRMATION_REQUIRED',
      'Static Pages apply requires DOSVIT_STATIC_PAGES_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_STATIC_PAGES',
    )
  }

  const rawExport = await readFile(
    requiredEnvironment('DOSVIT_STATIC_PAGES_EXPORT_PATH'),
    'utf8',
  )
  const source = parseStaticPagesSourceExportJson(rawExport)
  const manifest = await readManifest()
  const objectTransfer =
    source.source.records.files.length > 0
      ? await loadConfiguredMigrationObjectTransfer<StaticPagesObjectTransfer>({
          modulePath:
            process.env.DOSVIT_STATIC_PAGES_OBJECT_TRANSFER_MODULE_PATH?.trim(),
          factoryName: 'createStaticPagesObjectTransfer',
          createRepositoryTransfer: () =>
            createStaticPagesS3ObjectTransfer({ environment: process.env }),
          createError,
          code: 'STATIC_PAGES_OBJECT_TRANSFER_MODULE_INVALID',
          feature: 'Static Pages',
          copierMethods: ['inspect', 'copy', 'remove'],
        })
      : undefined
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_STATIC_PAGES_TENANT_DATABASE_URL')
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-static-pages-legacy-migration',
      })
    : undefined
  if (client) {
    await client.connect()
  }

  try {
    const output = await runStaticPagesMigration({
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
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
          assets: output.plan.assets,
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
      error instanceof StaticPagesImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'STATIC_PAGES_IMPORT_FAILED',
            message:
              'Static Pages migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
