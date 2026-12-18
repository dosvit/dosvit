import { z } from 'zod'

export const retainedFeatureMigrationKeys = [
  'appeals',
  'broadcasts',
  'budget-simulator',
  'calendar',
  'community-structure',
  'documents',
  'e-data-spending',
  'economic-profile',
  'enterprises-registry',
  'gender-equality',
  'invest-projects',
  'jobs',
  'landing',
  'links',
  'news',
  'open-budget',
  'participation-budget',
  'petitions',
  'prozorro-tenders',
  'public-discussions',
  'services',
  'static-pages',
  'survey',
] as const

export const migrationCutoverStrategyKinds = [
  'short-write-freeze',
  'bulk-plus-delta',
  'process-drain',
  'temporary-dual-write',
] as const

export type RetainedFeatureMigrationKey =
  (typeof retainedFeatureMigrationKeys)[number]
export type MigrationCutoverStrategyKind =
  (typeof migrationCutoverStrategyKinds)[number]
export type MigrationRuntimeAdapterRequirement = 'none' | 'apply'
/**
 * `source-objects` is conditional on export contents; `apply` is unconditional
 * in apply mode; `always` is required in both dry-run and apply modes.
 */
export type MigrationObjectTransferAdapterRequirement =
  | 'none'
  | 'source-objects'
  | 'apply'
  | 'source-objects-or-apply'
  | 'always'

export type RetainedFeatureMigration = {
  readonly featureKey: RetainedFeatureMigrationKey
  readonly importOrder: number
  readonly importer: {
    readonly command: string
    readonly version: string
  }
  readonly sourceVersions: {
    readonly kind: 'exact'
    readonly values: readonly string[]
  }
  readonly dependencies: {
    readonly requiresCoreShell: true
    /** Acyclic canonical ordering edges for the municipality orchestrator. */
    readonly importAfter: readonly RetainedFeatureMigrationKey[]
    /** Target references, including optional or bidirectional references. */
    readonly references: readonly RetainedFeatureMigrationKey[]
  }
  readonly capabilities: {
    readonly snapshot: 'full'
    readonly delta: boolean
    readonly tombstones: boolean
  }
  readonly adapters: {
    readonly runtime: MigrationRuntimeAdapterRequirement
    readonly objectTransfer: MigrationObjectTransferAdapterRequirement
  }
  readonly allowedCutoverStrategies: readonly MigrationCutoverStrategyKind[]
}

export type RetainedFeatureMigrationCatalog = {
  readonly version: 1
  readonly features: readonly RetainedFeatureMigration[]
}

const migrationKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
const sourceVersionSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[0-9A-Za-z][0-9A-Za-z._+-]*$/u)

const catalogEntrySchema = z
  .object({
    featureKey: migrationKeySchema,
    importOrder: z.number().int().positive(),
    importer: z
      .object({
        command: z.string().min(1).max(240),
        version: z.string().min(1).max(120),
      })
      .strict(),
    sourceVersions: z
      .object({
        kind: z.literal('exact'),
        values: z.array(sourceVersionSchema).min(1),
      })
      .strict(),
    dependencies: z
      .object({
        requiresCoreShell: z.literal(true),
        importAfter: z.array(migrationKeySchema),
        references: z.array(migrationKeySchema),
      })
      .strict(),
    capabilities: z
      .object({
        snapshot: z.literal('full'),
        delta: z.boolean(),
        tombstones: z.boolean(),
      })
      .strict(),
    adapters: z
      .object({
        runtime: z.enum(['none', 'apply']),
        objectTransfer: z.enum([
          'none',
          'source-objects',
          'apply',
          'source-objects-or-apply',
          'always',
        ]),
      })
      .strict(),
    allowedCutoverStrategies: z.array(z.enum(migrationCutoverStrategyKinds)),
  })
  .strict()

const catalogSchema = z
  .object({
    version: z.literal(1),
    features: z.array(catalogEntrySchema),
  })
  .strict()

const knownFeatureKeys = new Set<string>(retainedFeatureMigrationKeys)

const assertUnique = (values: readonly string[], description: string): void => {
  if (new Set(values).size !== values.length) {
    throw new Error(`Migration catalog has duplicate ${description}`)
  }
}

