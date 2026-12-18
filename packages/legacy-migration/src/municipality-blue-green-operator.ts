import type { PlatformAdministrationMutation } from '@dosvit/database/platform-administration'
import type { Client } from 'pg'
import { z } from 'zod'

import { checksumJson } from './canonical-json'
import type { JsonValue } from './migration-model'
import {
  activateMunicipalityFreshTarget,
  type MunicipalityFeatureTrafficEvidence,
  type MunicipalityFreshTargetActivation,
  type MunicipalityFreshTargetRouteSwitch,
} from './municipality-blue-green-activation'
import {
  admitMunicipalityFreshTarget,
  type MunicipalityFreshCandidateSnapshot,
  type MunicipalityFreshTargetAdmission,
  municipalityFreshCandidateSnapshotSchema,
  municipalityFreshTargetAdmissionSchema,
} from './municipality-blue-green-admission'
import {
  checksumMunicipalityFreshTargetBundle,
  type MunicipalityFreshTargetBundle,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'
import {
  type MunicipalityCandidateReconciler,
  type MunicipalityFeatureCutoverEvidence,
  type MunicipalityFeatureImporter,
  type MunicipalityFreshTargetCompletion,
  runMunicipalityFreshTargetImports,
} from './municipality-blue-green-orchestrator'
import {
  type MunicipalityCandidateImportRoleSealer,
  type MunicipalityCandidateImportRoleSealReceipt,
  parseMunicipalityCandidateImportRoleSealReceipt,
} from './municipality-candidate-import-role-sealer'
import type { MunicipalityFreshTargetAttemptLease } from './municipality-fresh-target-attempt-lease'
import type { MunicipalityLiveIdentityReconciler } from './municipality-live-identity-reconciliation'
import {
  type MunicipalityPrerequisiteEvidenceVerification,
  parseMunicipalityPrerequisiteEvidenceVerification,
} from './municipality-prerequisite-evidence'
import type { MunicipalityPreviewCandidateProbe } from './municipality-runtime-credential-readiness'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const migrationKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
const canonicalInstantSchema = z
  .string()
  .datetime({ offset: true })
  .refine((value) => new Date(value).toISOString() === value, {
    message: 'Timestamp must be a canonical UTC instant',
  })

const operatorActorSchema = z
  .object({
    id: z.uuid(),
    subject: z.string().trim().min(1).max(255),
    organizationId: z.string().trim().min(1).max(80),
    displayName: z.string().trim().min(1).max(500).nullable(),
  })
  .strict()

const operatorRequestPayloadSchema = z
  .object({
    kind: z.literal('dosvit-municipality-fresh-target-operator-request/v1'),
    operationId: z.uuid(),
    municipalityId: z.uuid(),
    municipalityKey: migrationKeySchema,
    bundleChecksum: checksumSchema,
    admittedAt: canonicalInstantSchema,
    candidateInfrastructure: z
      .object({
        platformAdminRole: z
          .string()
          .min(1)
          .max(63)
          .regex(/^[a-z][a-z0-9_]*$/u),
        platformPostgresAuthority: z
          .string()
          .min(3)
          .max(300)
          .regex(/^(?:[a-z0-9.-]+|\[[0-9a-f:]+\]):[1-9][0-9]{0,4}$/u)
          .refine(
            (value) =>
              Number(value.slice(value.lastIndexOf(':') + 1)) <= 65_535,
          ),
        clusterKey: z.string().min(1).max(80),
        candidateAdminRole: z
          .string()
          .min(1)
          .max(63)
          .regex(/^[a-z][a-z0-9_]*$/u),
        candidateImportRole: z
          .string()
          .min(1)
          .max(63)
          .regex(/^[a-z][a-z0-9_]*$/u),
        postgresAuthority: z
          .string()
          .min(3)
          .max(300)
          .regex(/^(?:[a-z0-9.-]+|\[[0-9a-f:]+\]):[1-9][0-9]{0,4}$/u)
          .refine(
            (value) =>
              Number(value.slice(value.lastIndexOf(':') + 1)) <= 65_535,
          ),
        objectStoreOrigin: z
          .string()
          .url()
          .max(500)
          .refine((value) => new URL(value).origin === value),
        objectStoreBucket: z.string().min(3).max(63),
        logtoOrigin: z
          .string()
          .url()
          .max(500)
          .refine((value) => new URL(value).origin === value),
      })
      .strict(),
    activationMutation: z
      .object({
        actor: operatorActorSchema,
        requestId: z.string().trim().min(1).max(128),
        occurredAt: canonicalInstantSchema,
      })
      .strict(),
  })
  .strict()

export const municipalityFreshTargetOperatorRequestSchema =
  operatorRequestPayloadSchema
    .extend({ requestChecksum: checksumSchema })
    .strict()

export type MunicipalityFreshTargetOperatorRequest = z.infer<
  typeof municipalityFreshTargetOperatorRequestSchema
>

const inspectionPayloadSchema = z
  .object({
    kind: z.literal('dosvit-municipality-fresh-target-operator-inspection/v1'),
    operationId: z.uuid(),
    municipalityId: z.uuid(),
    municipalityKey: migrationKeySchema,
    bundleChecksum: checksumSchema,
    requestChecksum: checksumSchema,
    prerequisiteVerificationChecksum: checksumSchema,
    candidateSnapshotChecksum: checksumSchema,
    admission: municipalityFreshTargetAdmissionSchema,
    confirmation: z.string().min(1).max(512),
  })
  .strict()

export const municipalityFreshTargetOperatorInspectionSchema =
  inspectionPayloadSchema
    .extend({ inspectionChecksum: checksumSchema })
    .strict()

export type MunicipalityFreshTargetOperatorInspection = z.infer<
  typeof municipalityFreshTargetOperatorInspectionSchema
>

const completionShapeSchema = z
  .object({
    kind: z.literal('dosvit-municipality-fresh-target-completion/v1'),
    municipalityId: z.uuid(),
    bundleChecksum: checksumSchema,
    admissionChecksum: checksumSchema,
    completionChecksum: checksumSchema,
  })
  .passthrough()

const completionReceiptPayloadSchema = z
  .object({
    kind: z.literal(
      'dosvit-municipality-fresh-target-operator-completion-receipt/v1',
    ),
    operationId: z.uuid(),
    municipalityId: z.uuid(),
    bundleChecksum: checksumSchema,
    requestChecksum: checksumSchema,
    inspectionChecksum: checksumSchema,
    completion: completionShapeSchema,
  })
  .strict()

export const municipalityFreshTargetOperatorCompletionReceiptSchema =
  completionReceiptPayloadSchema
    .extend({ receiptChecksum: checksumSchema })
    .strict()

export type MunicipalityFreshTargetOperatorCompletionReceipt = z.infer<
  typeof municipalityFreshTargetOperatorCompletionReceiptSchema
>

const activationShapeSchema = z
  .object({
    kind: z.literal('dosvit-municipality-fresh-target-activation/v1'),
    status: z.literal('traffic-switched-writes-closed'),
    municipalityId: z.uuid(),
    bundleChecksum: checksumSchema,
    completionChecksum: checksumSchema,
    previewReadinessChecksum: checksumSchema,
    liveIdentityReconciliationChecksum: checksumSchema,
    candidateImportRoleSealChecksum: checksumSchema,
    candidateImportRoleSealReceiptChecksum: checksumSchema,
    routeUpdatedAt: canonicalInstantSchema,
    activationChecksum: checksumSchema,
  })
  .passthrough()

const activationReceiptPayloadSchema = z
  .object({
    kind: z.literal(
      'dosvit-municipality-fresh-target-operator-activation-receipt/v1',
    ),
    operationId: z.uuid(),
    municipalityId: z.uuid(),
    municipalityKey: migrationKeySchema,
    bundleChecksum: checksumSchema,
    requestChecksum: checksumSchema,
    inspectionChecksum: checksumSchema,
    completionReceiptChecksum: checksumSchema,
    activation: activationShapeSchema,
  })
  .strict()

export const municipalityFreshTargetOperatorActivationReceiptSchema =
  activationReceiptPayloadSchema
    .extend({ receiptChecksum: checksumSchema })
    .strict()

export type MunicipalityFreshTargetOperatorActivationReceipt = z.infer<
  typeof municipalityFreshTargetOperatorActivationReceiptSchema
>

export type MunicipalityFreshTargetOperatorReceiptStage =
  | 'admission'
  | 'activation'
  | 'completion'
  | 'import-seal'
  | 'inspection'

/** The production implementation is create-only; an exact replay is a no-op. */
export type MunicipalityFreshTargetOperatorReceiptStore = {
  readonly read: (
    stage: MunicipalityFreshTargetOperatorReceiptStage,
  ) => Promise<unknown | null>
  readonly create: (
    stage: MunicipalityFreshTargetOperatorReceiptStage,
    receipt: unknown,
  ) => Promise<'created' | 'unchanged'>
}

export type MunicipalityFreshTargetOperatorPrerequisiteLoader = (
  bundle: MunicipalityFreshTargetBundle,
) => Promise<MunicipalityPrerequisiteEvidenceVerification>

export type MunicipalityFreshTargetOperatorCandidateInspector = (input: {
  readonly bundle: MunicipalityFreshTargetBundle
  readonly prerequisiteEvidence: MunicipalityPrerequisiteEvidenceVerification
}) => Promise<MunicipalityFreshCandidateSnapshot>

export type MunicipalityFreshTargetOperatorRouteSwitchFactory = (input: {
  readonly platformLeaseClient: Client
  readonly activationMutation: PlatformAdministrationMutation
}) => MunicipalityFreshTargetRouteSwitch

export type MunicipalityFreshTargetOperatorErrorCode =
  | 'OPERATOR_ARTIFACT_INVALID'
  | 'OPERATOR_CONFIRMATION_REQUIRED'
  | 'OPERATOR_EXTERNAL_BOUNDARY_REFUSED'
  | 'OPERATOR_RECEIPT_CONFLICT'
  | 'OPERATOR_REVALIDATION_FAILED'

export class MunicipalityFreshTargetOperatorError extends Error {
  readonly code: MunicipalityFreshTargetOperatorErrorCode

  constructor(code: MunicipalityFreshTargetOperatorErrorCode, message: string) {
    super(message)
    this.name = 'MunicipalityFreshTargetOperatorError'
    this.code = code
  }
}

const asJson = (value: unknown): JsonValue => value as JsonValue
const checksum = (value: unknown): string => checksumJson(asJson(value))
const equal = (left: unknown, right: unknown): boolean =>
  checksum(left) === checksum(right)

const withoutChecksum = <Value extends Record<string, unknown>>(
  value: Value,
  key: keyof Value,
): Record<string, unknown> => {
  const payload = { ...value }
  delete payload[key]
  return payload
}

export const createMunicipalityFreshTargetOperatorRequest = (
  input: z.input<typeof operatorRequestPayloadSchema>,
): MunicipalityFreshTargetOperatorRequest => {
  const payload = operatorRequestPayloadSchema.parse(input)
  return {
    ...payload,
    requestChecksum: checksum(payload),
  }
}

export const parseMunicipalityFreshTargetOperatorRequest = (
  input: unknown,
): MunicipalityFreshTargetOperatorRequest => {
  let request: MunicipalityFreshTargetOperatorRequest
  try {
    request = municipalityFreshTargetOperatorRequestSchema.parse(input)
  } catch {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_ARTIFACT_INVALID',
      'Municipality operator request is not a strict artifact',
    )
  }
  if (
    checksum(withoutChecksum(request, 'requestChecksum')) !==
    request.requestChecksum
  ) {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_ARTIFACT_INVALID',
      'Municipality operator request checksum does not match its payload',
    )
  }
  return request
}

