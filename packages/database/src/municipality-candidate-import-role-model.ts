import { z } from 'zod'

import {
  type CanonicalJsonValue,
  checksumCanonicalJson,
} from './canonical-json'

export const municipalityCandidateImportRolePolicyVersion =
  'dosvit-municipality-candidate-import-role/v1' as const
export const maximumImportCredentialLifetimeMilliseconds =
  7 * 24 * 60 * 60 * 1_000
export const municipalityCandidateImportRoleConnectionLimit = 8
export const municipalityCandidateImportRoleSettings = [
  'idle_in_transaction_session_timeout=30s',
  'lock_timeout=5s',
  'search_path=pg_catalog, public',
  'statement_timeout=5min',
] as const

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const identifierSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z][a-z0-9_]*$/u)
const nonnegativeCountSchema = z.number().int().nonnegative()

export const municipalityCandidateImportRoleOpenEvidenceSchema = z
  .object({
    kind: z.literal('dosvit-municipality-candidate-import-role-open/v1'),
    policyVersion: z.literal(municipalityCandidateImportRolePolicyVersion),
    databaseName: identifierSchema,
    databaseOwner: identifierSchema,
    importRole: identifierSchema,
    credentialExpiresAt: z.string().datetime({ offset: true }),
    tableCount: nonnegativeCountSchema,
    writableTableCount: nonnegativeCountSchema,
    sequenceCount: nonnegativeCountSchema,
    writableSequenceCount: nonnegativeCountSchema,
    roleBindingValid: z.boolean(),
    unsafeRoleAttributeCount: nonnegativeCountSchema,
    roleMembershipCount: nonnegativeCountSchema,
    roleConfigurationDriftCount: nonnegativeCountSchema,
    ownedObjectCount: nonnegativeCountSchema,
    crossDatabaseDependencyCount: nonnegativeCountSchema,
    unexpectedDatabaseConnectionCount: nonnegativeCountSchema,
    databasePrivilegeDriftCount: nonnegativeCountSchema,
    schemaPrivilegeDriftCount: nonnegativeCountSchema,
    relationPrivilegeDriftCount: nonnegativeCountSchema,
    columnPrivilegeDriftCount: nonnegativeCountSchema,
    sequencePrivilegeDriftCount: nonnegativeCountSchema,
    routinePrivilegeDriftCount: nonnegativeCountSchema,
    defaultPrivilegeDriftCount: nonnegativeCountSchema,
    catalogChecksum: checksumSchema,
    fingerprintChecksum: checksumSchema,
  })
  .strict()

export type MunicipalityCandidateImportRoleOpenEvidence = z.infer<
  typeof municipalityCandidateImportRoleOpenEvidenceSchema
>

export type MunicipalityCandidateImportRoleOpenEvidencePayload = Omit<
  MunicipalityCandidateImportRoleOpenEvidence,
  'fingerprintChecksum'
>

export const createMunicipalityCandidateImportRoleOpenEvidence = (
  input: MunicipalityCandidateImportRoleOpenEvidencePayload,
): MunicipalityCandidateImportRoleOpenEvidence =>
  municipalityCandidateImportRoleOpenEvidenceSchema.parse({
    ...input,
    fingerprintChecksum: checksumCanonicalJson(asCanonical(input)),
  })

export const municipalityCandidateImportRoleSealedEvidenceSchema = z
  .object({
    kind: z.literal('dosvit-municipality-candidate-import-role-sealed/v1'),
    policyVersion: z.literal(municipalityCandidateImportRolePolicyVersion),
    databaseName: identifierSchema,
    databaseOwner: identifierSchema,
    importRole: identifierSchema,
    roleBindingValid: z.literal(true),
    unsafeRoleAttributeCount: z.literal(0),
    activeSessionCount: z.literal(0),
    roleMembershipCount: z.literal(0),
    roleConfigurationCount: z.literal(0),
    ownedObjectCount: z.literal(0),
    crossDatabaseDependencyCount: z.literal(0),
    databasePrivilegeCount: z.literal(0),
    schemaPrivilegeCount: z.literal(0),
    relationPrivilegeCount: z.literal(0),
    columnPrivilegeCount: z.literal(0),
    sequencePrivilegeCount: z.literal(0),
    routinePrivilegeCount: z.literal(0),
    defaultPrivilegeCount: z.literal(0),
    fingerprintChecksum: checksumSchema,
  })
  .strict()

export type MunicipalityCandidateImportRoleSealedEvidence = z.infer<
  typeof municipalityCandidateImportRoleSealedEvidenceSchema
>

