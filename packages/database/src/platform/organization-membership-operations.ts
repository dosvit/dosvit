import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

import { and, eq } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { z } from 'zod'

import { logtoMembershipOperations, platformAuditEvents } from './schema'

export const logtoMembershipOperationKinds = [
  'invite',
  'update-role',
  'remove-member',
  'revoke-invitation',
  'resend-invitation',
] as const

export type LogtoMembershipOperationKind =
  (typeof logtoMembershipOperationKinds)[number]

export const logtoMembershipOperationStatuses = [
  'pending',
  'applied',
  'rejected',
  'ambiguous',
] as const

export type LogtoMembershipOperationStatus =
  (typeof logtoMembershipOperationStatuses)[number]

export const logtoMembershipOperationFailureCodes = [
  'remote-not-found',
  'remote-conflict',
  'remote-authorization',
  'remote-outcome-unknown',
  'reconciliation-inconclusive',
] as const

export type LogtoMembershipOperationFailureCode =
  (typeof logtoMembershipOperationFailureCodes)[number]

const roleSchema = z.enum(['member', 'manager', 'admin'])
const commonAcquireSchema = z
  .object({
    id: z.uuid(),
    municipalityId: z.uuid(),
    organizationId: z.string().trim().min(1).max(80),
    actor: z
      .object({
        id: z.uuid(),
        subject: z.string().trim().min(1).max(255),
        organizationId: z.string().trim().min(1).max(80),
        displayName: z.string().trim().min(1).max(500).nullable(),
      })
      .strict(),
    requestId: z.string().trim().min(1).max(128),
    idempotencyInput: z.string().min(1).max(2_048),
    occurredAt: z.date(),
  })
  .strict()

const acquireSchema = z.discriminatedUnion('kind', [
  commonAcquireSchema.extend({
    kind: z.literal('invite'),
    desiredRole: roleSchema,
    invitationExpiresAt: z.date(),
  }),
  commonAcquireSchema.extend({
    kind: z.literal('update-role'),
    desiredRole: roleSchema,
  }),
  commonAcquireSchema.extend({ kind: z.literal('remove-member') }),
  commonAcquireSchema.extend({ kind: z.literal('revoke-invitation') }),
  commonAcquireSchema.extend({ kind: z.literal('resend-invitation') }),
])

const settleSchema = z.discriminatedUnion('outcome', [
  z
    .object({
      operationId: z.uuid(),
      municipalityId: z.uuid(),
      outcome: z.literal('applied'),
      remoteTargetId: z.string().trim().min(1).max(200).optional(),
      settledAt: z.date(),
    })
    .strict(),
  z
    .object({
      operationId: z.uuid(),
      municipalityId: z.uuid(),
      outcome: z.literal('rejected'),
      failureCode: z.enum(logtoMembershipOperationFailureCodes),
      settledAt: z.date(),
    })
    .strict(),
  z
    .object({
      operationId: z.uuid(),
      municipalityId: z.uuid(),
      outcome: z.literal('ambiguous'),
      failureCode: z.enum(logtoMembershipOperationFailureCodes),
      settledAt: z.date(),
    })
    .strict(),
])

export type AcquireLogtoMembershipOperation = z.input<typeof acquireSchema>
export type SettleLogtoMembershipOperation = z.input<typeof settleSchema>

export type LogtoMembershipOperation = {
  readonly id: string
  readonly municipalityId: string
  readonly organizationId: string
  readonly kind: LogtoMembershipOperationKind
  readonly status: LogtoMembershipOperationStatus
  readonly desiredRole: 'member' | 'manager' | 'admin' | null
  readonly invitationExpiresAt: Date | null
  readonly remoteTargetId: string | null
  readonly failureCode: LogtoMembershipOperationFailureCode | null
  readonly occurredAt: Date
  readonly createdAt: Date
  readonly updatedAt: Date
  readonly completedAt: Date | null
}

export type AcquireLogtoMembershipOperationResult =
  | {
      readonly kind: 'acquired'
      readonly operation: LogtoMembershipOperation
    }
  | {
      readonly kind: 'existing'
      readonly operation: LogtoMembershipOperation
    }
  | { readonly kind: 'conflict' }

export type SettleLogtoMembershipOperationResult =
  | {
      readonly kind: 'settled'
      readonly operation: LogtoMembershipOperation
    }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'terminal-conflict' }

export type LogtoMembershipOperationRepository = {
  readonly acquire: (
    input: AcquireLogtoMembershipOperation,
  ) => Promise<AcquireLogtoMembershipOperationResult>
  readonly settle: (
    input: SettleLogtoMembershipOperation,
  ) => Promise<SettleLogtoMembershipOperationResult>
}

type PlatformDatabase = NodePgDatabase<Record<string, never>>
type PlatformTransaction = Parameters<
  Parameters<PlatformDatabase['transaction']>[0]
>[0]
type OperationRow = typeof logtoMembershipOperations.$inferSelect

const operationStatusSchema = z.enum(logtoMembershipOperationStatuses)
const operationKindSchema = z.enum(logtoMembershipOperationKinds)
const failureCodeSchema = z.enum(logtoMembershipOperationFailureCodes)

const toOperation = (row: OperationRow): LogtoMembershipOperation => ({
  id: row.id,
  municipalityId: row.municipalityId,
  organizationId: row.organizationId,
  kind: operationKindSchema.parse(row.kind),
  status: operationStatusSchema.parse(row.status),
  desiredRole:
    row.desiredRole === null ? null : roleSchema.parse(row.desiredRole),
  invitationExpiresAt: row.invitationExpiresAt,
  remoteTargetId: row.remoteTargetId,
  failureCode:
    row.failureCode === null ? null : failureCodeSchema.parse(row.failureCode),
  occurredAt: row.occurredAt,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  completedAt: row.completedAt,
})