const assertRequestBundle = (
  request: MunicipalityFreshTargetOperatorRequest,
  bundle: MunicipalityFreshTargetBundle,
): void => {
  if (
    request.municipalityId !== bundle.municipalityId ||
    request.municipalityKey !== bundle.municipalityKey ||
    request.bundleChecksum !== checksumMunicipalityFreshTargetBundle(bundle) ||
    request.candidateInfrastructure.clusterKey !==
      bundle.candidateRoute.clusterKey ||
    request.candidateInfrastructure.candidateImportRole !==
      bundle.candidateImportRole ||
    request.candidateInfrastructure.objectStoreBucket !==
      bundle.objectNamespace.bucket ||
    [
      bundle.candidateRoute.databaseOwner,
      bundle.candidateRoute.databaseRole,
      bundle.candidateWritableRole,
    ].includes(request.candidateInfrastructure.candidateAdminRole) ||
    [
      bundle.candidateRoute.databaseOwner,
      bundle.candidateRoute.databaseRole,
      bundle.candidateWritableRole,
      request.candidateInfrastructure.candidateAdminRole,
    ].includes(request.candidateInfrastructure.candidateImportRole)
  ) {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_ARTIFACT_INVALID',
      'Municipality operator request targets a different immutable bundle',
    )
  }
}

