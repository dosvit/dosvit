import { Buffer } from 'node:buffer'
import { createHash, createPublicKey, type KeyObject } from 'node:crypto'

import { z } from 'zod'
import { identityMigrationFeatureKey } from './identity/identity-migration-source'
import { getRetainedFeatureMigration } from './migration-catalog'
import type { MigrationCutoverStrategyKind } from './migration-catalog-schema'

const migrationKey = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)

const teamOwner = z
  .string()
  .min(2)
  .max(120)
  .regex(/^[a-z0-9]+(?:[._/-][a-z0-9]+)*$/u)

const evidenceReference = z
  .string()
  .min(3)
  .max(240)
  .regex(/^[a-z0-9]+(?:[._/:=-][a-z0-9]+)*$/u)

const finalFreezeMinutes = z.number().int().positive().max(1_440)
const signingKeyId = z.string().regex(/^[a-f0-9]{64}$/u)

const ownerSigningKeySchema = z
  .object({
    keyId: signingKeyId,
    publicKeySpkiBase64: z.string().min(1).max(1_024),
  })
  .strict()
  .superRefine((value, context) => {
    try {
      const publicKeyBytes = Buffer.from(value.publicKeySpkiBase64, 'base64')
      if (publicKeyBytes.toString('base64') !== value.publicKeySpkiBase64) {
        throw new Error('non-canonical public key')
      }
      const publicKey = createPublicKey({
        key: publicKeyBytes,
        format: 'der',
        type: 'spki',
      })
      const computedKeyId = createHash('sha256')
        .update(publicKeyBytes)
        .digest('hex')
      if (
        publicKey.asymmetricKeyType !== 'ed25519' ||
        computedKeyId !== value.keyId
      ) {
        throw new Error('unsupported or mismatched public key')
      }
    } catch {
      context.addIssue({
        code: 'custom',
        message:
          'Cutover owner signing key must be canonical Ed25519 SPKI evidence',
        path: ['publicKeySpkiBase64'],
      })
    }
  })

export const describeCutoverOwnerSigningKey = (
  publicKey: KeyObject,
): { readonly keyId: string; readonly publicKeySpkiBase64: string } => {
  if (
    publicKey.type !== 'public' ||
    publicKey.asymmetricKeyType !== 'ed25519'
  ) {
    throw new Error('Cutover owner signing key must be Ed25519')
  }
  const publicKeyBytes = publicKey.export({ format: 'der', type: 'spki' })
  return {
    keyId: createHash('sha256').update(publicKeyBytes).digest('hex'),
    publicKeySpkiBase64: publicKeyBytes.toString('base64'),
  }
}

const cutoverStrategySchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('short-write-freeze'),
      maximumFreezeMinutes: finalFreezeMinutes,
    })
    .strict(),
  z
    .object({
      kind: z.literal('bulk-plus-delta'),
      cursorField: z.string().min(1).max(120),
      cursorKind: z.enum(['updated-at', 'monotonic-id']),
      overlapSeconds: z.number().int().min(0).max(86_400),
      maximumFinalFreezeMinutes: finalFreezeMinutes,
    })
    .strict(),
  z
    .object({
      kind: z.literal('process-drain'),
      processKinds: z.array(migrationKey).min(1).max(20),
      maximumFinalFreezeMinutes: finalFreezeMinutes,
    })
    .strict(),
  z
    .object({
      kind: z.literal('temporary-dual-write'),
      responsibleOwner: teamOwner,
      retirementDeadline: z.string().datetime({ offset: true }),
      maximumFinalFreezeMinutes: finalFreezeMinutes,
    })
    .strict(),
])

const assertCompatibleStrategy = (
  featureKey: string,
  strategy: MigrationCutoverStrategyKind,
): void => {
  if (
    featureKey === 'core-shell' ||
    featureKey === identityMigrationFeatureKey
  ) {
    if (strategy === 'short-write-freeze') return
    throw new Error(
      `Cutover ${featureKey} does not support ${strategy}; allowed: short-write-freeze`,
    )
  }

  const feature = getRetainedFeatureMigration(featureKey)
  if (feature.allowedCutoverStrategies.includes(strategy)) return
  throw new Error(
    `Cutover ${featureKey} does not support ${strategy}; allowed: ${feature.allowedCutoverStrategies.join(', ')}`,
  )
}

export const migrationCutoverPlanSchema = z
  .object({
    version: z.literal(1),
    municipalityId: z.string().uuid(),
    municipalityKey: migrationKey,
    featureKey: migrationKey,
    // This is the checksum stored in result.scope.manifestChecksum by the
    // effective final migration run. Production plans are created only after
    // that immutable manifest has been reviewed.
    migrationManifestChecksum: z.string().regex(/^[a-f0-9]{64}$/u),
    strategy: cutoverStrategySchema,
    owners: z
      .object({
        execution: teamOwner,
        approval: teamOwner,
        rollback: teamOwner,
      })
      .strict(),
    ownerSigningKeys: z
      .object({
        execution: ownerSigningKeySchema,
        approval: ownerSigningKeySchema,
        rollback: ownerSigningKeySchema,
      })
      .strict(),
    rollback: z
      .object({
        pointOfNoReturn: z.literal('target-writes-opened'),
        legacyReadOnlyObservationHours: z
          .number()
          .int()
          .positive()
          .max(24 * 365),
      })
      .strict(),
  })
  .strict()
  .superRefine((plan, context) => {
    try {
      assertCompatibleStrategy(plan.featureKey, plan.strategy.kind)
    } catch (error: unknown) {
      context.addIssue({
        code: 'custom',
        message:
          error instanceof Error
            ? error.message
            : 'Cutover strategy compatibility check failed',
        path: ['strategy', 'kind'],
      })
    }
    const ownerKeyIds = Object.values(plan.ownerSigningKeys).map(
      ({ keyId }) => keyId,
    )
    if (new Set(ownerKeyIds).size !== ownerKeyIds.length) {
      context.addIssue({
        code: 'custom',
        message:
          'Cutover execution, approval, and rollback owners require distinct signing keys',
        path: ['ownerSigningKeys'],
      })
    }
  })

