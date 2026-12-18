import { createHash } from 'node:crypto'

import { checksumJson } from './canonical-json'
import type { JsonValue } from './migration-model'
import {
  type MunicipalityFreshTargetAdmission,
  parseMunicipalityFreshTargetAdmission,
} from './municipality-blue-green-admission'
import {
  checksumMunicipalityFreshTargetBundle,
  type MunicipalityDatabaseRoute,
  type MunicipalityFreshTargetBundle,
  parseMunicipalityFreshTargetBundle,
  requiredMunicipalityCutoverAuthorities,
} from './municipality-blue-green-model'
import {
  MunicipalityBlueGreenError,
  type MunicipalityCandidateReconciler,
  type MunicipalityFreshTargetCompletion,
} from './municipality-blue-green-orchestrator'
import { parseMunicipalityCandidateImportRoleSealReceipt } from './municipality-candidate-import-role-sealer'
import type { MunicipalityFreshTargetAttemptLease } from './municipality-fresh-target-attempt-lease'
import type { MunicipalityLiveIdentityReconciler } from './municipality-live-identity-reconciliation'
import type {
  MunicipalityPreviewCandidateProbe,
  MunicipalityWritableCandidateProbe,
} from './municipality-runtime-credential-readiness'

const checksumPattern = /^[a-f0-9]{64}$/u

type RouteWithRevision = MunicipalityDatabaseRoute & {
  readonly updatedAt: string
}

export type MunicipalityFreshTargetActivationEvidence = {
  readonly bundleChecksum: string
  readonly admissionChecksum: string
  readonly completionChecksum: string
  readonly databaseChecksum: string
  readonly objectNamespaceChecksum: string
  readonly publicRoutesChecksum: string
  readonly checkpointSetChecksum: string
  readonly featureEvidenceSetChecksum: string
  readonly rolePrivilegeChecksum: string
  readonly candidateImportRoleSealChecksum: string
  readonly candidateImportRoleSealReceiptChecksum: string
  readonly writeOpenApprovalKeys: readonly {
    readonly featureKey: string
    readonly keyId: string
    readonly publicKeySpkiBase64: string
  }[]
  readonly sourceFrozenAt: string
  readonly importStartedAt: string
  readonly importCompletedAt: string
  readonly maximumFreezeMinutes: number
  readonly targetWritesOpened: false
}

export type MunicipalityFreshTargetActivationInspectionInput = {
  readonly municipalityId: string
  readonly expectedSource: RouteWithRevision
  readonly destination: MunicipalityDatabaseRoute
  readonly writableDatabaseRole: string
  readonly candidateImportRole: string
  readonly evidence: MunicipalityFreshTargetActivationEvidence
}

export type MunicipalityFreshTargetActivationRoute = {
  readonly kind: 'activated' | 'unchanged'
  readonly evidenceDigest: string
  readonly routeUpdatedAt: string
  readonly previewReadinessChecksum: string
  readonly liveIdentityReconciliationChecksum: string
  readonly candidateImportRoleSealChecksum: string
  readonly candidateImportRoleSealReceiptChecksum: string
  readonly rollbackRoute: MunicipalityDatabaseRoute
}

export type MunicipalityFreshTargetRouteSwitch = {
  readonly inspectActivation: (
    input: MunicipalityFreshTargetActivationInspectionInput,
  ) => Promise<
    | MunicipalityFreshTargetActivationRoute
    | { readonly kind: 'not-activated' | 'not-found' | 'conflict' }
  >
  readonly activate: (
    input: MunicipalityFreshTargetActivationInspectionInput & {
      readonly evidence: MunicipalityFreshTargetActivationEvidence & {
        readonly previewReadinessChecksum: string
        readonly liveIdentityReconciliationChecksum: string
        readonly candidateVerifiedAt: string
      }
    },
  ) => Promise<
    | MunicipalityFreshTargetActivationRoute
    | { readonly kind: 'not-found' | 'conflict' }
  >
}

export type MunicipalityFeatureTrafficEvidence = {
  readonly recordTrafficSwitched: (input: {
    readonly bundle: MunicipalityFreshTargetBundle
    readonly featureKey: string
    readonly cutoverPlanChecksum: string
    readonly expectedEvidenceHeadChecksum: string
    readonly routingEvidenceChecksum: string
    readonly recordedAt: string
  }) => Promise<{ readonly evidenceHeadChecksum: string }>
}