export const municipalityFreshTargetOperatorConfirmation = (input: {
  readonly municipalityKey: string
  readonly requestChecksum: string
  readonly admissionChecksum: string
}): string =>
  `ACTIVATE_MUNICIPALITY_${input.municipalityKey}_${input.requestChecksum}_${input.admissionChecksum}`

const buildInspection = (input: {
  readonly bundle: MunicipalityFreshTargetBundle
  readonly request: MunicipalityFreshTargetOperatorRequest
  readonly prerequisiteEvidence: MunicipalityPrerequisiteEvidenceVerification
  readonly snapshot: MunicipalityFreshCandidateSnapshot
  readonly admission: MunicipalityFreshTargetAdmission
}): MunicipalityFreshTargetOperatorInspection => {
  const payload = {
    kind: 'dosvit-municipality-fresh-target-operator-inspection/v1' as const,
    operationId: input.request.operationId,
    municipalityId: input.bundle.municipalityId,
    municipalityKey: input.bundle.municipalityKey,
    bundleChecksum: input.request.bundleChecksum,
    requestChecksum: input.request.requestChecksum,
    prerequisiteVerificationChecksum:
      input.prerequisiteEvidence.verificationChecksum,
    candidateSnapshotChecksum: checksum(input.snapshot),
    admission: input.admission,
    confirmation: municipalityFreshTargetOperatorConfirmation({
      municipalityKey: input.bundle.municipalityKey,
      requestChecksum: input.request.requestChecksum,
      admissionChecksum: input.admission.admissionChecksum,
    }),
  }
  return {
    ...payload,
    inspectionChecksum: checksum(payload),
  }
}

