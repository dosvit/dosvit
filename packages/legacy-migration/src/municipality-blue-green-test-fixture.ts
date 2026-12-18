import { createDatabaseSchemaExpectation } from '@dosvit/database/database-schema-expectation'
import {
  createMunicipalityCandidateImportRoleOpenEvidence,
  type MunicipalityCandidateImportRoleOpenEvidence,
} from '@dosvit/database/municipality-candidate-import-role-model'

import { checksumJson } from './canonical-json'

/** Minimal internally consistent schema expectation for non-database unit tests. */
export const createTestCandidateSchemaExpectation = (
  migrationPlanChecksum: string,
) =>
  createDatabaseSchemaExpectation({
    migrationPlanChecksum,
    fingerprint: {
      extensions: [],
      grants: [],
      migrations: [],
      relations: [],
      schemas: [{ name: 'public', owner: '@database-owner' }],
      schemaObjects: [],
      sequences: [],
    },
  })

/** Strict, self-checksummed import-role evidence for non-database unit tests. */
export const createTestCandidateImportRoleOpenEvidence = (input: {
  readonly databaseName: string
  readonly databaseOwner: string
  readonly importRole: string
  readonly credentialExpiresAt: string
  readonly tableCount?: number
  readonly sequenceCount?: number
}): MunicipalityCandidateImportRoleOpenEvidence => {
  const tableCount = input.tableCount ?? 1
  const sequenceCount = input.sequenceCount ?? 0
  return createMunicipalityCandidateImportRoleOpenEvidence({
    kind: 'dosvit-municipality-candidate-import-role-open/v1',
    policyVersion: 'dosvit-municipality-candidate-import-role/v1',
    databaseName: input.databaseName,
    databaseOwner: input.databaseOwner,
    importRole: input.importRole,
    credentialExpiresAt: input.credentialExpiresAt,
    tableCount,
    writableTableCount: tableCount,
    sequenceCount,
    writableSequenceCount: sequenceCount,
    roleBindingValid: true,
    unsafeRoleAttributeCount: 0,
    roleMembershipCount: 0,
    roleConfigurationDriftCount: 0,
    ownedObjectCount: 0,
    crossDatabaseDependencyCount: 0,
    unexpectedDatabaseConnectionCount: 0,
    databasePrivilegeDriftCount: 0,
    schemaPrivilegeDriftCount: 0,
    relationPrivilegeDriftCount: 0,
    columnPrivilegeDriftCount: 0,
    sequencePrivilegeDriftCount: 0,
    routinePrivilegeDriftCount: 0,
    defaultPrivilegeDriftCount: 0,
    catalogChecksum: checksumJson({
      databaseName: input.databaseName,
      databaseOwner: input.databaseOwner,
      importRole: input.importRole,
      tableCount,
      sequenceCount,
    }),
  })
}