export type MunicipalityWriteOpenApproval = {
  readonly payload: {
    readonly kind: 'dosvit-municipality-write-open-approval/v1'
    readonly municipalityId: string
    readonly featureKey: string
    readonly bundleChecksum: string
    readonly activationEvidenceDigest: string
    readonly candidateRouteUpdatedAt: string
    readonly smokeEvidenceHeadChecksum: string
    readonly writeReadinessChecksum: string
    readonly approvedAt: string
  }
  readonly keyId: string
  readonly signatureBase64: string
}

export type MunicipalityFeatureWriteOpenEvidence = {
  readonly prepareWriteOpenApproval: (input: {
    readonly bundle: MunicipalityFreshTargetBundle
    readonly featureKey: string
    readonly cutoverPlanChecksum: string
    readonly expectedTrafficEvidenceHeadChecksum: string
    readonly activationEvidenceDigest: string
    readonly candidateRouteUpdatedAt: string
    readonly writeReadinessChecksum: string
    readonly smokeReportChecksum: string
    readonly checks: readonly {
      readonly surface: 'public' | 'admin' | 'api' | 'identity' | 'jobs'
      readonly verdict: 'passed'
    }[]
  }) => Promise<{
    readonly smokeEvidenceHeadChecksum: string
    readonly approval: MunicipalityWriteOpenApproval
  }>
  readonly recordTargetWritesOpened: (input: {
    readonly bundle: MunicipalityFreshTargetBundle
    readonly featureKey: string
    readonly cutoverPlanChecksum: string
    readonly expectedSmokeEvidenceHeadChecksum: string
    readonly writeVerificationChecksum: string
    readonly recordedAt: string
  }) => Promise<{ readonly evidenceHeadChecksum: string }>
}

export type MunicipalityFreshTargetWriteOpener = {
  readonly inspectWritesOpen: (input: {
    readonly municipalityId: string
    readonly activationEvidenceDigest: string
    readonly expectedSource: RouteWithRevision
    readonly evidence: {
      readonly bundleChecksum: string
      readonly featureEvidenceSetChecksum: string
    }
  }) => Promise<
    | {
        readonly kind: 'unchanged'
        readonly evidenceDigest: string
        readonly routeUpdatedAt: string
        readonly rollbackRoute: MunicipalityDatabaseRoute
        readonly approvals: readonly MunicipalityWriteOpenApproval[]
        readonly writeReadinessChecksum: string
      }
    | { readonly kind: 'not-opened' | 'not-found' | 'conflict' }
  >
  readonly openWrites: (input: {
    readonly municipalityId: string
    readonly activationEvidenceDigest: string
    readonly expectedSource: RouteWithRevision
    readonly approvals: readonly MunicipalityWriteOpenApproval[]
    readonly evidence: {
      readonly bundleChecksum: string
      readonly featureEvidenceSetChecksum: string
      readonly smokeEvidenceSetChecksum: string
      readonly writeReadinessChecksum: string
      readonly writesOpenApproved: true
    }
  }) => Promise<
    | {
        readonly kind: 'writes-opened' | 'unchanged'
        readonly evidenceDigest: string
        readonly routeUpdatedAt: string
        readonly rollbackRoute: MunicipalityDatabaseRoute
      }
    | { readonly kind: 'not-found' | 'conflict' }
  >
}

export type MunicipalityFreshTargetActivation = {
  readonly kind: 'dosvit-municipality-fresh-target-activation/v1'
  readonly status: 'traffic-switched-writes-closed'
  readonly municipalityId: string
  readonly bundleChecksum: string
  readonly completionChecksum: string
  readonly preTrafficFeatureEvidenceSetChecksum: string
  readonly routingEvidenceChecksum: string
  readonly previewReadinessChecksum: string
  readonly liveIdentityReconciliationChecksum: string
  readonly candidateImportRoleSealChecksum: string
  readonly candidateImportRoleSealReceiptChecksum: string
  readonly previousRoute: MunicipalityDatabaseRoute
  readonly candidateRoute: MunicipalityDatabaseRoute
  readonly routeUpdatedAt: string
  readonly featureEvidenceHeads: readonly {
    readonly featureKey: string
    readonly evidenceHeadChecksum: string
  }[]
  readonly activationChecksum: string
}