export const parseMunicipalityFreshTargetOperatorInspection = (
  input: unknown,
): MunicipalityFreshTargetOperatorInspection => {
  let inspection: MunicipalityFreshTargetOperatorInspection
  try {
    inspection = municipalityFreshTargetOperatorInspectionSchema.parse(input)
  } catch {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_ARTIFACT_INVALID',
      'Municipality operator inspection is not a strict artifact',
    )
  }
  if (
    checksum(withoutChecksum(inspection, 'inspectionChecksum')) !==
      inspection.inspectionChecksum ||
    inspection.confirmation !==
      municipalityFreshTargetOperatorConfirmation({
        municipalityKey: inspection.municipalityKey,
        requestChecksum: inspection.requestChecksum,
        admissionChecksum: inspection.admission.admissionChecksum,
      })
  ) {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_ARTIFACT_INVALID',
      'Municipality operator inspection checksum or confirmation drifted',
    )
  }
  return inspection
}

const parseCompletionReceipt = (
  input: unknown,
): MunicipalityFreshTargetOperatorCompletionReceipt => {
  let receipt: MunicipalityFreshTargetOperatorCompletionReceipt
  try {
    receipt =
      municipalityFreshTargetOperatorCompletionReceiptSchema.parse(input)
  } catch {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_ARTIFACT_INVALID',
      'Municipality operator completion receipt is not a strict artifact',
    )
  }
  const completion = receipt.completion
  if (
    checksum(withoutChecksum(receipt, 'receiptChecksum')) !==
      receipt.receiptChecksum ||
    checksum(withoutChecksum(completion, 'completionChecksum')) !==
      completion.completionChecksum
  ) {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_ARTIFACT_INVALID',
      'Municipality operator completion receipt checksum drifted',
    )
  }
  return receipt
}

const parseActivationReceipt = (
  input: unknown,
): MunicipalityFreshTargetOperatorActivationReceipt => {
  let receipt: MunicipalityFreshTargetOperatorActivationReceipt
  try {
    receipt =
      municipalityFreshTargetOperatorActivationReceiptSchema.parse(input)
  } catch {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_ARTIFACT_INVALID',
      'Municipality operator activation receipt is not a strict artifact',
    )
  }
  const activation = receipt.activation
  if (
    checksum(withoutChecksum(receipt, 'receiptChecksum')) !==
      receipt.receiptChecksum ||
    checksum(withoutChecksum(activation, 'activationChecksum')) !==
      activation.activationChecksum
  ) {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_ARTIFACT_INVALID',
      'Municipality operator activation receipt checksum drifted',
    )
  }
  return receipt
}

const parseImportRoleSealReceipt = (
  input: unknown,
): MunicipalityCandidateImportRoleSealReceipt => {
  try {
    return parseMunicipalityCandidateImportRoleSealReceipt(input)
  } catch {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_ARTIFACT_INVALID',
      'Municipality candidate import-role seal receipt is not exact',
    )
  }
}

