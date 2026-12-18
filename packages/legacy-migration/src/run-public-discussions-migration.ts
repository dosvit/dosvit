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
import { createPostgresPublicDiscussionsRoutesReader } from './postgres-feature-runtime'
import {
  createPostgresAssignmentVerifier,
  createPostgresFeatureStateReader,
} from './postgres-platform-runtime'
import { parsePublicDiscussionsTransformDecisions } from './public-discussions/public-discussions-decisions'
import { PublicDiscussionsImportError } from './public-discussions/public-discussions-error'
import {
  type PublicDiscussionsAssignmentVerifier,
  type PublicDiscussionsFeatureStateReader,
  runPublicDiscussionsMigration,
} from './public-discussions/public-discussions-migration'
import type { PublicDiscussionsObjectTransfer } from './public-discussions/public-discussions-object-transfer'
import { parsePublicDiscussionsSourceExportJson } from './public-discussions/public-discussions-source'
import { createPublicDiscussionsS3ObjectTransfer } from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new PublicDiscussionsImportError(code, message)

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_ENV_REQUIRED',
      `Required Public Discussions migration variable is missing: ${name}`,
    )
  }
  return value
}

const readJson = async (path: string, kind: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as unknown
  } catch {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_INPUT_UNREADABLE',
      `Public Discussions ${kind} is not readable JSON`,
    )
  }
}

const loadModule = async (
  modulePath: string,
): Promise<Record<string, unknown>> => {
  if (!isAbsolute(modulePath)) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_RUNTIME_MODULE_INVALID',
      'Public Discussions runtime module path must be absolute',
    )
  }
  try {
    return (await import(pathToFileURL(modulePath).href)) as Record<
      string,
      unknown
    >
  } catch {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_RUNTIME_MODULE_UNREADABLE',
      'Public Discussions runtime module could not be loaded',
    )
  }
}

const factoryResult = async (
  module: Record<string, unknown>,
  exportName: string,
): Promise<unknown> => {
  const factory = module[exportName]
  if (typeof factory !== 'function') {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_RUNTIME_MODULE_INVALID',
      `Public Discussions runtime module must export ${exportName}`,
    )
  }
  return factory()
}

const loadRuntime = async (modulePath: string) => {
  const module = await loadModule(modulePath)
  const [assignmentVerifier, featureStateReader, publicRoutesReader] =
    await Promise.all([
      factoryResult(module, 'createPublicDiscussionsAssignmentVerifier'),
      factoryResult(module, 'createPublicDiscussionsFeatureStateReader'),
      factoryResult(module, 'createPublicDiscussionsPublicRoutesReader'),
    ])
  if (
    typeof assignmentVerifier !== 'function' ||
    typeof featureStateReader !== 'function' ||
    typeof publicRoutesReader !== 'function'
  ) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_RUNTIME_MODULE_INVALID',
      'Public Discussions runtime factories must each return a function',
    )
  }
  return {
    assignmentVerifier:
      assignmentVerifier as PublicDiscussionsAssignmentVerifier,
    featureStateReader:
      featureStateReader as PublicDiscussionsFeatureStateReader,
    publicRoutesReader: publicRoutesReader as () => Promise<readonly string[]>,
  }
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_PUBLIC_DISCUSSIONS_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_PUBLIC_DISCUSSIONS_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_PUBLIC_DISCUSSIONS'
  ) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_PUBLIC_DISCUSSIONS_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_PUBLIC_DISCUSSIONS',
    )
  }
  const source = parsePublicDiscussionsSourceExportJson(
    await readFile(
      requiredEnvironment('DOSVIT_PUBLIC_DISCUSSIONS_EXPORT_PATH'),
      'utf8',
    ),
  )
  const decisions = parsePublicDiscussionsTransformDecisions(
    await readJson(
      requiredEnvironment('DOSVIT_PUBLIC_DISCUSSIONS_DECISIONS_PATH'),
      'decisions',
    ),
  )
  const manifest = parseMigrationManifest(
    await readJson(
      requiredEnvironment('DOSVIT_PUBLIC_DISCUSSIONS_MANIFEST_PATH'),
      'manifest',
    ),
  )
  const hasObjects = source.source.records.inlineAssets.length > 0
  const objectTransfer =
    hasObjects || mode === 'apply'
      ? await loadConfiguredMigrationObjectTransfer<PublicDiscussionsObjectTransfer>(
          {
            modulePath:
              process.env.DOSVIT_PUBLIC_DISCUSSIONS_OBJECT_TRANSFER_MODULE_PATH?.trim(),
            factoryName: 'createPublicDiscussionsObjectTransfer',
            createRepositoryTransfer: () =>
              createPublicDiscussionsS3ObjectTransfer({
                environment: process.env,
              }),
            createError,
            code: 'PUBLIC_DISCUSSIONS_RUNTIME_MODULE_INVALID',
            feature: 'Public Discussions',
            copierMethods: ['inspect', 'copy', 'remove', 'inventory'],
          },
        )
      : undefined
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_PUBLIC_DISCUSSIONS_TENANT_DATABASE_URL')
      : undefined
  const configuredRuntimePath =
    process.env.DOSVIT_PUBLIC_DISCUSSIONS_RUNTIME_MODULE_PATH?.trim()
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
        application_name: 'dosvit-public-discussions-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-public-discussions-platform-migration',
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
            publicRoutesReader: createPostgresPublicDiscussionsRoutesReader({
              tenantClient: client,
              platformClient,
              municipalityId: manifest.municipalityId,
            }),
          }
        : undefined
    const output = await runPublicDiscussionsMigration({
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
          counters: output.plan.counterEvidence,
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
      error instanceof PublicDiscussionsImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'PUBLIC_DISCUSSIONS_IMPORT_FAILED',
            message:
              'Public Discussions migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
