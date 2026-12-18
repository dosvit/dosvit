import { generateKeyPairSync } from 'node:crypto'
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checksumExpectedMunicipalityCandidateImportRoleSeal } from '@dosvit/database/municipality-candidate-import-role-model'
import { afterEach, describe, expect, it } from 'vitest'

import {
  type CutoverEvidenceManifest,
  checksumMigrationCutoverPlan,
} from './migration-cutover-evidence'
import {
  loadCutoverEvidence,
  recordCutoverEvidence,
} from './migration-cutover-evidence-store'
import {
  describeCutoverOwnerSigningKey,
  type MigrationCutoverPlan,
  parseMigrationCutoverPlan,
} from './migration-cutover-plan'
import { createSignedMunicipalityFeatureCutoverEvidence } from './municipality-blue-green-cutover-evidence'
import {
  municipalityMigrationCatalogChecksum,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'
import { createTestCandidateSchemaExpectation } from './municipality-blue-green-test-fixture'

const checksum = (character: string): string => character.repeat(64)
const municipalityId = '00000000-0000-4000-8000-000000000702'
const cleanupDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    cleanupDirectories
      .splice(0)
      .map((directory) => rm(directory, { force: true, recursive: true })),
  )
})

const createOwnerKeys = async (directory: string) => {
  const entries = await Promise.all(
    (['execution', 'approval', 'rollback'] as const).map(async (role) => {
      const pair = generateKeyPairSync('ed25519')
      const path = join(directory, `${role}.private.pem`)
      await writeFile(
        path,
        pair.privateKey.export({ format: 'pem', type: 'pkcs8' }),
        { mode: 0o600 },
      )
      return {
        role,
        path,
        publicEvidence: describeCutoverOwnerSigningKey(pair.publicKey),
      }
    }),
  )
  return Object.fromEntries(entries.map((entry) => [entry.role, entry])) as {
    readonly execution: (typeof entries)[number]
    readonly approval: (typeof entries)[number]
    readonly rollback: (typeof entries)[number]
  }
}

const recordPrerequisite = async (input: {
  readonly plan: MigrationCutoverPlan
  readonly directory: string
  readonly keyPath: string
  readonly now: Date
  readonly evidence: CutoverEvidenceManifest
}): Promise<void> => {
  await recordCutoverEvidence(input.plan, input.directory, input.evidence, {
    signingPrivateKeyPath: input.keyPath,
    now: input.now,
  })
}