export type MunicipalityFreshTargetWritesOpen = {
  readonly kind: 'dosvit-municipality-fresh-target-writes-open/v1'
  readonly status: 'target-writes-opened'
  readonly municipalityId: string
  readonly bundleChecksum: string
  readonly activationChecksum: string
  readonly routingEvidenceChecksum: string
  readonly routeUpdatedAt: string
  readonly featureEvidenceHeads: readonly {
    readonly featureKey: string
    readonly evidenceHeadChecksum: string
  }[]
  readonly writesOpenChecksum: string
}

const asJson = (value: unknown): JsonValue => value as JsonValue

const completionPayload = (
  completion: MunicipalityFreshTargetCompletion,
): Omit<MunicipalityFreshTargetCompletion, 'completionChecksum'> => {
  const { completionChecksum: _checksum, ...payload } = completion
  return payload
}

const assertCompletion = (
  bundle: MunicipalityFreshTargetBundle,
  rawAdmission: unknown,
  completion: MunicipalityFreshTargetCompletion,
): void => {
  const admission = parseMunicipalityFreshTargetAdmission(rawAdmission)
  const bundleChecksum = checksumMunicipalityFreshTargetBundle(bundle)
  const expectedFeatures = bundle.featureManifests.map(
    ({ featureKey, manifestChecksum }) => ({ featureKey, manifestChecksum }),
  )
  const completedFeatures = completion.featureResults.map(
    ({ featureKey, manifestChecksum }) => ({ featureKey, manifestChecksum }),
  )
  const evidenceFeatures = completion.featureEvidenceHeads.map(
    ({ featureKey }) => featureKey,
  )
  const expectedEvidenceFeatures = requiredMunicipalityCutoverAuthorities(
    bundle,
  ).map(({ featureKey }) => featureKey)
  if (
    completion.kind !== 'dosvit-municipality-fresh-target-completion/v1' ||
    completion.municipalityId !== bundle.municipalityId ||
    completion.bundleChecksum !== bundleChecksum ||
    completion.admissionChecksum !== admission.admissionChecksum ||
    checksumJson(asJson(completionPayload(completion))) !==
      completion.completionChecksum ||
    checksumJson(asJson(completedFeatures)) !==
      checksumJson(asJson(expectedFeatures)) ||
    evidenceFeatures.join('\u0000') !== expectedEvidenceFeatures.join('\u0000')
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_ADMISSION_MISMATCH',
      'Municipality completion does not match the admitted immutable bundle',
    )
  }
}

const assertCandidateVerificationTime = (
  completion: MunicipalityFreshTargetCompletion,
  candidateVerifiedAt: string,
  maximumFreezeMinutes: number,
): void => {
  const frozenAt = Date.parse(completion.sourceFrozenAt)
  const completedAt = Date.parse(completion.importCompletedAt)
  const verifiedAt = Date.parse(candidateVerifiedAt)
  if (
    ![frozenAt, completedAt, verifiedAt].every(Number.isFinite) ||
    verifiedAt < completedAt
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_EVIDENCE_INVALID',
      'Candidate verification must follow the completed municipality import',
    )
  }
  if (verifiedAt - frozenAt > maximumFreezeMinutes * 60_000) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_FREEZE_WINDOW_EXCEEDED',
      'Candidate verification exceeded the reviewed write-freeze window',
    )
  }
}

const routeEquals = (
  left: MunicipalityDatabaseRoute,
  right: MunicipalityDatabaseRoute,
): boolean => checksumJson(asJson(left)) === checksumJson(asJson(right))

/**
 * Atomically switches only the trusted database route, then appends the same
 * routing digest to every feature journal. Target writes deliberately remain
 * closed; a partial journal append is safe to replay with the idempotent route.
 */
