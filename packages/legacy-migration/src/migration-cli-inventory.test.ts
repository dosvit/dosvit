import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { retainedFeatureMigrationCatalog } from './migration-catalog'
import { retainedFeatureMigrationKeys } from './migration-catalog-schema'

type PackageJson = {
  readonly exports?: Readonly<Record<string, string>>
  readonly scripts?: Readonly<Record<string, string>>
}

const packageRoot = resolve(import.meta.dirname, '..')
const workspaceRoot = resolve(packageRoot, '../..')
const packageJson = JSON.parse(
  readFileSync(resolve(packageRoot, 'package.json'), 'utf8'),
) as PackageJson
const workspacePackageJson = JSON.parse(
  readFileSync(resolve(workspaceRoot, 'package.json'), 'utf8'),
) as PackageJson
const resultCliFilenames = [
  'run-core-shell-migration.ts',
  ...retainedFeatureMigrationKeys.map(
    (featureKey) => `run-${featureKey}-migration.ts`,
  ),
].sort()

describe('retained legacy migration CLI inventory', () => {
  it('keeps every retained application runnable from its package and workspace', () => {
    for (const featureKey of retainedFeatureMigrationKeys) {
      const filename = `run-${featureKey}-migration.ts`
      expect(
        existsSync(resolve(import.meta.dirname, filename)),
        `${featureKey} is missing ${filename}`,
      ).toBe(true)
      expect(packageJson.scripts?.[featureKey]).toBe(`bun src/${filename}`)
      expect(workspacePackageJson.scripts?.[`migration:${featureKey}`]).toBe(
        `bun packages/legacy-migration/src/${filename}`,
      )
    }
  })

  it('keeps the Core shell entrypoint exposed', () => {
    expect(workspacePackageJson.scripts?.['migration:core-shell']).toBe(
      'bun packages/legacy-migration/src/run-core-shell-migration.ts',
    )
  })

  it('keeps the identity migration entrypoint exposed', () => {
    expect(
      existsSync(resolve(import.meta.dirname, 'run-identity-migration.ts')),
    ).toBe(true)
    expect(packageJson.scripts?.['identity-migration']).toBe(
      'bun src/run-identity-migration.ts',
    )
    expect(workspacePackageJson.scripts?.['migration:identity']).toBe(
      'bun packages/legacy-migration/src/run-identity-migration.ts',
    )
  })

  it('keeps the guarded staging operator exposed with a privacy-safe failure boundary', () => {
    const filename = 'run-migration-staging-operator.ts'
    expect(existsSync(resolve(import.meta.dirname, filename))).toBe(true)
    expect(packageJson.scripts?.['operator:migration:staging']).toBe(
      `bun src/${filename}`,
    )
    expect(workspacePackageJson.scripts?.['operator:migration:staging']).toBe(
      `bun --filter @dosvit/legacy-migration operator:migration:staging`,
    )
    expect(packageJson.scripts?.['test:integration']).toContain(
      'src/migration-staging-operator.integration.test.ts',
    )
    const source = readFileSync(resolve(import.meta.dirname, filename), 'utf8')
    expect(source).toContain('migrationStagingCliFailure(error, context)')
    expect(source).not.toContain('error.message')
    expect(source).not.toContain('connectionString: process.env')
  })

  it('wires privacy-safe diagnostics and failure summaries for all 24 result CLIs', () => {
    const discoveredResultClis = readdirSync(import.meta.dirname)
      .filter((filename) => /^run-.+-migration\.ts$/u.test(filename))
      .filter((filename) =>
        readFileSync(resolve(import.meta.dirname, filename), 'utf8').includes(
          'status: output.result.status',
        ),
      )
      .sort()

    expect(resultCliFilenames).toHaveLength(24)
    expect(discoveredResultClis).toEqual(resultCliFilenames)

    for (const filename of resultCliFilenames) {
      const source = readFileSync(
        resolve(import.meta.dirname, filename),
        'utf8',
      )
      expect(
        source.match(/diagnostics: migrationCliDiagnosticSink/gu),
        `${filename} must pass the shared diagnostic sink exactly once`,
      ).toHaveLength(1)
      expect(
        source.match(
          /failure: migrationCliFailureSummary\(output\.result\.failure\)/gu,
        ),
        `${filename} must expose the safe result failure exactly once`,
      ).toHaveLength(1)
      expect(source, `${filename} must retain its stdout summary`).toContain(
        'console.log(',
      )
      expect(
        source.match(
          /manifestChecksum: output\.result\.scope\.manifestChecksum/gu,
        ),
        `${filename} must expose the effective manifest checksum exactly once`,
      ).toHaveLength(1)
      expect(
        source,
        `${filename} must retain a nonzero failed-result exit`,
      ).toContain("output.result.status === 'failed'")
      expect(source, `${filename} must set a failed process exit`).toContain(
        'process.exitCode = 1',
      )
    }
  })

  it('exposes the identity manifest checksum without private identity data', () => {
    const source = readFileSync(
      resolve(import.meta.dirname, 'run-identity-migration.ts'),
      'utf8',
    )
    expect(source).toContain(
      'manifestChecksum: createMigrationScope(manifest).manifestChecksum',
    )
  })

  it('exports the machine-readable migration catalog', () => {
    expect(packageJson.exports?.['./catalog']).toBe(
      './src/migration-catalog.ts',
    )
  })

  it('uses the checked-in S3 boundary for every file-bearing importer', () => {
    const factories = {
      appeals: 'createAppealsObjectTransfer',
      broadcasts: 'createBroadcastsObjectTransfer',
      calendar: 'createCalendarObjectTransfer',
      'community-structure': 'createCommunityStructureObjectTransfer',
      documents: 'createDocumentsObjectTransfer',
      'economic-profile': 'createEconomicProfileObjectTransfer',
      'enterprises-registry': 'createEnterprisesRegistryObjectTransfer',
      'invest-projects': 'createInvestmentProjectsObjectTransfer',
      jobs: 'createJobsObjectTransfer',
      landing: 'createLandingObjectTransfer',
      news: 'createNewsObjectTransfer',
      'open-budget': 'createOpenBudgetObjectTransfer',
      petitions: 'createPetitionsObjectTransfer',
      'public-discussions': 'createPublicDiscussionsObjectTransfer',
      services: 'createServicesObjectTransfer',
      'static-pages': 'createStaticPagesObjectTransfer',
      survey: 'createSurveyObjectTransfer',
    } as const

    for (const [featureKey, factoryName] of Object.entries(factories)) {
      const source = readFileSync(
        resolve(import.meta.dirname, `run-${featureKey}-migration.ts`),
        'utf8',
      )
      expect(source, featureKey).toContain(
        'loadConfiguredMigrationObjectTransfer',
      )
      expect(source, featureKey).toContain(`factoryName: '${factoryName}'`)
      expect(source, featureKey).toContain('createRepositoryTransfer:')
      expect(source, featureKey).not.toMatch(
        /requiredEnvironment\([\s\S]{0,100}OBJECT_TRANSFER_MODULE_PATH/u,
      )
    }
    expect(packageJson.exports?.['./s3-object-transfer']).toBe(
      './src/s3-object-transfer.ts',
    )

    for (const featureKey of ['appeals', 'broadcasts', 'jobs', 'petitions']) {
      const source = readFileSync(
        resolve(import.meta.dirname, `run-${featureKey}-migration.ts`),
        'utf8',
      )
      expect(source, featureKey).toContain('createStoredObjectMetadataExists')
    }
  })

  it('requires no operator-authored executable runtime for any retained importer', () => {
    for (const featureKey of retainedFeatureMigrationKeys) {
      const source = readFileSync(
        resolve(import.meta.dirname, `run-${featureKey}-migration.ts`),
        'utf8',
      )
      expect(source, featureKey).not.toMatch(
        /required(?:Migration)?Environment\(\s*['"]DOSVIT_[A-Z0-9_]*(?:RUNTIME_MODULE_PATH|ASSIGNMENT_VERIFIER_MODULE_PATH|TERRITORIAL_VALIDATOR_MODULE_PATH)['"]/u,
      )
    }
    expect(
      retainedFeatureMigrationCatalog.features.filter(
        ({ adapters }) => adapters.runtime !== 'none',
      ),
    ).toEqual([])
  })
})