describe('signed municipality feature cutover evidence adapter', () => {
  it('loads signed freeze evidence, signs final and traffic steps, and safely replays traffic', async () => {
    const directory = await mkdtemp(
      join(tmpdir(), 'dosvit-blue-green-evidence-'),
    )
    cleanupDirectories.push(directory)
    await chmod(directory, 0o700)
    const keys = await createOwnerKeys(directory)
    const plan = parseMigrationCutoverPlan({
      version: 1,
      municipalityId,
      municipalityKey: 'fictional-evidence',
      featureKey: 'news',
      migrationManifestChecksum: checksum('1'),
      strategy: { kind: 'short-write-freeze', maximumFreezeMinutes: 30 },
      owners: {
        execution: 'migration.execution',
        approval: 'migration.approval',
        rollback: 'migration.rollback',
      },
      ownerSigningKeys: {
        execution: keys.execution.publicEvidence,
        approval: keys.approval.publicEvidence,
        rollback: keys.rollback.publicEvidence,
      },
      rollback: {
        pointOfNoReturn: 'target-writes-opened',
        legacyReadOnlyObservationHours: 24,
      },
    })
    const planChecksum = checksumMigrationCutoverPlan(plan)
    const bundle = parseMunicipalityFreshTargetBundle({
      kind: 'dosvit-municipality-fresh-target/v1',
      municipalityId,
      municipalityKey: plan.municipalityKey,
      logtoOrganizationId: 'org_fictional_evidence',
      catalogVersion: 1,
      catalogChecksum: municipalityMigrationCatalogChecksum,
      currentRoute: {
        clusterKey: 'local-primary',
        databaseName: 'dosvit_fictional_evidence_blue',
        databaseOwner: 'dosvit_fictional_evidence_blue_owner',
        databaseRole: 'dosvit_fictional_evidence_blue_app',
        updatedAt: '2026-08-02T09:00:00.000Z',
      },
      candidateRoute: {
        clusterKey: 'local-primary',
        databaseName: 'dosvit_fictional_evidence_green',
        databaseOwner: 'dosvit_fictional_evidence_green_owner',
        databaseRole: 'dosvit_fictional_evidence_green_preview',
      },
      candidateWritableRole: 'dosvit_fictional_evidence_green_app',
      candidateRolePrivilegeChecksum: checksum('f'),
      candidateImportRole: 'dosvit_fictional_evidence_green_import',
      candidateImportRolePrivilegeChecksum: checksum('b'),
      candidateImportRoleSealChecksum:
        checksumExpectedMunicipalityCandidateImportRoleSeal({
          databaseName: 'dosvit_fictional_evidence_green',
          databaseOwner: 'dosvit_fictional_evidence_green_owner',
          importRole: 'dosvit_fictional_evidence_green_import',
        }),
      runtimeFleetAuthorityChecksum: checksum('a'),
      candidateSchema: createTestCandidateSchemaExpectation(checksum('2')),
      tenantMigrationPlan: {
        checksum: checksum('2'),
        migrationCount: 52,
        tailMigrationId: '0051_ambitious_jigsaw',
      },
      core: {
        manifestChecksum: checksum('3'),
        reconciliationChecksum: checksum('4'),
        completionEvidenceChecksum: checksum('5'),
      },
      municipalityAuthority: {
        featureKey: 'core-shell',
        manifestChecksum: checksum('3'),
        cutoverPlanChecksum: checksum('9'),
        writeOpenApprovalKey: plan.ownerSigningKeys.approval,
      },
      identity: {
        manifestChecksum: checksum('6'),
        reconciliationChecksum: checksum('7'),
        completionEvidenceChecksum: checksum('8'),
      },
      identityAuthority: {
        featureKey: 'identity',
        manifestChecksum: checksum('6'),
        cutoverPlanChecksum: checksum('1'),
        writeOpenApprovalKey: {
          keyId: checksum('1'),
          publicKeySpkiBase64: 'ZmFrZQ==',
        },
      },
      featureAssignments: [{ featureKey: 'news', enabled: true, revision: 1 }],
      featureManifests: [
        {
          featureKey: 'news',
          manifestChecksum: plan.migrationManifestChecksum,
          cutoverPlanChecksum: planChecksum,
          writeOpenApprovalKey: plan.ownerSigningKeys.approval,
        },
      ],
      allowedBaselineRows: [{ table: 'dosvit_tenant_identity', rowCount: 1 }],
      objectNamespace: {
        kind: 'empty-production-prefix',
        bucket: 'dosvit-production-objects',
        prefix: `originals/${municipalityId}/`,
      },
      cutover: { strategy: 'short-write-freeze', maximumFreezeMinutes: 30 },
    })
    const base = Date.now() - 10_000
    const common = {
      version: 1 as const,
      planChecksum,
      municipalityKey: plan.municipalityKey,
      featureKey: plan.featureKey,
    }
    await recordPrerequisite({
      plan,
      directory,
      keyPath: keys.execution.path,
      now: new Date(base),
      evidence: {
        ...common,
        step: 'backup-restored',
        evidenceRef: 'backup:fictional',
        recordedAt: new Date(base).toISOString(),
        recordedBy: plan.owners.execution,
        facts: {
          backupArtifactChecksum: checksum('9'),
          restoreVerification: 'passed',
        },
      },
    })
    await recordPrerequisite({
      plan,
      directory,
      keyPath: keys.approval.path,
      now: new Date(base + 1),
      evidence: {
        ...common,
        step: 'rehearsal-approved',
        evidenceRef: 'rehearsal:fictional',
        recordedAt: new Date(base + 1).toISOString(),
        recordedBy: plan.owners.approval,
        facts: {
          rehearsalReportChecksum: checksum('a'),
          decision: 'approved',
        },
      },
    })
    await recordPrerequisite({
      plan,
      directory,
      keyPath: keys.execution.path,
      now: new Date(base + 2),
      evidence: {
        ...common,
        step: 'maintenance-announced',
        evidenceRef: 'maintenance:fictional',
        recordedAt: new Date(base + 2).toISOString(),
        recordedBy: plan.owners.execution,
        facts: {
          announcementChecksum: checksum('b'),
          audienceConfirmation: 'confirmed',
        },
      },
    })
    const sourceFrozenAt = new Date(base + 3).toISOString()
    await recordPrerequisite({
      plan,
      directory,
      keyPath: keys.execution.path,
      now: new Date(base + 3),
      evidence: {
        ...common,
        step: 'source-writes-frozen',
        evidenceRef: 'freeze:fictional',
        recordedAt: sourceFrozenAt,
        recordedBy: plan.owners.execution,
        facts: {
          writeBlockVerificationChecksum: checksum('c'),
          writesBlocked: true,
        },
      },
    })

    const trustedRecordingTime = new Date(base + 20)
    const evidence = createSignedMunicipalityFeatureCutoverEvidence(
      [
        {
          plan,
          directory,
          executionSigningPrivateKeyPath: keys.execution.path,
          approvalSigningPrivateKeyPath: keys.approval.path,
        },
      ],
      { now: () => trustedRecordingTime },
    )
    await expect(
      evidence.prepareFinalMigration({
        bundle,
        featureKey: 'news',
        cutoverPlanChecksum: planChecksum,
        manifestChecksum: plan.migrationManifestChecksum,
      }),
    ).resolves.toMatchObject({ sourceFrozenAt })
    const final = await evidence.recordFinalMigration({
      bundle,
      featureKey: 'news',
      cutoverPlanChecksum: planChecksum,
      manifestChecksum: plan.migrationManifestChecksum,
      migrationResultChecksum: checksum('d'),
      reconciliationChecksum: checksum('e'),
    })
    const routingEvidenceChecksum = checksum('f')
    const recordedAt = new Date(base + 19).toISOString()
    const switched = await evidence.recordTrafficSwitched({
      bundle,
      featureKey: 'news',
      cutoverPlanChecksum: planChecksum,
      expectedEvidenceHeadChecksum: final.evidenceHeadChecksum,
      routingEvidenceChecksum,
      recordedAt,
    })
    await expect(
      evidence.recordTrafficSwitched({
        bundle,
        featureKey: 'news',
        cutoverPlanChecksum: planChecksum,
        expectedEvidenceHeadChecksum: final.evidenceHeadChecksum,
        routingEvidenceChecksum,
        recordedAt,
      }),
    ).resolves.toEqual(switched)
    await expect(
      evidence.recordTrafficSwitched({
        bundle,
        featureKey: 'news',
        cutoverPlanChecksum: planChecksum,
        expectedEvidenceHeadChecksum: final.evidenceHeadChecksum,
        routingEvidenceChecksum,
        recordedAt: new Date(base + 120_000).toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'CUTOVER_EVIDENCE_CLOCK_INVALID' })

    const writeApproval = await evidence.prepareWriteOpenApproval({
      bundle,
      featureKey: 'news',
      cutoverPlanChecksum: planChecksum,
      expectedTrafficEvidenceHeadChecksum: switched.evidenceHeadChecksum,
      activationEvidenceDigest: routingEvidenceChecksum,
      candidateRouteUpdatedAt: recordedAt,
      writeReadinessChecksum: checksum('f'),
      smokeReportChecksum: checksum('1'),
      checks: [{ surface: 'public', verdict: 'passed' }],
    })
    expect(writeApproval.approval.keyId).toBe(
      plan.ownerSigningKeys.approval.keyId,
    )
    const writesOpened = await evidence.recordTargetWritesOpened({
      bundle,
      featureKey: 'news',
      cutoverPlanChecksum: planChecksum,
      expectedSmokeEvidenceHeadChecksum:
        writeApproval.smokeEvidenceHeadChecksum,
      writeVerificationChecksum: checksum('2'),
      recordedAt: trustedRecordingTime.toISOString(),
    })

    const state = await loadCutoverEvidence(plan, directory)
    expect(state.progress.nextStep).toBe('observation-completed')
    expect(state.latestEvidenceChecksum).toBe(writesOpened.evidenceHeadChecksum)
  })
})
