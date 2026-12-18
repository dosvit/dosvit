import { checksumExpectedMunicipalityCandidateImportRoleSeal } from '@dosvit/database/municipality-candidate-import-role-model'
import { describe, expect, it, vi } from 'vitest'

import { checksumJson } from './canonical-json'
import {
  activateMunicipalityFreshTarget,
  type MunicipalityFreshTargetRouteSwitch,
  openMunicipalityFreshTargetWrites,
} from './municipality-blue-green-activation'
import {
  admitMunicipalityFreshTarget,
  MunicipalityFreshTargetAdmissionError,
} from './municipality-blue-green-admission'
import {
  checksumMunicipalityFreshTargetBundle,
  createMunicipalityFreshTargetBundleFromSchemaArtifact,
  municipalityMigrationCatalogChecksum,
} from './municipality-blue-green-model'
import {
  MunicipalityBlueGreenError,
  type MunicipalityFeatureImportInvocation,
  runMunicipalityFreshTargetImports,
} from './municipality-blue-green-orchestrator'
import {
  createTestCandidateImportRoleOpenEvidence,
  createTestCandidateSchemaExpectation,
} from './municipality-blue-green-test-fixture'

const checksum = (character: string): string => character.repeat(64)
const municipalityId = '00000000-0000-4000-8000-000000000701'
const admittedAt = new Date().toISOString()
const candidateImportCredentialExpiresAt = new Date(
  Date.now() + 24 * 60 * 60 * 1_000,
).toISOString()
const frozenAt = '2026-08-02T10:00:00.000Z'
const candidateImportRolePrivileges = createTestCandidateImportRoleOpenEvidence(
  {
    databaseName: 'dosvit_fictional_green',
    databaseOwner: 'dosvit_fictional_green_owner',
    importRole: 'dosvit_fictional_green_import',
    credentialExpiresAt: candidateImportCredentialExpiresAt,
    tableCount: 52,
  },
)

const bundle = {
  kind: 'dosvit-municipality-fresh-target/v1',
  municipalityId,
  municipalityKey: 'fictional-blue-green',
  logtoOrganizationId: 'org_fictional_blue_green',
  catalogVersion: 1,
  catalogChecksum: municipalityMigrationCatalogChecksum,
  currentRoute: {
    clusterKey: 'local-primary',
    databaseName: 'dosvit_fictional_blue',
    databaseOwner: 'dosvit_fictional_blue_owner',
    databaseRole: 'dosvit_fictional_blue_app',
    updatedAt: '2026-08-02T09:00:00.000Z',
  },
  candidateRoute: {
    clusterKey: 'local-primary',
    databaseName: 'dosvit_fictional_green',
    databaseOwner: 'dosvit_fictional_green_owner',
    databaseRole: 'dosvit_fictional_green_preview',
  },
  candidateWritableRole: 'dosvit_fictional_green_app',
  candidateRolePrivilegeChecksum: checksum('e'),
  candidateImportRole: 'dosvit_fictional_green_import',
  candidateImportRolePrivilegeChecksum:
    candidateImportRolePrivileges.fingerprintChecksum,
  candidateImportRoleSealChecksum:
    checksumExpectedMunicipalityCandidateImportRoleSeal({
      databaseName: 'dosvit_fictional_green',
      databaseOwner: 'dosvit_fictional_green_owner',
      importRole: 'dosvit_fictional_green_import',
    }),
  runtimeFleetAuthorityChecksum: checksum('a'),
  candidateSchema: createTestCandidateSchemaExpectation(checksum('1')),
  tenantMigrationPlan: {
    checksum: checksum('1'),
    migrationCount: 52,
    tailMigrationId: '0051_ambitious_jigsaw',
  },
  core: {
    manifestChecksum: checksum('2'),
    reconciliationChecksum: checksum('3'),
    completionEvidenceChecksum: checksum('4'),
  },
  municipalityAuthority: {
    featureKey: 'core-shell',
    manifestChecksum: checksum('2'),
    cutoverPlanChecksum: checksum('f'),
    writeOpenApprovalKey: {
      keyId: checksum('d'),
      publicKeySpkiBase64: 'ZmFrZQ==',
    },
  },
  identityAuthority: {
    featureKey: 'identity',
    manifestChecksum: checksum('5'),
    cutoverPlanChecksum: checksum('0'),
    writeOpenApprovalKey: {
      keyId: checksum('d'),
      publicKeySpkiBase64: 'ZmFrZQ==',
    },
  },
  identity: {
    manifestChecksum: checksum('5'),
    reconciliationChecksum: checksum('6'),
    completionEvidenceChecksum: checksum('7'),
  },
  featureAssignments: [
    { featureKey: 'documents', enabled: true, revision: 4 },
    { featureKey: 'landing', enabled: true, revision: 2 },
    { featureKey: 'municipality-profile', enabled: false, revision: 3 },
    { featureKey: 'news', enabled: true, revision: 5 },
  ],
  featureManifests: [
    {
      featureKey: 'documents',
      manifestChecksum: checksum('8'),
      cutoverPlanChecksum: checksum('9'),
      writeOpenApprovalKey: {
        keyId: checksum('d'),
        publicKeySpkiBase64: 'ZmFrZQ==',
      },
    },
    {
      featureKey: 'news',
      manifestChecksum: checksum('a'),
      cutoverPlanChecksum: checksum('b'),
      writeOpenApprovalKey: {
        keyId: checksum('d'),
        publicKeySpkiBase64: 'ZmFrZQ==',
      },
    },
    {
      featureKey: 'landing',
      manifestChecksum: checksum('c'),
      cutoverPlanChecksum: checksum('d'),
      writeOpenApprovalKey: {
        keyId: checksum('d'),
        publicKeySpkiBase64: 'ZmFrZQ==',
      },
    },
  ],
  allowedBaselineRows: [
    { table: 'audit_events', rowCount: 0 },
    { table: 'dosvit_tenant_identity', rowCount: 1 },
    { table: 'landing_settings', rowCount: 1 },
    { table: 'legacy_actor_source_mappings', rowCount: 2 },
    { table: 'legacy_identity_mappings', rowCount: 0 },
    { table: 'legacy_migration_checkpoints', rowCount: 1 },
    { table: 'legacy_migration_staged_records', rowCount: 0 },
    { table: 'tenant_actors', rowCount: 2 },
  ],
  objectNamespace: {
    kind: 'empty-production-prefix',
    bucket: 'dosvit-production-objects',
    prefix: `originals/${municipalityId}/`,
  },
  cutover: { strategy: 'short-write-freeze', maximumFreezeMinutes: 30 },
} as const

