import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { parseJobsTransformDecisionsJson } from './jobs/jobs-decisions'
import { JobsImportError } from './jobs/jobs-error'
import { type JobsApplyRuntime, runJobsMigration } from './jobs/jobs-migration'
import type { JobsObjectTransfer } from './jobs/jobs-object-transfer'
import { parseJobsSourceExportJson } from './jobs/jobs-source'
import { createPostgresJobsApplyRuntime } from './jobs/postgres-jobs-runtime'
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
  createJobsS3ObjectTransfer,
  createStoredObjectMetadataExists,
} from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new JobsImportError(code, message)
const requiredEnvironment = (name: string): string =>
  requiredMigrationEnvironment(name, createError, 'JOBS_ENV_REQUIRED', 'Jobs')

const validRuntime = (value: unknown): value is JobsApplyRuntime => {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  const target = candidate.target as Record<string, unknown> | undefined
  const checkpoints = target?.checkpoints as Record<string, unknown> | undefined
  const loader = target?.loader as Record<string, unknown> | undefined
  const inspector = candidate.inspector as Record<string, unknown> | undefined
  return (
    typeof checkpoints?.read === 'function' &&
    typeof loader?.commitBatch === 'function' &&
    typeof inspector?.readSnapshot === 'function'
  )
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_JOBS_MIGRATION_MODE === 'apply' ? 'apply' : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_JOBS_APPLY_CONFIRM !== 'IMPORT_ONE_MUNICIPALITY_JOBS'
  ) {
    throw new JobsImportError(
      'JOBS_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_JOBS_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_JOBS',
    )
  }
  const [rawSource, rawDecisions] = await Promise.all([
    readFile(requiredEnvironment('DOSVIT_JOBS_EXPORT_PATH'), 'utf8'),
    readFile(requiredEnvironment('DOSVIT_JOBS_DECISIONS_PATH'), 'utf8'),
  ])
  const source = parseJobsSourceExportJson(rawSource)
  const decisions = parseJobsTransformDecisionsJson(rawDecisions)
  const manifest = parseMigrationManifest(
    await readMigrationJson(
      requiredEnvironment('DOSVIT_JOBS_MANIFEST_PATH'),
      'manifest',
      createError,
      'JOBS_INPUT_UNREADABLE',
      'Jobs',
    ),
  )
  const hasObjects = source.source.records.files.some(
    ({ sourceObject }) => sourceObject !== null,
  )
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_JOBS_TENANT_DATABASE_URL')
      : undefined
  const configuredRuntimePath =
    process.env.DOSVIT_JOBS_RUNTIME_MODULE_PATH?.trim()
  const platformUrl =
    mode === 'apply' && !configuredRuntimePath
      ? requiredEnvironment('DOSVIT_PLATFORM_DATABASE_URL')
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-jobs-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-jobs-platform-migration',
      })
    : undefined
  await Promise.all([client?.connect(), platformClient?.connect()])
  try {
    const objectTransfer = hasObjects
      ? await loadConfiguredMigrationObjectTransfer<JobsObjectTransfer>({
          modulePath:
            process.env.DOSVIT_JOBS_OBJECT_TRANSFER_MODULE_PATH?.trim(),
          factoryName: 'createJobsObjectTransfer',
          createRepositoryTransfer: () =>
            createJobsS3ObjectTransfer({
              environment: process.env,
              ...(client
                ? { metadataExists: createStoredObjectMetadataExists(client) }
                : {}),
            }),
          createError,
          code: 'JOBS_RUNTIME_MODULE_INVALID',
          feature: 'Jobs',
        })
      : undefined
    let runtime: JobsApplyRuntime | undefined
    if (mode === 'apply' && configuredRuntimePath) {
      const module = await loadMigrationRuntimeModule(
        configuredRuntimePath,
        createError,
        'JOBS_RUNTIME_MODULE_INVALID',
        'Jobs',
      )
      const candidate = await migrationRuntimeFactoryResult(
        module,
        'createJobsApplyRuntime',
        createError,
        'JOBS_RUNTIME_MODULE_INVALID',
        'Jobs',
        { client, manifest, source, objectTransfer },
      )
      assertMigrationRuntimeShape({
        runtime: candidate,
        methods: [
          'assertMunicipality',
          'assertFeatureAssignment',
          'assertReferences',
        ],
        createError,
        code: 'JOBS_RUNTIME_MODULE_INVALID',
        feature: 'Jobs',
      })
      if (!validRuntime(candidate)) {
        throw new JobsImportError(
          'JOBS_RUNTIME_MODULE_INVALID',
          'Jobs runtime factory returned an invalid target or inspector',
        )
      }
      runtime = candidate
    }
    const output = await runJobsMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      decisions,
      manifest,
      ...(runtime ? { runtime } : {}),
      ...(!runtime && client && platformClient
        ? {
            runtimeFactory: async (runtimeInput) =>
              createPostgresJobsApplyRuntime({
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
          rolloutHistory: output.plan.rolloutHistory,
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
          dimensionCounts: output.plan.dimensionCounts,
          dispositionCounts: output.plan.dispositionCounts,
          sourceCounts: output.plan.sourceCounts,
          publicRoutes: output.plan.publicRoutes,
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
      error instanceof JobsImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'JOBS_IMPORT_FAILED',
            message: 'Jobs migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
