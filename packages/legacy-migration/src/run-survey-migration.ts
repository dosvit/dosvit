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
import {
  createPostgresSurveyActorVerifier,
  createPostgresSurveyRouteInventoryReader,
} from './postgres-feature-runtime'
import {
  createPostgresAssignmentVerifier,
  createPostgresFeatureStateReader,
} from './postgres-platform-runtime'
import { createSurveyS3ObjectTransfer } from './s3-object-transfer/feature-object-transfer-factories'
import { parseSurveyTransformDecisions } from './survey/survey-decisions'
import { SurveyImportError } from './survey/survey-error'
import {
  runSurveyMigration,
  type SurveyActorVerifier,
  type SurveyAssignmentVerifier,
  type SurveyFeatureStateReader,
} from './survey/survey-migration'
import type { SurveyObjectTransfer } from './survey/survey-object-transfer'
import type { SurveyRouteInventory } from './survey/survey-reconciliation'
import { parseSurveySourceExportJson } from './survey/survey-source'

const createError = (code: string, message: string): Error =>
  new SurveyImportError(code, message)

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new SurveyImportError(
      'SURVEY_ENV_REQUIRED',
      `Required Survey migration variable is missing: ${name}`,
    )
  }
  return value
}

const readJson = async (path: string, kind: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as unknown
  } catch {
    throw new SurveyImportError(
      'SURVEY_INPUT_UNREADABLE',
      `Survey ${kind} is not readable JSON`,
    )
  }
}

const loadModule = async (
  modulePath: string,
): Promise<Record<string, unknown>> => {
  if (!isAbsolute(modulePath)) {
    throw new SurveyImportError(
      'SURVEY_RUNTIME_MODULE_INVALID',
      'Survey runtime module path must be absolute',
    )
  }
  try {
    return (await import(pathToFileURL(modulePath).href)) as Record<
      string,
      unknown
    >
  } catch {
    throw new SurveyImportError(
      'SURVEY_RUNTIME_MODULE_UNREADABLE',
      'Survey runtime module could not be loaded',
    )
  }
}

const factoryResult = async (
  module: Record<string, unknown>,
  exportName: string,
): Promise<unknown> => {
  const factory = module[exportName]
  if (typeof factory !== 'function') {
    throw new SurveyImportError(
      'SURVEY_RUNTIME_MODULE_INVALID',
      `Survey runtime module must export ${exportName}`,
    )
  }
  return factory()
}

const loadRuntime = async (modulePath: string) => {
  const module = await loadModule(modulePath)
  const [assignmentVerifier, featureStateReader, actorVerifier, routeReader] =
    await Promise.all([
      factoryResult(module, 'createSurveyAssignmentVerifier'),
      factoryResult(module, 'createSurveyFeatureStateReader'),
      factoryResult(module, 'createSurveyActorVerifier'),
      factoryResult(module, 'createSurveyRouteInventoryReader'),
    ])
  if (
    typeof assignmentVerifier !== 'function' ||
    typeof featureStateReader !== 'function' ||
    typeof actorVerifier !== 'function' ||
    typeof routeReader !== 'function'
  ) {
    throw new SurveyImportError(
      'SURVEY_RUNTIME_MODULE_INVALID',
      'Survey runtime factories must each return a function',
    )
  }
  return {
    assignmentVerifier: assignmentVerifier as SurveyAssignmentVerifier,
    featureStateReader: featureStateReader as SurveyFeatureStateReader,
    actorVerifier: actorVerifier as SurveyActorVerifier,
    routeInventoryReader: routeReader as () => Promise<SurveyRouteInventory>,
  }
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_SURVEY_MIGRATION_MODE === 'apply' ? 'apply' : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_SURVEY_APPLY_CONFIRM !== 'IMPORT_ONE_MUNICIPALITY_SURVEY'
  ) {
    throw new SurveyImportError(
      'SURVEY_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_SURVEY_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_SURVEY',
    )
  }
  const source = parseSurveySourceExportJson(
    await readFile(requiredEnvironment('DOSVIT_SURVEY_EXPORT_PATH'), 'utf8'),
  )
  const decisions = parseSurveyTransformDecisions(
    await readJson(
      requiredEnvironment('DOSVIT_SURVEY_DECISIONS_PATH'),
      'decisions',
    ),
  )
  const manifest = parseMigrationManifest(
    await readJson(
      requiredEnvironment('DOSVIT_SURVEY_MANIFEST_PATH'),
      'manifest',
    ),
  )
  const hasObjects = source.source.records.files.some(
    ({ sourceObject }) => sourceObject !== null,
  )
  const objectTransfer =
    hasObjects || mode === 'apply'
      ? await loadConfiguredMigrationObjectTransfer<SurveyObjectTransfer>({
          modulePath:
            process.env.DOSVIT_SURVEY_OBJECT_TRANSFER_MODULE_PATH?.trim(),
          factoryName: 'createSurveyObjectTransfer',
          createRepositoryTransfer: () =>
            createSurveyS3ObjectTransfer({ environment: process.env }),
          createError,
          code: 'SURVEY_RUNTIME_MODULE_INVALID',
          feature: 'Survey',
          copierMethods: ['inspect', 'copy', 'remove', 'inventory'],
        })
      : undefined
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_SURVEY_TENANT_DATABASE_URL')
      : undefined
  const configuredRuntimePath =
    process.env.DOSVIT_SURVEY_RUNTIME_MODULE_PATH?.trim()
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
        application_name: 'dosvit-survey-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-survey-platform-migration',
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
            actorVerifier: createPostgresSurveyActorVerifier({
              tenantClient: client,
              platformClient,
            }),
            routeInventoryReader: createPostgresSurveyRouteInventoryReader({
              tenantClient: client,
              platformClient,
              municipalityId: manifest.municipalityId,
              capturedAt: source.source.manifest.capturedAt,
            }),
          }
        : undefined
    const output = await runSurveyMigration({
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
          lifecycleCounts: output.plan.lifecycleCounts,
          publicRoutes: output.plan.publicRoutes,
          legacyRoutes: output.plan.legacyRoutes,
          actorReferenceCount: output.plan.actors.length,
          documentReferenceCount: output.plan.documents.length,
          objectTransfer: {
            verified: output.objectTransfer.verified,
            copied: output.objectTransfer.copied,
            replacedOrphans: output.objectTransfer.replacedOrphans,
            unchanged: output.objectTransfer.unchanged,
          },
          issues: output.plan.issues.map(
            ({ severity, code, entityType, message }) => ({
              severity,
              code,
              entityType,
              message,
            }),
          ),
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
      error instanceof SurveyImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'SURVEY_IMPORT_FAILED',
            message: 'Survey migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
