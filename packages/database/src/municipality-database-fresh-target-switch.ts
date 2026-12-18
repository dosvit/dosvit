import { Buffer } from 'node:buffer'
import { createHash, createPublicKey, randomUUID, verify } from 'node:crypto'
import { municipalityFreshTargetAttemptLeaseKey } from '@dosvit/contracts/municipality-fresh-target'
import { Client, type ClientConfig } from 'pg'
import { z } from 'zod'
import { inspectMunicipalityCandidateImportRoleSealed } from './municipality-candidate-import-role'
import { assertMunicipalityCandidateImportRoleSealed } from './municipality-candidate-import-role-model'
import {
  assertMunicipalityDatabaseRolePrivileges,
  inspectMunicipalityDatabaseRolePrivileges,
} from './municipality-database-role-privileges'
import { checksumMunicipalityFreshTargetPlatformState } from './municipality-fresh-target-platform-state'
import {
  type PlatformAdministrationMutation,
  platformAdministrationMutationSchema,
} from './platform/administration'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const clusterKeySchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/u)
const postgresIdentifierSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z][a-z0-9_]*$/u)
const instantSchema = z.string().datetime({ offset: true })
const featureKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)

const routeSchema = z
  .object({
    clusterKey: clusterKeySchema,
    databaseName: postgresIdentifierSchema,
    databaseOwner: postgresIdentifierSchema,
    databaseRole: postgresIdentifierSchema,
  })
  .strict()

const expectedRouteSchema = routeSchema.extend({ updatedAt: instantSchema })

const writeOpenApprovalKeySchema = z
  .object({
    featureKey: featureKeySchema,
    keyId: checksumSchema,
    publicKeySpkiBase64: z.string().min(1).max(1_024),
  })
  .strict()
  .superRefine((value, context) => {
    try {
      const bytes = Buffer.from(value.publicKeySpkiBase64, 'base64')
      const publicKey = createPublicKey({
        key: bytes,
        format: 'der',
        type: 'spki',
      })
      if (
        bytes.toString('base64') !== value.publicKeySpkiBase64 ||
        publicKey.asymmetricKeyType !== 'ed25519' ||
        createHash('sha256').update(bytes).digest('hex') !== value.keyId
      ) {
        throw new Error('mismatched key')
      }
    } catch {
      context.addIssue({
        code: 'custom',
        message: 'Write-open authority must be canonical Ed25519 evidence',
        path: ['publicKeySpkiBase64'],
      })
    }
  })

export const municipalityWriteOpenApprovalPayloadSchema = z
  .object({
    kind: z.literal('dosvit-municipality-write-open-approval/v1'),
    municipalityId: z.uuid(),
    featureKey: featureKeySchema,
    bundleChecksum: checksumSchema,
    activationEvidenceDigest: checksumSchema,
    candidateRouteUpdatedAt: instantSchema,
    smokeEvidenceHeadChecksum: checksumSchema,
    writeReadinessChecksum: checksumSchema,
    approvedAt: instantSchema,
  })
  .strict()

const writeOpenApprovalSchema = z
  .object({
    payload: municipalityWriteOpenApprovalPayloadSchema,
    keyId: checksumSchema,
    signatureBase64: z.string().min(1).max(256),
  })
  .strict()

const activationBaseSchema = z.object({
  operation: z.literal('activate'),
  municipalityId: z.uuid(),
  expectedSource: expectedRouteSchema,
  destination: routeSchema,
  writableDatabaseRole: postgresIdentifierSchema,
  candidateImportRole: postgresIdentifierSchema,
  evidence: z
    .object({
      bundleChecksum: checksumSchema,
      admissionChecksum: checksumSchema,
      completionChecksum: checksumSchema,
      databaseChecksum: checksumSchema,
      objectNamespaceChecksum: checksumSchema,
      publicRoutesChecksum: checksumSchema,
      checkpointSetChecksum: checksumSchema,
      featureEvidenceSetChecksum: checksumSchema,
      rolePrivilegeChecksum: checksumSchema,
      candidateImportRoleSealChecksum: checksumSchema,
      candidateImportRoleSealReceiptChecksum: checksumSchema,
      previewReadinessChecksum: checksumSchema,
      liveIdentityReconciliationChecksum: checksumSchema,
      writeOpenApprovalKeys: z.array(writeOpenApprovalKeySchema).min(1).max(24),
      sourceFrozenAt: instantSchema,
      importStartedAt: instantSchema,
      importCompletedAt: instantSchema,
      candidateVerifiedAt: instantSchema,
      maximumFreezeMinutes: z.number().int().positive().max(1_440),
      targetWritesOpened: z.literal(false),
    })
    .strict(),
})

const activationInputSchema = activationBaseSchema
  .strict()
  .superRefine((input, context) => {
    if (input.expectedSource.databaseName === input.destination.databaseName) {
      context.addIssue({
        code: 'custom',
        message: 'Fresh-target activation must change the database name',
        path: ['destination', 'databaseName'],
      })
    }
    if (input.destination.databaseRole === input.writableDatabaseRole) {
      context.addIssue({
        code: 'custom',
        message: 'Preview and writable candidate roles must be distinct',
        path: ['writableDatabaseRole'],
      })
    }
    if (
      new Set([
        input.destination.databaseOwner,
        input.destination.databaseRole,
        input.writableDatabaseRole,
        input.candidateImportRole,
      ]).size !== 4
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Candidate owner and all candidate roles must be distinct',
        path: ['candidateImportRole'],
      })
    }
    const authorityFeatures = input.evidence.writeOpenApprovalKeys.map(
      ({ featureKey }) => featureKey,
    )
    if (new Set(authorityFeatures).size !== authorityFeatures.length) {
      context.addIssue({
        code: 'custom',
        message: 'Write-open authorities must have unique feature keys',
        path: ['evidence', 'writeOpenApprovalKeys'],
      })
    }
    const frozenAt = Date.parse(input.evidence.sourceFrozenAt)
    const startedAt = Date.parse(input.evidence.importStartedAt)
    const completedAt = Date.parse(input.evidence.importCompletedAt)
    const verifiedAt = Date.parse(input.evidence.candidateVerifiedAt)
    if (
      frozenAt > startedAt ||
      startedAt > completedAt ||
      completedAt > verifiedAt
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Activation evidence timeline is out of order',
        path: ['evidence'],
      })
    }
    if (verifiedAt - frozenAt > input.evidence.maximumFreezeMinutes * 60_000) {
      context.addIssue({
        code: 'custom',
        message: 'Verified candidate exceeded the reviewed freeze window',
        path: ['evidence', 'candidateVerifiedAt'],
      })
    }
  })

