import {
  type MigrationCutoverStrategyKind,
  type MigrationObjectTransferAdapterRequirement,
  type MigrationRuntimeAdapterRequirement,
  parseRetainedFeatureMigrationCatalog,
  type RetainedFeatureMigration,
  type RetainedFeatureMigrationKey,
  retainedFeatureMigrationKeys,
} from './migration-catalog-schema'
import type { MigrationManifest } from './migration-manifest'
import { retainedFeatureSourceVersions } from './migration-source-versions'

export {
  type MigrationCutoverStrategyKind,
  type MigrationObjectTransferAdapterRequirement,
  type MigrationRuntimeAdapterRequirement,
  migrationCutoverStrategyKinds,
  parseRetainedFeatureMigrationCatalog,
  type RetainedFeatureMigration,
  type RetainedFeatureMigrationCatalog,
  type RetainedFeatureMigrationKey,
  retainedFeatureMigrationKeys,
} from './migration-catalog-schema'

type CatalogEntryInput = {
  readonly featureKey: RetainedFeatureMigrationKey
  readonly importOrder: number
  readonly importerVersion: string
  readonly importAfter?: readonly RetainedFeatureMigrationKey[]
  readonly references?: readonly RetainedFeatureMigrationKey[]
  readonly runtime?: MigrationRuntimeAdapterRequirement
  readonly objectTransfer?: MigrationObjectTransferAdapterRequirement
  readonly allowedCutoverStrategies?: readonly MigrationCutoverStrategyKind[]
}

const entry = (input: CatalogEntryInput): RetainedFeatureMigration => ({
  featureKey: input.featureKey,
  importOrder: input.importOrder,
  importer: {
    command: `bun packages/legacy-migration/src/run-${input.featureKey}-migration.ts`,
    version: input.importerVersion,
  },
  sourceVersions: {
    kind: 'exact',
    values: retainedFeatureSourceVersions[input.featureKey],
  },
  dependencies: {
    requiresCoreShell: true,
    importAfter: input.importAfter ?? [],
    references: input.references ?? [],
  },
  capabilities: {
    snapshot: 'full',
    delta: false,
    tombstones: false,
  },
  adapters: {
    runtime: input.runtime ?? 'none',
    objectTransfer: input.objectTransfer ?? 'none',
  },
  allowedCutoverStrategies: input.allowedCutoverStrategies ?? [
    'short-write-freeze',
  ],
})

const processDrainStrategies = ['short-write-freeze', 'process-drain'] as const
const landingDependencies = retainedFeatureMigrationKeys.filter(
  (featureKey) => featureKey !== 'landing',
)

