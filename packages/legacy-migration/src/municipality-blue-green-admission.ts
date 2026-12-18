import {
  assertMunicipalityDatabaseRolePrivileges,
  municipalityDatabaseRolePrivilegeEvidenceSchema,
} from '@dosvit/database/database-role-privileges'
import {
  assertMunicipalityCandidateImportRoleOpen,
  municipalityCandidateImportRoleOpenEvidenceSchema,
} from '@dosvit/database/municipality-candidate-import-role-model'
import { z } from 'zod'

import { checksumJson } from './canonical-json'
import type { JsonValue } from './migration-model'
import {
  checksumMunicipalityFreshTargetBundle,
  type MunicipalityFreshTargetBundle,
  municipalityDatabaseRouteSchema,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const featureKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
const tableNameSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z][a-z0-9_]*$/u)

const prerequisiteStateSchema = z
  .object({
    manifestChecksum: checksumSchema,
    reconciliationChecksum: checksumSchema,
    completionEvidenceChecksum: checksumSchema,
  })
  .strict()

export const municipalityFreshCandidateSnapshotSchema = z
  .object({
    municipalityId: z.uuid(),
    municipalityKey: featureKeySchema,
    currentRoute: municipalityDatabaseRouteSchema.extend({
      updatedAt: z.string().datetime({ offset: true }),
    }),
    candidateRoute: municipalityDatabaseRouteSchema,
    candidateRouteReferenceCount: z.number().int().nonnegative(),
    candidateRolePrivileges: municipalityDatabaseRolePrivilegeEvidenceSchema,
    candidateImportRolePrivileges:
      municipalityCandidateImportRoleOpenEvidenceSchema,
    logtoOrganizationId: z.string().min(1).max(80),
    featureAssignments: z.array(
      z
        .object({
          featureKey: featureKeySchema,
          enabled: z.boolean(),
          revision: z.number().int().positive(),
        })
        .strict(),
    ),
    core: prerequisiteStateSchema,
    identity: prerequisiteStateSchema,
    tenant: z
      .object({
        municipalityId: z.uuid(),
        databaseName: z.string().min(1).max(63),
        migrationPlanChecksum: checksumSchema,
        migrationCount: z.number().int().nonnegative(),
        tailMigrationId: z.string().min(1).max(200).nullable(),
        checkpoints: z.array(
          z
            .object({
              scopeId: z.string().min(1).max(260),
              manifestChecksum: checksumSchema,
              status: z.enum(['running', 'ready', 'completed']),
            })
            .strict(),
        ),
        stagedRecordCount: z.number().int().nonnegative(),
        identityMappingCount: z.number().int().nonnegative(),
        completionAuditCount: z.number().int().nonnegative(),
        tableRows: z.array(
          z
            .object({
              table: tableNameSchema,
              rowCount: z.number().int().nonnegative(),
            })
            .strict(),
        ),
      })
      .strict(),
    objects: z
      .object({
        bucket: z.string().min(3).max(63),
        prefix: z.string().min(1).max(200),
        objectCount: z.number().int().nonnegative(),
        byteCount: z.number().int().nonnegative(),
        inventoryChecksum: checksumSchema,
      })
      .strict(),
  })
  .strict()

export type MunicipalityFreshCandidateSnapshot = z.infer<
  typeof municipalityFreshCandidateSnapshotSchema
>

export type MunicipalityFreshTargetAdmissionErrorCode =
  | 'ADMISSION_ARTIFACT_INVALID'
  | 'ADMISSION_SCOPE_MISMATCH'
  | 'ADMISSION_ROUTE_DRIFT'
  | 'ADMISSION_CANDIDATE_ROUTED'
  | 'ADMISSION_ASSIGNMENT_DRIFT'
  | 'ADMISSION_CORE_PREREQUISITE_INVALID'
  | 'ADMISSION_IDENTITY_PREREQUISITE_INVALID'
  | 'ADMISSION_TENANT_TAIL_INVALID'
  | 'ADMISSION_CANDIDATE_NOT_FRESH'
  | 'ADMISSION_OBJECT_NAMESPACE_NOT_EMPTY'

export class MunicipalityFreshTargetAdmissionError extends Error {
  readonly code: MunicipalityFreshTargetAdmissionErrorCode

  constructor(
    code: MunicipalityFreshTargetAdmissionErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'MunicipalityFreshTargetAdmissionError'
    this.code = code
  }
}

const canonicalInstantSchema = z
  .string()
  .datetime({ offset: true })
  .refine((value) => new Date(value).toISOString() === value, {
    message: 'Timestamp must be a canonical UTC instant',
  })

