import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCoreCohortReadinessReportFromScope } from './core-cohort-readiness'
import {
  assertCoreReadinessInventoryMatchesManifest,
  buildCoreReadinessScope,
  parseCoreReadinessInventory,
} from './core-readiness-inventory'
import { buildCoreShellPlan } from './core-shell/build-core-shell-plan'
import {
  emptyCoreShellExceptions,
  parseCoreShellExceptions,
} from './core-shell/core-shell-exceptions'
import { parseMysqlCoreExport } from './core-shell/mysql-core-export'
import { parseMigrationCohortAssignments } from './migration-cohort-assignments'
import {
  type MigrationCutoverPlan,
  parseMigrationCutoverPlan,
} from './migration-cutover-plan'
import { createDeterministicTargetId } from './migration-identity'
import {
  type MigrationManifest,
  parseMigrationManifest,
} from './migration-manifest'

const readJson = async (path: string): Promise<unknown> =>
  JSON.parse(await readFile(path, 'utf8'))

const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url))
const repositoryPath = (path: string): string => resolve(repositoryRoot, path)

const collectManifestPaths = async (
  root: string,
): Promise<readonly string[]> => {
  const entries = await readdir(root, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry): Promise<readonly string[]> => {
      const path = join(root, entry.name)
      if (entry.isDirectory()) {
        return collectManifestPaths(path)
      }
      const isManifest =
        entry.name === 'manifest.json' ||
        entry.name.endsWith('-manifest.json') ||
        entry.name.endsWith('.manifest.json')
      return entry.isFile() && isManifest ? [path] : []
    }),
  )
  return nested.flat().sort()
}

const readProductionManifests = async (
  root: string,
): Promise<readonly MigrationManifest[]> => {
  const paths = await collectManifestPaths(root)
  return Promise.all(
    paths.map(async (path) => parseMigrationManifest(await readJson(path))),
  )
}

const collectCutoverPlanPaths = async (
  root: string,
): Promise<readonly string[]> => {
  const entries = await readdir(root, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry): Promise<readonly string[]> => {
      const path = join(root, entry.name)
      if (entry.isDirectory()) {
        return collectCutoverPlanPaths(path)
      }
      const isCutoverPlan =
        entry.name === 'cutover-plan.json' ||
        entry.name.endsWith('.cutover-plan.json')
      return entry.isFile() && isCutoverPlan ? [path] : []
    }),
  )
  return nested.flat().sort()
}

const readCutoverPlans = async (
  root: string,
): Promise<readonly MigrationCutoverPlan[]> => {
  const paths = await collectCutoverPlanPaths(root)
  return Promise.all(
    paths.map(async (path) => parseMigrationCutoverPlan(await readJson(path))),
  )
}

const readCoreReadinessScope = async (options: {
  readonly coreManifest: MigrationManifest
}): Promise<ReturnType<typeof buildCoreReadinessScope>> => {
  const exportPath = process.env.DOSVIT_CORE_EXPORT_PATH?.trim()
  if (!exportPath) {
    const inventoryPath =
      process.env.DOSVIT_CORE_READINESS_INVENTORY_PATH?.trim() ??
      'migrations/legacy/core/2026-07-30.readiness.json'
    const inventory = parseCoreReadinessInventory(
      await readJson(repositoryPath(inventoryPath)),
    )
    assertCoreReadinessInventoryMatchesManifest(inventory, options.coreManifest)
    return inventory
  }

  const exportSql = await readFile(repositoryPath(exportPath), 'utf8')
  const exportChecksum = createHash('sha256').update(exportSql).digest('hex')
  if (options.coreManifest.source.exportChecksum !== exportChecksum) {
    throw new Error('Core source inventory does not match its pinned manifest')
  }
  const source = parseMysqlCoreExport(exportSql)
  const exceptionsPath = process.env.DOSVIT_CORE_EXCEPTIONS_PATH?.trim()
  const exceptions = exceptionsPath
    ? parseCoreShellExceptions(await readJson(repositoryPath(exceptionsPath)))
    : emptyCoreShellExceptions
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.coreManifest, identity)
  return buildCoreReadinessScope({
    source,
    plan: buildCoreShellPlan(source, exceptions, targetIdFor),
    coreManifest: options.coreManifest,
  })
}

const main = async (): Promise<void> => {
  const coreManifestPath =
    process.env.DOSVIT_CORE_MANIFEST_PATH?.trim() ??
    'migrations/legacy/core/2026-07-30.manifest.json'
  const manifestRoot =
    process.env.DOSVIT_LEGACY_MANIFEST_ROOT?.trim() ?? 'migrations/legacy'
  const cutoverPlanRoot =
    process.env.DOSVIT_CUTOVER_PLAN_ROOT?.trim() ?? manifestRoot
  const coreManifest = parseMigrationManifest(
    await readJson(repositoryPath(coreManifestPath)),
  )
  const cohortPath =
    process.env.DOSVIT_MIGRATION_COHORTS_PATH?.trim() ??
    'migrations/legacy/core/2026-07-30.cohorts.json'
  const cohortAssignments = parseMigrationCohortAssignments(
    await readJson(repositoryPath(cohortPath)),
  )
  const scope = await readCoreReadinessScope({ coreManifest })
  const productionManifests = await readProductionManifests(
    repositoryPath(manifestRoot),
  )
  const cutoverPlans = await readCutoverPlans(repositoryPath(cutoverPlanRoot))
  const report = buildCoreCohortReadinessReportFromScope({
    scope,
    productionManifests,
    cutoverPlans,
    cohortAssignments,
  })

  console.info(JSON.stringify(report, null, 2))
  if (
    report.summary.readyMunicipalityCount !==
      report.summary.currentMunicipalityCount ||
    report.summary.unmatchedProductionFeatureManifestCount > 0 ||
    report.summary.unmatchedProductionCutoverPlanCount > 0
  ) {
    process.exitCode = 1
  }
}

if (import.meta.main) {
  main().catch(() => {
    console.error(
      JSON.stringify({
        status: 'failed',
        code: 'COHORT_READINESS_REPORT_FAILED',
        message: 'Cohort readiness inputs could not be read or reconciled',
      }),
    )
    process.exitCode = 1
  })
}
