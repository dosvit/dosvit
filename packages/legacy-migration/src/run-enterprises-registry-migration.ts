import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Client } from 'pg'
import { parseEnterprisesRegistryTransformDecisions } from './enterprises-registry/enterprises-registry-decisions'
import { EnterprisesRegistryImportError } from './enterprises-registry/enterprises-registry-error'
import {
  type EnterprisesRegistryAssignmentVerifier,
  type EnterprisesRegistryTerritorialUnitValidator,
  runEnterprisesRegistryMigration,
} from './enterprises-registry/enterprises-registry-migration'
import type { EnterprisesRegistryObjectTransfer } from './enterprises-registry/enterprises-registry-object-transfer'
import { parseEnterprisesRegistrySourceExportJson } from './enterprises-registry/enterprises-registry-source'
import {
  loadConfiguredMigrationObjectTransfer,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import {
  createPostgresAssignmentVerifier,
  createPostgresTerritorialUnitValidator,
} from './postgres-platform-runtime'
import { createEnterprisesRegistryS3ObjectTransfer } from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new EnterprisesRegistryImportError(code, message)

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_ENV_REQUIRED',
      `Required Enterprises Registry migration variable is missing: ${name}`,
    )
  }
  return value
}

const readJson = async (path: string, kind: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as unknown
  } catch {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_INPUT_UNREADABLE',
      `Enterprises Registry ${kind} is not readable JSON`,
    )
  }
}

const loadFactory = async (
  modulePath: string,
  exportName: string,
): Promise<() => unknown | Promise<unknown>> => {
  if (!isAbsolute(modulePath)) {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_RUNTIME_MODULE_INVALID',
      'Enterprises Registry runtime module path must be absolute',
    )
  }
  let module: Record<string, unknown>
  try {
    module = (await import(pathToFileURL(modulePath).href)) as Record<
      string,
      unknown
    >
  } catch {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_RUNTIME_MODULE_UNREADABLE',
      'Enterprises Registry runtime module could not be loaded',
    )
  }
  const factory = module[exportName]
  if (typeof factory !== 'function') {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_RUNTIME_MODULE_INVALID',
      `Runtime module must export ${exportName}`,
    )
  }
  return factory as () => unknown | Promise<unknown>
}

const loadTerritorialValidator = async (
  modulePath: string,
): Promise<EnterprisesRegistryTerritorialUnitValidator> => {
  const factory = await loadFactory(
    modulePath,
    'createEnterprisesRegistryTerritorialUnitValidator',
  )
  const validator: unknown = await factory()
  if (
    typeof validator !== 'object' ||
    validator === null ||
    !('findMissing' in validator) ||
    typeof validator.findMissing !== 'function'
  ) {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_RUNTIME_MODULE_INVALID',
      'Territorial-validator factory returned an invalid boundary',
    )
  }
  return validator as EnterprisesRegistryTerritorialUnitValidator
}

const loadAssignmentVerifier = async (
  modulePath: string,
): Promise<EnterprisesRegistryAssignmentVerifier> => {
  const factory = await loadFactory(
    modulePath,
    'createEnterprisesRegistryAssignmentVerifier',
  )
  const verifier: unknown = await factory()
  if (typeof verifier !== 'function') {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_RUNTIME_MODULE_INVALID',
      'Assignment-verifier factory returned an invalid boundary',
    )
  }
  return verifier as EnterprisesRegistryAssignmentVerifier
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_ENTERPRISES_REGISTRY_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_ENTERPRISES_REGISTRY_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_ENTERPRISES_REGISTRY'
  ) {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_ENTERPRISES_REGISTRY_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_ENTERPRISES_REGISTRY',
    )
  }
  const source = parseEnterprisesRegistrySourceExportJson(
    await readFile(
      requiredEnvironment('DOSVIT_ENTERPRISES_REGISTRY_EXPORT_PATH'),
      'utf8',
    ),
  )
  const decisions = parseEnterprisesRegistryTransformDecisions(
    await readJson(
      requiredEnvironment('DOSVIT_ENTERPRISES_REGISTRY_DECISIONS_PATH'),
      'decisions',
    ),
  )
  const manifest = parseMigrationManifest(
    await readJson(
      requiredEnvironment('DOSVIT_ENTERPRISES_REGISTRY_MANIFEST_PATH'),
      'manifest',
    ),
  )
  const hasObjects = source.source.records.files.some(
    ({ sourceObject }) => sourceObject !== null,
  )
  const objectTransfer = hasObjects
    ? await loadConfiguredMigrationObjectTransfer<EnterprisesRegistryObjectTransfer>(
        {
          modulePath:
            process.env.DOSVIT_ENTERPRISES_REGISTRY_OBJECT_TRANSFER_MODULE_PATH?.trim(),
          factoryName: 'createEnterprisesRegistryObjectTransfer',
          createRepositoryTransfer: () =>
            createEnterprisesRegistryS3ObjectTransfer({
              environment: process.env,
            }),
          createError,
          code: 'ENTERPRISES_REGISTRY_RUNTIME_MODULE_INVALID',
          feature: 'Enterprises Registry',
          copierMethods: ['inspect', 'copy', 'remove'],
        },
      )
    : undefined
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_ENTERPRISES_REGISTRY_TENANT_DATABASE_URL')
      : undefined
  const configuredTerritorialValidatorPath =
    process.env.DOSVIT_ENTERPRISES_REGISTRY_TERRITORIAL_VALIDATOR_MODULE_PATH?.trim()
  const territorialUnitValidator =
    mode === 'apply' && configuredTerritorialValidatorPath
      ? await loadTerritorialValidator(configuredTerritorialValidatorPath)
      : undefined
  const configuredAssignmentVerifierPath =
    process.env.DOSVIT_ENTERPRISES_REGISTRY_ASSIGNMENT_VERIFIER_MODULE_PATH?.trim()
  const platformUrl =
    mode === 'apply' &&
    (!configuredTerritorialValidatorPath || !configuredAssignmentVerifierPath)
      ? requiredEnvironment('DOSVIT_PLATFORM_DATABASE_URL')
      : undefined
  const assignmentVerifier =
    mode === 'apply' && configuredAssignmentVerifierPath
      ? await loadAssignmentVerifier(configuredAssignmentVerifierPath)
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-enterprises-registry-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-enterprises-registry-platform-migration',
      })
    : undefined
  await Promise.all([client?.connect(), platformClient?.connect()])
  try {
    const output = await runEnterprisesRegistryMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      decisions,
      manifest,
      ...(client ? { client } : {}),
      ...(objectTransfer ? { objectTransfer } : {}),
      ...(territorialUnitValidator
        ? { territorialUnitValidator }
        : platformClient
          ? {
              territorialUnitValidator:
                createPostgresTerritorialUnitValidator(platformClient),
            }
          : {}),
      ...(assignmentVerifier
        ? { assignmentVerifier }
        : platformClient
          ? {
              assignmentVerifier:
                createPostgresAssignmentVerifier(platformClient),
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
          sourceVersion: output.plan.sourceVersion,
          sourceAdapter: output.plan.sourceAdapter,
          featureEnabled: output.plan.featureEnabled,
          coreAssignment: output.plan.coreAssignment,
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
          publicRouteCount: output.plan.publicRoutes.length,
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
      error instanceof EnterprisesRegistryImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'ENTERPRISES_REGISTRY_IMPORT_FAILED',
            message:
              'Enterprises Registry migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
