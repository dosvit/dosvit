import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Client } from 'pg'
import { parseCommunityStructureTransformDecisions } from './community-structure/community-structure-decisions'
import { CommunityStructureImportError } from './community-structure/community-structure-error'
import {
  type CommunityStructureAssignmentVerifier,
  type CommunityStructureFeatureStateReader,
  runCommunityStructureMigration,
} from './community-structure/community-structure-migration'
import type { CommunityStructureObjectTransfer } from './community-structure/community-structure-object-transfer'
import { parseCommunityStructureSourceExportJson } from './community-structure/community-structure-source'
import {
  loadConfiguredMigrationObjectTransfer,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import {
  createPostgresAssignmentVerifier,
  createPostgresFeatureStateReader,
  createPostgresStaticPublicRoutesReader,
} from './postgres-platform-runtime'
import { createCommunityStructureS3ObjectTransfer } from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new CommunityStructureImportError(code, message)

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_ENV_REQUIRED',
      `Required Community Structure migration variable is missing: ${name}`,
    )
  }
  return value
}

const readJson = async (path: string, kind: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as unknown
  } catch {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_INPUT_UNREADABLE',
      `Community Structure ${kind} is not readable JSON`,
    )
  }
}

export type CommunityStructureMigrationRuntime = {
  readonly assignmentVerifier: CommunityStructureAssignmentVerifier
  readonly featureStateReader: CommunityStructureFeatureStateReader
  readonly publicRoutesReader: () => Promise<readonly string[]>
  readonly objectTransfer?: CommunityStructureObjectTransfer | undefined
}

const validObjectTransfer = (
  value: unknown,
): value is CommunityStructureObjectTransfer => {
  if (typeof value !== 'object' || value === null) return false
  const transfer = value as Record<string, unknown>
  const reader = transfer.reader as Record<string, unknown> | undefined
  const copier = transfer.copier as Record<string, unknown> | undefined
  return (
    typeof reader?.read === 'function' &&
    typeof copier?.inspect === 'function' &&
    typeof copier.copy === 'function' &&
    typeof copier.remove === 'function' &&
    typeof copier.inventory === 'function'
  )
}

