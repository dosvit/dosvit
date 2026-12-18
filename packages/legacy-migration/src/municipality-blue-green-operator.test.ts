import { createHash, randomUUID } from 'node:crypto'
import { chmod, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checksumExpectedMunicipalityCandidateImportRoleSeal } from '@dosvit/database/municipality-candidate-import-role-model'
import type { Client } from 'pg'
import { describe, expect, it, vi } from 'vitest'

import { checksumJson } from './canonical-json'
import type { MunicipalityFreshTargetRouteSwitch } from './municipality-blue-green-activation'
import { municipalityFreshCandidateSnapshotSchema } from './municipality-blue-green-admission'
import {
  checksumMunicipalityFreshTargetBundle,
  municipalityMigrationCatalogChecksum,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'
import {
  applyMunicipalityFreshTargetOperation,
  createMunicipalityFreshTargetOperatorRequest,
  inspectMunicipalityFreshTargetOperation,
  MunicipalityFreshTargetOperatorError,
  type MunicipalityFreshTargetOperatorReceiptStage,
  type MunicipalityFreshTargetOperatorReceiptStore,
} from './municipality-blue-green-operator'
import { createFileMunicipalityFreshTargetOperatorReceiptStore } from './municipality-blue-green-operator-receipt-store'
import { createTestCandidateImportRoleOpenEvidence } from './municipality-blue-green-test-fixture'
import { checksumMunicipalityFeatureImportResult } from './municipality-feature-import-receipt'
import type {
  MunicipalityFreshTargetAttemptLease,
  MunicipalityFreshTargetAttemptLeaseInput,
} from './municipality-fresh-target-attempt-lease'
import { parseMunicipalityPrerequisiteEvidenceVerification } from './municipality-prerequisite-evidence'
import { municipalityBlueGreenOperatorConfigSchema } from './run-municipality-blue-green-operator'

const hash = (value: string): string =>
  createHash('sha256').update(value).digest('hex')
const municipalityId = '00000000-0000-4000-8000-000000000731'
const candidateImportRole = 'dosvit_fictional_green_import'
const admittedAt = new Date().toISOString()
const previewCredentialExpiresAt = new Date(
  Date.now() + 24 * 60 * 60 * 1_000,
).toISOString()
const writableCredentialExpiresAt = new Date(
  Date.now() + 30 * 24 * 60 * 60 * 1_000,
).toISOString()
const sourceFrozenAt = '2026-08-02T10:00:00.000Z'
const routeUpdatedAt = '2026-08-02T10:03:00.000Z'
const candidateImportRolePrivileges = createTestCandidateImportRoleOpenEvidence(
  {
    databaseName: 'dosvit_fictional_green',
    databaseOwner: 'dosvit_fictional_green_owner',
    importRole: candidateImportRole,
    credentialExpiresAt: previewCredentialExpiresAt,
  },
)

const bundle = parseMunicipalityFreshTargetBundle({
  kind: 'dosvit-municipality-fresh-target/v1',
  municipalityId,
  municipalityKey: 'fictional-operator',
  logtoOrganizationId: 'org_fictional_operator',
  catalogVersion: 1,
  catalogChecksum: municipalityMigrationCatalogChecksum,
  currentRoute: {
    clusterKey: 'production-primary',
    databaseName: 'dosvit_fictional_blue',
    databaseOwner: 'dosvit_fictional_blue_owner',
    databaseRole: 'dosvit_fictional_blue_app',
    updatedAt: '2026-08-02T09:00:00.000Z',
  },
  candidateRoute: {
    clusterKey: 'production-primary',
    databaseName: 'dosvit_fictional_green',
    databaseOwner: 'dosvit_fictional_green_owner',
    databaseRole: 'dosvit_fictional_green_preview',
  },
  candidateWritableRole: 'dosvit_fictional_green_app',
  candidateRolePrivilegeChecksum: hash('role-privileges'),
  candidateImportRole,
  candidateImportRolePrivilegeChecksum:
    candidateImportRolePrivileges.fingerprintChecksum,
  candidateImportRoleSealChecksum:
    checksumExpectedMunicipalityCandidateImportRoleSeal({
      databaseName: 'dosvit_fictional_green',
      databaseOwner: 'dosvit_fictional_green_owner',
      importRole: candidateImportRole,
    }),
  runtimeFleetAuthorityChecksum: hash('runtime-fleet-authorities'),
  candidateSchema: {
    kind: 'dosvit-database-schema-expectation/v1',
    derivation: { kind: 'separately-migrated-clean-reference' },
    migrationPlanChecksum: hash('tenant-migration-plan'),
    fingerprintChecksum: hash('candidate-schema'),
    components: {
      extensions: { count: 0, checksum: hash('schema-extensions') },
      migrations: { count: 52, checksum: hash('schema-migrations') },
      relations: { count: 0, checksum: hash('schema-relations') },
      schemas: { count: 1, checksum: hash('schema-schemas') },
      schemaObjects: { count: 0, checksum: hash('schema-objects') },
      sequences: { count: 0, checksum: hash('schema-sequences') },
    },
    extensions: [],
    relations: [],
    schemas: [{ name: 'public', owner: 'dosvit_fictional_green_owner' }],
  },
  tenantMigrationPlan: {
    checksum: hash('tenant-migration-plan'),
    migrationCount: 52,
    tailMigrationId: '0051_ambitious_jigsaw',
  },
  core: {
    manifestChecksum: hash('core-manifest'),
    reconciliationChecksum: hash('core-reconciliation'),
    completionEvidenceChecksum: hash('core-completion'),
  },
  identity: {
    manifestChecksum: hash('identity-manifest'),
    reconciliationChecksum: hash('identity-reconciliation'),
    completionEvidenceChecksum: hash('identity-completion'),
  },
  municipalityAuthority: {
    featureKey: 'core-shell',
    manifestChecksum: hash('core-manifest'),
    cutoverPlanChecksum: hash('core-cutover-plan'),
    writeOpenApprovalKey: {
      keyId: hash('core-approval-key'),
      publicKeySpkiBase64: 'ZmFrZQ==',
    },
  },
  identityAuthority: {
    featureKey: 'identity',
    manifestChecksum: hash('identity-manifest'),
    cutoverPlanChecksum: hash('identity-cutover-plan'),
    writeOpenApprovalKey: {
      keyId: hash('identity-approval-key'),
      publicKeySpkiBase64: 'ZmFrZQ==',
    },
  },
  featureAssignments: [{ featureKey: 'links', enabled: true, revision: 1 }],
  featureManifests: [
    {
      featureKey: 'links',
      manifestChecksum: hash('links-manifest'),
      cutoverPlanChecksum: hash('links-cutover-plan'),
      writeOpenApprovalKey: {
        keyId: hash('links-approval-key'),
        publicKeySpkiBase64: 'ZmFrZQ==',
      },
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
const bundleChecksum = checksumMunicipalityFreshTargetBundle(bundle)

const request = createMunicipalityFreshTargetOperatorRequest({
  kind: 'dosvit-municipality-fresh-target-operator-request/v1',
  operationId: '00000000-0000-4000-8000-000000000732',
  municipalityId,
  municipalityKey: bundle.municipalityKey,
  bundleChecksum,
  admittedAt,
  candidateInfrastructure: {
    platformAdminRole: 'dosvit_platform_admin',
    platformPostgresAuthority: 'platform.db.example:5432',
    clusterKey: bundle.candidateRoute.clusterKey,
    candidateAdminRole: 'dosvit_migration_admin',
    candidateImportRole,
    postgresAuthority: 'candidate.db.example:5432',
    objectStoreOrigin: 'https://objects.example.test',
    objectStoreBucket: bundle.objectNamespace.bucket,
    logtoOrigin: 'https://identity.example.test',
  },
  activationMutation: {
    actor: {
      id: '00000000-0000-4000-8000-000000000733',
      subject: 'operator-subject',
      organizationId: 'platform-operations',
      displayName: 'Migration operator',
    },
    requestId: 'fictional-operator-activation-v1',
    occurredAt: routeUpdatedAt,
  },
})

const artifact = (
  scope: 'core' | 'identity',
  input: (typeof bundle)['core'],
) => {
  const featureKey = scope === 'core' ? 'core-shell' : 'identity'
  const payload = {
    scope,
    featureKey,
    municipalityId,
    municipalityKey: bundle.municipalityKey,
    bundleChecksum,
    scopeId: `${municipalityId}/${featureKey}`,
    planChecksum:
      scope === 'core'
        ? bundle.municipalityAuthority.cutoverPlanChecksum
        : bundle.identityAuthority.cutoverPlanChecksum,
    manifestChecksum: input.manifestChecksum,
    reconciliationChecksum: input.reconciliationChecksum,
    completionEvidenceChecksum: input.completionEvidenceChecksum,
    journalHeadChecksum: hash(`${scope}-journal-head`),
    journalEntryCount: 4,
    evidenceSequence: 4,
    evidenceRefChecksum: hash(`${scope}-evidence-ref`),
    migrationResultChecksum: hash(`${scope}-migration-result`),
    finalEvidenceSignerKeyId: hash(`${scope}-execution-key`),
    signingKeyIds: {
      execution: hash(`${scope}-execution-key`),
      approval: hash(`${scope}-approval-key`),
      rollback: hash(`${scope}-rollback-key`),
    },
  }
  return { ...payload, artifactBindingChecksum: checksumJson(payload) }
}

const prerequisiteEvidence = parseMunicipalityPrerequisiteEvidenceVerification(
  (() => {
    const payload = {
      kind: 'dosvit-municipality-prerequisite-evidence-verification/v1' as const,
      municipalityId,
      municipalityKey: bundle.municipalityKey,
      bundleChecksum,
      prerequisites: { core: bundle.core, identity: bundle.identity },
      artifacts: {
        core: artifact('core', bundle.core),
        identity: artifact('identity', bundle.identity),
      },
    }
    return { ...payload, verificationChecksum: checksumJson(payload) }
  })(),
)

const snapshot = municipalityFreshCandidateSnapshotSchema.parse({
  municipalityId,
  municipalityKey: bundle.municipalityKey,
  currentRoute: bundle.currentRoute,
  candidateRoute: bundle.candidateRoute,
  candidateRouteReferenceCount: 0,
  candidateRolePrivileges: {
    policyVersion: 'dosvit-municipality-database-role-policy/v1',
    databaseName: bundle.candidateRoute.databaseName,
    databaseOwner: bundle.candidateRoute.databaseOwner,
    previewRole: bundle.candidateRoute.databaseRole,
    writableRole: bundle.candidateWritableRole,
    previewCredentialExpiresAt,
    writableCredentialExpiresAt,
    tableCount: 1,
    previewReadableTableCount: 1,
    previewDmlTableCount: 0,
    writableReadableTableCount: 1,
    writableDmlTableCount: 1,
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
    fingerprintChecksum: bundle.candidateRolePrivilegeChecksum,
  },
  candidateImportRolePrivileges,
  logtoOrganizationId: bundle.logtoOrganizationId,
  featureAssignments: bundle.featureAssignments,
  core: bundle.core,
  identity: bundle.identity,
  tenant: {
    municipalityId,
    databaseName: bundle.candidateRoute.databaseName,
    migrationPlanChecksum: bundle.tenantMigrationPlan.checksum,
    migrationCount: bundle.tenantMigrationPlan.migrationCount,
    tailMigrationId: bundle.tenantMigrationPlan.tailMigrationId,
    checkpoints: [
      {
        scopeId: `${municipalityId}/identity`,
        manifestChecksum: bundle.identity.manifestChecksum,
        status: 'completed' as const,
      },
    ],
    stagedRecordCount: 0,
    identityMappingCount: 0,
    completionAuditCount: 0,
    tableRows: bundle.allowedBaselineRows,
  },
  objects: {
    bucket: bundle.objectNamespace.bucket,
    prefix: bundle.objectNamespace.prefix,
    objectCount: 0,
    byteCount: 0,
    inventoryChecksum: checksumJson([]),
  },
})

const createMemoryStore = (): MunicipalityFreshTargetOperatorReceiptStore & {
  readonly receipts: Map<MunicipalityFreshTargetOperatorReceiptStage, unknown>
} => {
  const receipts = new Map<
    MunicipalityFreshTargetOperatorReceiptStage,
    unknown
  >()
  return {
    receipts,
    read: async (stage) => receipts.get(stage) ?? null,
    create: async (stage, receipt) => {
      const existing = receipts.get(stage)
      if (existing !== undefined) {
        if (
          checksumJson(existing as never) !== checksumJson(receipt as never)
        ) {
          throw new Error('fixture receipt conflict')
        }
        return 'unchanged'
      }
      receipts.set(stage, structuredClone(receipt))
      return 'created'
    },
  }
}

const createLease = () => {
  const platformClient = { fixture: 'continuous-lease-client' }
  let held = false
  let withImportAttemptCalls = 0
  const withImportAttempt: MunicipalityFreshTargetAttemptLease['withImportAttempt'] =
    async <Result>(
      _input: MunicipalityFreshTargetAttemptLeaseInput,
      run: (
        platformLeaseClient: Client,
        attemptSignal?: AbortSignal,
      ) => Promise<Result>,
    ) => {
      withImportAttemptCalls += 1
      held = true
      try {
        return await run(platformClient as never, new AbortController().signal)
      } finally {
        held = false
      }
    }
  const lease: MunicipalityFreshTargetAttemptLease = {
    withImportAttempt,
    holdImportAttempt: async () => undefined,
    assertImportAttemptHeld: async () => {
      if (!held) throw new Error('lease is not held')
    },
    releaseImportAttempt: async () => undefined,
    withResetAttempt: async (_input, reset) => reset(),
  }
  return {
    lease,
    platformClient,
    getWithImportAttemptCalls: () => withImportAttemptCalls,
  }
}

const reconciliation = {
  kind: 'dosvit-municipality-candidate-reconciliation/v1' as const,
  bundleChecksum,
  verdict: 'matched' as const,
  databaseChecksum: hash('candidate-database'),
  objectNamespaceChecksum: hash('candidate-objects'),
  publicRoutesChecksum: hash('public-routes'),
  checkpointSetChecksum: hash('checkpoint-set'),
  featureManifests: bundle.featureManifests.map(
    ({ featureKey, manifestChecksum }) => ({ featureKey, manifestChecksum }),
  ),
}

const operatorFixture = (failFirstActivation = false) => {
  const store = createMemoryStore()
  const lease = createLease()
  const loadPrerequisiteEvidence = vi.fn(async () => prerequisiteEvidence)
  const inspectCandidate = vi.fn(async () => snapshot)
  const importer = vi.fn(
    async (input: { readonly manifestChecksum: string }) => {
      const reconciliationChecksum = hash('links-reconciliation')
      return {
        featureKey: 'links',
        status: 'completed' as const,
        manifestChecksum: input.manifestChecksum,
        resultChecksum: checksumMunicipalityFeatureImportResult({
          featureKey: 'links',
          manifestChecksum: input.manifestChecksum,
          reconciliationChecksum,
        }),
        reconciliationChecksum,
        reconciliationVerdict: 'matched' as const,
      }
    },
  )
  const prepareFinalMigration = vi.fn(async ({ featureKey }) => ({
    sourceFrozenAt,
    evidenceHeadChecksum: hash(`${featureKey}-frozen`),
  }))
  const recordFinalMigration = vi.fn(async ({ featureKey }) => ({
    evidenceHeadChecksum: hash(`${featureKey}-final`),
  }))
  const recordTrafficSwitched = vi.fn(async ({ featureKey }) => ({
    evidenceHeadChecksum: hash(`${featureKey}-traffic`),
  }))
  const reconciler = { reconcile: vi.fn(async () => reconciliation) }
  const importRoleSealer = {
    seal: vi.fn(
      async (input: {
        readonly bundleChecksum: string
        readonly imports: readonly unknown[]
      }) => {
        const payload = {
          kind: 'dosvit-municipality-candidate-import-role-seal/v1' as const,
          bundleChecksum: input.bundleChecksum,
          databaseName: bundle.candidateRoute.databaseName,
          databaseOwner: bundle.candidateRoute.databaseOwner,
          importRole: bundle.candidateImportRole,
          importResultSetChecksum: checksumJson(input.imports as never),
          sealChecksum: bundle.candidateImportRoleSealChecksum,
        }
        return { ...payload, receiptChecksum: checksumJson(payload) }
      },
    ),
  }
  const previewProbe = {
    verify: vi.fn(async () => ({
      previewReadinessChecksum: hash('preview-readiness'),
    })),
  }
  const liveIdentity = {
    verify: vi.fn(async () => ({
      liveIdentityReconciliationChecksum: hash('live-identity-reconciliation'),
    })),
  }
  let active = false
  let fail = failFirstActivation
  const routeSwitchFactory = vi.fn(
    ({ platformLeaseClient, activationMutation }) => {
      expect(platformLeaseClient).toBe(lease.platformClient)
      expect(activationMutation).toEqual({
        ...request.activationMutation,
        occurredAt: new Date(request.activationMutation.occurredAt),
      })
      const switcher: MunicipalityFreshTargetRouteSwitch = {
        inspectActivation: async (input) =>
          active
            ? {
                kind: 'unchanged' as const,
                evidenceDigest: hash('activation-route'),
                previewReadinessChecksum: hash('preview-readiness'),
                liveIdentityReconciliationChecksum: hash(
                  'live-identity-reconciliation',
                ),
                candidateImportRoleSealChecksum:
                  input.evidence.candidateImportRoleSealChecksum,
                candidateImportRoleSealReceiptChecksum:
                  input.evidence.candidateImportRoleSealReceiptChecksum,
                routeUpdatedAt,
                rollbackRoute: {
                  clusterKey: bundle.currentRoute.clusterKey,
                  databaseName: bundle.currentRoute.databaseName,
                  databaseOwner: bundle.currentRoute.databaseOwner,
                  databaseRole: bundle.currentRoute.databaseRole,
                },
              }
            : { kind: 'not-activated' as const },
        activate: async (input) => {
          if (fail) {
            fail = false
            active = true
            throw new Error('fixture crash after route commit')
          }
          active = true
          return {
            kind: 'activated' as const,
            evidenceDigest: hash('activation-route'),
            previewReadinessChecksum: hash('preview-readiness'),
            liveIdentityReconciliationChecksum: hash(
              'live-identity-reconciliation',
            ),
            candidateImportRoleSealChecksum:
              input.evidence.candidateImportRoleSealChecksum,
            candidateImportRoleSealReceiptChecksum:
              input.evidence.candidateImportRoleSealReceiptChecksum,
            routeUpdatedAt,
            rollbackRoute: {
              clusterKey: bundle.currentRoute.clusterKey,
              databaseName: bundle.currentRoute.databaseName,
              databaseOwner: bundle.currentRoute.databaseOwner,
              databaseRole: bundle.currentRoute.databaseRole,
            },
          }
        },
      }
      return switcher
    },
  )
  const times = [
    new Date('2026-08-02T10:01:00.000Z'),
    new Date('2026-08-02T10:02:00.000Z'),
    new Date('2026-08-02T10:03:00.000Z'),
    new Date('2026-08-02T10:04:00.000Z'),
  ]
  const apply = (confirmation: string) =>
    applyMunicipalityFreshTargetOperation({
      bundle,
      request,
      confirmation,
      receiptStore: store,
      loadPrerequisiteEvidence,
      inspectCandidate,
      attemptLease: lease.lease,
      createImporter: () => ({ run: importer }),
      evidence: {
        prepareFinalMigration,
        recordFinalMigration,
        recordTrafficSwitched,
      },
      reconciler,
      importRoleSealer,
      previewProbe,
      liveIdentity,
      createRouteSwitch: routeSwitchFactory,
      now: () => times.shift() ?? new Date('2026-08-02T10:04:00.000Z'),
    })
  return {
    store,
    lease,
    loadPrerequisiteEvidence,
    inspectCandidate,
    importer,
    importRoleSealer,
    recordFinalMigration,
    routeSwitchFactory,
    previewProbe,
    liveIdentity,
    apply,
  }
}

describe('municipality fresh-target production operator', () => {
  it('persists a read-only inspection and requires its exact confirmation', async () => {
    const fixture = operatorFixture()
    const inspection = await inspectMunicipalityFreshTargetOperation({
      bundle,
      request,
      receiptStore: fixture.store,
      loadPrerequisiteEvidence: fixture.loadPrerequisiteEvidence,
      inspectCandidate: fixture.inspectCandidate,
    })

    expect(inspection).toMatchObject({
      municipalityId,
      bundleChecksum,
      requestChecksum: request.requestChecksum,
    })
    expect(fixture.store.receipts.has('inspection')).toBe(true)
    expect(fixture.store.receipts.has('admission')).toBe(false)
    await expect(
      fixture.apply(`${inspection.confirmation}-wrong`),
    ).rejects.toMatchObject({
      code: 'OPERATOR_CONFIRMATION_REQUIRED',
    })
    expect(fixture.lease.getWithImportAttemptCalls()).toBe(0)
    expect(fixture.importer).not.toHaveBeenCalled()
  })

  it('holds one lease through admission, import, reconciliation and activation', async () => {
    const fixture = operatorFixture()
    const inspection = await inspectMunicipalityFreshTargetOperation({
      bundle,
      request,
      receiptStore: fixture.store,
      loadPrerequisiteEvidence: fixture.loadPrerequisiteEvidence,
      inspectCandidate: fixture.inspectCandidate,
    })
    const result = await fixture.apply(inspection.confirmation)

    expect(result.activation.status).toBe('traffic-switched-writes-closed')
    expect(fixture.lease.getWithImportAttemptCalls()).toBe(1)
    expect(fixture.importer).toHaveBeenCalledOnce()
    expect(fixture.routeSwitchFactory).toHaveBeenCalledOnce()
    expect(fixture.previewProbe.verify).toHaveBeenCalledOnce()
    expect(fixture.liveIdentity.verify).toHaveBeenCalledOnce()
    expect([...fixture.store.receipts.keys()]).toEqual([
      'inspection',
      'admission',
      'completion',
      'import-seal',
      'activation',
    ])
    expect(JSON.stringify(result)).not.toContain('secret')
    expect(JSON.stringify(result)).not.toContain('/tmp/')
  })

  it('resumes from the lease admission and completion receipts after a crash', async () => {
    const fixture = operatorFixture(true)
    const inspection = await inspectMunicipalityFreshTargetOperation({
      bundle,
      request,
      receiptStore: fixture.store,
      loadPrerequisiteEvidence: fixture.loadPrerequisiteEvidence,
      inspectCandidate: fixture.inspectCandidate,
    })

    await expect(fixture.apply(inspection.confirmation)).rejects.toThrow(
      'fixture crash after route commit',
    )
    expect(fixture.store.receipts.has('completion')).toBe(true)
    expect(fixture.store.receipts.has('import-seal')).toBe(true)
    expect(fixture.store.receipts.has('activation')).toBe(false)
    const completedImports = fixture.importer.mock.calls.length
    const finalEvidence = fixture.recordFinalMigration.mock.calls.length
    const candidateInspections = fixture.inspectCandidate.mock.calls.length

    const replay = await fixture.apply(inspection.confirmation)
    expect(replay.activation.status).toBe('traffic-switched-writes-closed')
    expect(fixture.importer).toHaveBeenCalledTimes(completedImports)
    expect(fixture.importRoleSealer.seal).toHaveBeenCalledOnce()
    expect(fixture.recordFinalMigration).toHaveBeenCalledTimes(finalEvidence)
    expect(fixture.previewProbe.verify).toHaveBeenCalledOnce()
    expect(fixture.liveIdentity.verify).toHaveBeenCalledOnce()
    expect(fixture.inspectCandidate).toHaveBeenCalledTimes(candidateInspections)
    expect(fixture.loadPrerequisiteEvidence.mock.calls.length).toBeGreaterThan(
      candidateInspections,
    )
  })

  it('refuses a conflicting persisted inspection', async () => {
    const fixture = operatorFixture()
    const inspection = await inspectMunicipalityFreshTargetOperation({
      bundle,
      request,
      receiptStore: fixture.store,
      loadPrerequisiteEvidence: fixture.loadPrerequisiteEvidence,
      inspectCandidate: fixture.inspectCandidate,
    })
    fixture.store.receipts.set('inspection', {
      ...inspection,
      candidateSnapshotChecksum: hash('tampered-snapshot'),
    })
    await expect(fixture.apply(inspection.confirmation)).rejects.toBeInstanceOf(
      MunicipalityFreshTargetOperatorError,
    )
    expect(fixture.lease.getWithImportAttemptCalls()).toBe(0)
  })
})

describe('municipality fresh-target file receipt store', () => {
  it('publishes owner-only receipts atomically and refuses replacement', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dosvit-operator-receipts-'))
    await chmod(directory, 0o700)
    try {
      const store =
        await createFileMunicipalityFreshTargetOperatorReceiptStore(directory)
      const receipt = { kind: 'fixture', checksum: hash('fixture') }
      await expect(store.create('inspection', receipt)).resolves.toBe('created')
      await expect(store.create('inspection', receipt)).resolves.toBe(
        'unchanged',
      )
      await expect(
        store.create('inspection', { ...receipt, checksum: hash('other') }),
      ).rejects.toMatchObject({ code: 'OPERATOR_RECEIPT_CONFLICT' })
      expect(await store.read('inspection')).toEqual(receipt)
      const metadata = await readFile(
        join(directory, 'inspection.json'),
        'utf8',
      )
      expect(JSON.parse(metadata)).toEqual(receipt)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('requires an absolute owner-only directory', async () => {
    await expect(
      createFileMunicipalityFreshTargetOperatorReceiptStore(
        `relative-${randomUUID()}`,
      ),
    ).rejects.toMatchObject({ code: 'OPERATOR_ARTIFACT_INVALID' })
  })
})

describe('municipality fresh-target executable configuration', () => {
  const path = (name: string) => `/reviewed/municipality/${name}`
  const config = {
    kind: 'dosvit-municipality-blue-green-operator-config/v1',
    bundlePath: path('bundle.json'),
    requestPath: path('request.json'),
    receiptDirectory: path('receipts'),
    workspaceRoot: '/reviewed',
    bunExecutable: '/usr/local/bin/bun',
    prerequisites: {
      core: { planPath: path('core-plan.json'), directory: path('core') },
      identity: {
        planPath: path('identity-plan.json'),
        directory: path('identity'),
      },
    },
    runtimeReadiness: {
      fleetAuthoritiesPath: path('runtime-fleet-authorities.json'),
      previewFleetAttestationsPath: path('runtime-preview-attestations.json'),
      maximumFleetAttestationAgeMs: 300_000,
      maximumIdentityActors: 10_000,
    },
    cutoverWorkspaces: [
      {
        featureKey: 'core-shell',
        planPath: path('core-plan.json'),
        directory: path('core'),
        executionSigningPrivateKeyPath: path('core-execution.pem'),
        approvalSigningPrivateKeyPath: path('core-approval.pem'),
      },
      {
        featureKey: 'identity',
        planPath: path('identity-plan.json'),
        directory: path('identity'),
        executionSigningPrivateKeyPath: path('identity-execution.pem'),
        approvalSigningPrivateKeyPath: path('identity-approval.pem'),
      },
      {
        featureKey: 'links',
        planPath: path('links-plan.json'),
        directory: path('links'),
        executionSigningPrivateKeyPath: path('links-execution.pem'),
        approvalSigningPrivateKeyPath: path('links-approval.pem'),
      },
    ],
    featureWorkspaces: [
      {
        featureKey: 'links',
        manifestPath: path('links-manifest.json'),
        sourcePath: path('links-source.json'),
        environmentVariables: ['DOSVIT_LINKS_RUNTIME_MODULE_PATH'],
      },
    ],
    limits: {
      objectBytes: 1_000_000,
      objectCount: 1_000,
      singleObjectBytes: 500_000,
      postgresBytes: 10_000_000,
      postgresRows: 100_000,
      featureManifestBytes: 1_000_000,
      featureSourceBytes: 100_000_000,
      featureOutputBytes: 10_000_000,
      featureTimeoutMs: 60_000,
      s3OperationTimeoutMs: 30_000,
    },
  } as const

  it('accepts one strict path-only reviewed operator configuration', () => {
    expect(municipalityBlueGreenOperatorConfigSchema.parse(config)).toEqual(
      config,
    )
    expect(JSON.stringify(config)).not.toContain('password')
    expect(JSON.stringify(config)).not.toContain('secretAccessKey')
  })

  it('rejects unsorted or duplicate environment capability names', () => {
    expect(() =>
      municipalityBlueGreenOperatorConfigSchema.parse({
        ...config,
        featureWorkspaces: [
          {
            ...config.featureWorkspaces[0],
            environmentVariables: [
              'DOSVIT_LINKS_RUNTIME_MODULE_PATH',
              'DOSVIT_LINKS_RUNTIME_MODULE_PATH',
            ],
          },
        ],
      }),
    ).toThrow()
  })
})
