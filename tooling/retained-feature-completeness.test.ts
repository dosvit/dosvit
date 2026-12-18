import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import {
  adminFeatureNuxtModules,
  adminFeatureRegistry,
} from '../apps/admin-web/app/platform/features'
import {
  publicFeatureNuxtModules,
  publicFeatureRegistry,
} from '../apps/public-web/app/platform/features'
import { contract } from '../packages/contracts/src/contract'
import { parseCoreReadinessInventory } from '../packages/legacy-migration/src/core-readiness-inventory'
import { retainedFeatureMigrationKeys } from '../packages/legacy-migration/src/migration-catalog-schema'

type FeaturePackage = {
  readonly exports?: Readonly<Record<string, string>>
}

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const enableableFeatureKeys = [...retainedFeatureMigrationKeys].sort()
const compiledFeatureKeys = [
  ...retainedFeatureMigrationKeys,
  'municipality-profile',
].sort()
const requiredFeatureExports = [
  './definition',
  './nuxt/public',
  './nuxt/admin',
  './server',
  './server/schema',
  './server/test-fixture',
] as const
const productionCoreInventoryPath = resolve(
  workspaceRoot,
  'migrations/legacy/core/2026-07-30.readiness.json',
)
const productionCoreInventoryAvailable = existsSync(productionCoreInventoryPath)

const moduleFeatureKey = (moduleName: string): string => {
  const packageName = moduleName.split('/')[1] ?? ''
  return packageName === 'jobs-feature' ? 'jobs' : packageName
}

const registryKeys = (registry: ReadonlyMap<string, unknown>): string[] =>
  [...registry.keys()].sort()

const packageFor = (featureKey: string): FeaturePackage =>
  JSON.parse(
    readFileSync(
      resolve(workspaceRoot, 'features', featureKey, 'package.json'),
      'utf8',
    ),
  ) as FeaturePackage

const contractKeyFor = (featureKey: string): string => {
  if (featureKey === 'invest-projects') return 'investmentProjects'
  return featureKey.replace(/-([a-z])/gu, (_, character: string) =>
    character.toUpperCase(),
  )
}

describe('retained feature source completeness', () => {
  it.runIf(productionCoreInventoryAvailable)(
    'matches the exact application families enabled in the pinned Core inventory',
    () => {
      const productionCoreInventory = parseCoreReadinessInventory(
        JSON.parse(readFileSync(productionCoreInventoryPath, 'utf8')),
      )
      const currentCoreFeatureKeys = [
        ...new Set(
          productionCoreInventory.municipalities.flatMap(
            ({ enabledFeatureKeys }) => enabledFeatureKeys,
          ),
        ),
      ].sort()

      expect(currentCoreFeatureKeys).toEqual(enableableFeatureKeys)
    },
  )

  it('compiles the exact retained product set into both Nuxt hosts', () => {
    expect(registryKeys(publicFeatureRegistry)).toEqual(compiledFeatureKeys)
    expect(registryKeys(adminFeatureRegistry)).toEqual(compiledFeatureKeys)

    expect(publicFeatureNuxtModules.map(moduleFeatureKey).sort()).toEqual(
      compiledFeatureKeys,
    )
    expect(adminFeatureNuxtModules.map(moduleFeatureKey).sort()).toEqual(
      compiledFeatureKeys,
    )
  })

  it('keeps every compiled feature package self-contained', () => {
    const incomplete = compiledFeatureKeys.flatMap((featureKey) => {
      const featurePackage = packageFor(featureKey)
      return requiredFeatureExports
        .filter((exportName) => !featurePackage.exports?.[exportName])
        .map((exportName) => `${featureKey}:${exportName}`)
    })

    expect(incomplete).toEqual([])
  })

  it('mounts a schema-first root contract for every compiled feature', () => {
    const missing = compiledFeatureKeys
      .map(contractKeyFor)
      .filter((contractKey) => !(contractKey in contract))

    expect(missing).toEqual([])
  })

  it('keeps every enableable legacy family documented, contracted, and migratable', () => {
    const missing = enableableFeatureKeys.flatMap((featureKey) => {
      const requiredPaths = [
        `packages/contracts/src/${featureKey}.ts`,
        `packages/legacy-migration/src/run-${featureKey}-migration.ts`,
      ]
      return requiredPaths.filter(
        (path) => !existsSync(resolve(workspaceRoot, path)),
      )
    })

    expect(missing).toEqual([])
  })
})