const snapshot = {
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
    previewCredentialExpiresAt: new Date(
      Date.now() + 24 * 60 * 60 * 1_000,
    ).toISOString(),
    writableCredentialExpiresAt: new Date(
      Date.now() + 30 * 24 * 60 * 60 * 1_000,
    ).toISOString(),
    tableCount: 52,
    previewReadableTableCount: 52,
    previewDmlTableCount: 0,
    writableReadableTableCount: 52,
    writableDmlTableCount: 52,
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
        status: 'completed',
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
} as const

const admission = () =>
  admitMunicipalityFreshTarget({
    bundle,
    snapshot,
    admittedAt: new Date(admittedAt),
  })

const featureResult = (featureKey: string, manifestChecksum: string) => ({
  featureKey,
  status: 'completed' as const,
  manifestChecksum,
  resultChecksum: checksumJson({ featureKey, kind: 'result' }),
  reconciliationChecksum: checksumJson({ featureKey, kind: 'reconciliation' }),
  reconciliationVerdict: 'matched' as const,
})

const reconciliation = () => ({
  kind: 'dosvit-municipality-candidate-reconciliation/v1' as const,
  bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
  verdict: 'matched' as const,
  databaseChecksum: checksum('e'),
  objectNamespaceChecksum: checksum('f'),
  publicRoutesChecksum: checksum('0'),
  checkpointSetChecksum: checksum('1'),
  featureManifests: bundle.featureManifests.map(
    ({ featureKey, manifestChecksum }) => ({ featureKey, manifestChecksum }),
  ),
})

const runSuccessfulImport = async () => {
  const times = [
    new Date('2026-08-02T10:01:00.000Z'),
    new Date('2026-08-02T10:08:00.000Z'),
  ]
  const importer = vi.fn(async (input: MunicipalityFeatureImportInvocation) =>
    featureResult(input.featureKey, input.manifestChecksum),
  )
  const recordFinalMigration = vi.fn(
    async (input: { readonly featureKey: string }) => ({
      evidenceHeadChecksum: checksumJson({
        featureKey: input.featureKey,
        step: 'final-migration-reconciled',
      }),
    }),
  )
  const completion = await runMunicipalityFreshTargetImports({
    bundle,
    admission: admission(),
    importer: { run: importer },
    evidence: {
      prepareFinalMigration: async ({ featureKey }) => ({
        sourceFrozenAt: frozenAt,
        evidenceHeadChecksum: checksumJson({ featureKey, step: 'frozen' }),
      }),
      recordFinalMigration,
    },
    reconciler: { reconcile: async () => reconciliation() },
    now: () => times.shift() ?? new Date('2026-08-02T10:08:00.000Z'),
  })
  return { completion, importer, recordFinalMigration }
}

describe('municipality fresh-target bundle and admission', () => {
  it('binds the catalog, prerequisites, exact assignments, fresh database, and empty object prefix', () => {
    const result = admission()
    expect(result.bundleChecksum).toBe(
      checksumMunicipalityFreshTargetBundle(bundle),
    )
    expect(result.admissionChecksum).toMatch(/^[a-f0-9]{64}$/u)
  })

  it('constructs the bundle from a separate schema artifact and rejects self-baselines', () => {
    const { candidateSchema, ...bundleWithoutCandidateSchema } = bundle
    expect(
      createMunicipalityFreshTargetBundleFromSchemaArtifact({
        bundleWithoutCandidateSchema,
        candidateSchemaArtifact: candidateSchema,
      }).candidateSchema,
    ).toEqual(candidateSchema)
    expect(() =>
      createMunicipalityFreshTargetBundleFromSchemaArtifact({
        bundleWithoutCandidateSchema: bundle,
        candidateSchemaArtifact: candidateSchema,
      }),
    ).toThrow('must not contain a candidate self-baseline')
  })

  it('rejects missing, extra, or out-of-order enabled feature manifests', () => {
    for (const featureManifests of [
      bundle.featureManifests.slice(1),
      [...bundle.featureManifests, bundle.featureManifests[0]],
      [...bundle.featureManifests].reverse(),
    ]) {
      expect(() =>
        checksumMunicipalityFreshTargetBundle({ ...bundle, featureManifests }),
      ).toThrow(/exactly cover enabled retained features/u)
    }
  })

  it('rejects an enabled assignment without a retained importer', () => {
    expect(() =>
      checksumMunicipalityFreshTargetBundle({
        ...bundle,
        featureAssignments: bundle.featureAssignments.map((assignment) =>
          assignment.featureKey === 'municipality-profile'
            ? { ...assignment, enabled: true }
            : assignment,
        ),
      }),
    ).toThrow(/has no retained importer/u)
  })

  it('fails closed on route, assignment, tenant-state, row, or object drift', () => {
    const cases = [
      {
        expected: 'ADMISSION_CANDIDATE_ROUTED',
        value: { ...snapshot, candidateRouteReferenceCount: 1 },
      },
      {
        expected: 'ADMISSION_ASSIGNMENT_DRIFT',
        value: {
          ...snapshot,
          featureAssignments: snapshot.featureAssignments.map((item) =>
            item.featureKey === 'news' ? { ...item, revision: 6 } : item,
          ),
        },
      },
      {
        expected: 'ADMISSION_TENANT_TAIL_INVALID',
        value: {
          ...snapshot,
          tenant: { ...snapshot.tenant, migrationCount: 51 },
        },
      },
      {
        expected: 'ADMISSION_CANDIDATE_NOT_FRESH',
        value: {
          ...snapshot,
          tenant: {
            ...snapshot.tenant,
            tableRows: [
              ...snapshot.tenant.tableRows,
              { table: 'news_articles', rowCount: 1 },
            ],
          },
        },
      },
      {
        expected: 'ADMISSION_OBJECT_NAMESPACE_NOT_EMPTY',
        value: {
          ...snapshot,
          objects: { ...snapshot.objects, objectCount: 1, byteCount: 42 },
        },
      },
    ]
    for (const probe of cases) {
      try {
        admitMunicipalityFreshTarget({
          bundle,
          snapshot: probe.value,
          admittedAt: new Date(),
        })
        throw new Error('Expected admission to fail')
      } catch (error) {
        expect(error).toBeInstanceOf(MunicipalityFreshTargetAdmissionError)
        expect((error as MunicipalityFreshTargetAdmissionError).code).toBe(
          probe.expected,
        )
      }
    }
  })
})

