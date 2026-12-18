import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { z } from 'zod'

import { parseCoreReadinessInventory } from './core-readiness-inventory'
import { parseMysqlCoreExport } from './core-shell/mysql-core-export'
import {
  type RetainedFeatureMigrationKey,
  retainedFeatureMigrationKeys,
} from './migration-catalog-schema'
import { parseMigrationManifest } from './migration-manifest'
import { LegacySourceCollectorError } from './mysql-source-collector/collector-error'
import {
  type CoreAssignmentDatabaseScope,
  createCoreAssignmentEvidence,
} from './mysql-source-collector/core-assignment-evidence'

const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url))

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new LegacySourceCollectorError(
      'MYSQL_CORE_ASSIGNMENT_ENV_REQUIRED',
      `Required Core assignment evidence variable is missing: ${name}`,
    )
  }
  return value
}

const inputPath = (name: string): string =>
  resolve(repositoryRoot, requiredEnvironment(name))

const privateOutputPath = (): string => {
  const path = requiredEnvironment(
    'DOSVIT_CORE_ASSIGNMENT_EVIDENCE_OUTPUT_PATH',
  )
  if (!isAbsolute(path)) {
    throw new LegacySourceCollectorError(
      'MYSQL_CORE_ASSIGNMENT_OUTPUT_PATH_INVALID',
      'Core assignment evidence output path must be absolute',
    )
  }
  return path
}

const featureKeyEnvironment = (): RetainedFeatureMigrationKey => {
  const value = requiredEnvironment('DOSVIT_CORE_ASSIGNMENT_FEATURE_KEY')
  if (
    !retainedFeatureMigrationKeys.includes(value as RetainedFeatureMigrationKey)
  ) {
    throw new LegacySourceCollectorError(
      'MYSQL_CORE_ASSIGNMENT_FEATURE_INVALID',
      'Core assignment evidence feature key is not retained',
    )
  }
  return value as RetainedFeatureMigrationKey
}

const databaseScope = (): CoreAssignmentDatabaseScope => ({
  municipalityKey: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
    .parse(requiredEnvironment('DOSVIT_CORE_ASSIGNMENT_MUNICIPALITY_KEY')),
  featureKey: featureKeyEnvironment(),
  sourceDatabase: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[0-9A-Za-z_$-]+$/u)
    .parse(requiredEnvironment('DOSVIT_CORE_ASSIGNMENT_SOURCE_DATABASE')),
})

const writeNewPrivateEvidence = async (
  path: string,
  evidence: unknown,
): Promise<void> => {
  try {
    await writeFile(path, `${JSON.stringify(evidence, null, 2)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    })
  } catch {
    throw new LegacySourceCollectorError(
      'MYSQL_CORE_ASSIGNMENT_OUTPUT_WRITE_FAILED',
      'Core assignment evidence could not be written as a new private file',
    )
  }
}

const main = async (): Promise<void> => {
  const exportPath = inputPath('DOSVIT_CORE_EXPORT_PATH')
  const manifestPath = inputPath('DOSVIT_CORE_MANIFEST_PATH')
  const readinessPath = inputPath('DOSVIT_CORE_READINESS_INVENTORY_PATH')
  const outputPath = privateOutputPath()
  const [exportSql, manifestJson, readinessJson] = await Promise.all([
    readFile(exportPath, 'utf8'),
    readFile(manifestPath, 'utf8'),
    readFile(readinessPath, 'utf8'),
  ])
  const sourceExportChecksum = createHash('sha256')
    .update(exportSql)
    .digest('hex')
  const evidence = createCoreAssignmentEvidence({
    source: parseMysqlCoreExport(exportSql),
    sourceExportChecksum,
    readiness: parseCoreReadinessInventory(
      JSON.parse(readinessJson) as unknown,
    ),
    coreManifest: parseMigrationManifest(JSON.parse(manifestJson) as unknown),
    databaseScopes: [databaseScope()],
  })
  await writeNewPrivateEvidence(outputPath, evidence)
  console.info(
    JSON.stringify({
      status: 'completed',
      assignmentCount: evidence.assignments.length,
      coreExportChecksum: evidence.core.exportChecksum,
      coreReadinessChecksum: evidence.core.readinessChecksum,
      evidenceChecksum: evidence.evidenceChecksum,
    }),
  )
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const failure =
      error instanceof LegacySourceCollectorError
        ? { code: error.code, message: error.message }
        : {
            code: 'MYSQL_CORE_ASSIGNMENT_GENERATION_FAILED',
            message: 'Core assignment evidence could not be generated safely',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
