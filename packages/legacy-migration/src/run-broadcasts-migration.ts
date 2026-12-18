import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { parseBroadcastsTransformDecisionsJson } from './broadcasts/broadcasts-decisions'
import { BroadcastsImportError } from './broadcasts/broadcasts-error'
import {
  type BroadcastsAssignmentVerifier,
  type BroadcastsFeatureStateReader,
  runBroadcastsMigration,
} from './broadcasts/broadcasts-migration'
import type { BroadcastsObjectTransfer } from './broadcasts/broadcasts-object-transfer'
import { parseBroadcastsSourceExportJson } from './broadcasts/broadcasts-source'
import {
  loadConfiguredMigrationObjectTransfer,
  loadMigrationRuntimeModule,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
  migrationRuntimeFactoryResult,
  readMigrationJson,
  requiredMigrationEnvironment,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import { syncPlatformLegacyRedirects } from './platform-legacy-redirects'
import {
  createPostgresAssignmentVerifier,
  createPostgresFeatureStateReader,
} from './postgres-platform-runtime'
import {
  createBroadcastsS3ObjectTransfer,
  createStoredObjectMetadataExists,
} from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new BroadcastsImportError(code, message)
const requiredEnvironment = (name: string): string =>
  requiredMigrationEnvironment(
    name,
    createError,
    'BROADCASTS_ENV_REQUIRED',
    'Broadcasts',
  )

const loadRuntime = async (modulePath: string) => {
  const module = await loadMigrationRuntimeModule(
    modulePath,
    createError,
    'BROADCASTS_RUNTIME_MODULE_INVALID',
    'Broadcasts',
  )
  const [assignmentVerifier, featureStateReader, publicRoutesReader] =
    await Promise.all([
      migrationRuntimeFactoryResult(
        module,
        'createBroadcastsAssignmentVerifier',
        createError,
        'BROADCASTS_RUNTIME_MODULE_INVALID',
        'Broadcasts',
      ),
      migrationRuntimeFactoryResult(
        module,
        'createBroadcastsFeatureStateReader',
        createError,
        'BROADCASTS_RUNTIME_MODULE_INVALID',
        'Broadcasts',
      ),
      migrationRuntimeFactoryResult(
        module,
        'createBroadcastsPublicRoutesReader',
        createError,
        'BROADCASTS_RUNTIME_MODULE_INVALID',
        'Broadcasts',
      ),
    ])
  if (
    typeof assignmentVerifier !== 'function' ||
    typeof featureStateReader !== 'function' ||
    typeof publicRoutesReader !== 'function'
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_RUNTIME_MODULE_INVALID',
      'Broadcasts runtime factories must each return a function',
    )
  }
  return {
    assignmentVerifier: assignmentVerifier as BroadcastsAssignmentVerifier,
    featureStateReader: featureStateReader as BroadcastsFeatureStateReader,
    publicRoutesReader: publicRoutesReader as () => Promise<readonly string[]>,
  }
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_BROADCASTS_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_BROADCASTS_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_BROADCASTS'
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_BROADCASTS_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_BROADCASTS',
    )
  }
  const [rawSource, rawDecisions] = await Promise.all([
    readFile(requiredEnvironment('DOSVIT_BROADCASTS_EXPORT_PATH'), 'utf8'),
    readFile(requiredEnvironment('DOSVIT_BROADCASTS_DECISIONS_PATH'), 'utf8'),
  ])
  const source = parseBroadcastsSourceExportJson(rawSource)
  const decisions = parseBroadcastsTransformDecisionsJson(rawDecisions)
  const manifest = parseMigrationManifest(
    await readMigrationJson(
      requiredEnvironment('DOSVIT_BROADCASTS_MANIFEST_PATH'),
      'manifest',
      createError,
      'BROADCASTS_INPUT_UNREADABLE',
      'Broadcasts',
    ),
  )
  const hasObjects = source.source.records.files.some(
    ({ sourceObject }) => sourceObject !== null,
  )
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_BROADCASTS_TENANT_DATABASE_URL')
      : undefined
  const platformUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_PLATFORM_DATABASE_URL')
      : undefined
  const configuredRuntimePath =
    process.env.DOSVIT_BROADCASTS_RUNTIME_MODULE_PATH?.trim()
  const runtime =
    mode === 'apply' && configuredRuntimePath
      ? await loadRuntime(configuredRuntimePath)
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-broadcasts-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-broadcasts-platform-redirect-migration',
      })
    : undefined
  await Promise.all([client?.connect(), platformClient?.connect()])
  try {
    const objectTransfer = hasObjects
      ? await loadConfiguredMigrationObjectTransfer<BroadcastsObjectTransfer>({
          modulePath:
            process.env.DOSVIT_BROADCASTS_OBJECT_TRANSFER_MODULE_PATH?.trim(),
          factoryName: 'createBroadcastsObjectTransfer',
          createRepositoryTransfer: () =>
            createBroadcastsS3ObjectTransfer({
              environment: process.env,
              ...(client
                ? { metadataExists: createStoredObjectMetadataExists(client) }
                : {}),
            }),
          createError,
          code: 'BROADCASTS_RUNTIME_MODULE_INVALID',
          feature: 'Broadcasts',
        })
      : undefined
    const output = await runBroadcastsMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      decisions,
      manifest,
      ...(client ? { client } : {}),
      ...(runtime ??
        (platformClient
          ? {
              assignmentVerifier:
                createPostgresAssignmentVerifier(platformClient),
              featureStateReader:
                createPostgresFeatureStateReader(platformClient),
            }
          : {})),
      ...(objectTransfer ? { objectTransfer } : {}),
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
          sourceVersion: source.source.manifest.sourceVersion,
          sourceAdapter: output.plan.sourceAdapter,
          featureEnabled: output.plan.featureEnabled,
          coreAssignment: output.plan.coreAssignment,
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
          sourceCounts: output.plan.sourceCounts,
          statusCounts: output.plan.statusCounts,
          kindCounts: output.plan.kindCounts,
          pinCounts: output.plan.pinCounts,
          publicRoutes: output.plan.publicRoutes,
          legacyRedirects: {
            planned: output.plan.legacyRedirects.length,
            ...output.legacyRedirects,
          },
          references: output.plan.references,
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
      error instanceof BroadcastsImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'BROADCASTS_IMPORT_FAILED',
            message:
              'Broadcasts migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