const exactReceipt = async <Receipt>(input: {
  readonly stage: MunicipalityFreshTargetOperatorReceiptStage
  readonly expected: Receipt
  readonly parse: (value: unknown) => Receipt
  readonly store: MunicipalityFreshTargetOperatorReceiptStore
}): Promise<Receipt> => {
  const existing = await input.store.read(input.stage)
  if (existing !== null) {
    const parsed = input.parse(existing)
    if (!equal(parsed, input.expected)) {
      throw new MunicipalityFreshTargetOperatorError(
        'OPERATOR_RECEIPT_CONFLICT',
        `Municipality operator ${input.stage} receipt conflicts with this operation`,
      )
    }
    return parsed
  }
  await input.store.create(input.stage, input.expected)
  const persisted = input.parse(await input.store.read(input.stage))
  if (!equal(persisted, input.expected)) {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_RECEIPT_CONFLICT',
      `Municipality operator ${input.stage} receipt was not persisted exactly`,
    )
  }
  return persisted
}

const admissionReceiptPayloadSchema = z
  .object({
    kind: z.literal(
      'dosvit-municipality-fresh-target-operator-lease-admission/v1',
    ),
    operationId: z.uuid(),
    municipalityId: z.uuid(),
    bundleChecksum: checksumSchema,
    requestChecksum: checksumSchema,
    inspectionChecksum: checksumSchema,
    prerequisiteVerificationChecksum: checksumSchema,
    admissionChecksum: checksumSchema,
  })
  .strict()

const admissionReceiptSchema = admissionReceiptPayloadSchema
  .extend({ receiptChecksum: checksumSchema })
  .strict()

type MunicipalityFreshTargetOperatorAdmissionReceipt = z.infer<
  typeof admissionReceiptSchema
>

const parseAdmissionReceipt = (
  input: unknown,
): MunicipalityFreshTargetOperatorAdmissionReceipt => {
  let receipt: MunicipalityFreshTargetOperatorAdmissionReceipt
  try {
    receipt = admissionReceiptSchema.parse(input)
  } catch {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_ARTIFACT_INVALID',
      'Municipality operator lease admission is not a strict artifact',
    )
  }
  if (
    checksum(withoutChecksum(receipt, 'receiptChecksum')) !==
    receipt.receiptChecksum
  ) {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_ARTIFACT_INVALID',
      'Municipality operator lease admission checksum drifted',
    )
  }
  return receipt
}

const admissionReceipt = (input: {
  readonly request: MunicipalityFreshTargetOperatorRequest
  readonly inspection: MunicipalityFreshTargetOperatorInspection
}): MunicipalityFreshTargetOperatorAdmissionReceipt => {
  const payload = {
    kind: 'dosvit-municipality-fresh-target-operator-lease-admission/v1' as const,
    operationId: input.request.operationId,
    municipalityId: input.request.municipalityId,
    bundleChecksum: input.request.bundleChecksum,
    requestChecksum: input.request.requestChecksum,
    inspectionChecksum: input.inspection.inspectionChecksum,
    prerequisiteVerificationChecksum:
      input.inspection.prerequisiteVerificationChecksum,
    admissionChecksum: input.inspection.admission.admissionChecksum,
  }
  return { ...payload, receiptChecksum: checksum(payload) }
}

const assertAdmissionReceiptBindings = (input: {
  readonly receipt: MunicipalityFreshTargetOperatorAdmissionReceipt
  readonly request: MunicipalityFreshTargetOperatorRequest
  readonly inspection: MunicipalityFreshTargetOperatorInspection
}): void => {
  if (
    input.receipt.operationId !== input.request.operationId ||
    input.receipt.municipalityId !== input.request.municipalityId ||
    input.receipt.bundleChecksum !== input.request.bundleChecksum ||
    input.receipt.requestChecksum !== input.request.requestChecksum ||
    input.receipt.inspectionChecksum !== input.inspection.inspectionChecksum ||
    input.receipt.prerequisiteVerificationChecksum !==
      input.inspection.prerequisiteVerificationChecksum ||
    input.receipt.admissionChecksum !==
      input.inspection.admission.admissionChecksum
  ) {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_RECEIPT_CONFLICT',
      'Municipality operator lease admission targets another operation',
    )
  }
}