describe('municipality fresh-target import orchestration', () => {
  it('invokes every enabled importer exactly once in catalog order and reconciles one manifest set', async () => {
    const result = await runSuccessfulImport()
    expect(result.importer).toHaveBeenCalledTimes(3)
    expect(
      result.importer.mock.calls.map(([input]) => input.featureKey),
    ).toEqual(['documents', 'news', 'landing'])
    expect(
      result.importer.mock.calls.map(([input]) => input.catalogCommand),
    ).toEqual([
      'bun packages/legacy-migration/src/run-documents-migration.ts',
      'bun packages/legacy-migration/src/run-news-migration.ts',
      'bun packages/legacy-migration/src/run-landing-migration.ts',
    ])
    expect(result.recordFinalMigration).toHaveBeenCalledTimes(3)
    expect(
      result.recordFinalMigration.mock.calls.map(([input]) => input.featureKey),
    ).toEqual(['documents', 'news', 'landing'])
    expect(result.completion.featureEvidenceHeads.slice(0, 2)).toEqual([
      {
        featureKey: 'core-shell',
        evidenceHeadChecksum: checksumJson({
          featureKey: 'core-shell',
          step: 'frozen',
        }),
      },
      {
        featureKey: 'identity',
        evidenceHeadChecksum: checksumJson({
          featureKey: 'identity',
          step: 'frozen',
        }),
      },
    ])
    expect(
      result.completion.featureEvidenceHeads.map(
        ({ featureKey }) => featureKey,
      ),
    ).toEqual(['core-shell', 'identity', 'documents', 'news', 'landing'])
    expect(result.completion.importDurationMs).toBe(7 * 60_000)
    expect(result.completion.completionChecksum).toMatch(/^[a-f0-9]{64}$/u)
  })

  it('stops before later importers after a failure or changed manifest result', async () => {
    const importer = vi.fn(
      async (input: MunicipalityFeatureImportInvocation) => {
        if (input.featureKey === 'news') throw new Error('fictional failure')
        return featureResult(input.featureKey, input.manifestChecksum)
      },
    )
    await expect(
      runMunicipalityFreshTargetImports({
        bundle,
        admission: admission(),
        importer: { run: importer },
        evidence: {
          prepareFinalMigration: async () => ({
            sourceFrozenAt: frozenAt,
            evidenceHeadChecksum: checksum('2'),
          }),
          recordFinalMigration: async () => ({
            evidenceHeadChecksum: checksum('3'),
          }),
        },
        reconciler: { reconcile: async () => reconciliation() },
        now: () => new Date('2026-08-02T10:01:00.000Z'),
      }),
    ).rejects.toMatchObject({ code: 'BLUE_GREEN_IMPORT_FAILED' })
    expect(importer.mock.calls.map(([input]) => input.featureKey)).toEqual([
      'documents',
      'news',
    ])
  })

  it('rejects a full import that exceeds the reviewed freeze window', async () => {
    const times = [
      new Date('2026-08-02T10:01:00.000Z'),
      new Date('2026-08-02T10:31:00.001Z'),
    ]
    await expect(
      runMunicipalityFreshTargetImports({
        bundle,
        admission: admission(),
        importer: {
          run: async (input) =>
            featureResult(input.featureKey, input.manifestChecksum),
        },
        evidence: {
          prepareFinalMigration: async () => ({
            sourceFrozenAt: frozenAt,
            evidenceHeadChecksum: checksum('2'),
          }),
          recordFinalMigration: async () => ({
            evidenceHeadChecksum: checksum('3'),
          }),
        },
        reconciler: { reconcile: async () => reconciliation() },
        now: () => times.shift() ?? new Date('2026-08-02T10:31:00.001Z'),
      }),
    ).rejects.toMatchObject({ code: 'BLUE_GREEN_FREEZE_WINDOW_EXCEEDED' })
  })

  it('uses municipality-level authority when there are no assignments or feature imports', async () => {
    const emptyBundle = {
      ...bundle,
      municipalityKey: 'fictional-core-only',
      featureAssignments: [],
      featureManifests: [],
    }
    const emptySnapshot = {
      ...snapshot,
      municipalityKey: emptyBundle.municipalityKey,
      featureAssignments: [],
    }
    const emptyAdmission = admitMunicipalityFreshTarget({
      bundle: emptyBundle,
      snapshot: emptySnapshot,
      admittedAt: new Date(admittedAt),
    })
    const importer = vi.fn()
    const recordFinalMigration = vi.fn(async () => ({
      evidenceHeadChecksum: checksum('3'),
    }))
    const times = [
      new Date('2026-08-02T10:01:00.000Z'),
      new Date('2026-08-02T10:02:00.000Z'),
    ]
    const completion = await runMunicipalityFreshTargetImports({
      bundle: emptyBundle,
      admission: emptyAdmission,
      importer: { run: importer },
      evidence: {
        prepareFinalMigration: async ({ featureKey }) => ({
          sourceFrozenAt: frozenAt,
          evidenceHeadChecksum: checksumJson({ featureKey, step: 'frozen' }),
        }),
        recordFinalMigration,
      },
      reconciler: {
        reconcile: async () => ({
          ...reconciliation(),
          bundleChecksum: checksumMunicipalityFreshTargetBundle(emptyBundle),
          featureManifests: [],
        }),
      },
      now: () => times.shift() ?? new Date('2026-08-02T10:02:00.000Z'),
    })
    expect(importer).not.toHaveBeenCalled()
    expect(recordFinalMigration).not.toHaveBeenCalled()
    expect(completion.featureResults).toEqual([])
    expect(
      completion.featureEvidenceHeads.map(({ featureKey }) => featureKey),
    ).toEqual(['core-shell', 'identity'])
  })

  it('rejects a tampered admission artifact before invoking an importer', async () => {
    const forged = { ...admission(), snapshotChecksum: checksum('f') }
    const importer = vi.fn()
    await expect(
      runMunicipalityFreshTargetImports({
        bundle,
        admission: forged,
        importer: { run: importer },
        evidence: {
          prepareFinalMigration: async () => ({
            sourceFrozenAt: frozenAt,
            evidenceHeadChecksum: checksum('1'),
          }),
          recordFinalMigration: async () => ({
            evidenceHeadChecksum: checksum('2'),
          }),
        },
        reconciler: { reconcile: async () => reconciliation() },
      }),
    ).rejects.toMatchObject({ code: 'ADMISSION_ARTIFACT_INVALID' })
    expect(importer).not.toHaveBeenCalled()
  })
})

