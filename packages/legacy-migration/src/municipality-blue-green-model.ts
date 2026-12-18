import { databaseSchemaExpectationSchema } from '@dosvit/database/database-schema-expectation'
import { checksumExpectedMunicipalityCandidateImportRoleSeal } from '@dosvit/database/municipality-candidate-import-role-model'
import { z } from 'zod'

import { checksumJson } from './canonical-json'
import { identityMigrationFeatureKey } from './identity/identity-migration-source'
import {
  type RetainedFeatureMigrationKey,
  retainedFeatureMigrationCatalog,
  retainedFeatureMigrationImportOrder,
  retainedFeatureMigrationKeys,
} from './migration-catalog'
import type { JsonValue } from './migration-model'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const migrationKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
const migrationIdSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/u)
const clusterKeySchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/u)
const postgresIdentifierSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z][a-z0-9_]*$/u)
const tableNameSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z][a-z0-9_]*$/u)

export const municipalityDatabaseRouteSchema = z
  .object({
    clusterKey: clusterKeySchema,
    databaseName: postgresIdentifierSchema,
    databaseOwner: postgresIdentifierSchema,
    databaseRole: postgresIdentifierSchema,
  })
  .strict()

const currentRouteSchema = municipalityDatabaseRouteSchema.extend({
  updatedAt: z.string().datetime({ offset: true }),
})

const prerequisiteSchema = z
  .object({
    manifestChecksum: checksumSchema,
    reconciliationChecksum: checksumSchema,
    completionEvidenceChecksum: checksumSchema,
  })
  .strict()

const featureAssignmentSchema = z
  .object({
    featureKey: migrationKeySchema,
    enabled: z.boolean(),
    revision: z.number().int().positive(),
  })
  .strict()

const featureManifestSchema = z
  .object({
    featureKey: z.enum(retainedFeatureMigrationKeys),
    manifestChecksum: checksumSchema,
    cutoverPlanChecksum: checksumSchema,
    writeOpenApprovalKey: z
      .object({
        keyId: checksumSchema,
        publicKeySpkiBase64: z.string().min(1).max(1_024),
      })
      .strict(),
  })
  .strict()

const cutoverAuthoritySchema = z
  .object({
    featureKey: z.literal('core-shell'),
    manifestChecksum: checksumSchema,
    cutoverPlanChecksum: checksumSchema,
    writeOpenApprovalKey: z
      .object({
        keyId: checksumSchema,
        publicKeySpkiBase64: z.string().min(1).max(1_024),
      })
      .strict(),
  })
  .strict()

const identityCutoverAuthoritySchema = z
  .object({
    featureKey: z.literal(identityMigrationFeatureKey),
    manifestChecksum: checksumSchema,
    cutoverPlanChecksum: checksumSchema,
    writeOpenApprovalKey: z
      .object({
        keyId: checksumSchema,
        publicKeySpkiBase64: z.string().min(1).max(1_024),
      })
      .strict(),
  })
  .strict()

const baselineRowSchema = z
  .object({
    table: tableNameSchema,
    rowCount: z.number().int().nonnegative(),
  })
  .strict()

const isSorted = (values: readonly string[]): boolean =>
  values.every((value, index) => {
    const previous = values[index - 1]
    return previous === undefined || previous < value
  })

const addUniqueSortedIssue = (
  values: readonly string[],
  path: readonly (number | string)[],
  description: string,
  context: z.RefinementCtx,
): void => {
  if (new Set(values).size !== values.length || !isSorted(values)) {
    context.addIssue({
      code: 'custom',
      message: `${description} must be unique and sorted`,
      path: [...path],
    })
  }
}