const activationInspectionInputSchema = activationBaseSchema
  .extend({
    evidence: activationBaseSchema.shape.evidence.omit({
      candidateVerifiedAt: true,
      previewReadinessChecksum: true,
      liveIdentityReconciliationChecksum: true,
    }),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.expectedSource.databaseName === input.destination.databaseName) {
      context.addIssue({
        code: 'custom',
        message: 'Fresh-target activation must change the database name',
        path: ['destination', 'databaseName'],
      })
    }
    if (input.destination.databaseRole === input.writableDatabaseRole) {
      context.addIssue({
        code: 'custom',
        message: 'Preview and writable candidate roles must be distinct',
        path: ['writableDatabaseRole'],
      })
    }
    if (
      new Set([
        input.destination.databaseOwner,
        input.destination.databaseRole,
        input.writableDatabaseRole,
        input.candidateImportRole,
      ]).size !== 4
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Candidate owner and all candidate roles must be distinct',
        path: ['candidateImportRole'],
      })
    }
    const authorityFeatures = input.evidence.writeOpenApprovalKeys.map(
      ({ featureKey }) => featureKey,
    )
    if (new Set(authorityFeatures).size !== authorityFeatures.length) {
      context.addIssue({
        code: 'custom',
        message: 'Write-open authorities must have unique feature keys',
        path: ['evidence', 'writeOpenApprovalKeys'],
      })
    }
    const frozenAt = Date.parse(input.evidence.sourceFrozenAt)
    const startedAt = Date.parse(input.evidence.importStartedAt)
    const completedAt = Date.parse(input.evidence.importCompletedAt)
    if (frozenAt > startedAt || startedAt > completedAt) {
      context.addIssue({
        code: 'custom',
        message: 'Activation evidence timeline is out of order',
        path: ['evidence'],
      })
    }
  })

const openWritesInputSchema = z
  .object({
    operation: z.literal('open-writes'),
    municipalityId: z.uuid(),
    activationEvidenceDigest: checksumSchema,
    expectedSource: expectedRouteSchema,
    approvals: z.array(writeOpenApprovalSchema).min(1).max(24),
    evidence: z
      .object({
        bundleChecksum: checksumSchema,
        featureEvidenceSetChecksum: checksumSchema,
        smokeEvidenceSetChecksum: checksumSchema,
        writeReadinessChecksum: checksumSchema,
        writesOpenApproved: z.literal(true),
      })
      .strict(),
  })
  .strict()

const openWritesInspectionInputSchema = z
  .object({
    municipalityId: z.uuid(),
    activationEvidenceDigest: checksumSchema,
    expectedSource: expectedRouteSchema,
    evidence: z
      .object({
        bundleChecksum: checksumSchema,
        featureEvidenceSetChecksum: checksumSchema,
      })
      .strict(),
  })
  .strict()

const rollbackInputSchema = z
  .object({
    operation: z.literal('rollback-before-writes'),
    municipalityId: z.uuid(),
    activationEvidenceDigest: checksumSchema,
    expectedSource: expectedRouteSchema,
    destination: routeSchema,
    evidence: z
      .object({
        bundleChecksum: checksumSchema,
        featureEvidenceSetChecksum: checksumSchema,
        rollbackApprovedAt: instantSchema,
        targetWritesOpened: z.literal(false),
      })
      .strict(),
  })
  .strict()

export const municipalityDatabaseFreshTargetSwitchInputSchema =
  z.discriminatedUnion('operation', [
    activationInputSchema,
    openWritesInputSchema,
    rollbackInputSchema,
  ])

export type MunicipalityDatabaseFreshTargetSwitchInput = z.input<
  typeof municipalityDatabaseFreshTargetSwitchInputSchema
>

type MunicipalityDatabaseFreshTargetActivationInput = z.input<
  typeof activationInputSchema
>
export type MunicipalityDatabaseFreshTargetActivationInspectionInput = z.input<
  typeof activationInspectionInputSchema
>
export type MunicipalityDatabaseFreshTargetWriteOpenInspectionInput = z.input<
  typeof openWritesInspectionInputSchema
>
type MunicipalityDatabaseFreshTargetPostActivationInput =
  | z.input<typeof openWritesInputSchema>
  | z.input<typeof rollbackInputSchema>

export type MunicipalityDatabaseFreshTargetSwitchResult =
  | {
      readonly kind: 'activated' | 'writes-opened' | 'rolled-back' | 'unchanged'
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
  | { readonly kind: 'not-found' | 'conflict' }

type LockedRouteRow = {
  readonly clusterKey: string
  readonly databaseName: string
  readonly databaseOwner: string
  readonly databaseRole: string
  readonly status: string
  readonly updatedAt: Date
}

type LockedMunicipalityRow = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly logtoOrganizationId: string | null
}

type LockedFeatureAssignmentRow = {
  readonly featureKey: string
  readonly enabled: boolean
  readonly revision: number
}

type LockedLegacyRedirectRow = {
  readonly id: string
  readonly featureKey: string
  readonly fromPath: string
  readonly toPath: string
  readonly createdAt: string
  readonly updatedAt: string
}

type LockedCoreCheckpointRow = {
  readonly scopeId: string
  readonly manifestChecksum: string
  readonly revision: number
  readonly status: string
  readonly cursor: string | null
  readonly extractedRecordCount: number
  readonly loadedRecordCount: number
  readonly sourceChecksum: string
  readonly targetChecksum: string
  readonly createdAt: string
  readonly updatedAt: string
}

type PriorAuditRow = { readonly details: unknown }
type AttemptLeaseRow = { readonly locked: boolean }

type ActivationAudit = {
  readonly evidenceDigest: string
  readonly bundleChecksum: string
  readonly featureEvidenceSetChecksum: string
  readonly previousRoute: z.infer<typeof routeSchema>
  readonly destinationRoute: z.infer<typeof routeSchema>
  readonly writableDatabaseRole: string
  readonly candidateImportRole: string
  readonly rolePrivilegeChecksum: string
  readonly candidateImportRoleSealChecksum: string
  readonly candidateImportRoleSealReceiptChecksum: string
  readonly sourceRouteUpdatedAt: string
  readonly publicRoutesChecksum: string
  readonly previewReadinessChecksum: string
  readonly liveIdentityReconciliationChecksum: string
  readonly sourceFrozenAt: string
  readonly maximumFreezeMinutes: number
  readonly writeOpenApprovalKeys: readonly z.infer<
    typeof writeOpenApprovalKeySchema
  >[]
}

const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === '23505'

const routeMatches = (
  route: Pick<
    LockedRouteRow,
    'clusterKey' | 'databaseName' | 'databaseOwner' | 'databaseRole'
  >,
  expected: z.infer<typeof routeSchema>,
): boolean =>
  route.clusterKey === expected.clusterKey &&
  route.databaseName === expected.databaseName &&
  route.databaseOwner === expected.databaseOwner &&
  route.databaseRole === expected.databaseRole

const assertCandidateImportRoleSeal = async (input: {
  readonly candidateAdmin: ClientConfig
  readonly databaseName: string
  readonly databaseOwner: string
  readonly importRole: string
  readonly sealChecksum: string
}): Promise<void> => {
  const evidence = await inspectMunicipalityCandidateImportRoleSealed({
    candidateAdmin: input.candidateAdmin,
    expectedDatabaseName: input.databaseName,
    expectedDatabaseOwner: input.databaseOwner,
    importRole: input.importRole,
  })
  assertMunicipalityCandidateImportRoleSealed(evidence, input.sealChecksum)
}