const previewReadinessChecksum = checksum('b')
const previewProbe = {
  verify: async () => ({ previewReadinessChecksum }),
}
const liveIdentityReconciliationChecksum = checksum('c')
const liveIdentity = {
  verify: async () => ({ liveIdentityReconciliationChecksum }),
}

const importRoleSealReceipt = (
  completion: Awaited<ReturnType<typeof runSuccessfulImport>>['completion'],
) => {
  const payload = {
    kind: 'dosvit-municipality-candidate-import-role-seal/v1' as const,
    bundleChecksum: completion.bundleChecksum,
    databaseName: bundle.candidateRoute.databaseName,
    databaseOwner: bundle.candidateRoute.databaseOwner,
    importRole: bundle.candidateImportRole,
    importResultSetChecksum: checksumJson(completion.featureResults),
    sealChecksum: bundle.candidateImportRoleSealChecksum,
  }
  return { ...payload, receiptChecksum: checksumJson(payload) }
}

describe('municipality fresh-target activation', () => {
  it('switches the verified route, records immutable traffic evidence, and leaves writes closed', async () => {
    const { completion } = await runSuccessfulImport()
    const routeSwitch: MunicipalityFreshTargetRouteSwitch = {
      inspectActivation: async () => ({ kind: 'not-activated' }),
      activate: vi.fn(async () => ({
        kind: 'activated' as const,
        evidenceDigest: checksum('4'),
        routeUpdatedAt: '2026-08-02T10:09:00.000Z',
        previewReadinessChecksum,
        liveIdentityReconciliationChecksum,
        candidateImportRoleSealChecksum: bundle.candidateImportRoleSealChecksum,
        candidateImportRoleSealReceiptChecksum:
          importRoleSealReceipt(completion).receiptChecksum,
        rollbackRoute: {
          clusterKey: bundle.currentRoute.clusterKey,
          databaseName: bundle.currentRoute.databaseName,
          databaseOwner: bundle.currentRoute.databaseOwner,
          databaseRole: bundle.currentRoute.databaseRole,
        },
      })),
    }
    const recordTrafficSwitched = vi.fn(
      async (input: {
        readonly featureKey: string
        readonly routingEvidenceChecksum: string
      }) => ({
        evidenceHeadChecksum: checksumJson({
          featureKey: input.featureKey,
          routing: input.routingEvidenceChecksum,
        }),
      }),
    )
    const activation = await activateMunicipalityFreshTarget({
      bundle,
      admission: admission(),
      completion,
      candidateImportRoleSealReceipt: importRoleSealReceipt(completion),
      candidateVerifier: {
        reconcile: async () => completion.reconciliation,
      },
      attemptLease: { assertImportAttemptHeld: async () => undefined },
      previewProbe,
      liveIdentity,
      routeSwitch,
      trafficEvidence: { recordTrafficSwitched },
      now: () => new Date('2026-08-02T10:08:30.000Z'),
    })
    expect(routeSwitch.activate).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedSource: bundle.currentRoute,
        destination: bundle.candidateRoute,
        evidence: expect.objectContaining({
          previewReadinessChecksum,
          liveIdentityReconciliationChecksum,
          targetWritesOpened: false,
        }),
      }),
    )
    expect(recordTrafficSwitched).toHaveBeenCalledTimes(5)
    expect(activation.status).toBe('traffic-switched-writes-closed')
    expect(activation.previewReadinessChecksum).toBe(previewReadinessChecksum)
    expect(activation.previousRoute.databaseName).toBe(
      bundle.currentRoute.databaseName,
    )
  })

  it('does not record traffic evidence when the atomic route precondition conflicts', async () => {
    const { completion } = await runSuccessfulImport()
    const recordTrafficSwitched = vi.fn()
    await expect(
      activateMunicipalityFreshTarget({
        bundle,
        admission: admission(),
        completion,
        candidateImportRoleSealReceipt: importRoleSealReceipt(completion),
        candidateVerifier: {
          reconcile: async () => completion.reconciliation,
        },
        attemptLease: { assertImportAttemptHeld: async () => undefined },
        previewProbe,
        liveIdentity,
        routeSwitch: {
          inspectActivation: async () => ({ kind: 'not-activated' }),
          activate: async () => ({ kind: 'conflict' }),
        },
        trafficEvidence: { recordTrafficSwitched },
      }),
    ).rejects.toBeInstanceOf(MunicipalityBlueGreenError)
    expect(recordTrafficSwitched).not.toHaveBeenCalled()
  })

  it('refuses the first route switch when live preview fleet readiness fails', async () => {
    const { completion } = await runSuccessfulImport()
    const activate = vi.fn()
    await expect(
      activateMunicipalityFreshTarget({
        bundle,
        admission: admission(),
        completion,
        candidateImportRoleSealReceipt: importRoleSealReceipt(completion),
        candidateVerifier: {
          reconcile: async () => completion.reconciliation,
        },
        attemptLease: { assertImportAttemptHeld: async () => undefined },
        previewProbe: {
          verify: async () => {
            throw new Error('jobs preview rollout is incomplete')
          },
        },
        liveIdentity,
        routeSwitch: {
          inspectActivation: async () => ({ kind: 'not-activated' }),
          activate,
        },
        trafficEvidence: { recordTrafficSwitched: vi.fn() },
      }),
    ).rejects.toThrow('jobs preview rollout is incomplete')
    expect(activate).not.toHaveBeenCalled()
  })

  it('rejects a tampered admission before requesting a route switch', async () => {
    const { completion } = await runSuccessfulImport()
    const activate = vi.fn()
    await expect(
      activateMunicipalityFreshTarget({
        bundle,
        admission: {
          ...admission(),
          admittedAt: new Date(Date.parse(admittedAt) + 1_000).toISOString(),
        },
        completion,
        candidateImportRoleSealReceipt: importRoleSealReceipt(completion),
        candidateVerifier: {
          reconcile: async () => completion.reconciliation,
        },
        attemptLease: { assertImportAttemptHeld: async () => undefined },
        previewProbe,
        liveIdentity,
        routeSwitch: {
          inspectActivation: async () => ({ kind: 'not-activated' }),
          activate,
        },
        trafficEvidence: { recordTrafficSwitched: vi.fn() },
      }),
    ).rejects.toMatchObject({ code: 'ADMISSION_ARTIFACT_INVALID' })
    expect(activate).not.toHaveBeenCalled()
  })

  it('reconciles the candidate again under the attempt lease immediately before activation', async () => {
    const { completion } = await runSuccessfulImport()
    const activate = vi.fn()
    const assertImportAttemptHeld = vi.fn(async () => undefined)
    const reconcile = vi.fn(async () => ({
      ...completion.reconciliation,
      objectNamespaceChecksum: checksum('0'),
    }))

    await expect(
      activateMunicipalityFreshTarget({
        bundle,
        admission: admission(),
        completion,
        candidateImportRoleSealReceipt: importRoleSealReceipt(completion),
        candidateVerifier: { reconcile },
        attemptLease: { assertImportAttemptHeld },
        previewProbe,
        liveIdentity,
        routeSwitch: {
          inspectActivation: async () => ({ kind: 'not-activated' }),
          activate,
        },
        trafficEvidence: { recordTrafficSwitched: vi.fn() },
      }),
    ).rejects.toMatchObject({ code: 'BLUE_GREEN_RECONCILIATION_INVALID' })

    expect(assertImportAttemptHeld).toHaveBeenCalledTimes(2)
    expect(reconcile).toHaveBeenCalledWith({
      bundle,
      bundleChecksum: completion.bundleChecksum,
      imports: completion.featureResults,
      importRoleExpectation: {
        kind: 'sealed',
        sealReceipt: importRoleSealReceipt(completion),
      },
      routeExpectation: { kind: 'unrouted-source' },
    })
    expect(activate).not.toHaveBeenCalled()
  })

  it('resumes traffic journals from the exact committed preview activation without switching twice', async () => {
    const { completion } = await runSuccessfulImport()
    let committedRoute:
      | {
          readonly kind: 'unchanged'
          readonly evidenceDigest: string
          readonly routeUpdatedAt: string
          readonly previewReadinessChecksum: string
          readonly liveIdentityReconciliationChecksum: string
          readonly candidateImportRoleSealChecksum: string
          readonly candidateImportRoleSealReceiptChecksum: string
          readonly rollbackRoute: {
            readonly clusterKey: string
            readonly databaseName: string
            readonly databaseOwner: string
            readonly databaseRole: string
          }
        }
      | undefined
    const activate = vi.fn(async () => {
      committedRoute = {
        kind: 'unchanged',
        evidenceDigest: checksum('4'),
        routeUpdatedAt: '2026-08-02T10:09:00.000Z',
        previewReadinessChecksum,
        liveIdentityReconciliationChecksum,
        candidateImportRoleSealChecksum: bundle.candidateImportRoleSealChecksum,
        candidateImportRoleSealReceiptChecksum:
          importRoleSealReceipt(completion).receiptChecksum,
        rollbackRoute: {
          clusterKey: bundle.currentRoute.clusterKey,
          databaseName: bundle.currentRoute.databaseName,
          databaseOwner: bundle.currentRoute.databaseOwner,
          databaseRole: bundle.currentRoute.databaseRole,
        },
      }
      return { ...committedRoute, kind: 'activated' as const }
    })
    const inspectActivation = vi.fn(
      async () => committedRoute ?? { kind: 'not-activated' as const },
    )
    const reconcile = vi.fn(async () => completion.reconciliation)
    const verifyPreview = vi.fn(async () => ({ previewReadinessChecksum }))
    const verifyLiveIdentity = vi.fn(async () => ({
      liveIdentityReconciliationChecksum,
    }))
    const recorded = new Map<string, string>()
    let injectedFailure = true
    const recordTrafficSwitched = vi.fn(async ({ featureKey }) => {
      if (featureKey === 'documents' && injectedFailure) {
        injectedFailure = false
        throw new Error('injected journal write failure')
      }
      const evidenceHeadChecksum =
        recorded.get(featureKey) ??
        checksumJson({ featureKey, step: 'traffic' })
      recorded.set(featureKey, evidenceHeadChecksum)
      return { evidenceHeadChecksum }
    })
    let trustedNow = new Date('2026-08-02T10:08:30.000Z')
    const activationOptions = {
      bundle,
      admission: admission(),
      completion,
      candidateImportRoleSealReceipt: importRoleSealReceipt(completion),
      candidateVerifier: { reconcile },
      attemptLease: { assertImportAttemptHeld: async () => undefined },
      previewProbe: { verify: verifyPreview },
      liveIdentity: { verify: verifyLiveIdentity },
      routeSwitch: { inspectActivation, activate },
      trafficEvidence: { recordTrafficSwitched },
      now: () => trustedNow,
    } as const

    await expect(
      activateMunicipalityFreshTarget(activationOptions),
    ).rejects.toThrow('injected journal write failure')
    expect(activate).toHaveBeenCalledOnce()
    expect(verifyPreview).toHaveBeenCalledOnce()
    expect(verifyLiveIdentity).toHaveBeenCalledOnce()
    expect(recorded.has('core-shell')).toBe(true)

    trustedNow = new Date('2026-08-03T10:08:30.000Z')
    const replayed = await activateMunicipalityFreshTarget(activationOptions)
    expect(activate).toHaveBeenCalledOnce()
    expect(verifyPreview).toHaveBeenCalledOnce()
    expect(verifyLiveIdentity).toHaveBeenCalledOnce()
    expect(inspectActivation).toHaveBeenCalledTimes(2)
    expect(reconcile).toHaveBeenLastCalledWith(
      expect.objectContaining({
        routeExpectation: {
          kind: 'active-preview',
          routeUpdatedAt: '2026-08-02T10:09:00.000Z',
        },
      }),
    )
    expect(replayed.routingEvidenceChecksum).toBe(checksum('4'))
    expect(replayed.featureEvidenceHeads).toHaveLength(5)
  })

  it('opens writes only after every municipality authority signs smoke approval', async () => {
    const { completion } = await runSuccessfulImport()
    const activation = await activateMunicipalityFreshTarget({
      bundle,
      admission: admission(),
      completion,
      candidateImportRoleSealReceipt: importRoleSealReceipt(completion),
      candidateVerifier: {
        reconcile: async () => completion.reconciliation,
      },
      attemptLease: { assertImportAttemptHeld: async () => undefined },
      previewProbe,
      liveIdentity,
      routeSwitch: {
        inspectActivation: async () => ({ kind: 'not-activated' }),
        activate: async () => ({
          kind: 'activated',
          evidenceDigest: checksum('4'),
          routeUpdatedAt: '2026-08-02T10:09:00.000Z',
          previewReadinessChecksum,
          liveIdentityReconciliationChecksum,
          candidateImportRoleSealChecksum:
            bundle.candidateImportRoleSealChecksum,
          candidateImportRoleSealReceiptChecksum:
            importRoleSealReceipt(completion).receiptChecksum,
          rollbackRoute: {
            clusterKey: bundle.currentRoute.clusterKey,
            databaseName: bundle.currentRoute.databaseName,
            databaseOwner: bundle.currentRoute.databaseOwner,
            databaseRole: bundle.currentRoute.databaseRole,
          },
        }),
      },
      trafficEvidence: {
        recordTrafficSwitched: async ({ featureKey }) => ({
          evidenceHeadChecksum: checksumJson({ featureKey, step: 'traffic' }),
        }),
      },
      now: () => new Date('2026-08-02T10:08:30.000Z'),
    })
    const prepareWriteOpenApproval = vi.fn(async (input) => {
      const smokeEvidenceHeadChecksum = checksumJson({
        featureKey: input.featureKey,
        step: 'smoke',
      })
      return {
        smokeEvidenceHeadChecksum,
        approval: {
          payload: {
            kind: 'dosvit-municipality-write-open-approval/v1' as const,
            municipalityId,
            featureKey: input.featureKey,
            bundleChecksum: activation.bundleChecksum,
            activationEvidenceDigest: activation.routingEvidenceChecksum,
            candidateRouteUpdatedAt: activation.routeUpdatedAt,
            smokeEvidenceHeadChecksum,
            writeReadinessChecksum: input.writeReadinessChecksum,
            approvedAt: '2026-08-02T10:09:30.000Z',
          },
          keyId: checksum('d'),
          signatureBase64: 'fictional-signature',
        },
      }
    })
    const openWrites = vi.fn(async () => ({
      kind: 'writes-opened' as const,
      evidenceDigest: checksum('5'),
      routeUpdatedAt: '2026-08-02T10:10:00.000Z',
      rollbackRoute: bundle.candidateRoute,
    }))
    const recordTargetWritesOpened = vi.fn(async ({ featureKey }) => ({
      evidenceHeadChecksum: checksumJson({
        featureKey,
        step: 'writes-opened',
      }),
    }))
    const opened = await openMunicipalityFreshTargetWrites({
      bundle,
      activation,
      smokeEvidence: [
        'core-shell',
        'identity',
        ...bundle.featureManifests.map(({ featureKey }) => featureKey),
      ].map((featureKey) => ({
        featureKey,
        smokeReportChecksum: checksumJson({ featureKey, kind: 'smoke' }),
        checks: [{ surface: 'public' as const, verdict: 'passed' as const }],
      })),
      writeOpener: {
        inspectWritesOpen: async () => ({ kind: 'not-opened' }),
        openWrites,
      },
      evidence: {
        prepareWriteOpenApproval,
        recordTargetWritesOpened,
      },
      writeProbe: {
        verify: async () => ({ writeReadinessChecksum: checksum('6') }),
      },
    })
    expect(prepareWriteOpenApproval).toHaveBeenCalledTimes(5)
    expect(openWrites).toHaveBeenCalledOnce()
    expect(recordTargetWritesOpened).toHaveBeenCalledTimes(5)
    expect(opened.status).toBe('target-writes-opened')
  })

  it('resumes write-open journals from the exact committed writable-route audit', async () => {
    const { completion } = await runSuccessfulImport()
    const activation = await activateMunicipalityFreshTarget({
      bundle,
      admission: admission(),
      completion,
      candidateImportRoleSealReceipt: importRoleSealReceipt(completion),
      candidateVerifier: {
        reconcile: async () => completion.reconciliation,
      },
      attemptLease: { assertImportAttemptHeld: async () => undefined },
      previewProbe,
      liveIdentity,
      routeSwitch: {
        inspectActivation: async () => ({ kind: 'not-activated' }),
        activate: async () => ({
          kind: 'activated',
          evidenceDigest: checksum('4'),
          routeUpdatedAt: '2026-08-02T10:09:00.000Z',
          previewReadinessChecksum,
          liveIdentityReconciliationChecksum,
          candidateImportRoleSealChecksum:
            bundle.candidateImportRoleSealChecksum,
          candidateImportRoleSealReceiptChecksum:
            importRoleSealReceipt(completion).receiptChecksum,
          rollbackRoute: {
            clusterKey: bundle.currentRoute.clusterKey,
            databaseName: bundle.currentRoute.databaseName,
            databaseOwner: bundle.currentRoute.databaseOwner,
            databaseRole: bundle.currentRoute.databaseRole,
          },
        }),
      },
      trafficEvidence: {
        recordTrafficSwitched: async ({ featureKey }) => ({
          evidenceHeadChecksum: checksumJson({ featureKey, step: 'traffic' }),
        }),
      },
      now: () => new Date('2026-08-02T10:08:30.000Z'),
    })
    const writeReadinessChecksum = checksum('6')
    const preparedApprovals: {
      smokeEvidenceHeadChecksum: string
      approval: {
        payload: {
          kind: 'dosvit-municipality-write-open-approval/v1'
          municipalityId: string
          featureKey: string
          bundleChecksum: string
          activationEvidenceDigest: string
          candidateRouteUpdatedAt: string
          smokeEvidenceHeadChecksum: string
          writeReadinessChecksum: string
          approvedAt: string
        }
        keyId: string
        signatureBase64: string
      }
    }[] = []
    const prepareWriteOpenApproval = vi.fn(async (input) => {
      const smokeEvidenceHeadChecksum = checksumJson({
        featureKey: input.featureKey,
        step: 'smoke',
      })
      const result = {
        smokeEvidenceHeadChecksum,
        approval: {
          payload: {
            kind: 'dosvit-municipality-write-open-approval/v1' as const,
            municipalityId,
            featureKey: input.featureKey,
            bundleChecksum: activation.bundleChecksum,
            activationEvidenceDigest: activation.routingEvidenceChecksum,
            candidateRouteUpdatedAt: activation.routeUpdatedAt,
            smokeEvidenceHeadChecksum,
            writeReadinessChecksum: input.writeReadinessChecksum,
            approvedAt: '2026-08-02T10:09:30.000Z',
          },
          keyId: checksum('d'),
          signatureBase64: 'persisted-signature',
        },
      }
      preparedApprovals.push(result)
      return result
    })
    let committed:
      | {
          kind: 'unchanged'
          evidenceDigest: string
          routeUpdatedAt: string
          rollbackRoute: typeof bundle.candidateRoute
          approvals: (typeof preparedApprovals)[number]['approval'][]
          writeReadinessChecksum: string
        }
      | undefined
    const inspectWritesOpen = vi.fn(
      async () => committed ?? { kind: 'not-opened' as const },
    )
    const openWrites = vi.fn(async (input) => {
      committed = {
        kind: 'unchanged',
        evidenceDigest: checksum('5'),
        routeUpdatedAt: '2026-08-02T10:10:00.000Z',
        rollbackRoute: bundle.candidateRoute,
        approvals: [...input.approvals],
        writeReadinessChecksum: input.evidence.writeReadinessChecksum,
      }
      return { ...committed, kind: 'writes-opened' as const }
    })
    const verify = vi.fn(async () => ({ writeReadinessChecksum }))
    let injectedFailure = true
    const recorded = new Map<string, string>()
    const recordTargetWritesOpened = vi.fn(async ({ featureKey }) => {
      if (featureKey === 'documents' && injectedFailure) {
        injectedFailure = false
        throw new Error('injected write-open journal failure')
      }
      const evidenceHeadChecksum =
        recorded.get(featureKey) ??
        checksumJson({ featureKey, step: 'writes-opened' })
      recorded.set(featureKey, evidenceHeadChecksum)
      return { evidenceHeadChecksum }
    })
    const openOptions = {
      bundle,
      activation,
      smokeEvidence: [
        'core-shell',
        'identity',
        ...bundle.featureManifests.map(({ featureKey }) => featureKey),
      ].map((featureKey) => ({
        featureKey,
        smokeReportChecksum: checksumJson({ featureKey, kind: 'smoke' }),
        checks: [{ surface: 'public' as const, verdict: 'passed' as const }],
      })),
      writeOpener: { inspectWritesOpen, openWrites },
      evidence: {
        prepareWriteOpenApproval,
        recordTargetWritesOpened,
      },
      writeProbe: { verify },
    } as const

    await expect(
      openMunicipalityFreshTargetWrites(openOptions),
    ).rejects.toThrow('injected write-open journal failure')
    expect(openWrites).toHaveBeenCalledOnce()
    expect(verify).toHaveBeenCalledOnce()
    expect(prepareWriteOpenApproval).toHaveBeenCalledTimes(5)

    const replayed = await openMunicipalityFreshTargetWrites(openOptions)
    expect(openWrites).toHaveBeenCalledOnce()
    expect(verify).toHaveBeenCalledOnce()
    expect(prepareWriteOpenApproval).toHaveBeenCalledTimes(5)
    expect(inspectWritesOpen).toHaveBeenCalledTimes(2)
    expect(replayed.status).toBe('target-writes-opened')
    expect(replayed.featureEvidenceHeads).toHaveLength(5)
  })

  it('refuses before the route switch when writable credential readiness fails', async () => {
    const { completion } = await runSuccessfulImport()
    const activation = await activateMunicipalityFreshTarget({
      bundle,
      admission: admission(),
      completion,
      candidateImportRoleSealReceipt: importRoleSealReceipt(completion),
      candidateVerifier: {
        reconcile: async () => completion.reconciliation,
      },
      attemptLease: { assertImportAttemptHeld: async () => undefined },
      previewProbe,
      liveIdentity,
      routeSwitch: {
        inspectActivation: async () => ({ kind: 'not-activated' }),
        activate: async () => ({
          kind: 'activated',
          evidenceDigest: checksum('4'),
          routeUpdatedAt: '2026-08-02T10:09:00.000Z',
          previewReadinessChecksum,
          liveIdentityReconciliationChecksum,
          candidateImportRoleSealChecksum:
            bundle.candidateImportRoleSealChecksum,
          candidateImportRoleSealReceiptChecksum:
            importRoleSealReceipt(completion).receiptChecksum,
          rollbackRoute: {
            clusterKey: bundle.currentRoute.clusterKey,
            databaseName: bundle.currentRoute.databaseName,
            databaseOwner: bundle.currentRoute.databaseOwner,
            databaseRole: bundle.currentRoute.databaseRole,
          },
        }),
      },
      trafficEvidence: {
        recordTrafficSwitched: async ({ featureKey }) => ({
          evidenceHeadChecksum: checksumJson({ featureKey, step: 'traffic' }),
        }),
      },
      now: () => new Date('2026-08-02T10:08:30.000Z'),
    })
    let trustedRoute: {
      clusterKey: string
      databaseName: string
      databaseOwner: string
      databaseRole: string
    } = { ...bundle.candidateRoute }
    const openWrites = vi.fn(async () => {
      trustedRoute = {
        ...trustedRoute,
        databaseRole: bundle.candidateWritableRole,
      }
      return {
        kind: 'writes-opened' as const,
        evidenceDigest: checksum('5'),
        routeUpdatedAt: '2026-08-02T10:10:00.000Z',
        rollbackRoute: bundle.candidateRoute,
      }
    })
    const prepareWriteOpenApproval = vi.fn()

    await expect(
      openMunicipalityFreshTargetWrites({
        bundle,
        activation,
        smokeEvidence: [
          'core-shell',
          'identity',
          ...bundle.featureManifests.map(({ featureKey }) => featureKey),
        ].map((featureKey) => ({
          featureKey,
          smokeReportChecksum: checksumJson({ featureKey, kind: 'smoke' }),
          checks: [{ surface: 'public' as const, verdict: 'passed' as const }],
        })),
        writeOpener: {
          inspectWritesOpen: async () => ({ kind: 'not-opened' }),
          openWrites,
        },
        evidence: {
          prepareWriteOpenApproval,
          recordTargetWritesOpened: vi.fn(),
        },
        writeProbe: {
          verify: async () => {
            throw new Error('jobs writable credential is absent')
          },
        },
      }),
    ).rejects.toThrow('jobs writable credential is absent')

    expect(prepareWriteOpenApproval).not.toHaveBeenCalled()
    expect(openWrites).not.toHaveBeenCalled()
    expect(trustedRoute).toEqual(bundle.candidateRoute)

    // The preview activation remains the current route, so the existing
    // rollback-before-writes precondition is still satisfiable.
    const rollbackBeforeWrites = vi.fn(() => {
      if (trustedRoute.databaseRole !== bundle.candidateRoute.databaseRole) {
        throw new Error('writes already opened')
      }
      trustedRoute = {
        clusterKey: bundle.currentRoute.clusterKey,
        databaseName: bundle.currentRoute.databaseName,
        databaseOwner: bundle.currentRoute.databaseOwner,
        databaseRole: bundle.currentRoute.databaseRole,
      }
    })
    rollbackBeforeWrites()
    expect(rollbackBeforeWrites).toHaveBeenCalledOnce()
    expect(trustedRoute.databaseName).toBe(bundle.currentRoute.databaseName)
  })
})
