import {
  buildCoreReadinessScope,
  type CoreReadinessScope,
} from './core-readiness-inventory'
import type {
  CoreShellIssueCode,
  CoreShellPlan,
  LegacyCoreExport,
} from './core-shell/core-shell-model'
import { reconcileIdentityCohortPrerequisite } from './identity/identity-cohort-prerequisite'
import { identityMigrationFeatureKey } from './identity/identity-migration-source'
import { assertRetainedFeatureMigrationManifest } from './migration-catalog'
import type { MigrationCohortAssignments } from './migration-cohort-assignments'
import type { MigrationCutoverPlan } from './migration-cutover-plan'
import type { MigrationManifest } from './migration-manifest'

type ReadinessBlocker =
  | 'cohort-unassigned'
  | 'core-source-decisions-unresolved'
  | 'core-shell-cutover-plan-missing'
  | 'identity-source-manifest-missing'
  | 'identity-cutover-plan-missing'
  | 'enabled-feature-source-manifests-missing'
  | 'enabled-feature-cutover-plans-missing'

export type CoreCohortReadinessReport = {
  readonly summary: {
    readonly currentMunicipalityCount: number
    readonly assignedMunicipalityCount: number
    readonly readyMunicipalityCount: number
    readonly coreDecisionBlockedMunicipalityCount: number
    readonly productionIdentityManifestCount: number
    readonly identityManifestCoveredMunicipalityCount: number
    readonly productionIdentityCutoverPlanCount: number
    readonly identityCutoverPlanCoveredMunicipalityCount: number
    readonly identityReadyMunicipalityCount: number
    readonly productionFeatureManifestCount: number
    readonly unmatchedProductionFeatureManifestCount: number
    readonly productionCoreCutoverPlanCount: number
    readonly productionCutoverPlanCount: number
    readonly unmatchedProductionCutoverPlanCount: number
    readonly enabledFeatureAssignmentCount: number
    readonly coveredEnabledFeatureAssignmentCount: number
    readonly coveredCutoverPlanAssignmentCount: number
  }
  readonly features: readonly {
    readonly featureKey: string
    readonly enabledMunicipalityCount: number
    readonly sourceManifestCount: number
    readonly cutoverPlanCount: number
  }[]
  readonly municipalities: readonly {
    readonly municipalityKey: string
    readonly cohortKey: string | null
    readonly status: 'ready' | 'blocked'
    readonly enabledFeatureCount: number
    readonly sourceManifestCount: number
    readonly cutoverPlanCount: number
    readonly coreCutoverPlanPresent: boolean
    readonly identityManifestPresent: boolean
    readonly identityCutoverPlanPresent: boolean
    readonly identityReady: boolean
    readonly unresolvedCoreDecisionCount: number
    readonly unresolvedCoreDecisionCodes: readonly CoreShellIssueCode[]
    readonly blockers: readonly ReadinessBlocker[]
  }[]
}

const retainedFeatureManifests = (
  manifests: readonly MigrationManifest[],
): readonly MigrationManifest[] =>
  manifests.filter(
    (manifest) =>
      (manifest.municipalityKey !== 'core-platform' ||
        manifest.featureKey !== 'core-shell') &&
      manifest.featureKey !== identityMigrationFeatureKey,
  )

export const buildCoreCohortReadinessReport = (options: {
  readonly source: LegacyCoreExport
  readonly plan: CoreShellPlan
  readonly coreManifest: MigrationManifest
  readonly productionManifests: readonly MigrationManifest[]
  readonly cutoverPlans: readonly MigrationCutoverPlan[]
  readonly cohortAssignments: MigrationCohortAssignments
}): CoreCohortReadinessReport =>
  buildCoreCohortReadinessReportFromScope({
    scope: buildCoreReadinessScope(options),
    productionManifests: options.productionManifests,
    cutoverPlans: options.cutoverPlans,
    cohortAssignments: options.cohortAssignments,
  })

