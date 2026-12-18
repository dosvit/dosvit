import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Client } from 'pg'
import {
  loadConfiguredMigrationObjectTransfer,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import { parseNewsTransformDecisions } from './news/news-decisions'
import { NewsImportError } from './news/news-error'
import {
  type NewsAssignmentVerifier,
  type NewsFeatureStateReader,
  runNewsMigration,
} from './news/news-migration'
import type { NewsObjectTransfer } from './news/news-object-transfer'
import { parseNewsSourceExportJson } from './news/news-source'
import { createPostgresNewsPublicRoutesReader } from './postgres-feature-runtime'
import {
  createPostgresAssignmentVerifier,
  createPostgresFeatureStateReader,
} from './postgres-platform-runtime'
import { createNewsS3ObjectTransfer } from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new NewsImportError(code, message)

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new NewsImportError(
      'NEWS_ENV_REQUIRED',
      `Required News migration variable is missing: ${name}`,
    )
  }
  return value
}

const readJson = async (path: string, kind: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as unknown
  } catch {
    throw new NewsImportError(
      'NEWS_INPUT_UNREADABLE',
      `News ${kind} is not readable JSON`,
    )
  }
}

const loadModule = async (
  modulePath: string,
): Promise<Record<string, unknown>> => {
  if (!isAbsolute(modulePath)) {
    throw new NewsImportError(
      'NEWS_RUNTIME_MODULE_INVALID',
      'News runtime module path must be absolute',
    )
  }
  try {
    return (await import(pathToFileURL(modulePath).href)) as Record<
      string,
      unknown
    >
  } catch {
    throw new NewsImportError(
      'NEWS_RUNTIME_MODULE_UNREADABLE',
      'News runtime module could not be loaded',
    )
  }
}

const factoryResult = async (
  module: Record<string, unknown>,
  exportName: string,
): Promise<unknown> => {
  const factory = module[exportName]
  if (typeof factory !== 'function') {
    throw new NewsImportError(
      'NEWS_RUNTIME_MODULE_INVALID',
      `News runtime module must export ${exportName}`,
    )
  }
  return factory()
}

const loadRuntime = async (modulePath: string) => {
  const module = await loadModule(modulePath)
  const [assignmentVerifier, featureStateReader, publicRoutesReader] =
    await Promise.all([
      factoryResult(module, 'createNewsAssignmentVerifier'),
      factoryResult(module, 'createNewsFeatureStateReader'),
      factoryResult(module, 'createNewsPublicRoutesReader'),
    ])
  if (
    typeof assignmentVerifier !== 'function' ||
    typeof featureStateReader !== 'function' ||
    typeof publicRoutesReader !== 'function'
  ) {
    throw new NewsImportError(
      'NEWS_RUNTIME_MODULE_INVALID',
      'News runtime factories must each return a function',
    )
  }
  return {
    assignmentVerifier: assignmentVerifier as NewsAssignmentVerifier,
    featureStateReader: featureStateReader as NewsFeatureStateReader,
    publicRoutesReader: publicRoutesReader as () => Promise<readonly string[]>,
  }
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_NEWS_MIGRATION_MODE === 'apply' ? 'apply' : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_NEWS_APPLY_CONFIRM !== 'IMPORT_ONE_MUNICIPALITY_NEWS'
  ) {
    throw new NewsImportError(
      'NEWS_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_NEWS_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_NEWS',
    )
  }
  const source = parseNewsSourceExportJson(
    await readFile(requiredEnvironment('DOSVIT_NEWS_EXPORT_PATH'), 'utf8'),
  )
  const decisions = parseNewsTransformDecisions(
    await readJson(
      requiredEnvironment('DOSVIT_NEWS_DECISIONS_PATH'),
      'decisions',
    ),
  )
  const manifest = parseMigrationManifest(
    await readJson(
      requiredEnvironment('DOSVIT_NEWS_MANIFEST_PATH'),
      'manifest',
    ),
  )
  const hasObjects =
    source.source.records.inlineAssets.length > 0 ||
    source.source.records.files.some(
      ({ sourceObject }) => sourceObject !== null,
    )
  const objectTransfer = hasObjects
    ? await loadConfiguredMigrationObjectTransfer<NewsObjectTransfer>({
        modulePath: process.env.DOSVIT_NEWS_OBJECT_TRANSFER_MODULE_PATH?.trim(),
        factoryName: 'createNewsObjectTransfer',
        createRepositoryTransfer: () =>
          createNewsS3ObjectTransfer({ environment: process.env }),
        createError,
        code: 'NEWS_RUNTIME_MODULE_INVALID',
        feature: 'News',
        copierMethods: ['inspect', 'copy', 'remove'],
      })
    : undefined
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_NEWS_TENANT_DATABASE_URL')
      : undefined
  const configuredRuntimePath =
    process.env.DOSVIT_NEWS_RUNTIME_MODULE_PATH?.trim()
  const platformUrl =
    mode === 'apply' && !configuredRuntimePath
      ? requiredEnvironment('DOSVIT_PLATFORM_DATABASE_URL')
      : undefined
  const runtime =
    mode === 'apply' && configuredRuntimePath
      ? await loadRuntime(configuredRuntimePath)
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-news-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-news-platform-migration',
      })
    : undefined
  await Promise.all([client?.connect(), platformClient?.connect()])
  try {
    const repositoryRuntime =
      client && platformClient
        ? {
            assignmentVerifier:
              createPostgresAssignmentVerifier(platformClient),
            featureStateReader:
              createPostgresFeatureStateReader(platformClient),
            publicRoutesReader: createPostgresNewsPublicRoutesReader({
              tenantClient: client,
              platformClient,
              municipalityId: manifest.municipalityId,
              capturedAt: source.source.manifest.capturedAt,
            }),
          }
        : undefined
    const output = await runNewsMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      decisions,
      manifest,
      ...(client ? { client } : {}),
      ...(objectTransfer ? { objectTransfer } : {}),
      ...(runtime ?? repositoryRuntime ?? {}),
    })
    console.log(
      JSON.stringify(
        {
          status: output.result.status,
          manifestChecksum: output.result.scope.manifestChecksum,
          failure: migrationCliFailureSummary(output.result.failure),
          sourceChecksum: source.rawChecksum,
          sourceVersion: source.source.manifest.sourceVersion,
          sourceAdapter: output.plan.sourceAdapter,
          featureEnabled: output.plan.featureEnabled,
          coreAssignment: output.plan.coreAssignment,
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
          sourceCounts: output.plan.sourceCounts,
          statusCounts: output.plan.statusCounts,
          publicRoutes: output.plan.publicRoutes,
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
      error instanceof NewsImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'NEWS_IMPORT_FAILED',
            message: 'News migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
