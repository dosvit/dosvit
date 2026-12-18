import { Buffer } from 'node:buffer'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { adminFeatureRegistry } from '../../apps/admin-web/app/platform/features'
import { publicFeatureRegistry } from '../../apps/public-web/app/platform/features'
import { retainedFeatureMigrationKeys } from '../../packages/legacy-migration/src/migration-catalog-schema'

import {
  retainedFeatureRootAbsences,
  retainedFeatureRootBaselineCases,
  retainedFeatureRootDefinitions,
} from './feature-root-manifest'
import { collectNuxtRouteInventory } from './route-inventory'

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const snapshotsRoot = resolve(
  workspaceRoot,
  'tooling/browser-regression/tests/snapshots',
)
const viewportProjects = ['desktop-chromium', 'mobile-chromium'] as const
const compiledFeatureKeys = [
  ...retainedFeatureMigrationKeys,
  'municipality-profile',
].sort()
const retainedProductFeatureKeys = [
  ...compiledFeatureKeys,
  'member-profile',
  'staff-profile',
].sort()

const collectFiles = (directory: string): readonly string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name)
    return entry.isDirectory() ? collectFiles(path) : [path]
  })

const snapshotSpecDirectory = {
  'feature-roots': 'feature-roots.spec.ts',
  'route-manifest': 'route-manifest.spec.ts',
} as const

const expectedBaselineFiles = retainedFeatureRootBaselineCases
  .flatMap((root) =>
    viewportProjects.flatMap((project) => {
      const prefix = `${root.surface}-${root.featureKey}`
      const directory = snapshotSpecDirectory[root.snapshotSuite]
      return [
        `${directory}/${project}/${prefix}-axe.json`,
        `${directory}/${project}/${prefix}.png`,
      ]
    }),
  )
  .sort()

const managedBaselineFiles = (): readonly string[] => {
  const featureRootFiles = collectFiles(
    resolve(snapshotsRoot, snapshotSpecDirectory['feature-roots']),
  )
  const routeManifestPrefixes = retainedFeatureRootBaselineCases
    .filter(({ snapshotSuite }) => snapshotSuite === 'route-manifest')
    .map(({ featureKey, surface }) => `${surface}-${featureKey}`)
  const routeManifestFiles = collectFiles(
    resolve(snapshotsRoot, snapshotSpecDirectory['route-manifest']),
  ).filter((path) =>
    routeManifestPrefixes.some((prefix) => {
      const filename = basename(path)
      return filename === `${prefix}.png` || filename === `${prefix}-axe.json`
    }),
  )

  return [...featureRootFiles, ...routeManifestFiles]
    .map((path) => relative(snapshotsRoot, path))
    .sort()
}

const registeredRoots = (
  surface: 'admin' | 'public',
): readonly { readonly featureKey: string; readonly path: string }[] => {
  const registry =
    surface === 'public' ? publicFeatureRegistry : adminFeatureRegistry
  return [...registry.values()]
    .map((feature) => ({
      featureKey: feature.key,
      path:
        surface === 'public'
          ? feature.publicPath
          : adminFeatureRegistry.get(feature.key)?.adminPath,
    }))
    .map(({ featureKey, path }) => {
      if (!path) {
        throw new Error(`${surface}:${featureKey} has no registered root path.`)
      }
      return { featureKey, path }
    })
    .sort((left, right) =>
      left.featureKey.localeCompare(right.featureKey, 'en'),
    )
}

describe('retained feature root visual baselines', () => {
  it('accounts for the exact retained product set and intentional one-sided surfaces', () => {
    const keys = retainedFeatureRootDefinitions.map(({ key }) => key).sort()

    expect(keys).toEqual(retainedProductFeatureKeys)
    expect(new Set(keys).size).toBe(keys.length)
    expect(retainedFeatureRootBaselineCases).toHaveLength(50)
    expect(
      retainedFeatureRootAbsences.map(({ featureKey, surface }) => ({
        featureKey,
        surface,
      })),
    ).toEqual([
      { featureKey: 'member-profile', surface: 'admin' },
      { featureKey: 'staff-profile', surface: 'public' },
    ])
    expect(
      retainedFeatureRootBaselineCases
        .filter(({ presentation }) => presentation === 'externalized-wrapper')
        .map(({ featureKey, surface }) => ({ featureKey, surface })),
    ).toEqual([
      { featureKey: 'budget-simulator', surface: 'public' },
      { featureKey: 'participation-budget', surface: 'public' },
    ])
  })

  it('authenticates every admin baseline as the least-privileged feature operator and requires a successful data state', () => {
    const adminRoots = retainedFeatureRootBaselineCases.filter(
      ({ surface }) => surface === 'admin',
    )

    expect(adminRoots).toHaveLength(25)
    expect(new Set(adminRoots.map(({ access }) => access))).toEqual(
      new Set(['manager']),
    )
    for (const root of adminRoots) {
      expect(
        root.successExpectation,
        `${root.featureKey} success contract`,
      ).toEqual(
        expect.objectContaining({
          heading: expect.any(String),
          selector: expect.any(String),
        }),
      )
    }
  })

  it.each(['public', 'admin'] as const)(
    'exactly matches the %s compiled registry roots',
    (surface) => {
      const manifestRoots = retainedFeatureRootBaselineCases
        .filter(
          (root) =>
            root.surface === surface &&
            compiledFeatureKeys.includes(root.featureKey),
        )
        .map(({ featureKey, path }) => ({ featureKey, path }))
        .sort((left, right) =>
          left.featureKey.localeCompare(right.featureKey, 'en'),
        )

      expect(manifestRoots).toEqual(registeredRoots(surface))
    },
  )

  it('matches the one-sided profile roots contributed by their Nuxt modules', () => {
    const profileKeys = new Set(['member-profile', 'staff-profile'])
    const sourceRoutes = [
      ...collectNuxtRouteInventory('public'),
      ...collectNuxtRouteInventory('admin'),
    ]
      .filter(({ featureKey }) => profileKeys.has(featureKey))
      .map(({ featureKey, path, surface }) => ({ featureKey, path, surface }))
    const manifestRoutes = retainedFeatureRootBaselineCases
      .filter(({ featureKey }) => profileKeys.has(featureKey))
      .map(({ featureKey, path, surface }) => ({ featureKey, path, surface }))

    expect(manifestRoutes).toEqual(sourceRoutes)
  })

  it('exactly matches every retained root to desktop/mobile PNG and axe files', () => {
    expect(managedBaselineFiles()).toEqual(expectedBaselineFiles)
  })

  it('keeps every present managed baseline parseable', () => {
    const pngSignature = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ])

    for (const path of expectedBaselineFiles) {
      const absolutePath = resolve(snapshotsRoot, path)
      if (!existsSync(absolutePath)) continue

      if (path.endsWith('.png')) {
        expect(readFileSync(absolutePath).subarray(0, 8)).toEqual(pngSignature)
        continue
      }

      expect(JSON.parse(readFileSync(absolutePath, 'utf8'))).toBeInstanceOf(
        Array,
      )
    }
  })
})
