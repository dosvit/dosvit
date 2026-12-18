import type { MigrationCutoverPlan } from '../migration-cutover-plan'
import { assertMigrationCutoverStrategyCompatible } from '../migration-cutover-plan'
import type { MigrationManifest } from '../migration-manifest'
import { createMigrationScope } from '../migration-manifest'
import {
  assertIdentityMigrationManifestMetadata,
  identityMigrationFeatureKey,
} from './identity-migration-source'

type CurrentMunicipalityIdentity = {
  readonly municipalityKey: string
  readonly municipalityId: string
}

export type IdentityCohortPrerequisite = {
  readonly manifestMunicipalityKeys: ReadonlySet<string>
  readonly cutoverPlanMunicipalityKeys: ReadonlySet<string>
  readonly productionManifestCount: number
  readonly productionCutoverPlanCount: number
}

/**
 * Matches public municipality coordinates only. Identity exports, reviewed
 * account decisions, email addresses, and Logto subjects never enter cohort
 * readiness output.
 */
export const reconcileIdentityCohortPrerequisite = (options: {
  readonly municipalities: readonly CurrentMunicipalityIdentity[]
  readonly productionManifests: readonly MigrationManifest[]
  readonly cutoverPlans: readonly MigrationCutoverPlan[]
}): IdentityCohortPrerequisite => {
  const municipalityIdByKey = new Map(
    options.municipalities.map(({ municipalityId, municipalityKey }) => [
      municipalityKey,
      municipalityId,
    ]),
  )
  const manifests = options.productionManifests.filter(
    ({ featureKey }) => featureKey === identityMigrationFeatureKey,
  )
  const manifestMunicipalityKeys = new Set<string>()
  const manifestChecksumByMunicipality = new Map<string, string>()
  for (const manifest of manifests) {
    assertIdentityMigrationManifestMetadata(manifest)
    const expectedMunicipalityId = municipalityIdByKey.get(
      manifest.municipalityKey,
    )
    if (!expectedMunicipalityId) {
      throw new Error(
        `Identity migration manifest references an unknown municipality: ${manifest.municipalityKey}`,
      )
    }
    if (expectedMunicipalityId !== manifest.municipalityId) {
      throw new Error(
        `Identity migration manifest municipality ID does not match Core: ${manifest.municipalityKey}`,
      )
    }
    if (manifestMunicipalityKeys.has(manifest.municipalityKey)) {
      throw new Error(
        `Identity migration manifest is duplicated: ${manifest.municipalityKey}/identity`,
      )
    }
    manifestMunicipalityKeys.add(manifest.municipalityKey)
    manifestChecksumByMunicipality.set(
      manifest.municipalityKey,
      createMigrationScope(manifest).manifestChecksum,
    )
  }

  const identityCutoverPlans = options.cutoverPlans.filter(
    ({ featureKey }) => featureKey === identityMigrationFeatureKey,
  )
  const cutoverPlanMunicipalityKeys = new Set<string>()
  for (const plan of identityCutoverPlans) {
    assertMigrationCutoverStrategyCompatible(plan)
    const expectedMunicipalityId = municipalityIdByKey.get(plan.municipalityKey)
    if (!expectedMunicipalityId) {
      throw new Error(
        `Identity cutover plan references an unknown municipality: ${plan.municipalityKey}`,
      )
    }
    if (expectedMunicipalityId !== plan.municipalityId) {
      throw new Error(
        `Identity cutover plan municipality ID does not match Core: ${plan.municipalityKey}`,
      )
    }
    const manifestChecksum = manifestChecksumByMunicipality.get(
      plan.municipalityKey,
    )
    if (
      manifestChecksum !== undefined &&
      plan.migrationManifestChecksum !== manifestChecksum
    ) {
      throw new Error(
        `Identity cutover plan does not match its exact migration manifest: ${plan.municipalityKey}`,
      )
    }
    if (cutoverPlanMunicipalityKeys.has(plan.municipalityKey)) {
      throw new Error(
        `Identity cutover plan is duplicated: ${plan.municipalityKey}/identity`,
      )
    }
    cutoverPlanMunicipalityKeys.add(plan.municipalityKey)
  }

  return {
    manifestMunicipalityKeys,
    cutoverPlanMunicipalityKeys,
    productionManifestCount: manifests.length,
    productionCutoverPlanCount: identityCutoverPlans.length,
  }
}
