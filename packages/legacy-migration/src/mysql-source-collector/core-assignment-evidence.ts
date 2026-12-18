import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import {
  assertCoreReadinessInventoryMatchesManifest,
  type CoreReadinessInventory,
  parseCoreReadinessInventory,
} from '../core-readiness-inventory'
import { toTargetFeatureKey } from '../core-shell/build-core-shell-plan'
import type { LegacyCoreExport } from '../core-shell/core-shell-model'
import {
  type RetainedFeatureMigrationKey,
  retainedFeatureMigrationKeys,
} from '../migration-catalog-schema'
import { createDeterministicTargetId } from '../migration-identity'
import type { MigrationManifest } from '../migration-manifest'
import type { JsonValue } from '../migration-model'
import { LegacySourceCollectorError } from './collector-error'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const legacyIdSchema = z.string().regex(/^\d+$/u)
const municipalityKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
const sourceDatabaseSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[0-9A-Za-z_$-]+$/u)
const featureKeySchema = z.enum(retainedFeatureMigrationKeys)
const legacyStatusSchema = z.enum([
  'active',
  'inactive',
  'fallback',
  'suspended',
  'installing',
])

const assignmentSchema = z
  .object({
    municipalityId: z.string().uuid(),
    municipalityKey: municipalityKeySchema,
    featureKey: featureKeySchema,
    sourceDatabase: sourceDatabaseSchema,
    sourceVersion: z.string().min(1).max(120),
    active: z.boolean(),
    legacyStatus: legacyStatusSchema,
    legacyAssignmentId: legacyIdSchema,
    legacyApplicationRegistrationId: legacyIdSchema,
  })
  .strict()

const coreAssignmentEvidenceSchema = z
  .object({
    format: z.literal('dosvit-core-assignment-evidence/v1'),
    core: z
      .object({
        exportVersion: z.string().min(1).max(120),
        exportChecksum: checksumSchema,
        readinessChecksum: checksumSchema,
      })
      .strict(),
    assignments: z.array(assignmentSchema).min(1).max(10_000),
    evidenceChecksum: checksumSchema,
  })
  .strict()

export type CoreFeatureAssignmentEvidence = z.infer<typeof assignmentSchema>
export type CoreAssignmentEvidence = z.infer<
  typeof coreAssignmentEvidenceSchema
>

export type CoreAssignmentDatabaseScope = {
  readonly municipalityKey: string
  readonly featureKey: RetainedFeatureMigrationKey
  /** Exact restored MySQL database approved for this assignment. */
  readonly sourceDatabase: string
}

const fail = (code: string, message: string): never => {
  throw new LegacySourceCollectorError(code, message)
}

const evidencePayload = (
  evidence: CoreAssignmentEvidence,
): Omit<CoreAssignmentEvidence, 'evidenceChecksum'> => ({
  format: evidence.format,
  core: evidence.core,
  assignments: evidence.assignments,
})

export const checksumCoreAssignmentEvidence = (
  evidence: CoreAssignmentEvidence,
): string => checksumJson(evidencePayload(evidence) as unknown as JsonValue)

const assertAssignmentSemantics = (
  assignments: readonly CoreFeatureAssignmentEvidence[],
): void => {
  const municipalityFeatureIds = assignments.map(
    ({ municipalityId, featureKey }) => `${municipalityId}:${featureKey}`,
  )
  const municipalityFeatureKeys = assignments.map(
    ({ municipalityKey, featureKey }) => `${municipalityKey}:${featureKey}`,
  )
  if (
    new Set(municipalityFeatureIds).size !== municipalityFeatureIds.length ||
    new Set(municipalityFeatureKeys).size !== municipalityFeatureKeys.length
  ) {
    fail(
      'MYSQL_CORE_ASSIGNMENT_EVIDENCE_DUPLICATE',
      'Core assignment evidence contains a duplicate municipality feature',
    )
  }

  for (const assignment of assignments) {
    const authoritativeActive =
      assignment.legacyStatus === 'active'
        ? true
        : assignment.legacyStatus === 'inactive'
          ? false
          : null
    if (
      authoritativeActive !== null &&
      authoritativeActive !== assignment.active
    ) {
      fail(
        'MYSQL_CORE_ASSIGNMENT_STATE_MISMATCH',
        'Core assignment active state contradicts its authoritative legacy status',
      )
    }
  }
}

