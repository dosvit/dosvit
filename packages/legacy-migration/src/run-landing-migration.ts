import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import { landingContributionDefinitions } from '@dosvit/landing/contributions'

import { Client } from 'pg'
import { parseLandingTransformDecisions } from './landing/landing-decisions'
import { LandingImportError } from './landing/landing-error'
import {
  type LandingAssignmentVerifier,
  type LandingPlatformStateReader,
  runLandingMigration,
} from './landing/landing-migration'
import type { LandingObjectTransfer } from './landing/landing-object-transfer'
import { parseLandingSourceExportJson } from './landing/landing-source'
import { retainedFeatureMigrationKeys } from './migration-catalog-schema'
import {
  loadConfiguredMigrationObjectTransfer,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import {
  createPostgresAssignmentVerifier,
  createPostgresLandingPublicRoutesReader,
  readPostgresLandingPlatformState,
} from './postgres-platform-runtime'
import { createLandingS3ObjectTransfer } from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new LandingImportError(code, message)

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new LandingImportError(
      'LANDING_ENV_REQUIRED',
      `Required Landing migration variable is missing: ${name}`,
    )
  }
  return value
}

const readJson = async (path: string, kind: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as unknown
  } catch {
    throw new LandingImportError(
      'LANDING_INPUT_UNREADABLE',
      `Landing ${kind} is not readable JSON`,
    )
  }
}

const loadModule = async (
  modulePath: string,
): Promise<Record<string, unknown>> => {
  if (!isAbsolute(modulePath)) {
    throw new LandingImportError(
      'LANDING_RUNTIME_MODULE_INVALID',
      'Landing runtime module path must be absolute',
    )
  }
  try {
    return (await import(pathToFileURL(modulePath).href)) as Record<
      string,
      unknown
    >
  } catch {
    throw new LandingImportError(
      'LANDING_RUNTIME_MODULE_UNREADABLE',
      'Landing runtime module could not be loaded',
    )
  }
}

const factoryResult = async (
  module: Record<string, unknown>,
  exportName: string,
): Promise<unknown> => {
  const factory = module[exportName]
  if (typeof factory !== 'function') {
    throw new LandingImportError(
      'LANDING_RUNTIME_MODULE_INVALID',
      `Landing runtime module must export ${exportName}`,
    )
  }
  return factory()
}

const loadRuntime = async (modulePath: string) => {
  const module = await loadModule(modulePath)
  const [assignmentVerifier, platformStateReader, publicRoutesReader] =
    await Promise.all([
      factoryResult(module, 'createLandingAssignmentVerifier'),
      factoryResult(module, 'createLandingPlatformStateReader'),
      factoryResult(module, 'createLandingPublicRoutesReader'),
    ])
  if (
    typeof assignmentVerifier !== 'function' ||
    typeof platformStateReader !== 'function' ||
    typeof publicRoutesReader !== 'function'
  ) {
    throw new LandingImportError(
      'LANDING_RUNTIME_MODULE_INVALID',
      'Landing runtime factories must each return a function',
    )
  }
  return {
    assignmentVerifier: assignmentVerifier as LandingAssignmentVerifier,
    platformStateReader: platformStateReader as LandingPlatformStateReader,
    publicRoutesReader: publicRoutesReader as () => Promise<readonly string[]>,
  }
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_LANDING_MIGRATION_MODE === 'apply' ? 'apply' : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_LANDING_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_LANDING'
  ) {
    throw new LandingImportError(
      'LANDING_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_LANDING_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_LANDING',
    )
  }
  const source = parseLandingSourceExportJson(
    await readFile(requiredEnvironment('DOSVIT_LANDING_EXPORT_PATH'), 'utf8'),
  )
  const decisions = parseLandingTransformDecisions(
    await readJson(
      requiredEnvironment('DOSVIT_LANDING_DECISIONS_PATH'),
      'decisions',
    ),
  )
  const manifest = parseMigrationManifest(
    await readJson(
      requiredEnvironment('DOSVIT_LANDING_MANIFEST_PATH'),
      'manifest',
    ),
  )
  const objectTransfer =
    await loadConfiguredMigrationObjectTransfer<LandingObjectTransfer>({
      modulePath:
        process.env.DOSVIT_LANDING_OBJECT_TRANSFER_MODULE_PATH?.trim(),
      factoryName: 'createLandingObjectTransfer',
      createRepositoryTransfer: () =>
        createLandingS3ObjectTransfer({ environment: process.env }),
      createError,
      code: 'LANDING_RUNTIME_MODULE_INVALID',
      feature: 'Landing',
      copierMethods: ['inspect', 'copy', 'remove'],
    })
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_LANDING_TENANT_DATABASE_URL')
      : undefined
  const configuredRuntimePath =
    process.env.DOSVIT_LANDING_RUNTIME_MODULE_PATH?.trim()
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
        application_name: 'dosvit-landing-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-landing-platform-migration',
      })
    : undefined
  await Promise.all([client?.connect(), platformClient?.connect()])
  try {
    const repositoryRuntime = platformClient
      ? {
          assignmentVerifier: createPostgresAssignmentVerifier(platformClient),
          platformStateReader: (input: {
            readonly municipalityId: string
            readonly featureKey: 'landing'
          }) =>
            readPostgresLandingPlatformState(platformClient, {
              ...input,
              compiledFeatureKeys: [
                ...retainedFeatureMigrationKeys,
                'municipality-profile',
              ],
              compiledContributionKeys: landingContributionDefinitions.map(
                ({ key }) => key,
              ),
            }),
          publicRoutesReader: createPostgresLandingPublicRoutesReader({
            client: platformClient,
            municipalityId: manifest.municipalityId,
          }),
        }
      : undefined
    const output = await runLandingMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      decisions,
      manifest,
      objectTransfer,
      ...(client ? { client } : {}),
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
          coreRouting: output.plan.coreRouting,
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
          sourceCounts: output.plan.sourceCounts,
          statusCounts: output.plan.statusCounts,
          placementCounts: output.plan.placementCounts,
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
      error instanceof LandingImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'LANDING_IMPORT_FAILED',
            message: 'Landing migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
