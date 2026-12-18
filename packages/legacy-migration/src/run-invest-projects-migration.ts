import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Client } from 'pg'
import { InvestmentProjectsImportError } from './invest-projects/invest-projects-error'
import { runInvestmentProjectsMigration } from './invest-projects/invest-projects-migration'
import type { InvestmentProjectsObjectTransfer } from './invest-projects/invest-projects-object-transfer'
import { parseInvestmentProjectsSourceExportJson } from './invest-projects/invest-projects-source'
import type { InvestmentProjectsTerritorialUnitValidator } from './invest-projects/invest-projects-territorial-units'
import {
  loadConfiguredMigrationObjectTransfer,
  migrationCliDiagnosticSink,
  migrationCliFailureSummary,
} from './migration-cli-runtime'
import { parseMigrationManifest } from './migration-manifest'
import { createPostgresTerritorialUnitObjectValidator } from './postgres-platform-runtime'
import { createInvestmentProjectsS3ObjectTransfer } from './s3-object-transfer/feature-object-transfer-factories'

const createError = (code: string, message: string): Error =>
  new InvestmentProjectsImportError(code, message)

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_ENV_REQUIRED',
      `Required Investment Projects migration variable is missing: ${name}`,
    )
  }
  return value
}

const readManifest = async () => {
  try {
    return parseMigrationManifest(
      JSON.parse(
        await readFile(
          requiredEnvironment('DOSVIT_INVEST_PROJECTS_MANIFEST_PATH'),
          'utf8',
        ),
      ),
    )
  } catch (error) {
    if (error instanceof InvestmentProjectsImportError) {
      throw error
    }
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_MANIFEST_UNREADABLE',
      'Investment Projects manifest is not readable as the strict schema',
    )
  }
}

const loadTerritorialUnitValidator = async (
  modulePath: string,
): Promise<InvestmentProjectsTerritorialUnitValidator> => {
  if (!isAbsolute(modulePath)) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TERRITORIAL_VALIDATOR_MODULE_INVALID',
      'Investment Projects territorial-validator module path must be absolute',
    )
  }
  let module: Record<string, unknown>
  try {
    module = (await import(pathToFileURL(modulePath).href)) as Record<
      string,
      unknown
    >
  } catch {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TERRITORIAL_VALIDATOR_MODULE_UNREADABLE',
      'Investment Projects territorial-validator module could not be loaded',
    )
  }
  const create = module.createInvestmentProjectsTerritorialUnitValidator
  if (typeof create !== 'function') {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TERRITORIAL_VALIDATOR_MODULE_INVALID',
      'Module must export createInvestmentProjectsTerritorialUnitValidator',
    )
  }
  const validator: unknown = await create()
  if (
    typeof validator !== 'object' ||
    validator === null ||
    !('findMissing' in validator) ||
    typeof validator.findMissing !== 'function'
  ) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TERRITORIAL_VALIDATOR_MODULE_INVALID',
      'Investment Projects territorial-validator factory returned an invalid boundary',
    )
  }
  return validator as InvestmentProjectsTerritorialUnitValidator
}

const main = async (): Promise<void> => {
  const mode =
    process.env.DOSVIT_INVEST_PROJECTS_MIGRATION_MODE === 'apply'
      ? 'apply'
      : 'dry-run'
  if (
    mode === 'apply' &&
    process.env.DOSVIT_INVEST_PROJECTS_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_INVEST_PROJECTS'
  ) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires DOSVIT_INVEST_PROJECTS_APPLY_CONFIRM=IMPORT_ONE_MUNICIPALITY_INVEST_PROJECTS',
    )
  }
  const source = parseInvestmentProjectsSourceExportJson(
    await readFile(
      requiredEnvironment('DOSVIT_INVEST_PROJECTS_EXPORT_PATH'),
      'utf8',
    ),
  )
  const manifest = await readManifest()
  const objectTransfer = source.source.records.files.some(
    (file) => file.sourceObject !== null,
  )
    ? await loadConfiguredMigrationObjectTransfer<InvestmentProjectsObjectTransfer>(
        {
          modulePath:
            process.env.DOSVIT_INVEST_PROJECTS_OBJECT_TRANSFER_MODULE_PATH?.trim(),
          factoryName: 'createInvestmentProjectsObjectTransfer',
          createRepositoryTransfer: () =>
            createInvestmentProjectsS3ObjectTransfer({
              environment: process.env,
            }),
          createError,
          code: 'INVEST_PROJECTS_OBJECT_TRANSFER_MODULE_INVALID',
          feature: 'Investment Projects',
          copierMethods: ['inspect', 'copy', 'remove'],
        },
      )
    : undefined
  const tenantUrl =
    mode === 'apply'
      ? requiredEnvironment('DOSVIT_INVEST_PROJECTS_TENANT_DATABASE_URL')
      : undefined
  const needsTerritorialValidation =
    mode === 'apply' &&
    source.source.records.resolvedTerritorialUnits.length > 0
  const configuredTerritorialValidatorPath =
    process.env.DOSVIT_INVEST_PROJECTS_TERRITORIAL_VALIDATOR_MODULE_PATH?.trim()
  const platformUrl =
    needsTerritorialValidation && !configuredTerritorialValidatorPath
      ? requiredEnvironment('DOSVIT_PLATFORM_DATABASE_URL')
      : undefined
  const territorialUnitValidator =
    needsTerritorialValidation && configuredTerritorialValidatorPath
      ? await loadTerritorialUnitValidator(configuredTerritorialValidatorPath)
      : undefined
  const client = tenantUrl
    ? new Client({
        connectionString: tenantUrl,
        application_name: 'dosvit-invest-projects-legacy-migration',
      })
    : undefined
  const platformClient = platformUrl
    ? new Client({
        connectionString: platformUrl,
        application_name: 'dosvit-invest-projects-platform-migration',
      })
    : undefined
  await Promise.all([client?.connect(), platformClient?.connect()])
  try {
    const output = await runInvestmentProjectsMigration({
      mode,
      diagnostics: migrationCliDiagnosticSink,
      source,
      manifest,
      ...(client ? { client } : {}),
      ...(objectTransfer ? { objectTransfer } : {}),
      ...(territorialUnitValidator
        ? { territorialUnitValidator }
        : platformClient
          ? {
              territorialUnitValidator:
                createPostgresTerritorialUnitObjectValidator(platformClient),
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
          executionIdentity: output.executionIdentity,
          counts: output.plan.counts,
          routes: output.plan.routes,
          addressDecisions: output.plan.addressDecisions,
          budget: output.plan.budget,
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
      error instanceof InvestmentProjectsImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'INVEST_PROJECTS_IMPORT_FAILED',
            message:
              'Investment Projects migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
