import { createHash, generateKeyPairSync } from 'node:crypto'
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checksumExpectedMunicipalityCandidateImportRoleSeal } from '@dosvit/database/municipality-candidate-import-role-model'
import { afterEach, describe, expect, it } from 'vitest'

import { checksumJson } from './canonical-json'
import {
  type CutoverEvidenceEntry,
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
import type { JsonValue } from './migration-model'
import {
  municipalityMigrationCatalogChecksum,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'
import { createTestCandidateSchemaExpectation } from './municipality-blue-green-test-fixture'
import {
  loadMunicipalityPrerequisiteEvidence,
  parseMunicipalityPrerequisiteEvidenceVerification,
} from './municipality-prerequisite-evidence'

const municipalityId = '00000000-0000-4000-8000-000000000f01'
const municipalityKey = 'fictional-prerequisite'
const checksum = (value: string): string =>
  createHash('sha256').update(value).digest('hex')
const cleanupDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    cleanupDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

const createDirectory = async (prefix: string): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), prefix))
  cleanupDirectories.push(directory)
  await chmod(directory, 0o700)
  return directory
}

const createOwnerKeys = async (directory: string) => {
  const entries = await Promise.all(
    (['execution', 'approval', 'rollback'] as const).map(async (role) => {
      const pair = generateKeyPairSync('ed25519')
      const privateKeyPath = join(directory, `${role}.private.pem`)
      await writeFile(
        privateKeyPath,
        pair.privateKey.export({ format: 'pem', type: 'pkcs8' }),
        { mode: 0o600 },
      )
      return {
        role,
        privateKeyPath,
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

type OwnerKeys = Awaited<ReturnType<typeof createOwnerKeys>>
type FinalEvidenceEntry = CutoverEvidenceEntry & {
  readonly evidence: Extract<
    CutoverEvidenceEntry['evidence'],
    { readonly step: 'final-migration-reconciled' }
  >
}

const isFinalEvidenceEntry = (
  entry: CutoverEvidenceEntry,
): entry is FinalEvidenceEntry =>
  entry.evidence.step === 'final-migration-reconciled'

const createPlan = (input: {
  readonly featureKey: 'core-shell' | 'identity'
  readonly keys: OwnerKeys
}): MigrationCutoverPlan =>
  parseMigrationCutoverPlan({
    version: 1,
    municipalityId,
    municipalityKey,
    featureKey: input.featureKey,
    migrationManifestChecksum: checksum(`${input.featureKey}:manifest`),
    strategy: { kind: 'short-write-freeze', maximumFreezeMinutes: 30 },
    owners: {
      execution: 'migration.execution',
      approval: 'migration.approval',
      rollback: 'migration.rollback',
    },
    ownerSigningKeys: {
      execution: input.keys.execution.publicEvidence,
      approval: input.keys.approval.publicEvidence,
      rollback: input.keys.rollback.publicEvidence,
    },
    rollback: {
      pointOfNoReturn: 'target-writes-opened',
      legacyReadOnlyObservationHours: 24,
    },
  })

const prerequisiteEvidence = (
  plan: MigrationCutoverPlan,
  step: CutoverEvidenceManifest['step'],
  recordedAt: string,
): CutoverEvidenceManifest => {
  const common = {
    version: 1 as const,
    planChecksum: checksumMigrationCutoverPlan(plan),
    municipalityKey: plan.municipalityKey,
    featureKey: plan.featureKey,
    evidenceRef: `${step}:${plan.featureKey}`,
    recordedAt,
  }
  switch (step) {
    case 'backup-restored':
      return {
        ...common,
        step,
        recordedBy: plan.owners.execution,
        facts: {
          backupArtifactChecksum: checksum(`${plan.featureKey}:backup`),
          restoreVerification: 'passed',
        },
      }
    case 'rehearsal-approved':
      return {
        ...common,
        step,
        recordedBy: plan.owners.approval,
        facts: {
          rehearsalReportChecksum: checksum(`${plan.featureKey}:rehearsal`),
          decision: 'approved',
        },
      }
    case 'maintenance-announced':
      return {
        ...common,
        step,
        recordedBy: plan.owners.execution,
        facts: {
          announcementChecksum: checksum(`${plan.featureKey}:announcement`),
          audienceConfirmation: 'confirmed',
        },
      }
    case 'source-writes-frozen':
      return {
        ...common,
        step,
        recordedBy: plan.owners.execution,
        facts: {
          writeBlockVerificationChecksum: checksum(`${plan.featureKey}:freeze`),
          writesBlocked: true,
        },
      }
    case 'final-migration-reconciled':
      return {
        ...common,
        step,
        recordedBy: plan.owners.execution,
        facts: {
          migrationManifestChecksum: plan.migrationManifestChecksum,
          migrationResultChecksum: checksum(`${plan.featureKey}:result`),
          reconciliation: {
            verdict: 'matched',
            reportChecksum: checksum(`${plan.featureKey}:reconciliation`),
          },
        },
      }
    default:
      throw new Error(`Unsupported fixture step: ${step}`)
  }
}

const recordCompletedPrerequisite = async (input: {
  readonly directory: string
  readonly plan: MigrationCutoverPlan
  readonly keys: OwnerKeys
}) => {
  const steps = [
    'backup-restored',
    'rehearsal-approved',
    'maintenance-announced',
    'source-writes-frozen',
    'final-migration-reconciled',
  ] as const
  const base = Date.parse('2026-08-02T08:00:00.000Z')
  for (const [index, step] of steps.entries()) {
    const now = new Date(base + index * 1_000)
    await recordCutoverEvidence(
      input.plan,
      input.directory,
      prerequisiteEvidence(input.plan, step, now.toISOString()),
      {
        signingPrivateKeyPath:
          step === 'rehearsal-approved'
            ? input.keys.approval.privateKeyPath
            : input.keys.execution.privateKeyPath,
        now,
      },
    )
  }
  const state = await loadCutoverEvidence(input.plan, input.directory)
  const completion = state.entries.find(isFinalEvidenceEntry)
  if (!completion) {
    throw new Error('Fixture completion evidence is absent')
  }
  return { state, completion }
}

const createFixture = async () => {
  const coreDirectory = await createDirectory('dosvit-core-prerequisite-')
  const identityDirectory = await createDirectory(
    'dosvit-identity-prerequisite-',
  )
  const coreKeys = await createOwnerKeys(coreDirectory)
  const identityKeys = await createOwnerKeys(identityDirectory)
  const corePlan = createPlan({ featureKey: 'core-shell', keys: coreKeys })
  const identityPlan = createPlan({
    featureKey: 'identity',
    keys: identityKeys,
  })
  const core = await recordCompletedPrerequisite({
    directory: coreDirectory,
    plan: corePlan,
    keys: coreKeys,
  })
  const identity = await recordCompletedPrerequisite({
    directory: identityDirectory,
    plan: identityPlan,
    keys: identityKeys,
  })
  const bundle = parseMunicipalityFreshTargetBundle({
    kind: 'dosvit-municipality-fresh-target/v1',
    municipalityId,
    municipalityKey,
    logtoOrganizationId: 'org_fictional_prerequisite',
    catalogVersion: 1,
    catalogChecksum: municipalityMigrationCatalogChecksum,
    currentRoute: {
      clusterKey: 'local-primary',
      databaseName: 'dosvit_fictional_blue',
      databaseOwner: 'dosvit_fictional_blue_owner',
      databaseRole: 'dosvit_fictional_blue_app',
      updatedAt: '2026-08-02T07:00:00.000Z',
    },
    candidateRoute: {
      clusterKey: 'local-primary',
      databaseName: 'dosvit_fictional_green',
      databaseOwner: 'dosvit_fictional_green_owner',
      databaseRole: 'dosvit_fictional_green_preview',
    },
    candidateWritableRole: 'dosvit_fictional_green_app',
    candidateRolePrivilegeChecksum: checksum('candidate-roles'),
    candidateImportRole: 'dosvit_fictional_green_import',
    candidateImportRolePrivilegeChecksum: checksum('candidate-import-role'),
    candidateImportRoleSealChecksum:
      checksumExpectedMunicipalityCandidateImportRoleSeal({
        databaseName: 'dosvit_fictional_green',
        databaseOwner: 'dosvit_fictional_green_owner',
        importRole: 'dosvit_fictional_green_import',
      }),
    runtimeFleetAuthorityChecksum: checksum('runtime-fleet-authorities'),
    candidateSchema: createTestCandidateSchemaExpectation(
      checksum('tenant-plan'),
    ),
    tenantMigrationPlan: {
      checksum: checksum('tenant-plan'),
      migrationCount: 52,
      tailMigrationId: '0051_ambitious_jigsaw',
    },
    core: {
      manifestChecksum: corePlan.migrationManifestChecksum,
      reconciliationChecksum:
        core.completion.evidence.facts.reconciliation.reportChecksum,
      completionEvidenceChecksum: core.completion.evidenceChecksum,
    },
    identity: {
      manifestChecksum: identityPlan.migrationManifestChecksum,
      reconciliationChecksum:
        identity.completion.evidence.facts.reconciliation.reportChecksum,
      completionEvidenceChecksum: identity.completion.evidenceChecksum,
    },
    municipalityAuthority: {
      featureKey: 'core-shell',
      manifestChecksum: corePlan.migrationManifestChecksum,
      cutoverPlanChecksum: checksumMigrationCutoverPlan(corePlan),
      writeOpenApprovalKey: corePlan.ownerSigningKeys.approval,
    },
    identityAuthority: {
      featureKey: 'identity',
      manifestChecksum: identityPlan.migrationManifestChecksum,
      cutoverPlanChecksum: checksumMigrationCutoverPlan(identityPlan),
      writeOpenApprovalKey: identityPlan.ownerSigningKeys.approval,
    },
    featureAssignments: [],
    featureManifests: [],
    allowedBaselineRows: [{ table: 'dosvit_tenant_identity', rowCount: 1 }],
    objectNamespace: {
      kind: 'empty-production-prefix',
      bucket: 'dosvit-production-objects',
      prefix: `originals/${municipalityId}/`,
    },
    cutover: { strategy: 'short-write-freeze', maximumFreezeMinutes: 30 },
  })
  return {
    bundle,
    core: { plan: corePlan, directory: coreDirectory },
    identity: { plan: identityPlan, directory: identityDirectory },
  }
}

describe('municipality prerequisite signed evidence loader', () => {
  it('derives exact Core and identity prerequisites into a path-free receipt binding', async () => {
    const fixture = await createFixture()
    const verified = await loadMunicipalityPrerequisiteEvidence(fixture)

    expect(verified.prerequisites).toEqual({
      core: fixture.bundle.core,
      identity: fixture.bundle.identity,
    })
    expect(verified.artifacts.core).toMatchObject({
      scope: 'core',
      featureKey: 'core-shell',
      planChecksum: fixture.bundle.municipalityAuthority.cutoverPlanChecksum,
      evidenceSequence: 5,
      journalEntryCount: 5,
      finalEvidenceSignerKeyId:
        fixture.core.plan.ownerSigningKeys.execution.keyId,
    })
    expect(verified.artifacts.identity).toMatchObject({
      scope: 'identity',
      featureKey: 'identity',
      planChecksum: fixture.bundle.identityAuthority.cutoverPlanChecksum,
      evidenceSequence: 5,
      journalEntryCount: 5,
      finalEvidenceSignerKeyId:
        fixture.identity.plan.ownerSigningKeys.execution.keyId,
    })
    expect(
      parseMunicipalityPrerequisiteEvidenceVerification(
        JSON.parse(JSON.stringify(verified)) as unknown,
      ),
    ).toEqual(verified)

    const serialized = JSON.stringify(verified)
    expect(serialized).not.toContain(fixture.core.directory)
    expect(serialized).not.toContain(fixture.identity.directory)
    expect(serialized).not.toContain('.private.pem')
    expect(serialized).not.toContain('final-migration-reconciled:core-shell')
    expect(serialized).not.toContain('publicKeySpkiBase64')
  })

  it('fails closed when a signed journal is missing its completion', async () => {
    const fixture = await createFixture()
    const emptyDirectory = await createDirectory('dosvit-missing-prerequisite-')
    await expect(
      loadMunicipalityPrerequisiteEvidence({
        ...fixture,
        core: { ...fixture.core, directory: emptyDirectory },
      }),
    ).rejects.toMatchObject({ code: 'PREREQUISITE_EVIDENCE_INCOMPLETE' })
  })

  it('fails closed when a signed completion entry is tampered', async () => {
    const fixture = await createFixture()
    const path = join(fixture.identity.directory, '0005.cutover-evidence.json')
    const stored = JSON.parse(await readFile(path, 'utf8')) as {
      authentication: { signatureBase64: string }
    }
    stored.authentication.signatureBase64 = `${stored.authentication.signatureBase64.slice(0, -4)}AAAA`
    await writeFile(path, `${JSON.stringify(stored)}\n`, { mode: 0o600 })

    await expect(
      loadMunicipalityPrerequisiteEvidence(fixture),
    ).rejects.toMatchObject({ code: 'PREREQUISITE_ARTIFACT_INVALID' })
  })

  it('rejects plans for a different municipality or prerequisite scope before reading evidence', async () => {
    const fixture = await createFixture()
    await expect(
      loadMunicipalityPrerequisiteEvidence({
        ...fixture,
        identity: { ...fixture.identity, plan: fixture.core.plan },
      }),
    ).rejects.toMatchObject({ code: 'PREREQUISITE_SCOPE_MISMATCH' })

    await expect(
      loadMunicipalityPrerequisiteEvidence({
        ...fixture,
        core: {
          ...fixture.core,
          plan: {
            ...fixture.core.plan,
            municipalityId: '00000000-0000-4000-8000-000000000f02',
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'PREREQUISITE_SCOPE_MISMATCH' })
  })

  it('rejects cryptographically valid evidence that differs from the immutable bundle', async () => {
    const fixture = await createFixture()
    await expect(
      loadMunicipalityPrerequisiteEvidence({
        ...fixture,
        bundle: {
          ...fixture.bundle,
          identity: {
            ...fixture.bundle.identity,
            reconciliationChecksum: checksum('wrong-bundle-reconciliation'),
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'PREREQUISITE_BUNDLE_MISMATCH' })

    await expect(
      loadMunicipalityPrerequisiteEvidence({
        ...fixture,
        bundle: {
          ...fixture.bundle,
          identityAuthority: {
            ...fixture.bundle.identityAuthority,
            cutoverPlanChecksum: checksum('unreviewed-identity-plan'),
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'PREREQUISITE_BUNDLE_MISMATCH' })
  })

  it('rejects receipt drift even when the outer checksum is recomputed', async () => {
    const fixture = await createFixture()
    const verified = await loadMunicipalityPrerequisiteEvidence(fixture)
    const changed = {
      ...verified,
      artifacts: {
        ...verified.artifacts,
        core: {
          ...verified.artifacts.core,
          journalEntryCount: 6,
        },
      },
    }
    const { verificationChecksum: _ignored, ...payload } = changed
    await expect(() =>
      parseMunicipalityPrerequisiteEvidenceVerification({
        ...payload,
        verificationChecksum: checksumJson(payload as unknown as JsonValue),
      }),
    ).toThrowError(
      expect.objectContaining({ code: 'PREREQUISITE_ARTIFACT_INVALID' }),
    )
  })
})
