import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { parseAppealsTransformDecisionsJson } from './appeals/appeals-decisions'
import { AppealsImportError } from './appeals/appeals-error'
import {
  type AppealsApplyRuntime,
  runAppealsMigration,
} from './appeals/appeals-migration'
import type { AppealsObjectTransfer } from './appeals/appeals-object-transfer'
import { parseAppealsSourceExportJson } from './appeals/appeals-source'
import { createPostgresAppealsApplyRuntime } from './appeals/postgres-appeals-runtime'
import {
  assertMigrationRuntimeShape,
  loadConfiguredMigrationObjectTransfer,
  loadMigrationRuntimeModule,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
  migrationRuntimeFactoryResult,
  readMigrationJson,
  requiredMigrationEnvironment,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import {
  createAppealsS3ObjectTransfer,
  createStoredObjectMetadataExists,
} from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new AppealsImportError(code, message)
const requiredEnvironment = (name: string): string =>
  requiredMigrationEnvironment(
    name,
    createError,
    'APPEALS_ENV_REQUIRED',
    'Appeals',
  )

const validRuntime = (value: unknown): value is AppealsApplyRuntime => {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  const target = candidate.target as Record<string, unknown> | undefined
  const checkpoints = target?.checkpoints as Record<string, unknown> | undefined
  const loader = target?.loader as Record<string, unknown> | undefined
  const inspector = candidate.inspector as Record<string, unknown> | undefined
  return (
    typeof checkpoints?.read === 'function' &&
    typeof loader?.commitBatch === 'function' &&
    typeof inspector?.readSnapshot === 'function' &&
    typeof candidate.platformLegacyRedirectWriter === 'function'
  )
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_APPEALS_MIGRATION_MODE === 'apply' ? 'apply' : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_APPEALS_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_APPEALS'
  ) {
    throw new AppealsImportError(
      'APPEALS_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_APPEALS_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_APPEALS',
    )
  }
  const [rawSource, rawDecisions] = await Promise.all([
    readFile(requiredEnvironment('DOSVIT_APPEALS_EXPORT_PATH'), 'utf8'),
    readFile(requiredEnvironment('DOSVIT_APPEALS_DECISIONS_PATH'), 'utf8'),
  ])
  const source = parseAppealsSourceExportJson(rawSource)
  const decisions = parseAppealsTransformDecisionsJson(rawDecisions)
  const manifest = parseMigrationManifest(
    await readMigrationJson(
      requiredEnvironment('DOSVIT_APPEALS_MANIFEST_PATH'),
      'manifest',
      createError,
      'APPEALS_INPUT_UNREADABLE',
      'Appeals',
    ),
  )
  const hasObjects = source.source.records.files.some(
    ({ sourceObject }) => sourceObject !== null,
  )
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_APPEALS_TENANT_DATABASE_URL')
      : undefined
  const configuredRuntimePath =
    process.env.DOSVIT_APPEALS_RUNTIME_MODULE_PATH?.trim()
  const platformUrl =
    mode === 'apply' && !configuredRuntimePath
      ? requiredEnvironment('DOSVIT_PLATFORM_DATABASE_URL')
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-appeals-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-appeals-platform-migration',
      })
    : undefined
  await Promise.all([client?.connect(), platformClient?.connect()])
  try {
    const objectTransfer = hasObjects
      ? await loadConfiguredMigrationObjectTransfer<AppealsObjectTransfer>({
          modulePath:
            process.env.DOSVIT_APPEALS_OBJECT_TRANSFER_MODULE_PATH?.trim(),
          factoryName: 'createAppealsObjectTransfer',
          createRepositoryTransfer: () =>
            createAppealsS3ObjectTransfer({
              environment: process.env,
              ...(client
                ? { metadataExists: createStoredObjectMetadataExists(client) }
                : {}),
            }),
          createError,
          code: 'APPEALS_RUNTIME_MODULE_INVALID',
          feature: 'Appeals',
        })
      : undefined
    let runtime: AppealsApplyRuntime | undefined
    if (mode === 'apply' && configuredRuntimePath) {
      const module = await loadMigrationRuntimeModule(
        configuredRuntimePath,
        createError,
        'APPEALS_RUNTIME_MODULE_INVALID',
        'Appeals',
      )
      const candidate = await migrationRuntimeFactoryResult(
        module,
        'createAppealsApplyRuntime',
        createError,
        'APPEALS_RUNTIME_MODULE_INVALID',
        'Appeals',
        { client, manifest, source, objectTransfer },
      )
      assertMigrationRuntimeShape({
        runtime: candidate,
        methods: ['assertMunicipality'],
        createError,
        code: 'APPEALS_RUNTIME_MODULE_INVALID',
        feature: 'Appeals',
      })
      if (!validRuntime(candidate)) {
        throw new AppealsImportError(
          'APPEALS_RUNTIME_MODULE_INVALID',
          'Appeals runtime factory returned an invalid target or inspector',
        )
      }
      runtime = candidate
    }
    const output = await runAppealsMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      decisions,
      manifest,
      ...(runtime ? { runtime } : {}),
      ...(!runtime && client && platformClient
        ? {
            runtimeFactory: async (runtimeInput) =>
              createPostgresAppealsApplyRuntime({
                tenantClient: client,
                platformClient,
                runtime: runtimeInput,
              }),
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
          dimensionCounts: output.plan.dimensionCounts,
          publicRoutes: output.plan.publicRoutes,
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
      error instanceof AppealsImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'APPEALS_IMPORT_FAILED',
            message: 'Appeals migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