export const cutoverSteps = [
  'backup-restored',
  'rehearsal-approved',
  'bulk-copy-reconciled',
  'active-processes-drained',
  'dual-write-consistency-passed',
  'maintenance-announced',
  'source-writes-frozen',
  'final-migration-reconciled',
  'traffic-switched',
  'smoke-passed',
  'target-writes-opened',
  'observation-completed',
] as const

const cutoverStepSchema = z.enum(cutoverSteps)

export const cutoverStepEvidenceSchema = z
  .object({
    step: cutoverStepSchema,
    evidenceRef: evidenceReference,
    recordedAt: z.string().datetime({ offset: true }),
    recordedBy: teamOwner,
  })
  .strict()

export type MigrationCutoverPlan = z.infer<typeof migrationCutoverPlanSchema>
export type CutoverStep = z.infer<typeof cutoverStepSchema>
export type CutoverStepEvidence = z.infer<typeof cutoverStepEvidenceSchema>

export type CutoverProgress = {
  readonly status:
    | 'not-started'
    | 'in-progress'
    | 'ready-to-switch'
    | 'observing'
    | 'completed'
  readonly requiredSteps: readonly CutoverStep[]
  readonly completedSteps: readonly CutoverStep[]
  readonly nextStep: CutoverStep | null
  readonly rollbackMode:
    | 'discard-target-copy'
    | 'switch-back-before-target-writes'
    | 'reverse-reconciliation-required'
}

export const parseMigrationCutoverPlan = (
  input: unknown,
): MigrationCutoverPlan => migrationCutoverPlanSchema.parse(input)

export const migrationCutoverScope = (
  plan: Pick<MigrationCutoverPlan, 'municipalityKey' | 'featureKey'>,
): string => `${plan.municipalityKey}/${plan.featureKey}`

export const assertMigrationCutoverStrategyCompatible = (
  plan: Pick<MigrationCutoverPlan, 'featureKey' | 'strategy'>,
): void => assertCompatibleStrategy(plan.featureKey, plan.strategy.kind)

export const requiredCutoverSteps = (
  plan: MigrationCutoverPlan,
): readonly CutoverStep[] => {
  assertMigrationCutoverStrategyCompatible(plan)
  const strategyStepsByKind = {
    'short-write-freeze': [],
    'bulk-plus-delta': ['bulk-copy-reconciled'],
    'process-drain': ['active-processes-drained'],
    'temporary-dual-write': ['dual-write-consistency-passed'],
  } as const satisfies Record<
    MigrationCutoverPlan['strategy']['kind'],
    readonly CutoverStep[]
  >
  const strategySteps = strategyStepsByKind[plan.strategy.kind]

  return [
    'backup-restored',
    'rehearsal-approved',
    ...strategySteps,
    'maintenance-announced',
    'source-writes-frozen',
    'final-migration-reconciled',
    'traffic-switched',
    'smoke-passed',
    'target-writes-opened',
    'observation-completed',
  ]
}

export const buildCutoverProgress = (
  plan: MigrationCutoverPlan,
  rawEvidence: readonly unknown[],
): CutoverProgress => {
  const evidence = rawEvidence.map((item) =>
    cutoverStepEvidenceSchema.parse(item),
  )
  const requiredSteps = requiredCutoverSteps(plan)

  if (evidence.length > requiredSteps.length) {
    throw new Error(`Cutover ${migrationCutoverScope(plan)} has extra steps`)
  }

  for (const [index, item] of evidence.entries()) {
    const expectedStep = requiredSteps[index]
    if (item.step !== expectedStep) {
      throw new Error(
        `Cutover ${migrationCutoverScope(plan)} expected ${expectedStep ?? 'no further step'}, received ${item.step}`,
      )
    }
  }

  const completedSteps = evidence.map(({ step }) => step)
  const nextStep = requiredSteps[evidence.length] ?? null
  const trafficSwitched = completedSteps.includes('traffic-switched')
  const targetWritesOpened = completedSteps.includes('target-writes-opened')
  const status =
    nextStep === null
      ? 'completed'
      : targetWritesOpened
        ? 'observing'
        : nextStep === 'traffic-switched'
          ? 'ready-to-switch'
          : evidence.length === 0
            ? 'not-started'
            : 'in-progress'

  return {
    status,
    requiredSteps,
    completedSteps,
    nextStep,
    rollbackMode: targetWritesOpened
      ? 'reverse-reconciliation-required'
      : trafficSwitched
        ? 'switch-back-before-target-writes'
        : 'discard-target-copy',
  }
}