/** Parse once at the file/API boundary and reject both drift and ambiguity. */
export const parseCoreAssignmentEvidence = (
  input: unknown,
): CoreAssignmentEvidence => {
  const result = coreAssignmentEvidenceSchema.safeParse(input)
  if (!result.success) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_EVIDENCE_INVALID',
      'Core assignment evidence is unreadable or invalid',
    )
  }
  const evidence = result.data
  if (checksumCoreAssignmentEvidence(evidence) !== evidence.evidenceChecksum) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_EVIDENCE_CHECKSUM_MISMATCH',
      'Core assignment evidence does not match its checksum',
    )
  }
  assertAssignmentSemantics(evidence.assignments)
  return evidence
}

const registrationFor = (
  source: LegacyCoreExport,
  legacyApplicationRegistrationId: string,
) => {
  const registrations = source.modules.filter(
    ({ legacyId }) => legacyId === legacyApplicationRegistrationId,
  )
  if (registrations.length !== 1 || !registrations[0]) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_REGISTRATION_INVALID',
      'Core assignment references a missing or duplicate application registration',
    )
  }
  return registrations[0]
}

const assignmentForScope = (input: {
  readonly source: LegacyCoreExport
  readonly readiness: CoreReadinessInventory
  readonly coreManifest: MigrationManifest
  readonly scope: CoreAssignmentDatabaseScope
}): CoreFeatureAssignmentEvidence => {
  const municipalities = input.source.municipalities.filter(
    ({ key, deletedAt }) =>
      key === input.scope.municipalityKey && deletedAt === null,
  )
  const municipality = municipalities[0]
  const readinessMunicipalities = input.readiness.municipalities.filter(
    ({ municipalityKey }) => municipalityKey === input.scope.municipalityKey,
  )
  const readinessMunicipality = readinessMunicipalities[0]
  if (
    municipalities.length !== 1 ||
    !municipality ||
    readinessMunicipalities.length !== 1 ||
    !readinessMunicipality
  ) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_MUNICIPALITY_INVALID',
      'Core assignment scope does not identify one current readiness municipality',
    )
  }

  const expectedMunicipalityId = createDeterministicTargetId(
    input.coreManifest,
    { entityType: 'municipality', legacyId: municipality.legacyId },
  )
  if (readinessMunicipality.municipalityId !== expectedMunicipalityId) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_MUNICIPALITY_MISMATCH',
      'Core readiness municipality identity does not match the pinned export',
    )
  }

  const links = input.source.moduleLinks.filter((link) => {
    if (
      link.municipalityLegacyId !== municipality.legacyId ||
      link.deletedAt !== null
    ) {
      return false
    }
    const registration = registrationFor(input.source, link.moduleLegacyId)
    return toTargetFeatureKey(registration.name) === input.scope.featureKey
  })
  const authoritative = links.filter(
    ({ status }) => status === 'active' || status === 'inactive',
  )
  if (authoritative.length > 1) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_AUTHORITATIVE_DUPLICATE',
      'Core export contains multiple authoritative rows for this municipality feature',
    )
  }
  const selected =
    authoritative[0] ??
    [...links].sort(
      (left, right) => Number(right.legacyId) - Number(left.legacyId),
    )[0]
  if (!selected) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_MISSING',
      'Core export contains no current assignment for this municipality feature',
    )
  }
  if (
    authoritative.length === 0 &&
    readinessMunicipality.unresolvedCoreDecisionCodes.includes(
      'transition-only-feature',
    )
  ) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_TRANSITION_UNRESOLVED',
      'Core readiness still contains an unresolved transition-only feature',
    )
  }

  const registration = registrationFor(input.source, selected.moduleLegacyId)
  const active = readinessMunicipality.enabledFeatureKeys.includes(
    input.scope.featureKey,
  )
  const authoritativeActive =
    selected.status === 'active'
      ? true
      : selected.status === 'inactive'
        ? false
        : null
  if (authoritativeActive !== null && authoritativeActive !== active) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_READINESS_CONTRADICTION',
      'Core readiness contradicts the authoritative assignment state',
    )
  }

  return assignmentSchema.parse({
    municipalityId: readinessMunicipality.municipalityId,
    municipalityKey: readinessMunicipality.municipalityKey,
    featureKey: input.scope.featureKey,
    sourceDatabase: input.scope.sourceDatabase,
    sourceVersion: registration.version,
    active,
    legacyStatus: selected.status,
    legacyAssignmentId: selected.legacyId,
    legacyApplicationRegistrationId: registration.legacyId,
  })
}

