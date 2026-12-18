import { describe, expect, it } from 'vitest'

import {
  digestMunicipalityDatabaseRelocationEvidence,
  municipalityDatabaseRouteRelocationInputSchema,
} from './municipality-database-route-relocation'

const fingerprint = '1'.repeat(64)
const input = {
  operation: 'move',
  municipalityId: '00000000-0000-4000-8000-000000000101',
  expectedSource: {
    clusterKey: 'local-primary',
    databaseName: 'dosvit_test_hromada',
    databaseOwner: 'dosvit_test_hromada_owner',
    databaseRole: 'dosvit_test_hromada_runtime',
    updatedAt: '2026-08-02T10:00:00.000Z',
  },
  destination: {
    clusterKey: 'local-relocation',
    databaseName: 'dosvit_test_hromada',
    databaseOwner: 'dosvit_test_hromada_owner',
    databaseRole: 'dosvit_test_hromada_runtime',
  },
  evidence: {
    writeFreezeEvidenceId: 'fictional-freeze-2026-08-02',
    writeFreezeConfirmedAt: '2026-08-02T10:01:00.000Z',
    backupCompletedAt: '2026-08-02T10:02:00.000Z',
    destinationVerifiedAt: '2026-08-02T10:03:00.000Z',
    precedingMoveEvidenceDigest: null,
    backupSha256: '2'.repeat(64),
    sourceFingerprintSha256: fingerprint,
    destinationFingerprintSha256: fingerprint,
    backupBytes: 10_000,
    migrationCount: 52,
    tableCount: 193,
    rowCount: 728,
  },
} as const

describe('municipality database route relocation evidence', () => {
  it('parses a frozen, verified cross-cluster move and hashes it deterministically', () => {
    expect(municipalityDatabaseRouteRelocationInputSchema.parse(input)).toEqual(
      input,
    )
    expect(digestMunicipalityDatabaseRelocationEvidence(input)).toMatch(
      /^[a-f0-9]{64}$/u,
    )
    expect(digestMunicipalityDatabaseRelocationEvidence(input)).toBe(
      digestMunicipalityDatabaseRelocationEvidence(structuredClone(input)),
    )
  })

  it('binds the digest to the route and physical-copy evidence', () => {
    expect(
      digestMunicipalityDatabaseRelocationEvidence({
        ...input,
        evidence: { ...input.evidence, rowCount: input.evidence.rowCount + 1 },
      }),
    ).not.toBe(digestMunicipalityDatabaseRelocationEvidence(input))
  })

  it('rejects same-cluster copies, renamed identities, divergent data, and unordered evidence', () => {
    expect(
      municipalityDatabaseRouteRelocationInputSchema.safeParse({
        ...input,
        destination: {
          ...input.destination,
          clusterKey: input.expectedSource.clusterKey,
        },
      }).success,
    ).toBe(false)
    expect(
      municipalityDatabaseRouteRelocationInputSchema.safeParse({
        ...input,
        destination: {
          ...input.destination,
          databaseName: 'dosvit_test_renamed',
        },
      }).success,
    ).toBe(false)
    expect(
      municipalityDatabaseRouteRelocationInputSchema.safeParse({
        ...input,
        evidence: {
          ...input.evidence,
          destinationFingerprintSha256: '3'.repeat(64),
        },
      }).success,
    ).toBe(false)
    expect(
      municipalityDatabaseRouteRelocationInputSchema.safeParse({
        ...input,
        evidence: {
          ...input.evidence,
          backupCompletedAt: '2026-08-02T09:59:00.000Z',
        },
      }).success,
    ).toBe(false)
  })

  it('requires rollback evidence to be fresh and bound to the preceding move', () => {
    const rollback = {
      ...input,
      operation: 'rollback' as const,
      expectedSource: {
        ...input.destination,
        updatedAt: '2026-08-02T10:04:00.000Z',
      },
      destination: {
        clusterKey: input.expectedSource.clusterKey,
        databaseName: input.expectedSource.databaseName,
        databaseOwner: input.expectedSource.databaseOwner,
        databaseRole: input.expectedSource.databaseRole,
      },
      evidence: {
        ...input.evidence,
        writeFreezeConfirmedAt: '2026-08-02T10:05:00.000Z',
        backupCompletedAt: '2026-08-02T10:06:00.000Z',
        destinationVerifiedAt: '2026-08-02T10:07:00.000Z',
        precedingMoveEvidenceDigest: '4'.repeat(64),
      },
    }
    expect(
      municipalityDatabaseRouteRelocationInputSchema.safeParse(rollback)
        .success,
    ).toBe(true)
    expect(
      municipalityDatabaseRouteRelocationInputSchema.safeParse({
        ...rollback,
        evidence: {
          ...input.evidence,
          precedingMoveEvidenceDigest: '4'.repeat(64),
        },
      }).success,
    ).toBe(false)
    expect(
      municipalityDatabaseRouteRelocationInputSchema.safeParse({
        ...rollback,
        evidence: {
          ...rollback.evidence,
          precedingMoveEvidenceDigest: null,
        },
      }).success,
    ).toBe(false)
  })
})