const inspect = async (input: {
  readonly bundle: MunicipalityFreshTargetBundle
  readonly request: MunicipalityFreshTargetOperatorRequest
  readonly loadPrerequisiteEvidence: MunicipalityFreshTargetOperatorPrerequisiteLoader
  readonly inspectCandidate: MunicipalityFreshTargetOperatorCandidateInspector
}): Promise<MunicipalityFreshTargetOperatorInspection> => {
  let prerequisiteEvidence: MunicipalityPrerequisiteEvidenceVerification
  let snapshot: MunicipalityFreshCandidateSnapshot
  try {
    prerequisiteEvidence = parseMunicipalityPrerequisiteEvidenceVerification(
      await input.loadPrerequisiteEvidence(input.bundle),
    )
    snapshot = municipalityFreshCandidateSnapshotSchema.parse(
      await input.inspectCandidate({
        bundle: input.bundle,
        prerequisiteEvidence,
      }),
    )
  } catch {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_EXTERNAL_BOUNDARY_REFUSED',
      'Municipality operator prerequisite or candidate inspection refused',
    )
  }
  const admission = admitMunicipalityFreshTarget({
    bundle: input.bundle,
    snapshot,
    admittedAt: new Date(input.request.admittedAt),
  })
  return buildInspection({
    bundle: input.bundle,
    request: input.request,
    prerequisiteEvidence,
    snapshot,
    admission,
  })
}

export const inspectMunicipalityFreshTargetOperation = async (options: {
  readonly bundle: unknown
  readonly request: unknown
  readonly receiptStore: MunicipalityFreshTargetOperatorReceiptStore
  readonly loadPrerequisiteEvidence: MunicipalityFreshTargetOperatorPrerequisiteLoader
  readonly inspectCandidate: MunicipalityFreshTargetOperatorCandidateInspector
}): Promise<MunicipalityFreshTargetOperatorInspection> => {
  const bundle = parseMunicipalityFreshTargetBundle(options.bundle)
  const request = parseMunicipalityFreshTargetOperatorRequest(options.request)
  assertRequestBundle(request, bundle)
  const inspection = await inspect({
    bundle,
    request,
    loadPrerequisiteEvidence: options.loadPrerequisiteEvidence,
    inspectCandidate: options.inspectCandidate,
  })
  return exactReceipt({
    stage: 'inspection',
    expected: inspection,
    parse: parseMunicipalityFreshTargetOperatorInspection,
    store: options.receiptStore,
  })
}

const completionReceipt = (input: {
  readonly bundle: MunicipalityFreshTargetBundle
  readonly request: MunicipalityFreshTargetOperatorRequest
  readonly inspection: MunicipalityFreshTargetOperatorInspection
  readonly completion: MunicipalityFreshTargetCompletion
}): MunicipalityFreshTargetOperatorCompletionReceipt => {
  const payload = {
    kind: 'dosvit-municipality-fresh-target-operator-completion-receipt/v1' as const,
    operationId: input.request.operationId,
    municipalityId: input.bundle.municipalityId,
    bundleChecksum: input.request.bundleChecksum,
    requestChecksum: input.request.requestChecksum,
    inspectionChecksum: input.inspection.inspectionChecksum,
    completion: input.completion,
  }
  return {
    ...payload,
    receiptChecksum: checksum(payload),
  }
}

const activationReceipt = (input: {
  readonly bundle: MunicipalityFreshTargetBundle
  readonly request: MunicipalityFreshTargetOperatorRequest
  readonly inspection: MunicipalityFreshTargetOperatorInspection
  readonly completionReceipt: MunicipalityFreshTargetOperatorCompletionReceipt
  readonly activation: MunicipalityFreshTargetActivation
}): MunicipalityFreshTargetOperatorActivationReceipt => {
  const payload = {
    kind: 'dosvit-municipality-fresh-target-operator-activation-receipt/v1' as const,
    operationId: input.request.operationId,
    municipalityId: input.bundle.municipalityId,
    municipalityKey: input.bundle.municipalityKey,
    bundleChecksum: input.request.bundleChecksum,
    requestChecksum: input.request.requestChecksum,
    inspectionChecksum: input.inspection.inspectionChecksum,
    completionReceiptChecksum: input.completionReceipt.receiptChecksum,
    activation: input.activation,
  }
  return {
    ...payload,
    receiptChecksum: checksum(payload),
  }
}

const assertCompletionReceiptBindings = (input: {
  readonly receipt: MunicipalityFreshTargetOperatorCompletionReceipt
  readonly bundle: MunicipalityFreshTargetBundle
  readonly request: MunicipalityFreshTargetOperatorRequest
  readonly inspection: MunicipalityFreshTargetOperatorInspection
}): MunicipalityFreshTargetCompletion => {
  const { receipt, bundle, request, inspection } = input
  if (
    receipt.operationId !== request.operationId ||
    receipt.municipalityId !== bundle.municipalityId ||
    receipt.bundleChecksum !== request.bundleChecksum ||
    receipt.requestChecksum !== request.requestChecksum ||
    receipt.inspectionChecksum !== inspection.inspectionChecksum ||
    receipt.completion.municipalityId !== bundle.municipalityId ||
    receipt.completion.bundleChecksum !== request.bundleChecksum ||
    receipt.completion.admissionChecksum !==
      inspection.admission.admissionChecksum
  ) {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_RECEIPT_CONFLICT',
      'Municipality operator completion receipt targets another operation',
    )
  }
  return receipt.completion as MunicipalityFreshTargetCompletion
}