/**
 * Derive the non-personal Core facts and bind the separately reviewed physical
 * database name. Installation signing keys are deliberately never read.
 */
export const createCoreAssignmentEvidence = (options: {
  readonly source: LegacyCoreExport
  readonly sourceExportChecksum: string
  readonly readiness: CoreReadinessInventory
  readonly coreManifest: MigrationManifest
  readonly databaseScopes: readonly CoreAssignmentDatabaseScope[]
}): CoreAssignmentEvidence => {
  const readiness = parseCoreReadinessInventory(options.readiness)
  try {
    assertCoreReadinessInventoryMatchesManifest(readiness, options.coreManifest)
  } catch {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_SOURCE_MISMATCH',
      'Core assignment generation inputs do not share one pinned export',
    )
  }
  if (
    options.sourceExportChecksum !== options.coreManifest.source.exportChecksum
  ) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_SOURCE_MISMATCH',
      'Core assignment generation inputs do not share one pinned export',
    )
  }
  if (options.databaseScopes.length === 0) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_SCOPE_MISSING',
      'Core assignment evidence requires at least one database scope',
    )
  }

  const assignments = options.databaseScopes
    .map((scope) =>
      assignmentForScope({
        source: options.source,
        readiness,
        coreManifest: options.coreManifest,
        scope,
      }),
    )
    .sort((left, right) =>
      `${left.municipalityKey}:${left.featureKey}`.localeCompare(
        `${right.municipalityKey}:${right.featureKey}`,
      ),
    )
  const unsigned = {
    format: 'dosvit-core-assignment-evidence/v1' as const,
    core: {
      exportVersion: options.coreManifest.source.version,
      exportChecksum: options.coreManifest.source.exportChecksum,
      readinessChecksum: checksumJson(readiness as unknown as JsonValue),
    },
    assignments,
  }
  return parseCoreAssignmentEvidence({
    ...unsigned,
    evidenceChecksum: checksumJson(unsigned as unknown as JsonValue),
  })
}

export type ResolvedCoreAssignmentEvidence = {
  readonly assignment: CoreFeatureAssignmentEvidence
  readonly evidenceChecksum: string
  readonly coreExportChecksum: string
}

/** Resolve exactly one assignment before opening the restored feature DB. */
export const resolveCoreAssignmentEvidence = (input: {
  readonly evidence: unknown
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly featureKey: RetainedFeatureMigrationKey
  readonly sourceVersion: string
  readonly sourceDatabase: string
}): ResolvedCoreAssignmentEvidence => {
  const evidence = parseCoreAssignmentEvidence(input.evidence)
  const municipalityAssignments = evidence.assignments.filter(
    ({ municipalityId }) => municipalityId === input.municipalityId,
  )
  if (municipalityAssignments.length === 0) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_MUNICIPALITY_MISMATCH',
      'Core assignment evidence does not match the requested municipality',
    )
  }
  if (
    municipalityAssignments.some(
      ({ municipalityKey }) => municipalityKey !== input.municipalityKey,
    )
  ) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_MUNICIPALITY_MISMATCH',
      'Core assignment evidence does not match the requested municipality',
    )
  }

  const featureAssignments = municipalityAssignments.filter(
    ({ featureKey }) => featureKey === input.featureKey,
  )
  if (featureAssignments.length === 0) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_FEATURE_MISMATCH',
      'Core assignment evidence does not match the selected feature',
    )
  }
  if (featureAssignments.length !== 1 || !featureAssignments[0]) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_EVIDENCE_DUPLICATE',
      'Core assignment evidence contains a duplicate municipality feature',
    )
  }
  const assignment = featureAssignments[0]
  if (assignment.sourceVersion !== input.sourceVersion) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_VERSION_MISMATCH',
      'Core assignment evidence does not match the selected source version',
    )
  }
  if (assignment.sourceDatabase !== input.sourceDatabase) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_DATABASE_MISMATCH',
      'Core assignment evidence does not match the selected source database',
    )
  }
  if (
    assignment.legacyStatus !== 'active' &&
    assignment.legacyStatus !== 'inactive'
  ) {
    return fail(
      'MYSQL_CORE_ASSIGNMENT_TRANSITION_UNSAFE',
      'Core assignment evidence points to a transition-only legacy row',
    )
  }

  return {
    assignment,
    evidenceChecksum: evidence.evidenceChecksum,
    coreExportChecksum: evidence.core.exportChecksum,
  }
}
