import { createHash, generateKeyPairSync } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import {
  digestMunicipalityDatabaseFreshTargetSwitchEvidence,
  municipalityDatabaseFreshTargetSwitchInputSchema,
} from './municipality-database-fresh-target-switch'

const checksum = (character: string): string => character.repeat(64)
const approvalPair = generateKeyPairSync('ed25519')
const approvalPublicKey = approvalPair.publicKey.export({
  format: 'der',
  type: 'spki',
})
const approvalKey = {
  featureKey: 'core-shell',
  keyId: createHash('sha256').update(approvalPublicKey).digest('hex'),
  publicKeySpkiBase64: approvalPublicKey.toString('base64'),
}

const activation = {
  operation: 'activate' as const,
  municipalityId: '00000000-0000-4000-8000-000000000701',
  expectedSource: {
    clusterKey: 'local-primary',
    databaseName: 'dosvit_fictional_blue',
    databaseOwner: 'dosvit_fictional_blue_owner',
    databaseRole: 'dosvit_fictional_blue_app',
    updatedAt: '2026-08-02T09:00:00.000Z',
  },
  destination: {
    clusterKey: 'local-primary',
    databaseName: 'dosvit_fictional_green',
    databaseOwner: 'dosvit_fictional_green_owner',
    databaseRole: 'dosvit_fictional_green_preview',
  },
  writableDatabaseRole: 'dosvit_fictional_green_app',
  candidateImportRole: 'dosvit_fictional_green_import',
  evidence: {
    bundleChecksum: checksum('1'),
    admissionChecksum: checksum('2'),
    completionChecksum: checksum('3'),
    databaseChecksum: checksum('4'),
    objectNamespaceChecksum: checksum('5'),
    publicRoutesChecksum: checksum('6'),
    checkpointSetChecksum: checksum('7'),
    featureEvidenceSetChecksum: checksum('8'),
    rolePrivilegeChecksum: checksum('9'),
    candidateImportRoleSealChecksum: checksum('b'),
    candidateImportRoleSealReceiptChecksum: checksum('c'),
    previewReadinessChecksum: checksum('0'),
    liveIdentityReconciliationChecksum: checksum('a'),
    writeOpenApprovalKeys: [approvalKey],
    sourceFrozenAt: '2026-08-02T10:00:00.000Z',
    importStartedAt: '2026-08-02T10:01:00.000Z',
    importCompletedAt: '2026-08-02T10:08:00.000Z',
    candidateVerifiedAt: '2026-08-02T10:09:00.000Z',
    maximumFreezeMinutes: 30,
    targetWritesOpened: false as const,
  },
}

describe('municipality fresh-target route switch evidence', () => {
  it('accepts a same-cluster fresh database and hashes all admission evidence', () => {
    expect(
      municipalityDatabaseFreshTargetSwitchInputSchema.parse(activation),
    ).toEqual(activation)
    expect(
      digestMunicipalityDatabaseFreshTargetSwitchEvidence(activation),
    ).toMatch(/^[a-f0-9]{64}$/u)
    expect(
      digestMunicipalityDatabaseFreshTargetSwitchEvidence(activation),
    ).toBe(
      digestMunicipalityDatabaseFreshTargetSwitchEvidence(
        structuredClone(activation),
      ),
    )
  })

  it('rejects reused database identity, unordered timing, exceeded freeze, and opened writes', () => {
    const probes = [
      {
        ...activation,
        destination: {
          ...activation.destination,
          databaseName: activation.expectedSource.databaseName,
        },
      },
      {
        ...activation,
        evidence: {
          ...activation.evidence,
          importStartedAt: '2026-08-02T09:59:00.000Z',
        },
      },
      {
        ...activation,
        evidence: {
          ...activation.evidence,
          candidateVerifiedAt: '2026-08-02T10:30:00.001Z',
        },
      },
      {
        ...activation,
        evidence: { ...activation.evidence, targetWritesOpened: true },
      },
    ]
    for (const probe of probes) {
      expect(
        municipalityDatabaseFreshTargetSwitchInputSchema.safeParse(probe)
          .success,
      ).toBe(false)
    }
  })

  it('requires rollback to link the activation and keep target writes closed', () => {
    const rollback = {
      operation: 'rollback-before-writes',
      municipalityId: activation.municipalityId,
      activationEvidenceDigest:
        digestMunicipalityDatabaseFreshTargetSwitchEvidence(activation),
      expectedSource: {
        ...activation.destination,
        updatedAt: '2026-08-02T10:10:00.000Z',
      },
      destination: {
        clusterKey: activation.expectedSource.clusterKey,
        databaseName: activation.expectedSource.databaseName,
        databaseOwner: activation.expectedSource.databaseOwner,
        databaseRole: activation.expectedSource.databaseRole,
      },
      evidence: {
        bundleChecksum: activation.evidence.bundleChecksum,
        featureEvidenceSetChecksum:
          activation.evidence.featureEvidenceSetChecksum,
        rollbackApprovedAt: '2026-08-02T10:11:00.000Z',
        targetWritesOpened: false,
      },
    } as const
    expect(
      municipalityDatabaseFreshTargetSwitchInputSchema.parse(rollback),
    ).toEqual(rollback)
    expect(
      municipalityDatabaseFreshTargetSwitchInputSchema.safeParse({
        ...rollback,
        evidence: { ...rollback.evidence, targetWritesOpened: true },
      }).success,
    ).toBe(false)
  })
})
