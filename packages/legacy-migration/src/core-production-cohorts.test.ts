import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { buildCoreCohortReadinessReportFromScope } from './core-cohort-readiness'
import {
  assertCoreReadinessInventoryMatchesManifest,
  parseCoreReadinessInventory,
} from './core-readiness-inventory'
import { parseMigrationCohortAssignments } from './migration-cohort-assignments'
import { parseMigrationManifest } from './migration-manifest'

const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url))
const repositoryPath = (path: string): string => resolve(repositoryRoot, path)
const productionArtifactPaths = [
  repositoryPath('migrations/legacy/core/2026-07-30.readiness.json'),
  repositoryPath('migrations/legacy/core/2026-07-30.manifest.json'),
  repositoryPath('migrations/legacy/core/2026-07-30.cohorts.json'),
] as const
const productionArtifactsAvailable = productionArtifactPaths.every(existsSync)
const internalMunicipalityKeys = new Set([
  'autotests',
  'demo',
  'test',
  'test1',
  'testprod',
])
const reviewedExceptionMunicipalityKeys = new Set([
  'buzke',
  'grechanopodivskaotg',
  'initial',
  'prybuzhotg',
  'vasylotg',
])

describe('version-controlled Core production cohorts', () => {
  it.runIf(productionArtifactsAvailable)(
    'assigns every current municipality once using the pinned risk rules',
    async () => {
      const [inventoryInput, manifestInput, assignmentInput] =
        await Promise.all([
          readFile(productionArtifactPaths[0], 'utf8'),
          readFile(productionArtifactPaths[1], 'utf8'),
          readFile(productionArtifactPaths[2], 'utf8'),
        ])
      const inventory = parseCoreReadinessInventory(JSON.parse(inventoryInput))
      const manifest = parseMigrationManifest(JSON.parse(manifestInput))
      assertCoreReadinessInventoryMatchesManifest(inventory, manifest)
      const assignments = parseMigrationCohortAssignments(
        JSON.parse(assignmentInput),
      )
      const report = buildCoreCohortReadinessReportFromScope({
        scope: inventory,
        productionManifests: [],
        cutoverPlans: [],
        cohortAssignments: assignments,
      })

      expect(report.summary.currentMunicipalityCount).toBe(88)
      expect(report.summary.assignedMunicipalityCount).toBe(88)
      expect(report.summary.readyMunicipalityCount).toBe(0)
      expect(report.summary.coreDecisionBlockedMunicipalityCount).toBe(0)
      expect(report.summary.productionIdentityManifestCount).toBe(0)
      expect(report.summary.identityManifestCoveredMunicipalityCount).toBe(0)
      expect(report.summary.productionIdentityCutoverPlanCount).toBe(0)
      expect(report.summary.identityCutoverPlanCoveredMunicipalityCount).toBe(0)
      expect(report.summary.identityReadyMunicipalityCount).toBe(0)
      expect(report.summary.productionCoreCutoverPlanCount).toBe(0)

      const cohortByMunicipality = new Map(
        assignments.cohorts.flatMap((cohort) =>
          cohort.municipalityKeys.map(
            (municipalityKey) => [municipalityKey, cohort.key] as const,
          ),
        ),
      )
      expect(cohortByMunicipality.size).toBe(88)

      for (const municipality of report.municipalities) {
        const cohort = cohortByMunicipality.get(municipality.municipalityKey)
        const expectedCohort = reviewedExceptionMunicipalityKeys.has(
          municipality.municipalityKey,
        )
          ? '05-source-exceptions'
          : internalMunicipalityKeys.has(municipality.municipalityKey)
            ? '00-internal'
            : municipality.enabledFeatureCount <= 3
              ? '01-pilot-candidates'
              : municipality.enabledFeatureCount <= 8
                ? '02-low-complexity'
                : municipality.enabledFeatureCount <= 16
                  ? '03-standard'
                  : '04-complex'
        expect(cohort, municipality.municipalityKey).toBe(expectedCohort)
        expect(municipality.identityManifestPresent).toBe(false)
        expect(municipality.identityCutoverPlanPresent).toBe(false)
        expect(municipality.identityReady).toBe(false)
        expect(municipality.blockers).toContain(
          'identity-source-manifest-missing',
        )
        expect(municipality.blockers).toContain('identity-cutover-plan-missing')
      }
    },
  )
})
