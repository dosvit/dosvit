import { describe, expect, it } from 'vitest'

import { appealsImporterVersion } from './appeals/appeals-migration'
import { broadcastsImporterVersion } from './broadcasts/broadcasts-migration'
import { budgetSimulatorImporterVersion } from './budget-simulator/budget-simulator-migration'
import { calendarImporterVersion } from './calendar/calendar-migration'
import { communityStructureImporterVersion } from './community-structure/community-structure-migration'
import { documentsImporterVersion } from './documents/documents-migration'
import { eDataSpendingLegacyImporterVersion } from './e-data-spending/e-data-spending-migration'
import { economicProfileImporterVersion } from './economic-profile/economic-profile-migration'
import { enterprisesRegistryImporterVersion } from './enterprises-registry/enterprises-registry-migration'
import { genderEqualityImporterVersion } from './gender-equality/gender-equality-migration'
import { investmentProjectsImporterVersion } from './invest-projects/invest-projects-migration'
import { jobsImporterVersion } from './jobs/jobs-migration'
import { landingImporterVersion } from './landing/landing-migration'
import { linksImporterVersion } from './links/links-migration'
import {
  assertRetainedFeatureMigrationManifest,
  assertRetainedFeatureSourceVersion,
  getRetainedFeatureMigration,
  retainedFeatureMigrationCatalog,
  retainedFeatureMigrationImportOrder,
} from './migration-catalog'
import {
  parseRetainedFeatureMigrationCatalog,
  type RetainedFeatureMigration,
  type RetainedFeatureMigrationKey,
  retainedFeatureMigrationKeys,
} from './migration-catalog-schema'
import { retainedFeatureSourceVersions } from './migration-source-versions'
import { newsImporterVersion } from './news/news-migration'
import { openBudgetImporterVersion } from './open-budget/open-budget-migration'
import { participationBudgetImporterVersion } from './participation-budget/participation-budget-migration'
import { petitionsImporterVersion } from './petitions/petitions-migration'
import { prozorroTendersImporterVersion } from './prozorro-tenders/prozorro-tenders-migration'
import { publicDiscussionsImporterVersion } from './public-discussions/public-discussions-migration'
import { servicesImporterVersion } from './services/services-migration'
import { staticPagesImporterVersion } from './static-pages/static-pages-migration'
import { surveyImporterVersion } from './survey/survey-migration'