const assertCoverageAndReferences = (
  features: readonly z.infer<typeof catalogEntrySchema>[],
): void => {
  const featureKeys = features.map(({ featureKey }) => featureKey)
  assertUnique(featureKeys, 'feature keys')

  const unexpected = featureKeys.filter((key) => !knownFeatureKeys.has(key))
  if (unexpected.length > 0) {
    throw new Error(`Migration catalog has unknown feature: ${unexpected[0]}`)
  }
  const missing = retainedFeatureMigrationKeys.filter(
    (key) => !featureKeys.includes(key),
  )
  if (missing.length > 0) {
    throw new Error(
      `Migration catalog is missing retained feature: ${missing[0]}`,
    )
  }

  for (const feature of features) {
    const dependencies = [
      ...feature.dependencies.importAfter,
      ...feature.dependencies.references,
    ]
    const unknown = dependencies.find((key) => !knownFeatureKeys.has(key))
    if (unknown) {
      throw new Error(
        `Migration catalog ${feature.featureKey} has unknown dependency: ${unknown}`,
      )
    }
    assertUnique(
      feature.dependencies.importAfter,
      `${feature.featureKey} import dependencies`,
    )
    assertUnique(
      feature.dependencies.references,
      `${feature.featureKey} reference dependencies`,
    )
    assertUnique(
      feature.sourceVersions.values,
      `${feature.featureKey} source versions`,
    )
    assertUnique(
      feature.allowedCutoverStrategies,
      `${feature.featureKey} cutover strategies`,
    )
  }
}

const assertAcyclicImportDependencies = (
  features: readonly z.infer<typeof catalogEntrySchema>[],
): void => {
  const dependencies = new Map(
    features.map((feature) => [
      feature.featureKey,
      feature.dependencies.importAfter,
    ]),
  )
  const visited = new Set<string>()
  const visiting = new Set<string>()

  const visit = (featureKey: string, path: readonly string[]): void => {
    if (visited.has(featureKey)) return
    if (visiting.has(featureKey)) {
      throw new Error(
        `Migration catalog import dependency cycle: ${[...path, featureKey].join(' -> ')}`,
      )
    }
    visiting.add(featureKey)
    for (const dependency of dependencies.get(featureKey) ?? []) {
      visit(dependency, [...path, featureKey])
    }
    visiting.delete(featureKey)
    visited.add(featureKey)
  }

  for (const feature of features) visit(feature.featureKey, [])
}

const assertEntryContracts = (
  features: readonly z.infer<typeof catalogEntrySchema>[],
): void => {
  assertUnique(
    features.map(({ importOrder }) => String(importOrder)),
    'import order values',
  )
  const orderByFeature = new Map(
    features.map(({ featureKey, importOrder }) => [featureKey, importOrder]),
  )

  for (const feature of features) {
    const expectedCommand = `bun packages/legacy-migration/src/run-${feature.featureKey}-migration.ts`
    if (feature.importer.command !== expectedCommand) {
      throw new Error(
        `Migration catalog ${feature.featureKey} importer command must be ${expectedCommand}`,
      )
    }
    const importerVersionPattern = new RegExp(
      `^${feature.featureKey}/[1-9][0-9]*$`,
      'u',
    )
    if (!importerVersionPattern.test(feature.importer.version)) {
      throw new Error(
        `Migration catalog ${feature.featureKey} has an invalid importer version`,
      )
    }
    if (feature.allowedCutoverStrategies.length === 0) {
      throw new Error(
        `Migration catalog ${feature.featureKey} has no allowed cutover strategy`,
      )
    }
    if (
      feature.allowedCutoverStrategies.includes('bulk-plus-delta') &&
      (!feature.capabilities.delta || !feature.capabilities.tombstones)
    ) {
      throw new Error(
        `Migration catalog ${feature.featureKey} allows delta cutover without delta and tombstone support`,
      )
    }
    for (const dependency of feature.dependencies.importAfter) {
      if ((orderByFeature.get(dependency) ?? Infinity) >= feature.importOrder) {
        throw new Error(
          `Migration catalog ${feature.featureKey} must be ordered after ${dependency}`,
        )
      }
    }
  }
}

export const parseRetainedFeatureMigrationCatalog = (
  input: unknown,
): RetainedFeatureMigrationCatalog => {
  const parsed = catalogSchema.parse(input)
  assertCoverageAndReferences(parsed.features)
  assertAcyclicImportDependencies(parsed.features)
  assertEntryContracts(parsed.features)
  return parsed as RetainedFeatureMigrationCatalog
}