const readPlatformProjection = async (input: {
  readonly platform: Client
  readonly municipality: LockedMunicipalityRow
  readonly normalizedSourceRoute: z.infer<typeof expectedRouteSchema>
  readonly lockRows: boolean
}): Promise<{
  readonly current: LockedRouteRow
  readonly checksum: string
} | null> => {
  const { platform, municipality } = input
  const rowLock = input.lockRows ? ' for update' : ''
  const routeResult = await platform.query<LockedRouteRow>({
    text: `
      select cluster_key as "clusterKey", database_name as "databaseName",
        database_owner as "databaseOwner", database_role as "databaseRole",
        status, updated_at as "updatedAt"
      from tenant_databases where municipality_id = $1${rowLock}
    `,
    values: [municipality.municipalityId],
  })
  const current = routeResult.rows[0]
  if (
    !current ||
    routeResult.rows.length !== 1 ||
    !municipality.logtoOrganizationId
  ) {
    return null
  }
  const assignments = await platform.query<LockedFeatureAssignmentRow>({
    text: `
      select feature_key as "featureKey", enabled, revision
      from municipality_features where municipality_id = $1
      order by feature_key${rowLock}
    `,
    values: [municipality.municipalityId],
  })
  const redirects = await platform.query<LockedLegacyRedirectRow>({
    text: `
      select id::text, feature_key as "featureKey", from_path as "fromPath",
        to_path as "toPath", created_at::text as "createdAt",
        updated_at::text as "updatedAt"
      from municipality_legacy_routes where municipality_id = $1
      order by id${rowLock}
    `,
    values: [municipality.municipalityId],
  })
  const core = await platform.query<LockedCoreCheckpointRow>({
    text: `
      select scope_id as "scopeId", manifest_checksum as "manifestChecksum",
        revision, status, cursor,
        extracted_record_count as "extractedRecordCount",
        loaded_record_count as "loadedRecordCount",
        source_checksum as "sourceChecksum", target_checksum as "targetChecksum",
        created_at::text as "createdAt", updated_at::text as "updatedAt"
      from legacy_migration_checkpoints where scope_id = $1${rowLock}
    `,
    values: [`${municipality.municipalityId}/core-shell`],
  })
  const coreCheckpoint = core.rows[0]
  if (!coreCheckpoint || core.rows.length !== 1) return null
  try {
    return {
      current,
      checksum: checksumMunicipalityFreshTargetPlatformState({
        state: {
          municipalityId: municipality.municipalityId,
          municipalityKey: municipality.municipalityKey,
          logtoOrganizationId: municipality.logtoOrganizationId,
          route: input.normalizedSourceRoute,
          featureAssignments: assignments.rows,
          redirects: redirects.rows,
        },
        coreCheckpoint,
      }),
    }
  } catch (error) {
    if (error instanceof z.ZodError) return null
    throw error
  }
}

const readEvidenceDigest = (details: unknown): string | null => {
  if (
    typeof details !== 'object' ||
    details === null ||
    !('evidenceDigest' in details) ||
    typeof details.evidenceDigest !== 'string'
  ) {
    return null
  }
  return details.evidenceDigest
}

const activationAuditSchema = z
  .object({
    evidenceDigest: checksumSchema,
    bundleChecksum: checksumSchema,
    featureEvidenceSetChecksum: checksumSchema,
    previousRoute: routeSchema,
    destinationRoute: routeSchema,
    writableDatabaseRole: postgresIdentifierSchema,
    candidateImportRole: postgresIdentifierSchema,
    rolePrivilegeChecksum: checksumSchema,
    candidateImportRoleSealChecksum: checksumSchema,
    candidateImportRoleSealReceiptChecksum: checksumSchema,
    sourceRouteUpdatedAt: instantSchema,
    evidence: z
      .object({
        publicRoutesChecksum: checksumSchema,
        previewReadinessChecksum: checksumSchema,
        liveIdentityReconciliationChecksum: checksumSchema,
        candidateImportRoleSealChecksum: checksumSchema,
        candidateImportRoleSealReceiptChecksum: checksumSchema,
      })
      .passthrough(),
    sourceFrozenAt: instantSchema,
    maximumFreezeMinutes: z.number().int().positive().max(1_440),
    writeOpenApprovalKeys: z.array(writeOpenApprovalKeySchema).min(1).max(24),
  })
  .passthrough()

const activationReplayAuditSchema = z
  .object({
    operation: z.literal('activate'),
    bundleChecksum: checksumSchema,
    previousRoute: routeSchema,
    destinationRoute: routeSchema,
    sourceRouteUpdatedAt: instantSchema,
    destinationRouteUpdatedAt: instantSchema,
    evidence: activationInputSchema.shape.evidence,
    evidenceDigest: checksumSchema,
    writableDatabaseRole: postgresIdentifierSchema,
    candidateImportRole: postgresIdentifierSchema,
    rolePrivilegeChecksum: checksumSchema,
    candidateImportRoleSealChecksum: checksumSchema,
    candidateImportRoleSealReceiptChecksum: checksumSchema,
    writeOpenApprovalKeys: z.array(writeOpenApprovalKeySchema).min(1).max(24),
  })
  .passthrough()

const writeOpenReplayAuditSchema = z
  .object({
    operation: z.literal('open-writes'),
    bundleChecksum: checksumSchema,
    previousRoute: routeSchema,
    destinationRoute: routeSchema,
    sourceRouteUpdatedAt: instantSchema,
    destinationRouteUpdatedAt: instantSchema,
    evidence: openWritesInputSchema.shape.evidence,
    evidenceDigest: checksumSchema,
    activationEvidenceDigest: checksumSchema,
    writeOpenApprovals: z.array(writeOpenApprovalSchema).min(1).max(24),
  })
  .passthrough()

const readActivationAudit = (details: unknown): ActivationAudit | null => {
  const parsed = activationAuditSchema.safeParse(details)
  if (
    !parsed.success ||
    parsed.data.candidateImportRoleSealChecksum !==
      parsed.data.evidence.candidateImportRoleSealChecksum ||
    parsed.data.candidateImportRoleSealReceiptChecksum !==
      parsed.data.evidence.candidateImportRoleSealReceiptChecksum
  ) {
    return null
  }
  return {
    ...parsed.data,
    publicRoutesChecksum: parsed.data.evidence.publicRoutesChecksum,
    previewReadinessChecksum: parsed.data.evidence.previewReadinessChecksum,
    liveIdentityReconciliationChecksum:
      parsed.data.evidence.liveIdentityReconciliationChecksum,
  }
}

export const digestMunicipalityDatabaseFreshTargetSwitchEvidence = (
  rawInput: MunicipalityDatabaseFreshTargetSwitchInput,
): string => {
  const input = municipalityDatabaseFreshTargetSwitchInputSchema.parse(rawInput)
  return createHash('sha256').update(JSON.stringify(input)).digest('hex')
}

export const digestMunicipalityWriteOpenApprovalPayload = (
  rawPayload: z.input<typeof municipalityWriteOpenApprovalPayloadSchema>,
): string => {
  const payload = municipalityWriteOpenApprovalPayloadSchema.parse(rawPayload)
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex')
}

const auditActionFor = (
  operation: MunicipalityDatabaseFreshTargetSwitchInput['operation'],
): string =>
  operation === 'activate'
    ? 'platform.municipality.database.fresh-target-activated'
    : operation === 'open-writes'
      ? 'platform.municipality.database.fresh-target-writes-opened'
      : 'platform.municipality.database.fresh-target-rolled-back'

