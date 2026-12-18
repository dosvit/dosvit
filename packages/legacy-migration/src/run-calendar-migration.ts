import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Client } from 'pg'
import { parseCalendarTransformDecisions } from './calendar/calendar-decisions'
import { CalendarImportError } from './calendar/calendar-error'
import {
  type CalendarAssignmentVerifier,
  type CalendarFeatureStateReader,
  type CalendarTerritorialUnitVerifier,
  runCalendarMigration,
} from './calendar/calendar-migration'
import type { CalendarObjectTransfer } from './calendar/calendar-object-transfer'
import { parseCalendarSourceExportJson } from './calendar/calendar-source'
import {
  loadConfiguredMigrationObjectTransfer,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import { syncPlatformLegacyRedirects } from './platform-legacy-redirects'
import { createPostgresCalendarPublicRoutesReader } from './postgres-feature-runtime'
import {
  createPostgresAssignmentVerifier,
  createPostgresCalendarTerritorialUnitVerifier,
  createPostgresFeatureStateReader,
} from './postgres-platform-runtime'
import { createCalendarS3ObjectTransfer } from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new CalendarImportError(code, message)

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new CalendarImportError(
      'CALENDAR_ENV_REQUIRED',
      `Required Calendar migration variable is missing: ${name}`,
    )
  }
  return value
}

const readJson = async (path: string, kind: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as unknown
  } catch {
    throw new CalendarImportError(
      'CALENDAR_INPUT_UNREADABLE',
      `Calendar ${kind} is not readable JSON`,
    )
  }
}

const loadModule = async (
  modulePath: string,
): Promise<Record<string, unknown>> => {
  if (!isAbsolute(modulePath)) {
    throw new CalendarImportError(
      'CALENDAR_RUNTIME_MODULE_INVALID',
      'Calendar runtime module path must be absolute',
    )
  }
  try {
    return (await import(pathToFileURL(modulePath).href)) as Record<
      string,
      unknown
    >
  } catch {
    throw new CalendarImportError(
      'CALENDAR_RUNTIME_MODULE_UNREADABLE',
      'Calendar runtime module could not be loaded',
    )
  }
}

const factoryResult = async (
  module: Record<string, unknown>,
  exportName: string,
): Promise<unknown> => {
  const factory = module[exportName]
  if (typeof factory !== 'function') {
    throw new CalendarImportError(
      'CALENDAR_RUNTIME_MODULE_INVALID',
      `Calendar runtime module must export ${exportName}`,
    )
  }
  return factory()
}

const loadRuntime = async (modulePath: string) => {
  const module = await loadModule(modulePath)
  const [
    assignmentVerifier,
    featureStateReader,
    territorialUnitVerifier,
    publicRoutesReader,
  ] = await Promise.all([
    factoryResult(module, 'createCalendarAssignmentVerifier'),
    factoryResult(module, 'createCalendarFeatureStateReader'),
    factoryResult(module, 'createCalendarTerritorialUnitVerifier'),
    factoryResult(module, 'createCalendarPublicRoutesReader'),
  ])
  if (
    typeof assignmentVerifier !== 'function' ||
    typeof featureStateReader !== 'function' ||
    typeof territorialUnitVerifier !== 'function' ||
    typeof publicRoutesReader !== 'function'
  ) {
    throw new CalendarImportError(
      'CALENDAR_RUNTIME_MODULE_INVALID',
      'Calendar runtime factories must each return a function',
    )
  }
  return {
    assignmentVerifier: assignmentVerifier as CalendarAssignmentVerifier,
    featureStateReader: featureStateReader as CalendarFeatureStateReader,
    territorialUnitVerifier:
      territorialUnitVerifier as CalendarTerritorialUnitVerifier,
    publicRoutesReader: publicRoutesReader as () => Promise<readonly string[]>,
  }
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_CALENDAR_MIGRATION_MODE === 'apply' ? 'apply' : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_CALENDAR_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_CALENDAR'
  ) {
    throw new CalendarImportError(
      'CALENDAR_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_CALENDAR_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_CALENDAR',
    )
  }
  const source = parseCalendarSourceExportJson(
    await readFile(requiredEnvironment('DOSVIT_CALENDAR_EXPORT_PATH'), 'utf8'),
  )
  const decisions = parseCalendarTransformDecisions(
    await readJson(
      requiredEnvironment('DOSVIT_CALENDAR_DECISIONS_PATH'),
      'decisions',
    ),
  )
  const manifest = parseMigrationManifest(
    await readJson(
      requiredEnvironment('DOSVIT_CALENDAR_MANIFEST_PATH'),
      'manifest',
    ),
  )
  const hasObjects =
    source.source.records.inlineAssets.length > 0 ||
    source.source.records.files.some(
      ({ sourceObject }) => sourceObject !== null,
    )
  const objectTransfer = hasObjects
    ? await loadConfiguredMigrationObjectTransfer<CalendarObjectTransfer>({
        modulePath:
          process.env.DOSVIT_CALENDAR_OBJECT_TRANSFER_MODULE_PATH?.trim(),
        factoryName: 'createCalendarObjectTransfer',
        createRepositoryTransfer: () =>
          createCalendarS3ObjectTransfer({ environment: process.env }),
        createError,
        code: 'CALENDAR_RUNTIME_MODULE_INVALID',
        feature: 'Calendar',
        copierMethods: ['inspect', 'copy', 'remove', 'inventory'],
      })
    : undefined
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_CALENDAR_TENANT_DATABASE_URL')
      : undefined
  const platformUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_PLATFORM_DATABASE_URL')
      : undefined
  const configuredRuntimePath =
    process.env.DOSVIT_CALENDAR_RUNTIME_MODULE_PATH?.trim()
  const runtime =
    mode === 'apply' && configuredRuntimePath
      ? await loadRuntime(configuredRuntimePath)
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-calendar-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-calendar-platform-redirect-migration',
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
            territorialUnitVerifier:
              createPostgresCalendarTerritorialUnitVerifier(platformClient),
            publicRoutesReader: createPostgresCalendarPublicRoutesReader({
              tenantClient: client,
              platformClient,
              municipalityId: manifest.municipalityId,
            }),
          }
        : undefined
    const output = await runCalendarMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      decisions,
      manifest,
      ...(client ? { client } : {}),
      ...(objectTransfer ? { objectTransfer } : {}),
      ...(runtime ?? repositoryRuntime ?? {}),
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
          mediaCounts: output.plan.mediaCounts,
          organizerCounts: output.plan.organizerCounts,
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
      error instanceof CalendarImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'CALENDAR_IMPORT_FAILED',
            message: 'Calendar migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
