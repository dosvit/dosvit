import { z } from 'zod'

import type {
  CoreShellIssueCode,
  CoreShellPlan,
  LegacyCoreExport,
} from './core-shell/core-shell-model'
import { createDeterministicTargetId } from './migration-identity'
import type { MigrationManifest } from './migration-manifest'

const keySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/)

const coreShellIssueCodeSchema = z.enum([
  'invalid-domain',
  'conflicting-navigation',
  'cross-municipality-administrative-center',
  'transition-only-feature',
])

const municipalityScopeSchema = z
  .object({
    municipalityKey: keySchema,
    municipalityId: z.string().uuid(),
    enabledFeatureKeys: z.array(keySchema),
    unresolvedCoreDecisionCodes: z.array(coreShellIssueCodeSchema),
  })
  .strict()

const coreReadinessInventorySchema = z
  .object({
    version: z.literal(1),
    source: z
      .object({
        version: z.string().min(1).max(120),
        exportChecksum: checksumSchema,
      })
      .strict(),
    importerVersion: z.string().min(1).max(120),
    reviewedExceptionsChecksum: checksumSchema,
    municipalities: z.array(municipalityScopeSchema),
  })
  .strict()

export type CoreReadinessMunicipalityScope = z.infer<
  typeof municipalityScopeSchema
>

export type CoreReadinessScope = {
  readonly municipalities: readonly CoreReadinessMunicipalityScope[]
}

export type CoreReadinessInventory = z.infer<
  typeof coreReadinessInventorySchema
>

const assertUniqueSortedValues = (
  values: readonly string[],
  description: string,
): void => {
  const sorted = [...values].sort()
  if (new Set(values).size !== values.length) {
    throw new Error(`${description} contains duplicate values`)
  }
  if (values.some((value, index) => value !== sorted[index])) {
    throw new Error(`${description} must be sorted`)
  }
}

export const parseCoreReadinessInventory = (
  input: unknown,
): CoreReadinessInventory => {
  const inventory = coreReadinessInventorySchema.parse(input)
  assertUniqueSortedValues(
    inventory.municipalities.map(({ municipalityKey }) => municipalityKey),
    'Core readiness municipality keys',
  )
  if (
    new Set(
      inventory.municipalities.map(({ municipalityId }) => municipalityId),
    ).size !== inventory.municipalities.length
  ) {
    throw new Error('Core readiness municipality IDs contain duplicate values')
  }
  for (const municipality of inventory.municipalities) {
    assertUniqueSortedValues(
      municipality.enabledFeatureKeys,
      `Enabled feature keys for ${municipality.municipalityKey}`,
    )
    assertUniqueSortedValues(
      municipality.unresolvedCoreDecisionCodes,
      `Unresolved Core decisions for ${municipality.municipalityKey}`,
    )
  }
  return inventory
}

export const assertCoreReadinessInventoryMatchesManifest = (
  inventory: CoreReadinessInventory,
  manifest: MigrationManifest,
): void => {
  if (
    manifest.municipalityKey !== 'core-platform' ||
    manifest.featureKey !== 'core-shell' ||
    inventory.source.version !== manifest.source.version ||
    inventory.source.exportChecksum !== manifest.source.exportChecksum ||
    inventory.importerVersion !== manifest.importerVersion
  ) {
    throw new Error(
      'Core readiness inventory does not match its pinned Core manifest',
    )
  }
}

export const buildCoreReadinessScope = (options: {
  readonly source: LegacyCoreExport
  readonly plan: CoreShellPlan
  readonly coreManifest: MigrationManifest
}): CoreReadinessScope => {
  const currentMunicipalities = options.source.municipalities.filter(
    ({ deletedAt }) => deletedAt === null,
  )
  const municipalityKeyByTargetId = new Map(
    currentMunicipalities.map((municipality) => [
      createDeterministicTargetId(options.coreManifest, {
        entityType: 'municipality',
        legacyId: municipality.legacyId,
      }),
      municipality.key,
    ]),
  )
  const enabledFeatureKeysByMunicipality = new Map<string, Set<string>>()
  for (const record of options.plan.records) {
    if (record.value.kind !== 'feature' || !record.value.enabled) {
      continue
    }
    const municipalityKey = municipalityKeyByTargetId.get(
      record.value.municipalityId,
    )
    if (!municipalityKey) {
      throw new Error('Core plan feature references an unknown municipality')
    }
    const featureKeys =
      enabledFeatureKeysByMunicipality.get(municipalityKey) ?? new Set()
    featureKeys.add(record.value.featureKey)
    enabledFeatureKeysByMunicipality.set(municipalityKey, featureKeys)
  }

  const municipalityKeyByLegacyId = new Map(
    currentMunicipalities.map((municipality) => [
      municipality.legacyId,
      municipality.key,
    ]),
  )
  const issueCodesByMunicipality = new Map<string, Set<CoreShellIssueCode>>()
  for (const issue of options.plan.issues) {
    const municipalityKey = municipalityKeyByLegacyId.get(
      issue.municipalityLegacyId,
    )
    if (!municipalityKey) {
      throw new Error('Core plan issue references an unknown municipality')
    }
    const issueCodes =
      issueCodesByMunicipality.get(municipalityKey) ??
      new Set<CoreShellIssueCode>()
    issueCodes.add(issue.code)
    issueCodesByMunicipality.set(municipalityKey, issueCodes)
  }

  return {
    municipalities: currentMunicipalities
      .map((municipality) => ({
        municipalityKey: municipality.key,
        municipalityId: createDeterministicTargetId(options.coreManifest, {
          entityType: 'municipality',
          legacyId: municipality.legacyId,
        }),
        enabledFeatureKeys: [
          ...(enabledFeatureKeysByMunicipality.get(municipality.key) ??
            new Set<string>()),
        ].sort(),
        unresolvedCoreDecisionCodes: [
          ...(issueCodesByMunicipality.get(municipality.key) ??
            new Set<CoreShellIssueCode>()),
        ].sort(),
      }))
      .sort((left, right) =>
        left.municipalityKey.localeCompare(right.municipalityKey),
      ),
  }
}

export const createCoreReadinessInventory = (options: {
  readonly scope: CoreReadinessScope
  readonly coreManifest: MigrationManifest
  readonly reviewedExceptionsChecksum: string
}): CoreReadinessInventory =>
  parseCoreReadinessInventory({
    version: 1,
    source: {
      version: options.coreManifest.source.version,
      exportChecksum: options.coreManifest.source.exportChecksum,
    },
    importerVersion: options.coreManifest.importerVersion,
    reviewedExceptionsChecksum: options.reviewedExceptionsChecksum,
    municipalities: options.scope.municipalities,
  })
