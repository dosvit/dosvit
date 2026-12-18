import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { LinksImportError } from './links/links-error'
import { runLinksMigration } from './links/links-migration'
import { parseLinksSourceExportJson } from './links/links-source'
import {
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
  readMigrationJson,
  requiredMigrationEnvironment,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'

const createError = (code: string, message: string): Error =>
  new LinksImportError(code, message)
const requiredEnvironment = (name: string): string =>
  requiredMigrationEnvironment(name, createError, 'LINKS_ENV_REQUIRED', 'Links')

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_LINKS_MIGRATION_MODE === 'apply' ? 'apply' : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_LINKS_APPLY_CONFIRM !== 'IMPORT_ONE_MUNICIPALITY_LINKS'
  ) {
    throw new LinksImportError(
      'LINKS_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_LINKS_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_LINKS',
    )
  }
  const source = parseLinksSourceExportJson(
    await readFile(requiredEnvironment('DOSVIT_LINKS_EXPORT_PATH'), 'utf8'),
  )
  const manifest = parseMigrationManifest(
    await readMigrationJson(
      requiredEnvironment('DOSVIT_LINKS_MANIFEST_PATH'),
      'manifest',
      createError,
      'LINKS_INPUT_UNREADABLE',
      'Links',
    ),
  )
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_LINKS_TENANT_DATABASE_URL')
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-links-legacy-migration',
      })
    : undefined
  await client?.connect()
  try {
    const output = await runLinksMigration({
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
      error instanceof LinksImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'LINKS_IMPORT_FAILED',
            message: 'Links migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