export const activateMunicipalityFreshTarget = async (options: {
  readonly bundle: unknown
  readonly admission: MunicipalityFreshTargetAdmission
  readonly completion: MunicipalityFreshTargetCompletion
  readonly candidateImportRoleSealReceipt: unknown
  readonly candidateVerifier: MunicipalityCandidateReconciler
  readonly attemptLease: Pick<
    MunicipalityFreshTargetAttemptLease,
    'assertImportAttemptHeld'
  >
  readonly routeSwitch: MunicipalityFreshTargetRouteSwitch
  readonly trafficEvidence: MunicipalityFeatureTrafficEvidence
  readonly previewProbe: MunicipalityPreviewCandidateProbe
  readonly liveIdentity: MunicipalityLiveIdentityReconciler
  readonly attemptSignal?: AbortSignal
  readonly now?: () => Date
}): Promise<MunicipalityFreshTargetActivation> => {
  const bundle = parseMunicipalityFreshTargetBundle(options.bundle)
  assertCompletion(bundle, options.admission, options.completion)
  const importRoleSealReceipt = parseMunicipalityCandidateImportRoleSealReceipt(
    options.candidateImportRoleSealReceipt,
  )
  if (
    importRoleSealReceipt.bundleChecksum !==
      options.completion.bundleChecksum ||
    importRoleSealReceipt.databaseName !== bundle.candidateRoute.databaseName ||
    importRoleSealReceipt.databaseOwner !==
      bundle.candidateRoute.databaseOwner ||
    importRoleSealReceipt.importRole !== bundle.candidateImportRole ||
    importRoleSealReceipt.importResultSetChecksum !==
      checksumJson(asJson(options.completion.featureResults)) ||
    importRoleSealReceipt.sealChecksum !==
      bundle.candidateImportRoleSealChecksum
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_ADMISSION_MISMATCH',
      'Candidate import-role seal does not bind the persisted completion',
    )
  }
  const attemptLeaseInput = {
    municipalityId: bundle.municipalityId,
    bundleChecksum: options.completion.bundleChecksum,
    candidateDatabaseName: bundle.candidateRoute.databaseName,
  }
  const featureEvidenceSetChecksum = checksumJson(
    asJson(options.completion.featureEvidenceHeads),
  )
  const inspectionInput: MunicipalityFreshTargetActivationInspectionInput = {
    municipalityId: bundle.municipalityId,
    expectedSource: bundle.currentRoute,
    destination: bundle.candidateRoute,
    writableDatabaseRole: bundle.candidateWritableRole,
    candidateImportRole: bundle.candidateImportRole,
    evidence: {
      bundleChecksum: options.completion.bundleChecksum,
      admissionChecksum: options.admission.admissionChecksum,
      completionChecksum: options.completion.completionChecksum,
      databaseChecksum: options.completion.reconciliation.databaseChecksum,
      objectNamespaceChecksum:
        options.completion.reconciliation.objectNamespaceChecksum,
      publicRoutesChecksum:
        options.completion.reconciliation.publicRoutesChecksum,
      checkpointSetChecksum:
        options.completion.reconciliation.checkpointSetChecksum,
      featureEvidenceSetChecksum,
      rolePrivilegeChecksum: bundle.candidateRolePrivilegeChecksum,
      candidateImportRoleSealChecksum: bundle.candidateImportRoleSealChecksum,
      candidateImportRoleSealReceiptChecksum:
        importRoleSealReceipt.receiptChecksum,
      writeOpenApprovalKeys: requiredMunicipalityCutoverAuthorities(bundle).map(
        ({ featureKey, writeOpenApprovalKey }) => ({
          featureKey,
          ...writeOpenApprovalKey,
        }),
      ),
      sourceFrozenAt: options.completion.sourceFrozenAt,
      importStartedAt: options.completion.importStartedAt,
      importCompletedAt: options.completion.importCompletedAt,
      maximumFreezeMinutes: bundle.cutover.maximumFreezeMinutes,
      targetWritesOpened: false,
    },
  }
  await options.attemptLease.assertImportAttemptHeld(attemptLeaseInput)
  const inspectedRoute =
    await options.routeSwitch.inspectActivation(inspectionInput)
  if (
    inspectedRoute.kind !== 'not-activated' &&
    inspectedRoute.kind !== 'activated' &&
    inspectedRoute.kind !== 'unchanged'
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_ADMISSION_MISMATCH',
      'Trusted municipality route or activation audit differs from the immutable completion',
    )
  }
  const replayRoute =
    inspectedRoute.kind === 'activated' || inspectedRoute.kind === 'unchanged'
      ? inspectedRoute
      : null
  const freshReconciliation = await options.candidateVerifier.reconcile({
    bundle,
    bundleChecksum: options.completion.bundleChecksum,
    imports: options.completion.featureResults,
    importRoleExpectation: {
      kind: 'sealed',
      sealReceipt: importRoleSealReceipt,
    },
    routeExpectation:
      inspectedRoute.kind === 'not-activated'
        ? { kind: 'unrouted-source' }
        : {
            kind: 'active-preview',
            routeUpdatedAt: replayRoute?.routeUpdatedAt ?? '',
          },
  })
  await options.attemptLease.assertImportAttemptHeld(attemptLeaseInput)
  if (
    checksumJson(asJson(freshReconciliation)) !==
    checksumJson(asJson(options.completion.reconciliation))
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_RECONCILIATION_INVALID',
      'Candidate database, objects, routes, or checkpoints changed after final reconciliation',
    )
  }
  let route: Awaited<ReturnType<MunicipalityFreshTargetRouteSwitch['activate']>>
  if (replayRoute === null) {
    const readiness = await options.previewProbe.verify({
      bundle,
      completionChecksum: options.completion.completionChecksum,
      importCompletedAt: options.completion.importCompletedAt,
    })
    if (!checksumPattern.test(readiness.previewReadinessChecksum)) {
      throw new MunicipalityBlueGreenError(
        'BLUE_GREEN_EVIDENCE_INVALID',
        'Preview candidate readiness did not return immutable evidence',
      )
    }
    const liveIdentity = await options.liveIdentity.verify({
      bundle,
      completionChecksum: options.completion.completionChecksum,
      importCompletedAt: options.completion.importCompletedAt,
      ...(options.attemptSignal ? { signal: options.attemptSignal } : {}),
    })
    if (
      !checksumPattern.test(liveIdentity.liveIdentityReconciliationChecksum)
    ) {
      throw new MunicipalityBlueGreenError(
        'BLUE_GREEN_EVIDENCE_INVALID',
        'Live identity reconciliation did not return immutable evidence',
      )
    }
    await options.attemptLease.assertImportAttemptHeld(attemptLeaseInput)
    const candidateVerifiedAt = (
      options.now ?? (() => new Date())
    )().toISOString()
    assertCandidateVerificationTime(
      options.completion,
      candidateVerifiedAt,
      bundle.cutover.maximumFreezeMinutes,
    )
    route = await options.routeSwitch.activate({
      ...inspectionInput,
      evidence: {
        ...inspectionInput.evidence,
        previewReadinessChecksum: readiness.previewReadinessChecksum,
        liveIdentityReconciliationChecksum:
          liveIdentity.liveIdentityReconciliationChecksum,
        candidateVerifiedAt,
      },
    })
  } else {
    // The committed audit already proves its original verification timestamp
    // was inside the freeze window. Recovery may happen later and only resumes
    // journals after a fresh active-preview reconciliation.
    route = replayRoute
  }
  if (!('evidenceDigest' in route)) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_ADMISSION_MISMATCH',
      'Trusted municipality route changed before candidate activation',
    )
  }
  if (
    !checksumPattern.test(route.evidenceDigest) ||
    !checksumPattern.test(route.previewReadinessChecksum) ||
    !checksumPattern.test(route.liveIdentityReconciliationChecksum) ||
    route.candidateImportRoleSealChecksum !==
      bundle.candidateImportRoleSealChecksum ||
    route.candidateImportRoleSealReceiptChecksum !==
      importRoleSealReceipt.receiptChecksum ||
    !Number.isFinite(Date.parse(route.routeUpdatedAt))
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_EVIDENCE_INVALID',
      'Route switch returned invalid immutable activation evidence',
    )
  }
  const reviewedPreviousRoute = {
    clusterKey: bundle.currentRoute.clusterKey,
    databaseName: bundle.currentRoute.databaseName,
    databaseOwner: bundle.currentRoute.databaseOwner,
    databaseRole: bundle.currentRoute.databaseRole,
  }
  if (!routeEquals(route.rollbackRoute, reviewedPreviousRoute)) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_EVIDENCE_INVALID',
      'Route switch did not preserve the reviewed previous target for rollback',
    )
  }
  const featureEvidenceHeads = []
  for (const [index, manifest] of requiredMunicipalityCutoverAuthorities(
    bundle,
  ).entries()) {
    const previous = options.completion.featureEvidenceHeads[index]
    if (!previous || previous.featureKey !== manifest.featureKey) {
      throw new MunicipalityBlueGreenError(
        'BLUE_GREEN_EVIDENCE_INVALID',
        'Feature evidence order changed before traffic switch',
      )
    }
    const evidence = await options.trafficEvidence.recordTrafficSwitched({
      bundle,
      featureKey: manifest.featureKey,
      cutoverPlanChecksum: manifest.cutoverPlanChecksum,
      expectedEvidenceHeadChecksum: previous.evidenceHeadChecksum,
      routingEvidenceChecksum: route.evidenceDigest,
      recordedAt: route.routeUpdatedAt,
    })
    if (!checksumPattern.test(evidence.evidenceHeadChecksum)) {
      throw new MunicipalityBlueGreenError(
        'BLUE_GREEN_EVIDENCE_INVALID',
        `Feature ${manifest.featureKey} returned invalid traffic evidence`,
      )
    }
    featureEvidenceHeads.push({
      featureKey: manifest.featureKey,
      evidenceHeadChecksum: evidence.evidenceHeadChecksum,
    })
  }
  const activation = {
    kind: 'dosvit-municipality-fresh-target-activation/v1' as const,
    status: 'traffic-switched-writes-closed' as const,
    municipalityId: bundle.municipalityId,
    bundleChecksum: options.completion.bundleChecksum,
    completionChecksum: options.completion.completionChecksum,
    preTrafficFeatureEvidenceSetChecksum: featureEvidenceSetChecksum,
    routingEvidenceChecksum: route.evidenceDigest,
    previewReadinessChecksum: route.previewReadinessChecksum,
    liveIdentityReconciliationChecksum:
      route.liveIdentityReconciliationChecksum,
    candidateImportRoleSealChecksum: importRoleSealReceipt.sealChecksum,
    candidateImportRoleSealReceiptChecksum:
      importRoleSealReceipt.receiptChecksum,
    previousRoute: route.rollbackRoute,
    candidateRoute: bundle.candidateRoute,
    routeUpdatedAt: route.routeUpdatedAt,
    featureEvidenceHeads,
  }
  return {
    ...activation,
    activationChecksum: checksumJson(asJson(activation)),
  }
}