const loadRuntime = async (
  modulePath: string,
): Promise<CommunityStructureMigrationRuntime> => {
  if (!isAbsolute(modulePath)) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_RUNTIME_MODULE_INVALID',
      'Community Structure runtime module path must be absolute',
    )
  }
  let module: Record<string, unknown>
  try {
    module = (await import(pathToFileURL(modulePath).href)) as Record<
      string,
      unknown
    >
  } catch {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_RUNTIME_MODULE_UNREADABLE',
      'Community Structure runtime module could not be loaded',
    )
  }
  const factory = module.createCommunityStructureMigrationRuntime
  if (typeof factory !== 'function') {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_RUNTIME_MODULE_INVALID',
      'Runtime module must export createCommunityStructureMigrationRuntime',
    )
  }
  const runtime: unknown = await factory()
  if (
    typeof runtime !== 'object' ||
    runtime === null ||
    !('assignmentVerifier' in runtime) ||
    typeof runtime.assignmentVerifier !== 'function' ||
    !('featureStateReader' in runtime) ||
    typeof runtime.featureStateReader !== 'function' ||
    !('publicRoutesReader' in runtime) ||
    typeof runtime.publicRoutesReader !== 'function' ||
    ('objectTransfer' in runtime &&
      runtime.objectTransfer !== undefined &&
      !validObjectTransfer(runtime.objectTransfer))
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_RUNTIME_MODULE_INVALID',
      'Runtime factory returned an invalid assignment/feature/routes boundary',
    )
  }
  return runtime as CommunityStructureMigrationRuntime
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_COMMUNITY_STRUCTURE_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_COMMUNITY_STRUCTURE_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_COMMUNITY_STRUCTURE'
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_COMMUNITY_STRUCTURE_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_COMMUNITY_STRUCTURE',
    )
  }
  const source = parseCommunityStructureSourceExportJson(
    await readFile(
      requiredEnvironment('DOSVIT_COMMUNITY_STRUCTURE_EXPORT_PATH'),
      'utf8',
    ),
  )
  const decisions = parseCommunityStructureTransformDecisions(
    await readJson(
      requiredEnvironment('DOSVIT_COMMUNITY_STRUCTURE_DECISIONS_PATH'),
      'decisions',
    ),
  )
  const manifest = parseMigrationManifest(
    await readJson(
      requiredEnvironment('DOSVIT_COMMUNITY_STRUCTURE_MANIFEST_PATH'),
      'manifest',
    ),
  )
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_COMMUNITY_STRUCTURE_TENANT_DATABASE_URL')
      : undefined
  const configuredRuntimePath =
    process.env.DOSVIT_COMMUNITY_STRUCTURE_RUNTIME_MODULE_PATH?.trim()
  const platformUrl =
    mode === 'apply' && !configuredRuntimePath
      ? requiredEnvironment('DOSVIT_PLATFORM_DATABASE_URL')
      : undefined
  const runtime = configuredRuntimePath
    ? await loadRuntime(configuredRuntimePath)
    : undefined
  const hasObjects = source.source.records.files.some(
    ({ sourceObject }) => sourceObject !== null,
  )
  const objectTransfer =
    hasObjects || mode === 'apply'
      ? await loadConfiguredMigrationObjectTransfer<CommunityStructureObjectTransfer>(
          {
            modulePath:
              process.env.DOSVIT_COMMUNITY_STRUCTURE_OBJECT_TRANSFER_MODULE_PATH?.trim(),
            factoryName: 'createCommunityStructureObjectTransfer',
            createRepositoryTransfer: () =>
              runtime?.objectTransfer ??
              createCommunityStructureS3ObjectTransfer({
                environment: process.env,
              }),
            createError,
            code: 'COMMUNITY_STRUCTURE_RUNTIME_MODULE_INVALID',
            feature: 'Community Structure',
            copierMethods: ['inspect', 'copy', 'remove', 'inventory'],
          },
        )
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-community-structure-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-community-structure-platform-migration',
      })
    : undefined
  await Promise.all([client?.connect(), platformClient?.connect()])
  try {
    const output = await runCommunityStructureMigration({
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
              publicRoutesReader: createPostgresStaticPublicRoutesReader({
                client: platformClient,
                municipalityId: manifest.municipalityId,
                featureKey: 'community-structure',
                enabledRoutes: [
                  '/cc-structure',
                  '/cc-structure/unit/:unitSlug',
                ],
              }),
            }
          : {})),
      ...(objectTransfer ? { objectTransfer } : {}),
    })
    console.log(
      JSON.stringify(
        {
          status: output.result.status,
          manifestChecksum: output.result.scope.manifestChecksum,
          failure: migrationCliFailureSummary(output.result.failure),
          sourceChecksum: source.rawChecksum,
          sourceVersion: output.plan.sourceAdapter.version,
          sourceAdapter: output.plan.sourceAdapter,
          featureEnabled: output.plan.featureEnabled,
          coreAssignment: output.plan.coreAssignment,
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
          sourceCounts: output.plan.sourceCounts,
          kindCounts: output.plan.kindCounts,
          statusCounts: output.plan.statusCounts,
          officeCounts: output.plan.officeCounts,
          electedRoleCounts: output.plan.electedRoleCounts,
          hierarchy: output.plan.hierarchy,
          mediaCounts: output.plan.mediaCounts,
          publicRoutes: output.plan.publicRoutes,
          references: output.plan.references,
          objectTransfer: output.objectTransfer,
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
      error instanceof CommunityStructureImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'COMMUNITY_STRUCTURE_IMPORT_FAILED',
            message:
              'Community Structure migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
