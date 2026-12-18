import { createHash } from 'node:crypto'
import { readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { checksumJson } from './canonical-json'
import {
  buildCoreReadinessScope,
  createCoreReadinessInventory,
} from './core-readiness-inventory'
import { buildCoreShellPlan } from './core-shell/build-core-shell-plan'
import { CoreShellImportError } from './core-shell/core-shell-error'
import { parseCoreShellExceptions } from './core-shell/core-shell-exceptions'
import { parseMysqlCoreExport } from './core-shell/mysql-core-export'
import { createDeterministicTargetId } from './migration-identity'
import { parseMigrationManifest } from './migration-manifest'
import type { JsonValue } from './migration-model'

const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url))

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new CoreShellImportError(
      'CORE_ENV_REQUIRED',
      `Required Core readiness environment variable is missing: ${name}`,
    )
  }
  return resolve(repositoryRoot, value)
}

const writeJsonAtomically = async (
  outputPath: string,
  value: unknown,
): Promise<void> => {
  const temporaryPath = join(
    dirname(outputPath),
    `.${basename(outputPath)}.${process.pid}.tmp`,
  )
  try {
    await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    })
    await rename(temporaryPath, outputPath)
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined)
    throw error
  }
}

const main = async (): Promise<void> => {
  const exportPath = requiredEnvironment('DOSVIT_CORE_EXPORT_PATH')
  const manifestPath = requiredEnvironment('DOSVIT_CORE_MANIFEST_PATH')
  const exceptionsPath = requiredEnvironment('DOSVIT_CORE_EXCEPTIONS_PATH')
  const outputPath = requiredEnvironment(
    'DOSVIT_CORE_READINESS_INVENTORY_OUTPUT_PATH',
  )

  const [exportSql, manifestJson, exceptionsJson] = await Promise.all([
    readFile(exportPath, 'utf8'),
    readFile(manifestPath, 'utf8'),
    readFile(exceptionsPath, 'utf8'),
  ])
  const coreManifest = parseMigrationManifest(JSON.parse(manifestJson))
  const exportChecksum = createHash('sha256').update(exportSql).digest('hex')
  if (
    coreManifest.municipalityKey !== 'core-platform' ||
    coreManifest.featureKey !== 'core-shell' ||
    coreManifest.source.exportChecksum !== exportChecksum
  ) {
    throw new CoreShellImportError(
      'CORE_MANIFEST_SCOPE_INVALID',
      'Core readiness generation requires the matching aggregate Core manifest',
    )
  }

  const source = parseMysqlCoreExport(exportSql)
  const exceptions = parseCoreShellExceptions(JSON.parse(exceptionsJson))
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(coreManifest, identity)
  const plan = buildCoreShellPlan(source, exceptions, targetIdFor)
  const inventory = createCoreReadinessInventory({
    scope: buildCoreReadinessScope({ source, plan, coreManifest }),
    coreManifest,
    reviewedExceptionsChecksum: checksumJson(
      exceptions as unknown as JsonValue,
    ),
  })

  await writeJsonAtomically(outputPath, inventory)
  console.info(
    JSON.stringify({
      status: 'completed',
      municipalityCount: inventory.municipalities.length,
      enabledFeatureAssignmentCount: inventory.municipalities.reduce(
        (count, municipality) => count + municipality.enabledFeatureKeys.length,
        0,
      ),
      unresolvedCoreDecisionCount: inventory.municipalities.reduce(
        (count, municipality) =>
          count + municipality.unresolvedCoreDecisionCodes.length,
        0,
      ),
      sourceChecksum: inventory.source.exportChecksum,
      reviewedExceptionsChecksum: inventory.reviewedExceptionsChecksum,
    }),
  )
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const failure =
      error instanceof CoreShellImportError
        ? { code: error.code, message: error.message }
        : {
            code: 'CORE_READINESS_GENERATION_FAILED',
            message: 'Core readiness inventory could not be generated',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