const asCanonical = (value: unknown): CanonicalJsonValue =>
  value as CanonicalJsonValue

export const municipalityCandidateImportRoleBindingComment = (input: {
  readonly databaseName: string
  readonly databaseOwner: string
  readonly importRole: string
}): string =>
  `${municipalityCandidateImportRolePolicyVersion}:${JSON.stringify({
    databaseName: input.databaseName,
    databaseOwner: input.databaseOwner,
    importRole: input.importRole,
  })}`

export const expectedMunicipalityCandidateImportRoleSeal = (input: {
  readonly databaseName: string
  readonly databaseOwner: string
  readonly importRole: string
}): MunicipalityCandidateImportRoleSealedEvidence => {
  const evidence = {
    kind: 'dosvit-municipality-candidate-import-role-sealed/v1',
    policyVersion: municipalityCandidateImportRolePolicyVersion,
    databaseName: input.databaseName,
    databaseOwner: input.databaseOwner,
    importRole: input.importRole,
    roleBindingValid: true,
    unsafeRoleAttributeCount: 0,
    activeSessionCount: 0,
    roleMembershipCount: 0,
    roleConfigurationCount: 0,
    ownedObjectCount: 0,
    crossDatabaseDependencyCount: 0,
    databasePrivilegeCount: 0,
    schemaPrivilegeCount: 0,
    relationPrivilegeCount: 0,
    columnPrivilegeCount: 0,
    sequencePrivilegeCount: 0,
    routinePrivilegeCount: 0,
    defaultPrivilegeCount: 0,
  } as const
  return municipalityCandidateImportRoleSealedEvidenceSchema.parse({
    ...evidence,
    fingerprintChecksum: checksumCanonicalJson(asCanonical(evidence)),
  })
}

export const checksumExpectedMunicipalityCandidateImportRoleSeal = (input: {
  readonly databaseName: string
  readonly databaseOwner: string
  readonly importRole: string
}): string =>
  expectedMunicipalityCandidateImportRoleSeal(input).fingerprintChecksum

export const assertMunicipalityCandidateImportRoleOpen = (
  rawEvidence: unknown,
  expectedChecksum: string,
  now = Date.now(),
): MunicipalityCandidateImportRoleOpenEvidence => {
  const evidence =
    municipalityCandidateImportRoleOpenEvidenceSchema.parse(rawEvidence)
  const { fingerprintChecksum, ...fingerprintPayload } = evidence
  const expiresAt = Date.parse(evidence.credentialExpiresAt)
  if (
    fingerprintChecksum !== expectedChecksum ||
    fingerprintChecksum !==
      checksumCanonicalJson(asCanonical(fingerprintPayload)) ||
    evidence.tableCount <= 0 ||
    evidence.writableTableCount !== evidence.tableCount ||
    evidence.writableSequenceCount !== evidence.sequenceCount ||
    !evidence.roleBindingValid ||
    evidence.unsafeRoleAttributeCount !== 0 ||
    evidence.roleMembershipCount !== 0 ||
    evidence.roleConfigurationDriftCount !== 0 ||
    evidence.ownedObjectCount !== 0 ||
    evidence.crossDatabaseDependencyCount !== 0 ||
    evidence.unexpectedDatabaseConnectionCount !== 0 ||
    evidence.databasePrivilegeDriftCount !== 0 ||
    evidence.schemaPrivilegeDriftCount !== 0 ||
    evidence.relationPrivilegeDriftCount !== 0 ||
    evidence.columnPrivilegeDriftCount !== 0 ||
    evidence.sequencePrivilegeDriftCount !== 0 ||
    evidence.routinePrivilegeDriftCount !== 0 ||
    evidence.defaultPrivilegeDriftCount !== 0 ||
    !Number.isFinite(expiresAt) ||
    expiresAt <= now ||
    expiresAt - now > maximumImportCredentialLifetimeMilliseconds
  ) {
    throw new Error(
      'Candidate import role does not preserve the reviewed executor boundary',
    )
  }
  return evidence
}

export const assertMunicipalityCandidateImportRoleSealed = (
  rawEvidence: unknown,
  expectedChecksum: string,
): MunicipalityCandidateImportRoleSealedEvidence => {
  const evidence =
    municipalityCandidateImportRoleSealedEvidenceSchema.parse(rawEvidence)
  const expected = expectedMunicipalityCandidateImportRoleSeal(evidence)
  if (
    evidence.fingerprintChecksum !== expectedChecksum ||
    evidence.fingerprintChecksum !== expected.fingerprintChecksum
  ) {
    throw new Error('Candidate import role is not deterministically sealed')
  }
  return evidence
}