export const buildCoreCohortReadinessReportFromScope = (options: {
  readonly scope: CoreReadinessScope
  readonly productionManifests: readonly MigrationManifest[]
  readonly cutoverPlans: readonly MigrationCutoverPlan[]
  readonly cohortAssignments: MigrationCohortAssignments
}): CoreCohortReadinessReport => {
  const currentMunicipalities = options.scope.municipalities
  const currentKeys = new Set(
    currentMunicipalities.map(({ municipalityKey }) => municipalityKey),
  )
  const targetIdByKey = new Map(
    currentMunicipalities.map(({ municipalityId, municipalityKey }) => [
      municipalityKey,
      municipalityId,
    ]),
  )
  const cohortByMunicipality = new Map<string, string>()
  for (const cohort of options.cohortAssignments.cohorts) {
    for (const municipalityKey of cohort.municipalityKeys) {
      if (!currentKeys.has(municipalityKey)) {
        throw new Error(
          `Migration cohort references an unknown municipality: ${municipalityKey}`,
        )
      }
      cohortByMunicipality.set(municipalityKey, cohort.key)
    }
  }

  const enabledFeaturesByMunicipality = new Map(
    currentMunicipalities.map(({ municipalityKey, enabledFeatureKeys }) => [
      municipalityKey,
      new Set(enabledFeatureKeys),
    ]),
  )

  const identityPrerequisite = reconcileIdentityCohortPrerequisite({
    municipalities: currentMunicipalities,
    productionManifests: options.productionManifests,
    cutoverPlans: options.cutoverPlans,
  })
  const productionManifests = retainedFeatureManifests(
    options.productionManifests,
  )
  const manifestScopes = new Set<string>()
  for (const manifest of productionManifests) {
    assertRetainedFeatureMigrationManifest(manifest)
    const scope = `${manifest.municipalityKey}/${manifest.featureKey}`
    if (manifestScopes.has(scope)) {
      throw new Error(`Production migration manifest is duplicated: ${scope}`)
    }
    manifestScopes.add(scope)
  }

  let unmatchedProductionFeatureManifestCount = 0
  for (const manifest of productionManifests) {
    const enabledFeatures = enabledFeaturesByMunicipality.get(
      manifest.municipalityKey,
    )
    if (!enabledFeatures?.has(manifest.featureKey)) {
      unmatchedProductionFeatureManifestCount += 1
    }
  }

  const cutoverPlanScopes = new Set<string>()
  let unmatchedProductionCutoverPlanCount = 0
  for (const cutoverPlan of options.cutoverPlans) {
    if (cutoverPlan.featureKey === identityMigrationFeatureKey) continue
    const scope = `${cutoverPlan.municipalityKey}/${cutoverPlan.featureKey}`
    if (cutoverPlanScopes.has(scope)) {
      throw new Error(`Production cutover plan is duplicated: ${scope}`)
    }
    cutoverPlanScopes.add(scope)

    const enabledFeatures = enabledFeaturesByMunicipality.get(
      cutoverPlan.municipalityKey,
    )
    const expectedMunicipalityId = targetIdByKey.get(
      cutoverPlan.municipalityKey,
    )
    if (
      (cutoverPlan.featureKey !== 'core-shell' &&
        !enabledFeatures?.has(cutoverPlan.featureKey)) ||
      expectedMunicipalityId !== cutoverPlan.municipalityId
    ) {
      unmatchedProductionCutoverPlanCount += 1
    }
  }

  const municipalities = currentMunicipalities
    .map((municipality) => {
      const enabledFeatures =
        enabledFeaturesByMunicipality.get(municipality.municipalityKey) ??
        new Set<string>()
      const sourceManifestCount = [...enabledFeatures].filter((featureKey) =>
        manifestScopes.has(`${municipality.municipalityKey}/${featureKey}`),
      ).length
      const cutoverPlanCount = [...enabledFeatures].filter((featureKey) =>
        cutoverPlanScopes.has(`${municipality.municipalityKey}/${featureKey}`),
      ).length
      const coreCutoverPlanPresent = cutoverPlanScopes.has(
        `${municipality.municipalityKey}/core-shell`,
      )
      const identityManifestPresent =
        identityPrerequisite.manifestMunicipalityKeys.has(
          municipality.municipalityKey,
        )
      const identityCutoverPlanPresent =
        identityPrerequisite.cutoverPlanMunicipalityKeys.has(
          municipality.municipalityKey,
        )
      const identityReady =
        identityManifestPresent && identityCutoverPlanPresent
      const unresolvedCoreDecisionCodes =
        municipality.unresolvedCoreDecisionCodes
      const cohortKey =
        cohortByMunicipality.get(municipality.municipalityKey) ?? null
      const blockers: ReadinessBlocker[] = []
      if (!cohortKey) {
        blockers.push('cohort-unassigned')
      }
      if (unresolvedCoreDecisionCodes.length > 0) {
        blockers.push('core-source-decisions-unresolved')
      }
      if (!coreCutoverPlanPresent) {
        blockers.push('core-shell-cutover-plan-missing')
      }
      if (!identityManifestPresent) {
        blockers.push('identity-source-manifest-missing')
      }
      if (!identityCutoverPlanPresent) {
        blockers.push('identity-cutover-plan-missing')
      }
      if (sourceManifestCount < enabledFeatures.size) {
        blockers.push('enabled-feature-source-manifests-missing')
      }
      if (cutoverPlanCount < enabledFeatures.size) {
        blockers.push('enabled-feature-cutover-plans-missing')
      }
      return {
        municipalityKey: municipality.municipalityKey,
        cohortKey,
        status:
          blockers.length === 0 ? ('ready' as const) : ('blocked' as const),
        enabledFeatureCount: enabledFeatures.size,
        sourceManifestCount,
        cutoverPlanCount,
        coreCutoverPlanPresent,
        identityManifestPresent,
        identityCutoverPlanPresent,
        identityReady,
        unresolvedCoreDecisionCount: unresolvedCoreDecisionCodes.length,
        unresolvedCoreDecisionCodes,
        blockers,
      }
    })
    .sort((left, right) =>
      left.municipalityKey.localeCompare(right.municipalityKey),
    )

  const featureKeys = new Set<string>()
  for (const features of enabledFeaturesByMunicipality.values()) {
    for (const featureKey of features) {
      featureKeys.add(featureKey)
    }
  }
  const features = [...featureKeys].sort().map((featureKey) => ({
    featureKey,
    enabledMunicipalityCount: municipalities.filter((municipality) =>
      enabledFeaturesByMunicipality
        .get(municipality.municipalityKey)
        ?.has(featureKey),
    ).length,
    sourceManifestCount: productionManifests.filter(
      (manifest) => manifest.featureKey === featureKey,
    ).length,
    cutoverPlanCount: options.cutoverPlans.filter(
      (plan) => plan.featureKey === featureKey,
    ).length,
  }))
  const enabledFeatureAssignmentCount = municipalities.reduce(
    (count, municipality) => count + municipality.enabledFeatureCount,
    0,
  )
  const coveredEnabledFeatureAssignmentCount = municipalities.reduce(
    (count, municipality) => count + municipality.sourceManifestCount,
    0,
  )
  const coveredCutoverPlanAssignmentCount = municipalities.reduce(
    (count, municipality) => count + municipality.cutoverPlanCount,
    0,
  )

  return {
    summary: {
      currentMunicipalityCount: municipalities.length,
      assignedMunicipalityCount: municipalities.filter(
        ({ cohortKey }) => cohortKey !== null,
      ).length,
      readyMunicipalityCount: municipalities.filter(
        ({ status }) => status === 'ready',
      ).length,
      coreDecisionBlockedMunicipalityCount: municipalities.filter(
        ({ unresolvedCoreDecisionCount }) => unresolvedCoreDecisionCount > 0,
      ).length,
      productionIdentityManifestCount:
        identityPrerequisite.productionManifestCount,
      identityManifestCoveredMunicipalityCount: municipalities.filter(
        ({ identityManifestPresent }) => identityManifestPresent,
      ).length,
      productionIdentityCutoverPlanCount:
        identityPrerequisite.productionCutoverPlanCount,
      identityCutoverPlanCoveredMunicipalityCount: municipalities.filter(
        ({ identityCutoverPlanPresent }) => identityCutoverPlanPresent,
      ).length,
      identityReadyMunicipalityCount: municipalities.filter(
        ({ identityReady }) => identityReady,
      ).length,
      productionFeatureManifestCount: productionManifests.length,
      unmatchedProductionFeatureManifestCount,
      productionCoreCutoverPlanCount: options.cutoverPlans.filter(
        ({ featureKey }) => featureKey === 'core-shell',
      ).length,
      productionCutoverPlanCount: options.cutoverPlans.length,
      unmatchedProductionCutoverPlanCount,
      enabledFeatureAssignmentCount,
      coveredEnabledFeatureAssignmentCount,
      coveredCutoverPlanAssignmentCount,
    },
    features,
    municipalities,
  }
}