const municipalityFreshTargetAdmissionPayloadSchema = z
  .object({
    kind: z.literal('dosvit-municipality-fresh-target-admission/v1'),
    municipalityId: z.uuid(),
    bundleChecksum: checksumSchema,
    snapshotChecksum: checksumSchema,
    rolePrivilegeChecksum: checksumSchema,
    importRolePrivilegeChecksum: checksumSchema,
    admittedAt: canonicalInstantSchema,
  })
  .strict()

export const municipalityFreshTargetAdmissionSchema =
  municipalityFreshTargetAdmissionPayloadSchema
    .extend({ admissionChecksum: checksumSchema })
    .strict()

export type MunicipalityFreshTargetAdmission = z.infer<
  typeof municipalityFreshTargetAdmissionSchema
>

const asJson = (value: unknown): JsonValue => value as JsonValue
const equalJson = (left: unknown, right: unknown): boolean =>
  checksumJson(asJson(left)) === checksumJson(asJson(right))

export const parseMunicipalityFreshTargetAdmission = (
  input: unknown,
): MunicipalityFreshTargetAdmission => {
  let admission: MunicipalityFreshTargetAdmission
  try {
    admission = municipalityFreshTargetAdmissionSchema.parse(input)
  } catch {
    throw new MunicipalityFreshTargetAdmissionError(
      'ADMISSION_ARTIFACT_INVALID',
      'Municipality candidate admission is not a strict artifact',
    )
  }
  const { admissionChecksum, ...payload } = admission
  if (checksumJson(asJson(payload)) !== admissionChecksum) {
    throw new MunicipalityFreshTargetAdmissionError(
      'ADMISSION_ARTIFACT_INVALID',
      'Municipality candidate admission checksum does not match its payload',
    )
  }
  return admission
}

const assertPrerequisite = (
  kind: 'core' | 'identity',
  expected: MunicipalityFreshTargetBundle[typeof kind],
  actual: MunicipalityFreshCandidateSnapshot[typeof kind],
): void => {
  if (equalJson(expected, actual)) return
  throw new MunicipalityFreshTargetAdmissionError(
    kind === 'core'
      ? 'ADMISSION_CORE_PREREQUISITE_INVALID'
      : 'ADMISSION_IDENTITY_PREREQUISITE_INVALID',
    `${kind} prerequisite does not match the immutable bundle`,
  )
}

const assertCandidateRowsAreFresh = (
  bundle: MunicipalityFreshTargetBundle,
  snapshot: MunicipalityFreshCandidateSnapshot,
): void => {
  const expectedRows = new Map(
    bundle.allowedBaselineRows.map(({ table, rowCount }) => [table, rowCount]),
  )
  const actualRows = new Map(
    snapshot.tenant.tableRows.map(({ table, rowCount }) => [table, rowCount]),
  )
  const mismatch = snapshot.tenant.tableRows.find(
    ({ table, rowCount }) => rowCount !== (expectedRows.get(table) ?? 0),
  )
  const missing = bundle.allowedBaselineRows.find(
    ({ table }) => !actualRows.has(table),
  )
  if (!mismatch && !missing) return
  throw new MunicipalityFreshTargetAdmissionError(
    'ADMISSION_CANDIDATE_NOT_FRESH',
    'Candidate database contains rows outside the explicit baseline',
  )
}

