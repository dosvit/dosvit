import { describe, expect, it } from 'vitest'
import {
  assertMunicipalityDatabaseRolePrivileges,
  type MunicipalityDatabaseRolePrivilegeEvidence,
  municipalityDatabaseRolePolicyVersion,
} from './municipality-database-role-privileges'
import {
  generateMunicipalityDatabaseRoleSecret,
  MunicipalityDatabaseRoleCredentialRecoveryError,
  provisionMunicipalityDatabaseRoles,
} from './municipality-database-role-provisioner'

const checksum = 'a'.repeat(64)

const validEvidence = (): MunicipalityDatabaseRolePrivilegeEvidence => ({
  policyVersion: municipalityDatabaseRolePolicyVersion,
  databaseName: 'dosvit_test_candidate',
  databaseOwner: 'dosvit_test_candidate_owner',
  previewRole: 'dosvit_test_candidate_preview',
  writableRole: 'dosvit_test_candidate_write',
  previewCredentialExpiresAt: new Date(
    Date.now() + 24 * 60 * 60 * 1_000,
  ).toISOString(),
  writableCredentialExpiresAt: new Date(
    Date.now() + 30 * 24 * 60 * 60 * 1_000,
  ).toISOString(),
  tableCount: 2,
  previewReadableTableCount: 2,
  previewDmlTableCount: 0,
  writableReadableTableCount: 2,
  writableDmlTableCount: 2,
  roleBindingValid: true,
  unsafeRoleAttributeCount: 0,
  roleMembershipCount: 0,
  roleConfigurationCount: 8,
  roleConfigurationDriftCount: 0,
  ownedRuntimeObjectCount: 0,
  crossDatabaseDependencyCount: 0,
  unexpectedDatabaseConnectionCount: 0,
  securityDefinerRoutineCount: 0,
  databasePrivilegeDriftCount: 0,
  schemaPrivilegeDriftCount: 0,
  relationPrivilegeDriftCount: 0,
  columnPrivilegeDriftCount: 0,
  sequencePrivilegeDriftCount: 0,
  routinePrivilegeDriftCount: 0,
  defaultPrivilegeDriftCount: 0,
  fingerprintChecksum: checksum,
})

const neverUsedSink = {
  stage: () => {
    throw new Error('credential sink must not be reached')
  },
  activate: () => undefined,
  abort: () => undefined,
}

describe('municipality database role policy', () => {
  it('accepts exact secret-free evidence', () => {
    const evidence = validEvidence()
    expect(() =>
      assertMunicipalityDatabaseRolePrivileges(
        evidence,
        evidence.fingerprintChecksum,
      ),
    ).not.toThrow()
  })

  it.each([
    ['tableCount', 0],
    ['previewReadableTableCount', 1],
    ['previewDmlTableCount', 1],
    ['writableReadableTableCount', 1],
    ['writableDmlTableCount', 1],
    ['roleBindingValid', false],
    ['unsafeRoleAttributeCount', 1],
    ['roleMembershipCount', 1],
    ['roleConfigurationDriftCount', 1],
    ['ownedRuntimeObjectCount', 1],
    ['crossDatabaseDependencyCount', 1],
    ['unexpectedDatabaseConnectionCount', 1],
    ['securityDefinerRoutineCount', 1],
    ['databasePrivilegeDriftCount', 1],
    ['schemaPrivilegeDriftCount', 1],
    ['relationPrivilegeDriftCount', 1],
    ['columnPrivilegeDriftCount', 1],
    ['sequencePrivilegeDriftCount', 1],
    ['routinePrivilegeDriftCount', 1],
    ['defaultPrivilegeDriftCount', 1],
  ] as const)('rejects %s policy drift', (field, value) => {
    const evidence = { ...validEvidence(), [field]: value }
    expect(() =>
      assertMunicipalityDatabaseRolePrivileges(evidence, checksum),
    ).toThrow('read/write boundary')
  })

  it('rejects a fingerprint mismatch', () => {
    expect(() =>
      assertMunicipalityDatabaseRolePrivileges(validEvidence(), 'b'.repeat(64)),
    ).toThrow('read/write boundary')
  })

  it.each([
    ['previewCredentialExpiresAt', new Date(Date.now() - 1_000).toISOString()],
    [
      'previewCredentialExpiresAt',
      new Date(Date.now() + 8 * 24 * 60 * 60 * 1_000).toISOString(),
    ],
    ['writableCredentialExpiresAt', 'not-an-instant'],
    [
      'writableCredentialExpiresAt',
      new Date(Date.now() + 91 * 24 * 60 * 60 * 1_000).toISOString(),
    ],
  ] as const)('rejects unsafe %s', (field, value) => {
    const evidence = { ...validEvidence(), [field]: value }
    expect(() =>
      assertMunicipalityDatabaseRolePrivileges(evidence, checksum),
    ).toThrow('read/write boundary')
  })
})