export const retainedFeatureMigrationCatalog =
  parseRetainedFeatureMigrationCatalog({
    version: 1,
    features: [
      entry({
        featureKey: 'community-structure',
        importOrder: 10,
        importerVersion: 'community-structure/1',
        references: ['documents'],
        runtime: 'none',
        objectTransfer: 'apply',
      }),
      entry({
        featureKey: 'enterprises-registry',
        importOrder: 20,
        importerVersion: 'enterprises-registry/1',
        references: ['documents'],
        objectTransfer: 'source-objects',
      }),
      entry({
        featureKey: 'documents',
        importOrder: 30,
        importerVersion: 'documents/1',
        importAfter: ['community-structure'],
        references: ['community-structure'],
        objectTransfer: 'source-objects',
      }),
      entry({
        featureKey: 'static-pages',
        importOrder: 40,
        importerVersion: 'static-pages/2',
        objectTransfer: 'source-objects',
      }),
      entry({
        featureKey: 'links',
        importOrder: 50,
        importerVersion: 'links/1',
      }),
      entry({
        featureKey: 'broadcasts',
        importOrder: 60,
        importerVersion: 'broadcasts/1',
        importAfter: ['documents'],
        references: ['documents'],
        runtime: 'none',
        objectTransfer: 'source-objects',
      }),
      entry({
        featureKey: 'news',
        importOrder: 70,
        importerVersion: 'news/1',
        importAfter: ['documents'],
        references: ['documents'],
        runtime: 'none',
        objectTransfer: 'source-objects',
      }),
      entry({
        featureKey: 'calendar',
        importOrder: 80,
        importerVersion: 'calendar/1',
        importAfter: [
          'community-structure',
          'enterprises-registry',
          'documents',
          'news',
        ],
        references: [
          'community-structure',
          'enterprises-registry',
          'documents',
          'news',
        ],
        runtime: 'none',
        objectTransfer: 'source-objects',
      }),
      entry({
        featureKey: 'services',
        importOrder: 90,
        importerVersion: 'services/1',
        importAfter: [
          'community-structure',
          'enterprises-registry',
          'documents',
          'news',
        ],
        references: [
          'community-structure',
          'enterprises-registry',
          'documents',
          'news',
        ],
        objectTransfer: 'source-objects',
      }),
      entry({
        featureKey: 'invest-projects',
        importOrder: 100,
        importerVersion: 'invest-projects/1',
        objectTransfer: 'source-objects',
      }),
      entry({
        featureKey: 'appeals',
        importOrder: 110,
        importerVersion: 'appeals/1',
        importAfter: [
          'community-structure',
          'enterprises-registry',
          'documents',
        ],
        references: [
          'community-structure',
          'enterprises-registry',
          'documents',
        ],
        runtime: 'none',
        objectTransfer: 'source-objects',
        allowedCutoverStrategies: processDrainStrategies,
      }),
      entry({
        featureKey: 'petitions',
        importOrder: 120,
        importerVersion: 'petitions/1',
        importAfter: [
          'community-structure',
          'enterprises-registry',
          'documents',
          'news',
        ],
        references: [
          'community-structure',
          'enterprises-registry',
          'documents',
          'news',
        ],
        objectTransfer: 'source-objects',
        allowedCutoverStrategies: processDrainStrategies,
      }),
      entry({
        featureKey: 'public-discussions',
        importOrder: 130,
        importerVersion: 'public-discussions/1',
        importAfter: [
          'community-structure',
          'enterprises-registry',
          'documents',
        ],
        references: [
          'community-structure',
          'enterprises-registry',
          'documents',
        ],
        runtime: 'none',
        objectTransfer: 'source-objects-or-apply',
        allowedCutoverStrategies: processDrainStrategies,
      }),
      entry({
        featureKey: 'survey',
        importOrder: 140,
        importerVersion: 'survey/1',
        importAfter: ['documents'],
        references: ['documents'],
        runtime: 'none',
        objectTransfer: 'source-objects-or-apply',
        allowedCutoverStrategies: processDrainStrategies,
      }),
      entry({
        featureKey: 'jobs',
        importOrder: 150,
        importerVersion: 'jobs/1',
        importAfter: ['community-structure', 'enterprises-registry'],
        references: ['community-structure', 'enterprises-registry'],
        runtime: 'none',
        objectTransfer: 'source-objects',
        allowedCutoverStrategies: processDrainStrategies,
      }),
      entry({
        featureKey: 'prozorro-tenders',
        importOrder: 160,
        importerVersion: 'prozorro-tenders/1',
        importAfter: [
          'community-structure',
          'enterprises-registry',
          'documents',
        ],
        references: [
          'community-structure',
          'enterprises-registry',
          'documents',
        ],
        runtime: 'none',
        allowedCutoverStrategies: processDrainStrategies,
      }),
      entry({
        featureKey: 'e-data-spending',
        importOrder: 170,
        importerVersion: 'e-data-spending/1',
        allowedCutoverStrategies: processDrainStrategies,
      }),
      entry({
        featureKey: 'open-budget',
        importOrder: 180,
        importerVersion: 'open-budget/1',
        importAfter: ['community-structure', 'documents'],
        references: ['community-structure', 'documents'],
        objectTransfer: 'source-objects',
      }),
      entry({
        featureKey: 'economic-profile',
        importOrder: 190,
        importerVersion: 'economic-profile/1',
        objectTransfer: 'source-objects',
      }),
      entry({
        featureKey: 'gender-equality',
        importOrder: 200,
        importerVersion: 'gender-equality/1',
        importAfter: ['documents', 'news'],
        references: ['documents', 'news'],
        runtime: 'none',
      }),
      entry({
        featureKey: 'budget-simulator',
        importOrder: 210,
        importerVersion: 'budget-simulator/1',
      }),
      entry({
        featureKey: 'participation-budget',
        importOrder: 220,
        importerVersion: 'participation-budget/2',
      }),
      entry({
        featureKey: 'landing',
        importOrder: 230,
        importerVersion: 'landing/1',
        importAfter: landingDependencies,
        references: landingDependencies,
        runtime: 'none',
        objectTransfer: 'always',
      }),
    ],
  })

const catalogByFeature: ReadonlyMap<string, RetainedFeatureMigration> = new Map(
  retainedFeatureMigrationCatalog.features.map((feature) => [
    feature.featureKey,
    feature,
  ]),
)

export const retainedFeatureMigrationImportOrder = [
  ...retainedFeatureMigrationCatalog.features,
]
  .sort((left, right) => left.importOrder - right.importOrder)
  .map(({ featureKey }) => featureKey)

export const getRetainedFeatureMigration = (
  featureKey: string,
): RetainedFeatureMigration => {
  const feature = catalogByFeature.get(featureKey)
  if (feature) return feature
  throw new Error(
    `No retained-feature migration is cataloged for ${featureKey}`,
  )
}

export const assertRetainedFeatureSourceVersion = (
  featureKey: string,
  sourceVersion: string,
): void => {
  const feature = getRetainedFeatureMigration(featureKey)
  if (feature.sourceVersions.values.includes(sourceVersion)) return
  throw new Error(
    `Migration catalog ${featureKey} does not support source version ${sourceVersion}`,
  )
}

export const assertRetainedFeatureMigrationManifest = (
  manifest: MigrationManifest,
): void => {
  const feature = getRetainedFeatureMigration(manifest.featureKey)
  if (manifest.importerVersion !== feature.importer.version) {
    throw new Error(
      `Migration catalog ${manifest.featureKey} requires importer version ${feature.importer.version}`,
    )
  }
  assertRetainedFeatureSourceVersion(
    manifest.featureKey,
    manifest.source.version,
  )
}