export const admitMunicipalityFreshTarget = (input: {
  readonly bundle: unknown
  readonly snapshot: unknown
  readonly admittedAt: Date
}): MunicipalityFreshTargetAdmission => {
  const bundle = parseMunicipalityFreshTargetBundle(input.bundle)
  const snapshot = municipalityFreshCandidateSnapshotSchema.parse(
    input.snapshot,
  )
  if (
    snapshot.municipalityId !== bundle.municipalityId ||
    snapshot.municipalityKey !== bundle.municipalityKey ||
    snapshot.logtoOrganizationId !== bundle.logtoOrganizationId ||
    snapshot.tenant.municipalityId !== bundle.municipalityId ||
    snapshot.tenant.databaseName !== bundle.candidateRoute.databaseName
  ) {
    throw new MunicipalityFreshTargetAdmissionError(
      'ADMISSION_SCOPE_MISMATCH',
      'Candidate snapshot targets a different municipality or database',
    )
  }
  if (
    !equalJson(snapshot.currentRoute, bundle.currentRoute) ||
    !equalJson(snapshot.candidateRoute, bundle.candidateRoute)
  ) {
    throw new MunicipalityFreshTargetAdmissionError(
      'ADMISSION_ROUTE_DRIFT',
      'Active or candidate database route changed after bundle review',
    )
  }
  if (snapshot.candidateRouteReferenceCount !== 0) {
    throw new MunicipalityFreshTargetAdmissionError(
      'ADMISSION_CANDIDATE_ROUTED',
      'Candidate database is already referenced by trusted platform routing',
    )
  }
  const privileges = snapshot.candidateRolePrivileges
  try {
    if (
      privileges.databaseName !== bundle.candidateRoute.databaseName ||
      privileges.databaseOwner !== bundle.candidateRoute.databaseOwner ||
      privileges.previewRole !== bundle.candidateRoute.databaseRole ||
      privileges.writableRole !== bundle.candidateWritableRole
    ) {
      throw new Error('Candidate runtime role identity drifted')
    }
    assertMunicipalityDatabaseRolePrivileges(
      privileges,
      bundle.candidateRolePrivilegeChecksum,
    )
  } catch {
    throw new MunicipalityFreshTargetAdmissionError(
      'ADMISSION_ROUTE_DRIFT',
      'Candidate runtime roles do not match the reviewed read/write privilege boundary',
    )
  }
  const importPrivileges = snapshot.candidateImportRolePrivileges
  try {
    if (
      importPrivileges.databaseName !== bundle.candidateRoute.databaseName ||
      importPrivileges.databaseOwner !== bundle.candidateRoute.databaseOwner ||
      importPrivileges.importRole !== bundle.candidateImportRole
    ) {
      throw new Error('Candidate import role identity drifted')
    }
    assertMunicipalityCandidateImportRoleOpen(
      importPrivileges,
      bundle.candidateImportRolePrivilegeChecksum,
      input.admittedAt.getTime(),
    )
  } catch {
    throw new MunicipalityFreshTargetAdmissionError(
      'ADMISSION_ROUTE_DRIFT',
      'Candidate import role does not match the reviewed executor boundary',
    )
  }
  if (!equalJson(snapshot.featureAssignments, bundle.featureAssignments)) {
    throw new MunicipalityFreshTargetAdmissionError(
      'ADMISSION_ASSIGNMENT_DRIFT',
      'Municipality feature assignments changed after bundle review',
    )
  }
  assertPrerequisite('core', bundle.core, snapshot.core)
  assertPrerequisite('identity', bundle.identity, snapshot.identity)

  if (
    snapshot.tenant.migrationPlanChecksum !==
      bundle.tenantMigrationPlan.checksum ||
    snapshot.tenant.migrationCount !==
      bundle.tenantMigrationPlan.migrationCount ||
    snapshot.tenant.tailMigrationId !==
      bundle.tenantMigrationPlan.tailMigrationId
  ) {
    throw new MunicipalityFreshTargetAdmissionError(
      'ADMISSION_TENANT_TAIL_INVALID',
      'Candidate database is not at the bundle tenant migration tail',
    )
  }

  const identityScope = `${bundle.municipalityId}/identity`
  const expectedIdentityCheckpoint =
    snapshot.tenant.checkpoints.length === 1 &&
    snapshot.tenant.checkpoints[0]?.scopeId === identityScope &&
    snapshot.tenant.checkpoints[0]?.manifestChecksum ===
      bundle.identity.manifestChecksum &&
    snapshot.tenant.checkpoints[0]?.status === 'completed'
  if (
    !expectedIdentityCheckpoint ||
    snapshot.tenant.stagedRecordCount !== 0 ||
    snapshot.tenant.identityMappingCount !== 0 ||
    snapshot.tenant.completionAuditCount !== 0
  ) {
    throw new MunicipalityFreshTargetAdmissionError(
      'ADMISSION_CANDIDATE_NOT_FRESH',
      'Candidate contains feature migration state or completion audits',
    )
  }
  assertCandidateRowsAreFresh(bundle, snapshot)

  if (
    snapshot.objects.bucket !== bundle.objectNamespace.bucket ||
    snapshot.objects.prefix !== bundle.objectNamespace.prefix ||
    snapshot.objects.objectCount !== 0 ||
    snapshot.objects.byteCount !== 0
  ) {
    throw new MunicipalityFreshTargetAdmissionError(
      'ADMISSION_OBJECT_NAMESPACE_NOT_EMPTY',
      'Final production municipality object prefix is not empty',
    )
  }

  const bundleChecksum = checksumMunicipalityFreshTargetBundle(bundle)
  const snapshotChecksum = checksumJson(asJson(snapshot))
  const admittedAt = input.admittedAt.toISOString()
  const admission = {
    kind: 'dosvit-municipality-fresh-target-admission/v1' as const,
    municipalityId: bundle.municipalityId,
    bundleChecksum,
    snapshotChecksum,
    rolePrivilegeChecksum: privileges.fingerprintChecksum,
    importRolePrivilegeChecksum: importPrivileges.fingerprintChecksum,
    admittedAt,
  }
  return {
    ...admission,
    admissionChecksum: checksumJson(asJson(admission)),
  }
}