const verificationTime = (
  input: z.infer<typeof municipalityDatabaseFreshTargetSwitchInputSchema>,
): number =>
  Date.parse(
    input.operation === 'activate'
      ? input.evidence.candidateVerifiedAt
      : input.operation === 'rollback-before-writes'
        ? input.evidence.rollbackApprovedAt
        : input.approvals.reduce(
            (latest, { payload }) =>
              Date.parse(payload.approvedAt) > Date.parse(latest)
                ? payload.approvedAt
                : latest,
            input.approvals[0]?.payload.approvedAt ?? '',
          ),
  )

const writableRoute = (
  activation: ActivationAudit,
): z.infer<typeof routeSchema> => ({
  ...activation.destinationRoute,
  databaseRole: activation.writableDatabaseRole,
})

const readLinkedActivation = async (
  platform: Client,
  municipalityId: string,
  activationEvidenceDigest: string,
): Promise<ActivationAudit | null> => {
  const activation = await platform.query<PriorAuditRow>({
    text: `
      select details from platform_audit_events
      where municipality_id = $1
        and action = 'platform.municipality.database.fresh-target-activated'
        and details->>'evidenceDigest' = $2
      order by occurred_at desc limit 1
    `,
    values: [municipalityId, activationEvidenceDigest],
  })
  return readActivationAudit(activation.rows[0]?.details)
}

const writeOpenSmokeSetChecksum = (
  approvals: z.infer<typeof writeOpenApprovalSchema>[],
): string =>
  createHash('sha256')
    .update(
      JSON.stringify(
        approvals.map(({ payload }) => ({
          featureKey: payload.featureKey,
          smokeEvidenceHeadChecksum: payload.smokeEvidenceHeadChecksum,
        })),
      ),
    )
    .digest('hex')

const validWriteOpenApprovals = (input: {
  readonly municipalityId: string
  readonly expectedRouteUpdatedAt: string
  readonly activation: ActivationAudit
  readonly activationEvidenceDigest: string
  readonly approvals: z.infer<typeof writeOpenApprovalSchema>[]
  readonly bundleChecksum: string
  readonly smokeEvidenceSetChecksum: string
  readonly writeReadinessChecksum: string
}): boolean => {
  if (
    input.approvals.length !== input.activation.writeOpenApprovalKeys.length ||
    writeOpenSmokeSetChecksum(input.approvals) !==
      input.smokeEvidenceSetChecksum
  ) {
    return false
  }
  return input.approvals.every((approval, index) => {
    const expectedKey = input.activation.writeOpenApprovalKeys[index]
    const payload = approval.payload
    if (
      !expectedKey ||
      approval.keyId !== expectedKey.keyId ||
      payload.featureKey !== expectedKey.featureKey ||
      payload.municipalityId !== input.municipalityId ||
      payload.bundleChecksum !== input.bundleChecksum ||
      payload.activationEvidenceDigest !== input.activationEvidenceDigest ||
      payload.candidateRouteUpdatedAt !== input.expectedRouteUpdatedAt ||
      payload.writeReadinessChecksum !== input.writeReadinessChecksum ||
      Date.parse(payload.approvedAt) < Date.parse(input.expectedRouteUpdatedAt)
    ) {
      return false
    }
    try {
      const signature = Buffer.from(approval.signatureBase64, 'base64')
      return (
        signature.toString('base64') === approval.signatureBase64 &&
        verify(
          null,
          Buffer.from(
            digestMunicipalityWriteOpenApprovalPayload(payload),
            'ascii',
          ),
          createPublicKey({
            key: Buffer.from(expectedKey.publicKeySpkiBase64, 'base64'),
            format: 'der',
            type: 'spki',
          }),
          signature,
        )
      )
    } catch {
      return false
    }
  })
}

export type MunicipalityDatabaseFreshTargetActivationInspectionResult =
  | {
      readonly kind: 'unchanged'
      readonly evidenceDigest: string
      readonly routeUpdatedAt: string
      readonly previewReadinessChecksum: string
      readonly liveIdentityReconciliationChecksum: string
      readonly candidateImportRoleSealChecksum: string
      readonly candidateImportRoleSealReceiptChecksum: string
      readonly rollbackRoute: z.infer<typeof routeSchema>
    }
  | { readonly kind: 'not-activated' | 'not-found' | 'conflict' }

/**
 * Reads, but never creates, a committed preview activation. This is the
 * recovery boundary for a process that committed the platform route and then
 * failed while appending per-feature traffic journals.
 */