const expectedRetainedFeatureKeys = [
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

const importerVersions = {
  appeals: appealsImporterVersion,
  broadcasts: broadcastsImporterVersion,
  'budget-simulator': budgetSimulatorImporterVersion,
  calendar: calendarImporterVersion,
  'community-structure': communityStructureImporterVersion,
  documents: documentsImporterVersion,
  'e-data-spending': eDataSpendingLegacyImporterVersion,
  'economic-profile': economicProfileImporterVersion,
  'enterprises-registry': enterprisesRegistryImporterVersion,
  'gender-equality': genderEqualityImporterVersion,
  'invest-projects': investmentProjectsImporterVersion,
  jobs: jobsImporterVersion,
  landing: landingImporterVersion,
  links: linksImporterVersion,
  news: newsImporterVersion,
  'open-budget': openBudgetImporterVersion,
  'participation-budget': participationBudgetImporterVersion,
  petitions: petitionsImporterVersion,
  'prozorro-tenders': prozorroTendersImporterVersion,
  'public-discussions': publicDiscussionsImporterVersion,
  services: servicesImporterVersion,
  'static-pages': staticPagesImporterVersion,
  survey: surveyImporterVersion,
} as const satisfies Readonly<Record<RetainedFeatureMigrationKey, string>>

const replaceFeature = (
  featureKey: RetainedFeatureMigrationKey,
  replace: (feature: RetainedFeatureMigration) => unknown,
): unknown => ({
  ...retainedFeatureMigrationCatalog,
  features: retainedFeatureMigrationCatalog.features.map((feature) =>
    feature.featureKey === featureKey ? replace(feature) : feature,
  ),
})

describe('retained-feature migration catalog', () => {
  it('covers all 23 retained enableable feature migrations exactly once', () => {
    expect(retainedFeatureMigrationKeys).toEqual(expectedRetainedFeatureKeys)
    expect(
      retainedFeatureMigrationCatalog.features
        .map(({ featureKey }) => featureKey)
        .sort(),
    ).toEqual([...expectedRetainedFeatureKeys].sort())
    expect(retainedFeatureMigrationCatalog.features).toHaveLength(23)
  })

  it('matches the importer entrypoint versions and exact source adapters', () => {
    for (const feature of retainedFeatureMigrationCatalog.features) {
      expect(feature.importer).toEqual({
        command: `bun packages/legacy-migration/src/run-${feature.featureKey}-migration.ts`,
        version: importerVersions[feature.featureKey],
      })
      expect(feature.sourceVersions.kind).toBe('exact')
      expect(feature.sourceVersions.values.length).toBeGreaterThan(0)
      expect(() =>
        assertRetainedFeatureSourceVersion(
          feature.featureKey,
          feature.sourceVersions.values[0] ?? '',
        ),
      ).not.toThrow()
    }
    expect(() =>
      assertRetainedFeatureSourceVersion('news', '2.1.1-beta.8'),
    ).toThrow(/does not support source version/)

    expect(() =>
      assertRetainedFeatureMigrationManifest({
        municipalityId: '22222222-2222-4222-8222-222222222222',
        municipalityKey: 'test-municipality',
        featureKey: 'news',
        source: {
          system: 'legacy-news',
          database: 'news_test',
          version: retainedFeatureSourceVersions.news[0] ?? '',
          exportChecksum:
            'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        },
        importerVersion: 'news/1',
        batchSize: 100,
      }),
    ).not.toThrow()
    expect(() =>
      assertRetainedFeatureMigrationManifest({
        municipalityId: '22222222-2222-4222-8222-222222222222',
        municipalityKey: 'test-municipality',
        featureKey: 'news',
        source: {
          system: 'legacy-news',
          database: 'news_test',
          version: retainedFeatureSourceVersions.news[0] ?? '',
          exportChecksum:
            'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        },
        importerVersion: 'news/999',
        batchSize: 100,
      }),
    ).toThrow(/requires importer version news\/1/)
  })

  it('exposes a deterministic dependency-respecting import order', () => {
    expect(retainedFeatureMigrationImportOrder).toEqual([
      'community-structure',
      'enterprises-registry',
      'documents',
      'static-pages',
      'links',
      'broadcasts',
      'news',
      'calendar',
      'services',
      'invest-projects',
      'appeals',
      'petitions',
      'public-discussions',
      'survey',
      'jobs',
      'prozorro-tenders',
      'e-data-spending',
      'open-budget',
      'economic-profile',
      'gender-equality',
      'budget-simulator',
      'participation-budget',
      'landing',
    ])

    const indexByFeature = new Map(
      retainedFeatureMigrationImportOrder.map((featureKey, index) => [
        featureKey,
        index,
      ]),
    )
    for (const feature of retainedFeatureMigrationCatalog.features) {
      expect(feature.dependencies.requiresCoreShell).toBe(true)
      for (const dependency of feature.dependencies.importAfter) {
        expect(indexByFeature.get(dependency)).toBeLessThan(
          indexByFeature.get(feature.featureKey) ?? -1,
        )
      }
    }
  })

  it('records adapter and full-snapshot capability limits', () => {
    const runtimeAdapters = retainedFeatureMigrationCatalog.features
      .filter(({ adapters }) => adapters.runtime === 'apply')
      .map(({ featureKey }) => featureKey)
      .sort()
    expect(runtimeAdapters).toEqual([])
    const objectAdapterFeatures = retainedFeatureMigrationCatalog.features
      .filter(({ adapters }) => adapters.objectTransfer !== 'none')
      .map(
        ({ featureKey, adapters }) =>
          [featureKey, adapters.objectTransfer] as const,
      )
      .sort((left, right) => left[0].localeCompare(right[0]))
    expect(objectAdapterFeatures).toEqual([
      ['appeals', 'source-objects'],
      ['broadcasts', 'source-objects'],
      ['calendar', 'source-objects'],
      ['community-structure', 'apply'],
      ['documents', 'source-objects'],
      ['economic-profile', 'source-objects'],
      ['enterprises-registry', 'source-objects'],
      ['invest-projects', 'source-objects'],
      ['jobs', 'source-objects'],
      ['landing', 'always'],
      ['news', 'source-objects'],
      ['open-budget', 'source-objects'],
      ['petitions', 'source-objects'],
      ['public-discussions', 'source-objects-or-apply'],
      ['services', 'source-objects'],
      ['static-pages', 'source-objects'],
      ['survey', 'source-objects-or-apply'],
    ])
    expect(
      retainedFeatureMigrationCatalog.features
        .filter(({ allowedCutoverStrategies }) =>
          allowedCutoverStrategies.includes('process-drain'),
        )
        .map(({ featureKey }) => featureKey)
        .sort(),
    ).toEqual([
      'appeals',
      'e-data-spending',
      'jobs',
      'petitions',
      'prozorro-tenders',
      'public-discussions',
      'survey',
    ])

    for (const feature of retainedFeatureMigrationCatalog.features) {
      expect(feature.capabilities).toEqual({
        snapshot: 'full',
        delta: false,
        tombstones: false,
      })
      expect(feature.allowedCutoverStrategies).toContain('short-write-freeze')
      expect(feature.allowedCutoverStrategies).not.toContain('bulk-plus-delta')
      expect(feature.allowedCutoverStrategies).not.toContain(
        'temporary-dual-write',
      )
    }
  })

  it('rejects missing coverage and unknown dependencies', () => {
    expect(() =>
      parseRetainedFeatureMigrationCatalog({
        ...retainedFeatureMigrationCatalog,
        features: retainedFeatureMigrationCatalog.features.filter(
          ({ featureKey }) => featureKey !== 'survey',
        ),
      }),
    ).toThrow(/missing retained feature: survey/)
    expect(() =>
      parseRetainedFeatureMigrationCatalog(
        replaceFeature('links', (feature) => ({
          ...feature,
          dependencies: {
            ...feature.dependencies,
            importAfter: ['unknown-feature'],
          },
        })),
      ),
    ).toThrow(/links has unknown dependency: unknown-feature/)
  })

  it('rejects dependency cycles before an orchestrator can use them', () => {
    expect(() =>
      parseRetainedFeatureMigrationCatalog(
        replaceFeature('community-structure', (feature) => ({
          ...feature,
          dependencies: {
            ...feature.dependencies,
            importAfter: ['documents'],
          },
        })),
      ),
    ).toThrow(/import dependency cycle/)
  })

  it('strictly rejects undeclared catalog fields', () => {
    expect(() =>
      parseRetainedFeatureMigrationCatalog({
        ...retainedFeatureMigrationCatalog,
        undocumentedPolicy: true,
      }),
    ).toThrow()
    expect(() => getRetainedFeatureMigration('unknown-feature')).toThrow(
      /No retained-feature migration is cataloged/,
    )
  })
})