describe('municipality database role credentials', () => {
  it('generates independent high-entropy-looking secrets', () => {
    const generated = Array.from(
      { length: 16 },
      generateMunicipalityDatabaseRoleSecret,
    )
    expect(new Set(generated).size).toBe(generated.length)
    for (const secret of generated) {
      expect(Buffer.byteLength(secret, 'utf8')).toBeGreaterThanOrEqual(32)
      expect(new Set(secret).size).toBeGreaterThanOrEqual(12)
      expect(
        [...secret].some((character) => {
          const codePoint = character.codePointAt(0) ?? 0
          return codePoint <= 31 || codePoint === 127
        }),
      ).toBe(false)
    }
  })

  it('rejects weak credentials before connecting', async () => {
    await expect(
      provisionMunicipalityDatabaseRoles({
        candidateAdmin: {},
        expectedDatabaseName: 'dosvit_test_candidate',
        expectedDatabaseOwner: 'dosvit_test_candidate_owner',
        previewRole: 'dosvit_test_candidate_preview',
        writableRole: 'dosvit_test_candidate_write',
        previewSecret: 'weak',
        writableSecret:
          'Another-Strong-Writable-Secret-With-Enough-Entropy-2026!',
        credentialSink: neverUsedSink,
      }),
    ).rejects.toThrow('not strong enough')
  })

  it('rejects one credential reused across roles before connecting', async () => {
    const reused = 'Shared-But-Strong-Role-Secret-With-Enough-Entropy-2026!'
    await expect(
      provisionMunicipalityDatabaseRoles({
        candidateAdmin: {},
        expectedDatabaseName: 'dosvit_test_candidate',
        expectedDatabaseOwner: 'dosvit_test_candidate_owner',
        previewRole: 'dosvit_test_candidate_preview',
        writableRole: 'dosvit_test_candidate_write',
        previewSecret: reused,
        writableSecret: reused,
        credentialSink: neverUsedSink,
      }),
    ).rejects.toThrow('must be distinct')
  })

  it('rejects unsafe identifiers before connecting', async () => {
    await expect(
      provisionMunicipalityDatabaseRoles({
        candidateAdmin: {},
        expectedDatabaseName: 'dosvit_test_candidate;drop database postgres',
        expectedDatabaseOwner: 'dosvit_test_candidate_owner',
        previewRole: 'dosvit_test_candidate_preview',
        writableRole: 'dosvit_test_candidate_write',
        credentialSink: neverUsedSink,
      }),
    ).rejects.toThrow('unsafe identifier')
  })

  it('exposes only a durable receipt when post-commit activation needs recovery', () => {
    const error = new MunicipalityDatabaseRoleCredentialRecoveryError(
      'dosvit_test_candidate:receipt:42',
      checksum,
    )
    expect(error.code).toBe(
      'MUNICIPALITY_DATABASE_CREDENTIAL_ACTIVATION_REQUIRED',
    )
    expect(error.credentialReceipt).toBe('dosvit_test_candidate:receipt:42')
    expect(error.summaryChecksum).toBe(checksum)
    expect(JSON.stringify(error)).not.toContain('secret')
    expect(JSON.stringify(error)).not.toContain('SCRAM')
  })
})