export const municipalityFreshTargetBundleSchema = z
  .object({
    kind: z.literal('dosvit-municipality-fresh-target/v1'),
    municipalityId: z.uuid(),
    municipalityKey: migrationKeySchema,
    logtoOrganizationId: z.string().min(1).max(80),
    catalogVersion: z.literal(1),
    catalogChecksum: checksumSchema,
    currentRoute: currentRouteSchema,
    candidateRoute: municipalityDatabaseRouteSchema,
    candidateWritableRole: postgresIdentifierSchema,
    candidateRolePrivilegeChecksum: checksumSchema,
    candidateImportRole: postgresIdentifierSchema,
    candidateImportRolePrivilegeChecksum: checksumSchema,
    candidateImportRoleSealChecksum: checksumSchema,
    runtimeFleetAuthorityChecksum: checksumSchema,
    candidateSchema: databaseSchemaExpectationSchema,
    tenantMigrationPlan: z
      .object({
        checksum: checksumSchema,
        migrationCount: z.number().int().positive(),
        tailMigrationId: migrationIdSchema,
      })
      .strict(),
    core: prerequisiteSchema,
    identity: prerequisiteSchema,
    municipalityAuthority: cutoverAuthoritySchema,
    identityAuthority: identityCutoverAuthoritySchema,
    featureAssignments: z.array(featureAssignmentSchema).max(200),
    featureManifests: z.array(featureManifestSchema).max(23),
    allowedBaselineRows: z.array(baselineRowSchema).min(1).max(300),
    objectNamespace: z
      .object({
        kind: z.literal('empty-production-prefix'),
        bucket: z.string().min(3).max(63),
        prefix: z.string().min(1).max(200),
      })
      .strict(),
    cutover: z
      .object({
        strategy: z.literal('short-write-freeze'),
        maximumFreezeMinutes: z.number().int().positive().max(1_440),
      })
      .strict(),
  })
  .strict()
  .superRefine((bundle, context) => {
    if (
      bundle.currentRoute.databaseName === bundle.candidateRoute.databaseName
    ) {
      context.addIssue({
        code: 'custom',
        message: 'A fresh candidate must use a different database name',
        path: ['candidateRoute', 'databaseName'],
      })
    }
    if (
      new Set([
        bundle.candidateRoute.databaseOwner,
        bundle.candidateRoute.databaseRole,
        bundle.candidateWritableRole,
        bundle.candidateImportRole,
      ]).size !== 4
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Fresh-target database roles must all be distinct',
        path: ['candidateImportRole'],
      })
    }
    if (
      bundle.candidateImportRoleSealChecksum !==
      checksumExpectedMunicipalityCandidateImportRoleSeal({
        databaseName: bundle.candidateRoute.databaseName,
        databaseOwner: bundle.candidateRoute.databaseOwner,
        importRole: bundle.candidateImportRole,
      })
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'Candidate import-role seal must derive from the immutable database binding',
        path: ['candidateImportRoleSealChecksum'],
      })
    }
    if (
      bundle.candidateSchema.migrationPlanChecksum !==
      bundle.tenantMigrationPlan.checksum
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'Candidate schema expectation must derive from the bundled tenant migration plan',
        path: ['candidateSchema', 'migrationPlanChecksum'],
      })
    }
    if (
      bundle.municipalityAuthority.manifestChecksum !==
      bundle.core.manifestChecksum
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Municipality cutover authority must bind the Core manifest',
        path: ['municipalityAuthority', 'manifestChecksum'],
      })
    }
    if (
      bundle.identityAuthority.manifestChecksum !==
      bundle.identity.manifestChecksum
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Identity cutover authority must bind the Identity manifest',
        path: ['identityAuthority', 'manifestChecksum'],
      })
    }
    const expectedPrefix = `originals/${bundle.municipalityId}/`
    if (bundle.objectNamespace.prefix !== expectedPrefix) {
      context.addIssue({
        code: 'custom',
        message: `The production object prefix must be ${expectedPrefix}`,
        path: ['objectNamespace', 'prefix'],
      })
    }

    addUniqueSortedIssue(
      bundle.featureAssignments.map(({ featureKey }) => featureKey),
      ['featureAssignments'],
      'Feature assignments',
      context,
    )
    addUniqueSortedIssue(
      bundle.allowedBaselineRows.map(({ table }) => table),
      ['allowedBaselineRows'],
      'Baseline tables',
      context,
    )

    const enabledAssignments = new Set(
      bundle.featureAssignments
        .filter(({ enabled }) => enabled)
        .map(({ featureKey }) => featureKey),
    )
    const retainedFeatures = new Set<string>(retainedFeatureMigrationKeys)
    const unsupportedEnabledFeature = bundle.featureAssignments.find(
      ({ featureKey, enabled }) => enabled && !retainedFeatures.has(featureKey),
    )
    if (unsupportedEnabledFeature) {
      context.addIssue({
        code: 'custom',
        message: `Enabled feature ${unsupportedEnabledFeature.featureKey} has no retained importer`,
        path: ['featureAssignments'],
      })
    }
    const expectedFeatures = retainedFeatureMigrationImportOrder.filter(
      (featureKey) => enabledAssignments.has(featureKey),
    )
    const actualFeatures = bundle.featureManifests.map(
      ({ featureKey }) => featureKey,
    )
    if (actualFeatures.join('\u0000') !== expectedFeatures.join('\u0000')) {
      context.addIssue({
        code: 'custom',
        message:
          'Feature manifests must exactly cover enabled retained features in catalog order',
        path: ['featureManifests'],
      })
    }
  })