const assertImportRoleSealReceiptBindings = (input: {
  readonly receipt: MunicipalityCandidateImportRoleSealReceipt
  readonly bundle: MunicipalityFreshTargetBundle
  readonly completion: MunicipalityFreshTargetCompletion
}): void => {
  if (
    input.receipt.bundleChecksum !== input.completion.bundleChecksum ||
    input.receipt.databaseName !== input.bundle.candidateRoute.databaseName ||
    input.receipt.databaseOwner !== input.bundle.candidateRoute.databaseOwner ||
    input.receipt.importRole !== input.bundle.candidateImportRole ||
    input.receipt.importResultSetChecksum !==
      checksum(input.completion.featureResults) ||
    input.receipt.sealChecksum !== input.bundle.candidateImportRoleSealChecksum
  ) {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_RECEIPT_CONFLICT',
      'Municipality import-role seal receipt targets another completion',
    )
  }
}

/**
 * Imports and activates one municipality while one PostgreSQL session owns the
 * municipality-wide attempt lease. It never opens target writes; smoke and
 * write-open remain a separately approved point-of-no-return operation.
 */
export const applyMunicipalityFreshTargetOperation = async (options: {
  readonly bundle: unknown
  readonly request: unknown
  readonly confirmation: string
  readonly receiptStore: MunicipalityFreshTargetOperatorReceiptStore
  readonly loadPrerequisiteEvidence: MunicipalityFreshTargetOperatorPrerequisiteLoader
  readonly inspectCandidate: MunicipalityFreshTargetOperatorCandidateInspector
  readonly attemptLease: MunicipalityFreshTargetAttemptLease
  readonly createImporter: (input: {
    readonly attemptSignal: AbortSignal | undefined
  }) => MunicipalityFeatureImporter
  readonly evidence: MunicipalityFeatureCutoverEvidence &
    MunicipalityFeatureTrafficEvidence
  readonly reconciler: MunicipalityCandidateReconciler
  readonly importRoleSealer: MunicipalityCandidateImportRoleSealer
  readonly previewProbe: MunicipalityPreviewCandidateProbe
  readonly liveIdentity: MunicipalityLiveIdentityReconciler
  readonly createRouteSwitch: MunicipalityFreshTargetOperatorRouteSwitchFactory
  readonly now?: () => Date
}): Promise<MunicipalityFreshTargetOperatorActivationReceipt> => {
  const bundle = parseMunicipalityFreshTargetBundle(options.bundle)
  const request = parseMunicipalityFreshTargetOperatorRequest(options.request)
  assertRequestBundle(request, bundle)
  const rawInspection = await options.receiptStore.read('inspection')
  if (rawInspection === null) {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_CONFIRMATION_REQUIRED',
      'Run the read-only municipality operator inspection before apply',
    )
  }
  const inspection =
    parseMunicipalityFreshTargetOperatorInspection(rawInspection)
  if (
    inspection.requestChecksum !== request.requestChecksum ||
    inspection.bundleChecksum !== request.bundleChecksum ||
    options.confirmation !== inspection.confirmation
  ) {
    throw new MunicipalityFreshTargetOperatorError(
      'OPERATOR_CONFIRMATION_REQUIRED',
      'Municipality operator apply lacks the exact inspected confirmation',
    )
  }
  const leaseInput = {
    municipalityId: bundle.municipalityId,
    bundleChecksum: request.bundleChecksum,
    candidateDatabaseName: bundle.candidateRoute.databaseName,
  }
  return options.attemptLease.withImportAttempt(
    leaseInput,
    async (platformLeaseClient, attemptSignal) => {
      const rawLeaseAdmission = await options.receiptStore.read('admission')
      if (rawLeaseAdmission === null) {
        const revalidated = await inspect({
          bundle,
          request,
          loadPrerequisiteEvidence: options.loadPrerequisiteEvidence,
          inspectCandidate: options.inspectCandidate,
        })
        if (!equal(inspection, revalidated)) {
          throw new MunicipalityFreshTargetOperatorError(
            'OPERATOR_REVALIDATION_FAILED',
            'Municipality candidate changed after the reviewed inspection',
          )
        }
        await exactReceipt({
          stage: 'admission',
          expected: admissionReceipt({ request, inspection }),
          parse: parseAdmissionReceipt,
          store: options.receiptStore,
        })
      } else {
        const persistedAdmission = parseAdmissionReceipt(rawLeaseAdmission)
        assertAdmissionReceiptBindings({
          receipt: persistedAdmission,
          request,
          inspection,
        })
        let prerequisites: MunicipalityPrerequisiteEvidenceVerification
        try {
          prerequisites = parseMunicipalityPrerequisiteEvidenceVerification(
            await options.loadPrerequisiteEvidence(bundle),
          )
        } catch {
          throw new MunicipalityFreshTargetOperatorError(
            'OPERATOR_EXTERNAL_BOUNDARY_REFUSED',
            'Municipality operator prerequisite replay verification refused',
          )
        }
        if (
          prerequisites.verificationChecksum !==
          persistedAdmission.prerequisiteVerificationChecksum
        ) {
          throw new MunicipalityFreshTargetOperatorError(
            'OPERATOR_REVALIDATION_FAILED',
            'Municipality prerequisite evidence changed after lease admission',
          )
        }
      }

      const rawCompletion = await options.receiptStore.read('completion')
      let completion: MunicipalityFreshTargetCompletion
      let persistedCompletion: MunicipalityFreshTargetOperatorCompletionReceipt
      if (rawCompletion === null) {
        completion = await runMunicipalityFreshTargetImports({
          bundle,
          admission: inspection.admission,
          importer: options.createImporter({ attemptSignal }),
          evidence: options.evidence,
          reconciler: options.reconciler,
          ...(options.now ? { now: options.now } : {}),
        })
        persistedCompletion = await exactReceipt({
          stage: 'completion',
          expected: completionReceipt({
            bundle,
            request,
            inspection,
            completion,
          }),
          parse: parseCompletionReceipt,
          store: options.receiptStore,
        })
      } else {
        persistedCompletion = parseCompletionReceipt(rawCompletion)
        completion = assertCompletionReceiptBindings({
          receipt: persistedCompletion,
          bundle,
          request,
          inspection,
        })
      }

      const rawImportSeal = await options.receiptStore.read('import-seal')
      let persistedImportSeal: MunicipalityCandidateImportRoleSealReceipt
      if (rawImportSeal === null) {
        let sealed: MunicipalityCandidateImportRoleSealReceipt
        try {
          sealed = await options.importRoleSealer.seal({
            bundle,
            bundleChecksum: request.bundleChecksum,
            imports: completion.featureResults,
          })
        } catch {
          throw new MunicipalityFreshTargetOperatorError(
            'OPERATOR_EXTERNAL_BOUNDARY_REFUSED',
            'Municipality candidate import role could not be sealed',
          )
        }
        persistedImportSeal = await exactReceipt({
          stage: 'import-seal',
          expected: sealed,
          parse: parseImportRoleSealReceipt,
          store: options.receiptStore,
        })
      } else {
        persistedImportSeal = parseImportRoleSealReceipt(rawImportSeal)
      }
      assertImportRoleSealReceiptBindings({
        receipt: persistedImportSeal,
        bundle,
        completion,
      })

      await options.attemptLease.assertImportAttemptHeld(leaseInput)
      const routeSwitch = options.createRouteSwitch({
        platformLeaseClient,
        activationMutation: {
          ...request.activationMutation,
          occurredAt: new Date(request.activationMutation.occurredAt),
        },
      })
      const activation = await activateMunicipalityFreshTarget({
        bundle,
        admission: inspection.admission,
        completion,
        candidateImportRoleSealReceipt: persistedImportSeal,
        candidateVerifier: options.reconciler,
        previewProbe: options.previewProbe,
        liveIdentity: options.liveIdentity,
        attemptLease: options.attemptLease,
        routeSwitch,
        trafficEvidence: options.evidence,
        ...(attemptSignal ? { attemptSignal } : {}),
        ...(options.now ? { now: options.now } : {}),
      })
      const expectedActivation = activationReceipt({
        bundle,
        request,
        inspection,
        completionReceipt: persistedCompletion,
        activation,
      })
      const persistedActivation = await exactReceipt({
        stage: 'activation',
        expected: expectedActivation,
        parse: parseActivationReceipt,
        store: options.receiptStore,
      })
      return persistedActivation
    },
  )
}