const activationPayload = (
  activation: MunicipalityFreshTargetActivation,
): Omit<MunicipalityFreshTargetActivation, 'activationChecksum'> => {
  const { activationChecksum: _checksum, ...payload } = activation
  return payload
}

/**
 * Continues a preview activation only after every municipality/feature smoke
 * journal has produced an approval signed by its reviewed approval key. The
 * writable API/jobs credentials pass direct rollback-DML readiness before the
 * platform changes to the distinct writable role. Each signed approval and
 * the platform mutation bind that readiness checksum.
 */
export const openMunicipalityFreshTargetWrites = async (options: {
  readonly bundle: unknown
  readonly activation: MunicipalityFreshTargetActivation
  readonly smokeEvidence: readonly {
    readonly featureKey: string
    readonly smokeReportChecksum: string
    readonly checks: readonly {
      readonly surface: 'public' | 'admin' | 'api' | 'identity' | 'jobs'
      readonly verdict: 'passed'
    }[]
  }[]
  readonly writeOpener: MunicipalityFreshTargetWriteOpener
  readonly evidence: MunicipalityFeatureWriteOpenEvidence
  readonly writeProbe: MunicipalityWritableCandidateProbe
}): Promise<MunicipalityFreshTargetWritesOpen> => {
  const bundle = parseMunicipalityFreshTargetBundle(options.bundle)
  const bundleChecksum = checksumMunicipalityFreshTargetBundle(bundle)
  const authorities = requiredMunicipalityCutoverAuthorities(bundle)
  const activation = options.activation
  if (
    activation.status !== 'traffic-switched-writes-closed' ||
    activation.municipalityId !== bundle.municipalityId ||
    activation.bundleChecksum !== bundleChecksum ||
    activation.candidateRoute.databaseName !==
      bundle.candidateRoute.databaseName ||
    activation.candidateImportRoleSealChecksum !==
      bundle.candidateImportRoleSealChecksum ||
    !checksumPattern.test(activation.candidateImportRoleSealReceiptChecksum) ||
    checksumJson(asJson(activationPayload(activation))) !==
      activation.activationChecksum ||
    activation.featureEvidenceHeads
      .map(({ featureKey }) => featureKey)
      .join('\u0000') !==
      authorities.map(({ featureKey }) => featureKey).join('\u0000') ||
    options.smokeEvidence.map(({ featureKey }) => featureKey).join('\u0000') !==
      authorities.map(({ featureKey }) => featureKey).join('\u0000')
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_EVIDENCE_INVALID',
      'Write-open request differs from the immutable preview activation',
    )
  }

  const expectedPreviewRoute = {
    ...bundle.candidateRoute,
    updatedAt: activation.routeUpdatedAt,
  }
  const inspected = await options.writeOpener.inspectWritesOpen({
    municipalityId: bundle.municipalityId,
    activationEvidenceDigest: activation.routingEvidenceChecksum,
    expectedSource: expectedPreviewRoute,
    evidence: {
      bundleChecksum,
      featureEvidenceSetChecksum:
        activation.preTrafficFeatureEvidenceSetChecksum,
    },
  })
  if (inspected.kind !== 'not-opened' && inspected.kind !== 'unchanged') {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_ADMISSION_MISMATCH',
      'Candidate write-open audit or writable route differs from the immutable activation',
    )
  }
  const replay = inspected.kind === 'unchanged' ? inspected : null
  let writeReadinessChecksum = replay?.writeReadinessChecksum ?? ''
  const prepared: {
    readonly smokeEvidenceHeadChecksum: string
    readonly approval: MunicipalityWriteOpenApproval
  }[] = []
  let route: {
    readonly kind: 'writes-opened' | 'unchanged'
    readonly evidenceDigest: string
    readonly routeUpdatedAt: string
    readonly rollbackRoute: MunicipalityDatabaseRoute
  }
  if (replay) {
    if (replay.approvals.length !== authorities.length) {
      throw new MunicipalityBlueGreenError(
        'BLUE_GREEN_EVIDENCE_INVALID',
        'Committed write-open approval set is incomplete',
      )
    }
    for (const [index, authority] of authorities.entries()) {
      const approval = replay.approvals[index]
      if (
        !approval ||
        approval.keyId !== authority.writeOpenApprovalKey.keyId ||
        approval.payload.featureKey !== authority.featureKey ||
        approval.payload.municipalityId !== bundle.municipalityId ||
        approval.payload.bundleChecksum !== bundleChecksum ||
        approval.payload.activationEvidenceDigest !==
          activation.routingEvidenceChecksum ||
        approval.payload.candidateRouteUpdatedAt !==
          activation.routeUpdatedAt ||
        approval.payload.writeReadinessChecksum !== writeReadinessChecksum ||
        !checksumPattern.test(approval.payload.smokeEvidenceHeadChecksum)
      ) {
        throw new MunicipalityBlueGreenError(
          'BLUE_GREEN_EVIDENCE_INVALID',
          `Committed write-open approval for ${authority.featureKey} is invalid`,
        )
      }
      prepared.push({
        smokeEvidenceHeadChecksum: approval.payload.smokeEvidenceHeadChecksum,
        approval,
      })
    }
    route = replay
  } else {
    // This is the last fallible readiness gate that can safely refuse opening:
    // it connects directly with candidate credentials while the trusted route
    // still points at the preview role.
    const readiness = await options.writeProbe.verify({
      bundle,
      activationEvidenceDigest: activation.routingEvidenceChecksum,
      candidateRouteUpdatedAt: activation.routeUpdatedAt,
    })
    writeReadinessChecksum = readiness.writeReadinessChecksum
    if (!checksumPattern.test(writeReadinessChecksum)) {
      throw new MunicipalityBlueGreenError(
        'BLUE_GREEN_EVIDENCE_INVALID',
        'Writable candidate readiness did not return immutable evidence',
      )
    }
    for (const [index, authority] of authorities.entries()) {
      const traffic = activation.featureEvidenceHeads[index]
      const smoke = options.smokeEvidence[index]
      if (!traffic || !smoke) {
        throw new MunicipalityBlueGreenError(
          'BLUE_GREEN_EVIDENCE_INVALID',
          'Write-open evidence set is incomplete',
        )
      }
      const result = await options.evidence.prepareWriteOpenApproval({
        bundle,
        featureKey: authority.featureKey,
        cutoverPlanChecksum: authority.cutoverPlanChecksum,
        expectedTrafficEvidenceHeadChecksum: traffic.evidenceHeadChecksum,
        activationEvidenceDigest: activation.routingEvidenceChecksum,
        candidateRouteUpdatedAt: activation.routeUpdatedAt,
        writeReadinessChecksum,
        smokeReportChecksum: smoke.smokeReportChecksum,
        checks: smoke.checks,
      })
      if (
        !checksumPattern.test(result.smokeEvidenceHeadChecksum) ||
        result.approval.keyId !== authority.writeOpenApprovalKey.keyId ||
        result.approval.payload.featureKey !== authority.featureKey ||
        result.approval.payload.writeReadinessChecksum !==
          writeReadinessChecksum ||
        result.approval.payload.smokeEvidenceHeadChecksum !==
          result.smokeEvidenceHeadChecksum
      ) {
        throw new MunicipalityBlueGreenError(
          'BLUE_GREEN_EVIDENCE_INVALID',
          `Write-open approval for ${authority.featureKey} is invalid`,
        )
      }
      prepared.push(result)
    }
    const smokeEvidenceSetChecksum = createHash('sha256')
      .update(
        JSON.stringify(
          prepared.map(({ approval }) => ({
            featureKey: approval.payload.featureKey,
            smokeEvidenceHeadChecksum:
              approval.payload.smokeEvidenceHeadChecksum,
          })),
        ),
      )
      .digest('hex')
    const opened = await options.writeOpener.openWrites({
      municipalityId: bundle.municipalityId,
      activationEvidenceDigest: activation.routingEvidenceChecksum,
      expectedSource: expectedPreviewRoute,
      approvals: prepared.map(({ approval }) => approval),
      evidence: {
        bundleChecksum,
        featureEvidenceSetChecksum:
          activation.preTrafficFeatureEvidenceSetChecksum,
        smokeEvidenceSetChecksum,
        writeReadinessChecksum,
        writesOpenApproved: true,
      },
    })
    if (!('evidenceDigest' in opened)) {
      throw new MunicipalityBlueGreenError(
        'BLUE_GREEN_ADMISSION_MISMATCH',
        'Candidate preview route changed before writes could open',
      )
    }
    route = opened
  }
  if (
    !checksumPattern.test(route.evidenceDigest) ||
    !Number.isFinite(Date.parse(route.routeUpdatedAt))
  ) {
    throw new MunicipalityBlueGreenError(
      'BLUE_GREEN_EVIDENCE_INVALID',
      'Write-open route returned invalid immutable evidence',
    )
  }
  const writeVerificationChecksum = checksumJson(
    asJson({
      routingEvidenceChecksum: route.evidenceDigest,
      writeReadinessChecksum,
    }),
  )
  const featureEvidenceHeads = []
  for (const [index, authority] of authorities.entries()) {
    const preparedEvidence = prepared[index]
    if (!preparedEvidence) {
      throw new MunicipalityBlueGreenError(
        'BLUE_GREEN_EVIDENCE_INVALID',
        'Write-open evidence set changed during route activation',
      )
    }
    const recorded = await options.evidence.recordTargetWritesOpened({
      bundle,
      featureKey: authority.featureKey,
      cutoverPlanChecksum: authority.cutoverPlanChecksum,
      expectedSmokeEvidenceHeadChecksum:
        preparedEvidence.smokeEvidenceHeadChecksum,
      writeVerificationChecksum,
      recordedAt: route.routeUpdatedAt,
    })
    if (!checksumPattern.test(recorded.evidenceHeadChecksum)) {
      throw new MunicipalityBlueGreenError(
        'BLUE_GREEN_EVIDENCE_INVALID',
        `Write-open journal for ${authority.featureKey} is invalid`,
      )
    }
    featureEvidenceHeads.push({
      featureKey: authority.featureKey,
      evidenceHeadChecksum: recorded.evidenceHeadChecksum,
    })
  }
  const result = {
    kind: 'dosvit-municipality-fresh-target-writes-open/v1' as const,
    status: 'target-writes-opened' as const,
    municipalityId: bundle.municipalityId,
    bundleChecksum,
    activationChecksum: activation.activationChecksum,
    routingEvidenceChecksum: route.evidenceDigest,
    routeUpdatedAt: route.routeUpdatedAt,
    featureEvidenceHeads,
  }
  return {
    ...result,
    writesOpenChecksum: checksumJson(asJson(result)),
  }
}