const digestInput = (input: string, salt: string): Buffer =>
  scryptSync(input, Buffer.from(salt, 'base64url'), 32)

const inputMatches = (
  input: string,
  salt: string,
  expectedDigest: string,
): boolean => {
  const actual = digestInput(input, salt)
  const expected = Buffer.from(expectedDigest, 'base64url')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

const actorMatches = (
  row: OperationRow,
  actor: AcquireLogtoMembershipOperation['actor'],
): boolean =>
  row.actorId === actor.id &&
  row.actorSubject === actor.subject &&
  row.actorOrganizationId === actor.organizationId

const appendOutcomeAudit = async (
  transaction: PlatformTransaction,
  row: OperationRow,
  outcome: 'applied' | 'rejected' | 'ambiguous',
  failureCode: LogtoMembershipOperationFailureCode | null,
  recordedAt: Date,
): Promise<void> => {
  await transaction.insert(platformAuditEvents).values({
    id: crypto.randomUUID(),
    municipalityId: row.municipalityId,
    actorId: row.actorId,
    actorSubject: row.actorSubject,
    actorOrganizationId: row.actorOrganizationId,
    actorDisplayName: row.actorDisplayName,
    requestId: row.requestId,
    action: `identity.membership.${row.kind}.${outcome}`,
    targetFeatureKey: 'organization-membership',
    details: {
      operationId: row.id,
      outcome,
      ...(failureCode ? { failureCode } : {}),
    },
    occurredAt: row.occurredAt,
    recordedAt,
  })
}

/**
 * Creates the durable, privacy-bounded dispatch journal used around Logto.
 * The caller must commit `acquire` before sending the external request.
 */
export const createLogtoMembershipOperationRepository = (
  database: PlatformDatabase,
): LogtoMembershipOperationRepository => ({
  async acquire(rawInput) {
    const input = acquireSchema.parse(rawInput)
    if (input.actor.organizationId !== input.organizationId) {
      throw new Error(
        'Membership operation actor does not belong to the target organization.',
      )
    }
    const inputSalt = randomBytes(16).toString('base64url')
    const inputDigest = digestInput(input.idempotencyInput, inputSalt).toString(
      'base64url',
    )
    const createdAt = new Date()
    const inserted = await database
      .insert(logtoMembershipOperations)
      .values({
        id: input.id,
        municipalityId: input.municipalityId,
        organizationId: input.organizationId,
        actorId: input.actor.id,
        actorSubject: input.actor.subject,
        actorOrganizationId: input.actor.organizationId,
        actorDisplayName: input.actor.displayName,
        requestId: input.requestId,
        kind: input.kind,
        status: 'pending',
        desiredRole:
          input.kind === 'invite' || input.kind === 'update-role'
            ? input.desiredRole
            : null,
        invitationExpiresAt:
          input.kind === 'invite' ? input.invitationExpiresAt : null,
        remoteTargetId: null,
        inputSalt,
        inputDigest,
        failureCode: null,
        occurredAt: input.occurredAt,
        createdAt,
        updatedAt: createdAt,
        completedAt: null,
      })
      .onConflictDoNothing({ target: logtoMembershipOperations.id })
      .returning()

    if (inserted[0]) {
      return { kind: 'acquired', operation: toOperation(inserted[0]) }
    }

    const [existing] = await database
      .select()
      .from(logtoMembershipOperations)
      .where(eq(logtoMembershipOperations.id, input.id))
      .limit(1)
    if (
      !existing ||
      existing.municipalityId !== input.municipalityId ||
      existing.organizationId !== input.organizationId ||
      existing.kind !== input.kind ||
      !actorMatches(existing, input.actor) ||
      !inputMatches(
        input.idempotencyInput,
        existing.inputSalt,
        existing.inputDigest,
      )
    ) {
      return { kind: 'conflict' }
    }

    return { kind: 'existing', operation: toOperation(existing) }
  },

  async settle(rawInput) {
    const input = settleSchema.parse(rawInput)
    return database.transaction(async (transaction) => {
      const [current] = await transaction
        .select()
        .from(logtoMembershipOperations)
        .where(
          and(
            eq(logtoMembershipOperations.id, input.operationId),
            eq(logtoMembershipOperations.municipalityId, input.municipalityId),
          ),
        )
        .limit(1)
        .for('update')
      if (!current) return { kind: 'not-found' } as const

      if (current.status === input.outcome) {
        return { kind: 'settled', operation: toOperation(current) } as const
      }
      const canSettle =
        current.status === 'pending' ||
        (current.status === 'ambiguous' && input.outcome === 'applied')
      if (!canSettle) return { kind: 'terminal-conflict' } as const
      if (
        input.outcome === 'applied' &&
        input.remoteTargetId &&
        current.kind !== 'invite'
      ) {
        return { kind: 'terminal-conflict' } as const
      }

      const completedAt = input.outcome === 'ambiguous' ? null : input.settledAt
      const failureCode = input.outcome === 'applied' ? null : input.failureCode
      const [updated] = await transaction
        .update(logtoMembershipOperations)
        .set({
          status: input.outcome,
          failureCode,
          completedAt,
          updatedAt: input.settledAt,
          ...(input.outcome === 'applied' && input.remoteTargetId
            ? { remoteTargetId: input.remoteTargetId }
            : {}),
        })
        .where(eq(logtoMembershipOperations.id, current.id))
        .returning()
      if (!updated) {
        throw new Error(
          'Logto membership operation settlement returned no row.',
        )
      }

      await appendOutcomeAudit(
        transaction,
        updated,
        input.outcome,
        failureCode,
        input.settledAt,
      )
      return { kind: 'settled', operation: toOperation(updated) } as const
    })
  },
})