export type MunicipalityFreshTargetBundle = z.infer<
  typeof municipalityFreshTargetBundleSchema
>
export type MunicipalityDatabaseRoute = z.infer<
  typeof municipalityDatabaseRouteSchema
>

const asJson = (value: unknown): JsonValue => value as JsonValue

export const municipalityMigrationCatalogChecksum = checksumJson(
  asJson(retainedFeatureMigrationCatalog),
)

export const parseMunicipalityFreshTargetBundle = (
  input: unknown,
): MunicipalityFreshTargetBundle => {
  const bundle = municipalityFreshTargetBundleSchema.parse(input)
  if (bundle.catalogChecksum !== municipalityMigrationCatalogChecksum) {
    throw new Error('Municipality bundle targets a different migration catalog')
  }
  return bundle
}

/**
 * Production bundle construction consumes the separately generated schema
 * artifact through this boundary. A candidate self-baseline embedded in the
 * unsigned input is rejected rather than silently preferred.
 */
export const createMunicipalityFreshTargetBundleFromSchemaArtifact = (input: {
  readonly bundleWithoutCandidateSchema: unknown
  readonly candidateSchemaArtifact: unknown
}): MunicipalityFreshTargetBundle => {
  const base = input.bundleWithoutCandidateSchema
  if (
    !base ||
    typeof base !== 'object' ||
    Array.isArray(base) ||
    'candidateSchema' in base
  ) {
    throw new Error(
      'Municipality bundle input must not contain a candidate self-baseline',
    )
  }
  return parseMunicipalityFreshTargetBundle({
    ...base,
    candidateSchema: databaseSchemaExpectationSchema.parse(
      input.candidateSchemaArtifact,
    ),
  })
}

export const checksumMunicipalityFreshTargetBundle = (input: unknown): string =>
  checksumJson(asJson(parseMunicipalityFreshTargetBundle(input)))

export const requiredMunicipalityFeatureManifests = (
  bundle: MunicipalityFreshTargetBundle,
): readonly {
  readonly featureKey: RetainedFeatureMigrationKey
  readonly manifestChecksum: string
  readonly cutoverPlanChecksum: string
}[] => bundle.featureManifests

export const requiredMunicipalityCutoverAuthorities = (
  bundle: MunicipalityFreshTargetBundle,
): readonly {
  readonly featureKey: string
  readonly manifestChecksum: string
  readonly cutoverPlanChecksum: string
  readonly writeOpenApprovalKey: {
    readonly keyId: string
    readonly publicKeySpkiBase64: string
  }
}[] => [
  bundle.municipalityAuthority,
  bundle.identityAuthority,
  ...bundle.featureManifests,
]