export const inspectMunicipalityDatabaseFreshTargetActivation =
  async (options: {
    readonly platform: ClientConfig
    readonly candidateAdmin: ClientConfig
    readonly input: MunicipalityDatabaseFreshTargetActivationInspectionInput
  }): Promise<MunicipalityDatabaseFreshTargetActivationInspectionResult> => {
    const input = activationInspectionInputSchema.parse(options.input)
    const platform = new Client({
      ...options.platform,
      application_name:
        'dosvit-municipality-database-fresh-target-activation-inspection',
      connectionTimeoutMillis:
        options.platform.connectionTimeoutMillis ?? 5_000,
    })
    await platform.connect()
    await platform.query('begin isolation level repeatable read read only')
    try {
      const municipalityResult = await platform.query<LockedMunicipalityRow>({
        text: `
        select id::text as "municipalityId", key as "municipalityKey",
          logto_organization_id as "logtoOrganizationId"
        from municipalities where id = $1
      `,
        values: [input.municipalityId],
      })
      const municipality = municipalityResult.rows[0]
      if (!municipality || municipalityResult.rows.length !== 1) {
        await platform.query('commit')
        return { kind: 'not-found' }
      }
      const projection = await readPlatformProjection({
        platform,
        municipality,
        normalizedSourceRoute: input.expectedSource,
        lockRows: false,
      })
      if (
        !projection ||
        projection.checksum !== input.evidence.publicRoutesChecksum
      ) {
        await platform.query('commit')
        return { kind: 'conflict' }
      }
      const current = projection.current
      const auditRows = await platform.query<PriorAuditRow>({
        text: `
        select details from platform_audit_events
        where municipality_id = $1
          and action = 'platform.municipality.database.fresh-target-activated'
          and details->>'bundleChecksum' = $2
          and details->'destinationRoute'->>'databaseName' = $3
        order by occurred_at, id
      `,
        values: [
          input.municipalityId,
          input.evidence.bundleChecksum,
          input.destination.databaseName,
        ],
      })
      if (auditRows.rows.length === 0) {
        const stillUnactivated =
          current.status === 'ready' &&
          routeMatches(current, input.expectedSource) &&
          current.updatedAt.toISOString() === input.expectedSource.updatedAt
        await platform.query('commit')
        return stillUnactivated
          ? { kind: 'not-activated' }
          : { kind: 'conflict' }
      }
      if (auditRows.rows.length !== 1) {
        await platform.query('commit')
        return { kind: 'conflict' }
      }
      const audit = activationReplayAuditSchema.safeParse(
        auditRows.rows[0]?.details,
      )
      if (!audit.success) {
        await platform.query('commit')
        return { kind: 'conflict' }
      }
      const {
        candidateVerifiedAt: _verifiedAt,
        previewReadinessChecksum: _previewReadinessChecksum,
        liveIdentityReconciliationChecksum: _liveIdentityReconciliationChecksum,
        ...stableEvidence
      } = audit.data.evidence
      const reconstructedInput = {
        operation: 'activate' as const,
        municipalityId: input.municipalityId,
        expectedSource: input.expectedSource,
        destination: input.destination,
        writableDatabaseRole: input.writableDatabaseRole,
        candidateImportRole: input.candidateImportRole,
        evidence: audit.data.evidence,
      }
      const exact =
        JSON.stringify(stableEvidence) === JSON.stringify(input.evidence) &&
        audit.data.bundleChecksum === input.evidence.bundleChecksum &&
        audit.data.writableDatabaseRole === input.writableDatabaseRole &&
        audit.data.candidateImportRole === input.candidateImportRole &&
        audit.data.candidateImportRoleSealChecksum ===
          input.evidence.candidateImportRoleSealChecksum &&
        audit.data.candidateImportRoleSealReceiptChecksum ===
          input.evidence.candidateImportRoleSealReceiptChecksum &&
        audit.data.rolePrivilegeChecksum ===
          input.evidence.rolePrivilegeChecksum &&
        JSON.stringify(audit.data.writeOpenApprovalKeys) ===
          JSON.stringify(input.evidence.writeOpenApprovalKeys) &&
        routeMatches(audit.data.previousRoute, input.expectedSource) &&
        routeMatches(audit.data.destinationRoute, input.destination) &&
        audit.data.sourceRouteUpdatedAt === input.expectedSource.updatedAt &&
        audit.data.evidenceDigest ===
          digestMunicipalityDatabaseFreshTargetSwitchEvidence(
            reconstructedInput,
          ) &&
        current.status === 'ready' &&
        routeMatches(current, input.destination) &&
        current.updatedAt.toISOString() === audit.data.destinationRouteUpdatedAt
      if (!exact) {
        await platform.query('commit')
        return { kind: 'conflict' }
      }
      assertMunicipalityDatabaseRolePrivileges(
        await inspectMunicipalityDatabaseRolePrivileges({
          candidateAdmin: options.candidateAdmin,
          expectedDatabaseName: input.destination.databaseName,
          previewRole: input.destination.databaseRole,
          writableRole: input.writableDatabaseRole,
        }),
        input.evidence.rolePrivilegeChecksum,
      )
      await assertCandidateImportRoleSeal({
        candidateAdmin: options.candidateAdmin,
        databaseName: input.destination.databaseName,
        databaseOwner: input.destination.databaseOwner,
        importRole: input.candidateImportRole,
        sealChecksum: input.evidence.candidateImportRoleSealChecksum,
      })
      await platform.query('commit')
      return {
        kind: 'unchanged',
        evidenceDigest: audit.data.evidenceDigest,
        routeUpdatedAt: audit.data.destinationRouteUpdatedAt,
        previewReadinessChecksum: audit.data.evidence.previewReadinessChecksum,
        liveIdentityReconciliationChecksum:
          audit.data.evidence.liveIdentityReconciliationChecksum,
        candidateImportRoleSealChecksum:
          audit.data.evidence.candidateImportRoleSealChecksum,
        candidateImportRoleSealReceiptChecksum:
          audit.data.evidence.candidateImportRoleSealReceiptChecksum,
        rollbackRoute: audit.data.previousRoute,
      }
    } catch (error) {
      await platform.query('rollback').catch(() => undefined)
      throw error
    } finally {
      await platform.end()
    }
  }

export type MunicipalityDatabaseFreshTargetWriteOpenInspectionResult =
  | {
      readonly kind: 'unchanged'
      readonly evidenceDigest: string
      readonly routeUpdatedAt: string
      readonly rollbackRoute: z.infer<typeof routeSchema>
      readonly approvals: readonly z.infer<typeof writeOpenApprovalSchema>[]
      readonly writeReadinessChecksum: string
    }
  | { readonly kind: 'not-opened' | 'not-found' | 'conflict' }

/** Recovers the exact committed write-open audit without rematerializing an
 * expired fleet attestation or changing the already-writable route. */
export const inspectMunicipalityDatabaseFreshTargetWriteOpen = async (options: {
  readonly platform: ClientConfig
  readonly candidateAdmin: ClientConfig
  readonly input: MunicipalityDatabaseFreshTargetWriteOpenInspectionInput
}): Promise<MunicipalityDatabaseFreshTargetWriteOpenInspectionResult> => {
  const input = openWritesInspectionInputSchema.parse(options.input)
  const platform = new Client({
    ...options.platform,
    application_name:
      'dosvit-municipality-database-fresh-target-write-open-inspection',
    connectionTimeoutMillis: options.platform.connectionTimeoutMillis ?? 5_000,
  })
  await platform.connect()
  await platform.query('begin isolation level repeatable read read only')
  try {
    const municipalityResult = await platform.query<LockedMunicipalityRow>({
      text: `
        select id::text as "municipalityId", key as "municipalityKey",
          logto_organization_id as "logtoOrganizationId"
        from municipalities where id = $1
      `,
      values: [input.municipalityId],
    })
    const municipality = municipalityResult.rows[0]
    if (!municipality || municipalityResult.rows.length !== 1) {
      await platform.query('commit')
      return { kind: 'not-found' }
    }
    const activation = await readLinkedActivation(
      platform,
      input.municipalityId,
      input.activationEvidenceDigest,
    )
    if (!activation) {
      await platform.query('commit')
      return { kind: 'conflict' }
    }
    const projection = await readPlatformProjection({
      platform,
      municipality,
      normalizedSourceRoute: {
        ...activation.previousRoute,
        updatedAt: activation.sourceRouteUpdatedAt,
      },
      lockRows: false,
    })
    if (
      !projection ||
      projection.checksum !== activation.publicRoutesChecksum
    ) {
      await platform.query('commit')
      return { kind: 'conflict' }
    }
    const current = projection.current
    const audits = await platform.query<PriorAuditRow>({
      text: `
        select details from platform_audit_events
        where municipality_id = $1
          and action = 'platform.municipality.database.fresh-target-writes-opened'
          and details->>'activationEvidenceDigest' = $2
        order by occurred_at, id
      `,
      values: [input.municipalityId, input.activationEvidenceDigest],
    })
    if (audits.rows.length === 0) {
      const stillClosed =
        current.status === 'ready' &&
        routeMatches(current, input.expectedSource) &&
        current.updatedAt.toISOString() === input.expectedSource.updatedAt
      await platform.query('commit')
      return stillClosed ? { kind: 'not-opened' } : { kind: 'conflict' }
    }
    if (audits.rows.length !== 1) {
      await platform.query('commit')
      return { kind: 'conflict' }
    }
    const audit = writeOpenReplayAuditSchema.safeParse(audits.rows[0]?.details)
    if (!audit.success) {
      await platform.query('commit')
      return { kind: 'conflict' }
    }
    const reconstructedInput = {
      operation: 'open-writes' as const,
      municipalityId: input.municipalityId,
      activationEvidenceDigest: input.activationEvidenceDigest,
      expectedSource: input.expectedSource,
      approvals: audit.data.writeOpenApprovals,
      evidence: audit.data.evidence,
    }
    const destination = writableRoute(activation)
    const exact =
      audit.data.bundleChecksum === input.evidence.bundleChecksum &&
      audit.data.activationEvidenceDigest === input.activationEvidenceDigest &&
      audit.data.evidence.bundleChecksum === input.evidence.bundleChecksum &&
      audit.data.evidence.featureEvidenceSetChecksum ===
        input.evidence.featureEvidenceSetChecksum &&
      routeMatches(activation.destinationRoute, input.expectedSource) &&
      routeMatches(audit.data.previousRoute, input.expectedSource) &&
      routeMatches(audit.data.destinationRoute, destination) &&
      audit.data.sourceRouteUpdatedAt === input.expectedSource.updatedAt &&
      audit.data.evidenceDigest ===
        digestMunicipalityDatabaseFreshTargetSwitchEvidence(
          reconstructedInput,
        ) &&
      validWriteOpenApprovals({
        municipalityId: input.municipalityId,
        expectedRouteUpdatedAt: input.expectedSource.updatedAt,
        activation,
        activationEvidenceDigest: input.activationEvidenceDigest,
        approvals: audit.data.writeOpenApprovals,
        bundleChecksum: input.evidence.bundleChecksum,
        smokeEvidenceSetChecksum: audit.data.evidence.smokeEvidenceSetChecksum,
        writeReadinessChecksum: audit.data.evidence.writeReadinessChecksum,
      }) &&
      current.status === 'ready' &&
      routeMatches(current, destination) &&
      current.updatedAt.toISOString() === audit.data.destinationRouteUpdatedAt
    if (!exact) {
      await platform.query('commit')
      return { kind: 'conflict' }
    }
    assertMunicipalityDatabaseRolePrivileges(
      await inspectMunicipalityDatabaseRolePrivileges({
        candidateAdmin: options.candidateAdmin,
        expectedDatabaseName: activation.destinationRoute.databaseName,
        previewRole: activation.destinationRoute.databaseRole,
        writableRole: activation.writableDatabaseRole,
      }),
      activation.rolePrivilegeChecksum,
    )
    await assertCandidateImportRoleSeal({
      candidateAdmin: options.candidateAdmin,
      databaseName: activation.destinationRoute.databaseName,
      databaseOwner: activation.destinationRoute.databaseOwner,
      importRole: activation.candidateImportRole,
      sealChecksum: activation.candidateImportRoleSealChecksum,
    })
    await platform.query('commit')
    return {
      kind: 'unchanged',
      evidenceDigest: audit.data.evidenceDigest,
      routeUpdatedAt: audit.data.destinationRouteUpdatedAt,
      rollbackRoute: audit.data.previousRoute,
      approvals: audit.data.writeOpenApprovals,
      writeReadinessChecksum: audit.data.evidence.writeReadinessChecksum,
    }
  } catch (error) {
    await platform.query('rollback').catch(() => undefined)
    throw error
  } finally {
    await platform.end()
  }
}

/**
 * Changes the trusted route to a newly imported database. Unlike physical
 * relocation, this operation expects different contents and therefore binds
 * the switch to municipality-wide import and reconciliation evidence instead
 * of comparing source and destination fingerprints.
 */
export const switchMunicipalityDatabaseFreshTarget = async (
  options: {
    readonly platform: ClientConfig
    readonly candidateAdmin?: ClientConfig
    readonly mutation: PlatformAdministrationMutation
    readonly now?: () => Date
  } & (
    | {
        readonly input: MunicipalityDatabaseFreshTargetActivationInput
        /** Connected session that already owns the full-attempt advisory lock. */
        readonly platformClient: Client
      }
    | {
        readonly input: MunicipalityDatabaseFreshTargetPostActivationInput
        readonly platformClient?: Client
      }
  ),
): Promise<MunicipalityDatabaseFreshTargetSwitchResult> => {
  const input = municipalityDatabaseFreshTargetSwitchInputSchema.parse(
    options.input,
  )
  const mutation = platformAdministrationMutationSchema.parse(options.mutation)
  const trustedNow = (options.now ?? (() => new Date()))()
  const trustedNowMilliseconds = trustedNow.getTime()
  const maximumFutureClockSkewMilliseconds = 30_000
  if (
    !Number.isFinite(trustedNowMilliseconds) ||
    mutation.occurredAt.getTime() >
      trustedNowMilliseconds + maximumFutureClockSkewMilliseconds ||
    verificationTime(input) >
      trustedNowMilliseconds + maximumFutureClockSkewMilliseconds
  ) {
    throw new Error('Fresh-target switch timestamp exceeds the trusted clock')
  }
  const freezeDeadline =
    input.operation === 'activate'
      ? Date.parse(input.evidence.sourceFrozenAt) +
        input.evidence.maximumFreezeMinutes * 60_000
      : null
  if (freezeDeadline !== null && trustedNowMilliseconds > freezeDeadline) {
    throw new Error(
      'Fresh-target activation exceeded the reviewed freeze window',
    )
  }
  const evidenceDigest =
    digestMunicipalityDatabaseFreshTargetSwitchEvidence(input)
  const auditAction = auditActionFor(input.operation)
  const ownsPlatformClient = options.platformClient === undefined
  const platform =
    options.platformClient ??
    new Client({
      ...options.platform,
      application_name: 'dosvit-municipality-database-fresh-target-switch',
      connectionTimeoutMillis:
        options.platform.connectionTimeoutMillis ?? 5_000,
    })
  if (ownsPlatformClient) await platform.connect()
  const attemptLeaseKey = municipalityFreshTargetAttemptLeaseKey({
    municipalityId: input.municipalityId,
    bundleChecksum: input.evidence.bundleChecksum,
    candidateDatabaseName:
      input.operation === 'activate'
        ? input.destination.databaseName
        : input.expectedSource.databaseName,
  })
  if (input.operation === 'activate') {
    const sessionLease = await platform.query<AttemptLeaseRow>({
      text: `
        with advisory_key as (
          select hashtextextended($1, 0) as value
        )
        select exists (
          select 1 from pg_locks, advisory_key
          where locktype = 'advisory' and pid = pg_backend_pid() and granted
            and classid = ((value >> 32) & 4294967295)::oid
            and objid = (value & 4294967295)::oid and objsubid = 1
        ) as locked
      `,
      values: [attemptLeaseKey],
    })
    if (sessionLease.rows[0]?.locked !== true) {
      throw new Error(
        'Fresh-target activation requires the operator-owned attempt lease session',
      )
    }
  }
  await platform.query('begin')
  try {
    const attemptLease = await platform.query<AttemptLeaseRow>({
      text: `
        select pg_try_advisory_xact_lock(
          hashtextextended($1, 0)
        ) as locked
      `,
      values: [attemptLeaseKey],
    })
    if (attemptLease.rows[0]?.locked !== true) {
      await platform.query('rollback')
      return { kind: 'conflict' }
    }
    const municipalityResult = await platform.query<LockedMunicipalityRow>({
      text: `
        select id::text as "municipalityId", key as "municipalityKey",
          logto_organization_id as "logtoOrganizationId"
        from municipalities where id = $1 for update
      `,
      values: [input.municipalityId],
    })
    const municipality = municipalityResult.rows[0]
    if (!municipality || municipalityResult.rows.length !== 1) {
      await platform.query('rollback')
      return { kind: 'not-found' }
    }
    const activation =
      input.operation === 'activate'
        ? null
        : await readLinkedActivation(
            platform,
            input.municipalityId,
            input.activationEvidenceDigest,
          )
    const destination =
      input.operation === 'open-writes'
        ? activation
          ? writableRoute(activation)
          : null
        : input.destination
    const previewReadinessChecksum =
      input.operation === 'activate'
        ? input.evidence.previewReadinessChecksum
        : activation?.previewReadinessChecksum
    const liveIdentityReconciliationChecksum =
      input.operation === 'activate'
        ? input.evidence.liveIdentityReconciliationChecksum
        : activation?.liveIdentityReconciliationChecksum
    const candidateImportRoleSealChecksum =
      input.operation === 'activate'
        ? input.evidence.candidateImportRoleSealChecksum
        : activation?.candidateImportRoleSealChecksum
    const candidateImportRoleSealReceiptChecksum =
      input.operation === 'activate'
        ? input.evidence.candidateImportRoleSealReceiptChecksum
        : activation?.candidateImportRoleSealReceiptChecksum
    if (
      !destination ||
      !previewReadinessChecksum ||
      !liveIdentityReconciliationChecksum ||
      !candidateImportRoleSealChecksum ||
      !candidateImportRoleSealReceiptChecksum
    ) {
      await platform.query('rollback')
      return { kind: 'conflict' }
    }
    const normalizedSourceRoute =
      input.operation === 'activate'
        ? input.expectedSource
        : activation
          ? {
              ...activation.previousRoute,
              updatedAt: activation.sourceRouteUpdatedAt,
            }
          : null
    const expectedPlatformChecksum =
      input.operation === 'activate'
        ? input.evidence.publicRoutesChecksum
        : activation?.publicRoutesChecksum
    if (!normalizedSourceRoute || !expectedPlatformChecksum) {
      await platform.query('rollback')
      return { kind: 'conflict' }
    }
    const projection = await readPlatformProjection({
      platform,
      municipality,
      normalizedSourceRoute,
      lockRows: true,
    })
    if (!projection || projection.checksum !== expectedPlatformChecksum) {
      await platform.query('rollback')
      return { kind: 'conflict' }
    }
    const current = projection.current
    const priorAudit = await platform.query<PriorAuditRow>({
      text: `
        select details from platform_audit_events
        where municipality_id = $1 and request_id = $2 and action = $3
        order by occurred_at desc limit 1
      `,
      values: [input.municipalityId, mutation.requestId, auditAction],
    })
    if (priorAudit.rows[0]) {
      if (
        readEvidenceDigest(priorAudit.rows[0].details) === evidenceDigest &&
        routeMatches(current, destination)
      ) {
        if (!options.candidateAdmin) {
          throw new Error(
            'Fresh-target replay requires candidate role verification',
          )
        }
        let roleEvidence: {
          readonly databaseName: string
          readonly previewRole: string
          readonly writableRole: string
          readonly checksum: string
        }
        if (input.operation === 'activate') {
          roleEvidence = {
            databaseName: input.destination.databaseName,
            previewRole: input.destination.databaseRole,
            writableRole: input.writableDatabaseRole,
            checksum: input.evidence.rolePrivilegeChecksum,
          }
        } else {
          if (!activation) {
            throw new Error(
              'Fresh-target replay has no linked activation evidence',
            )
          }
          roleEvidence = {
            databaseName: activation.destinationRoute.databaseName,
            previewRole: activation.destinationRoute.databaseRole,
            writableRole: activation.writableDatabaseRole,
            checksum: activation.rolePrivilegeChecksum,
          }
        }
        assertMunicipalityDatabaseRolePrivileges(
          await inspectMunicipalityDatabaseRolePrivileges({
            candidateAdmin: options.candidateAdmin,
            expectedDatabaseName: roleEvidence.databaseName,
            previewRole: roleEvidence.previewRole,
            writableRole: roleEvidence.writableRole,
          }),
          roleEvidence.checksum,
        )
        if (input.operation === 'activate') {
          await assertCandidateImportRoleSeal({
            candidateAdmin: options.candidateAdmin,
            databaseName: input.destination.databaseName,
            databaseOwner: input.destination.databaseOwner,
            importRole: input.candidateImportRole,
            sealChecksum: input.evidence.candidateImportRoleSealChecksum,
          })
        } else if (activation) {
          await assertCandidateImportRoleSeal({
            candidateAdmin: options.candidateAdmin,
            databaseName: activation.destinationRoute.databaseName,
            databaseOwner: activation.destinationRoute.databaseOwner,
            importRole: activation.candidateImportRole,
            sealChecksum: activation.candidateImportRoleSealChecksum,
          })
        }
        await platform.query('commit')
        return {
          kind: 'unchanged',
          evidenceDigest,
          routeUpdatedAt: current.updatedAt.toISOString(),
          previewReadinessChecksum,
          liveIdentityReconciliationChecksum,
          candidateImportRoleSealChecksum,
          candidateImportRoleSealReceiptChecksum,
          rollbackRoute: {
            clusterKey: input.expectedSource.clusterKey,
            databaseName: input.expectedSource.databaseName,
            databaseOwner: input.expectedSource.databaseOwner,
            databaseRole: input.expectedSource.databaseRole,
          },
        }
      }
      await platform.query('rollback')
      return { kind: 'conflict' }
    }
    if (
      current.status !== 'ready' ||
      !routeMatches(current, input.expectedSource) ||
      current.updatedAt.toISOString() !== input.expectedSource.updatedAt
    ) {
      await platform.query('rollback')
      return { kind: 'conflict' }
    }

    if (input.operation === 'rollback-before-writes') {
      if (
        !activation ||
        activation.bundleChecksum !== input.evidence.bundleChecksum ||
        activation.featureEvidenceSetChecksum !==
          input.evidence.featureEvidenceSetChecksum ||
        !routeMatches(activation.destinationRoute, input.expectedSource) ||
        !routeMatches(activation.previousRoute, input.destination)
      ) {
        await platform.query('rollback')
        return { kind: 'conflict' }
      }
      if (!options.candidateAdmin) {
        throw new Error('Fresh-target rollback requires candidate admin')
      }
      assertMunicipalityDatabaseRolePrivileges(
        await inspectMunicipalityDatabaseRolePrivileges({
          candidateAdmin: options.candidateAdmin,
          expectedDatabaseName: activation.destinationRoute.databaseName,
          previewRole: activation.destinationRoute.databaseRole,
          writableRole: activation.writableDatabaseRole,
        }),
        activation.rolePrivilegeChecksum,
      )
      await assertCandidateImportRoleSeal({
        candidateAdmin: options.candidateAdmin,
        databaseName: activation.destinationRoute.databaseName,
        databaseOwner: activation.destinationRoute.databaseOwner,
        importRole: activation.candidateImportRole,
        sealChecksum: activation.candidateImportRoleSealChecksum,
      })
    } else if (input.operation === 'open-writes') {
      if (
        !activation ||
        activation.bundleChecksum !== input.evidence.bundleChecksum ||
        activation.featureEvidenceSetChecksum !==
          input.evidence.featureEvidenceSetChecksum ||
        !routeMatches(activation.destinationRoute, input.expectedSource) ||
        !validWriteOpenApprovals({
          municipalityId: input.municipalityId,
          expectedRouteUpdatedAt: input.expectedSource.updatedAt,
          activation,
          activationEvidenceDigest: input.activationEvidenceDigest,
          approvals: input.approvals,
          bundleChecksum: input.evidence.bundleChecksum,
          smokeEvidenceSetChecksum: input.evidence.smokeEvidenceSetChecksum,
          writeReadinessChecksum: input.evidence.writeReadinessChecksum,
        })
      ) {
        await platform.query('rollback')
        return { kind: 'conflict' }
      }
      if (
        trustedNowMilliseconds >
        Date.parse(activation.sourceFrozenAt) +
          activation.maximumFreezeMinutes * 60_000
      ) {
        throw new Error(
          'Fresh-target write opening exceeded the reviewed freeze window',
        )
      }
      if (!options.candidateAdmin) {
        throw new Error('Fresh-target write opening requires candidate admin')
      }
      assertMunicipalityDatabaseRolePrivileges(
        await inspectMunicipalityDatabaseRolePrivileges({
          candidateAdmin: options.candidateAdmin,
          expectedDatabaseName: activation.destinationRoute.databaseName,
          previewRole: activation.destinationRoute.databaseRole,
          writableRole: activation.writableDatabaseRole,
        }),
        activation.rolePrivilegeChecksum,
      )
      await assertCandidateImportRoleSeal({
        candidateAdmin: options.candidateAdmin,
        databaseName: activation.destinationRoute.databaseName,
        databaseOwner: activation.destinationRoute.databaseOwner,
        importRole: activation.candidateImportRole,
        sealChecksum: activation.candidateImportRoleSealChecksum,
      })
      const conflictingWritableRole = await platform.query<CountRow>({
        text: `
          select count(*)::text as count from tenant_databases
          where municipality_id <> $1 and cluster_key = $2
            and database_role = $3
        `,
        values: [
          input.municipalityId,
          destination.clusterKey,
          destination.databaseRole,
        ],
      })
      if (conflictingWritableRole.rows[0]?.count !== '0') {
        await platform.query('rollback')
        return { kind: 'conflict' }
      }
    } else {
      if (!options.candidateAdmin) {
        throw new Error('Fresh-target activation requires candidate admin')
      }
      assertMunicipalityDatabaseRolePrivileges(
        await inspectMunicipalityDatabaseRolePrivileges({
          candidateAdmin: options.candidateAdmin,
          expectedDatabaseName: input.destination.databaseName,
          previewRole: input.destination.databaseRole,
          writableRole: input.writableDatabaseRole,
        }),
        input.evidence.rolePrivilegeChecksum,
      )
      await assertCandidateImportRoleSeal({
        candidateAdmin: options.candidateAdmin,
        databaseName: input.destination.databaseName,
        databaseOwner: input.destination.databaseOwner,
        importRole: input.candidateImportRole,
        sealChecksum: input.evidence.candidateImportRoleSealChecksum,
      })
      const conflictingDestination = await platform.query<CountRow>({
        text: `
          select count(*)::text as count from tenant_databases
          where municipality_id <> $1 and cluster_key = $2 and (
            database_name = $3 or database_owner = $4
            or database_role = $5 or database_role = $6
          )
        `,
        values: [
          input.municipalityId,
          input.destination.clusterKey,
          input.destination.databaseName,
          input.destination.databaseOwner,
          input.destination.databaseRole,
          input.writableDatabaseRole,
        ],
      })
      if (conflictingDestination.rows[0]?.count !== '0') {
        await platform.query('rollback')
        return { kind: 'conflict' }
      }
    }

    const routeUpdatedAt = new Date(
      Math.max(trustedNowMilliseconds, current.updatedAt.getTime() + 1),
    )
    await platform.query({
      text: `
        update tenant_databases set cluster_key = $2, database_name = $3,
          database_owner = $4, database_role = $5, updated_at = $6
        where municipality_id = $1
      `,
      values: [
        input.municipalityId,
        destination.clusterKey,
        destination.databaseName,
        destination.databaseOwner,
        destination.databaseRole,
        routeUpdatedAt,
      ],
    })
    await platform.query({
      text: `
        update municipalities
        set updated_at = greatest(updated_at + interval '1 millisecond', $2)
        where id = $1
      `,
      values: [input.municipalityId, routeUpdatedAt],
    })
    const previousRoute = {
      clusterKey: current.clusterKey,
      databaseName: current.databaseName,
      databaseOwner: current.databaseOwner,
      databaseRole: current.databaseRole,
    }
    await platform.query({
      text: `
        insert into platform_audit_events (
          id, municipality_id, actor_id, actor_subject,
          actor_organization_id, actor_display_name, request_id, action,
          target_feature_key, details, occurred_at, recorded_at
        ) values ($1, $2, $3, $4, $5, $6, $7, $8,
          'platform-registry', $9::jsonb, $10, $11)
      `,
      values: [
        randomUUID(),
        input.municipalityId,
        mutation.actor.id,
        mutation.actor.subject,
        mutation.actor.organizationId,
        mutation.actor.displayName,
        mutation.requestId,
        auditAction,
        JSON.stringify({
          operation: input.operation,
          bundleChecksum: input.evidence.bundleChecksum,
          previousRoute,
          destinationRoute: destination,
          sourceRouteUpdatedAt: input.expectedSource.updatedAt,
          destinationRouteUpdatedAt: routeUpdatedAt.toISOString(),
          evidence: input.evidence,
          evidenceDigest,
          ...(input.operation === 'activate'
            ? {
                featureEvidenceSetChecksum:
                  input.evidence.featureEvidenceSetChecksum,
                writableDatabaseRole: input.writableDatabaseRole,
                candidateImportRole: input.candidateImportRole,
                rolePrivilegeChecksum: input.evidence.rolePrivilegeChecksum,
                candidateImportRoleSealChecksum:
                  input.evidence.candidateImportRoleSealChecksum,
                candidateImportRoleSealReceiptChecksum:
                  input.evidence.candidateImportRoleSealReceiptChecksum,
                sourceFrozenAt: input.evidence.sourceFrozenAt,
                maximumFreezeMinutes: input.evidence.maximumFreezeMinutes,
                writeOpenApprovalKeys: input.evidence.writeOpenApprovalKeys,
              }
            : {
                activationEvidenceDigest: input.activationEvidenceDigest,
                ...(input.operation === 'open-writes'
                  ? { writeOpenApprovals: input.approvals }
                  : {}),
              }),
        }),
        mutation.occurredAt,
        new Date(),
      ],
    })
    await platform.query('commit')
    return {
      kind:
        input.operation === 'activate'
          ? 'activated'
          : input.operation === 'open-writes'
            ? 'writes-opened'
            : 'rolled-back',
      evidenceDigest,
      routeUpdatedAt: routeUpdatedAt.toISOString(),
      previewReadinessChecksum,
      liveIdentityReconciliationChecksum,
      candidateImportRoleSealChecksum,
      candidateImportRoleSealReceiptChecksum,
      rollbackRoute: previousRoute,
    }
  } catch (error) {
    await platform.query('rollback').catch(() => undefined)
    if (isUniqueViolation(error)) return { kind: 'conflict' }
    throw error
  } finally {
    if (ownsPlatformClient) await platform.end()
  }
}

type CountRow = { readonly count: string }
