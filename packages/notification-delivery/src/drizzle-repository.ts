import { and, eq, isNull, lte, or, type SQL, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { z } from 'zod'

import type {
  NotificationDeliveryStore,
  NotificationLeaseResult,
} from './delivery'
import {
  type NotificationRequest,
  type NotificationRequestDraft,
  normalizeNotificationRecipient,
  notificationErrorCodeSchema,
  notificationFeatureKeySchema,
  notificationRequestDraftSchema,
  notificationTemplateKeySchema,
} from './model'
import {
  notificationAttempts,
  notificationRequests,
  notificationSuppressions,
} from './schema'

type RequestRow = typeof notificationRequests.$inferSelect

export type NotificationSuppressionInput = {
  readonly id?: string
  readonly recipientEmail: string
  readonly featureKey: string | null
  readonly templateKey: string | null
  readonly reasonCode: string
  readonly createdAt: Date
}

export type NotificationDeliveryRepository = NotificationDeliveryStore & {
  readonly municipalityId: string
  enqueue(input: NotificationRequestDraft): Promise<NotificationRequest>
  find(requestId: string): Promise<NotificationRequest | null>
  retry(requestId: string, now: Date): Promise<boolean>
  cancel(requestId: string, now: Date): Promise<boolean>
  suppress(input: NotificationSuppressionInput): Promise<string>
  liftSuppression(suppressionId: string, now: Date): Promise<boolean>
}

export type NotificationQueueState = {
  readonly readyCount: number
  readonly oldestReadyAt: Date | null
}

/**
 * Counts only work that can run now: pending requests whose availability has
 * arrived and processing requests whose lease expired. Future scheduled
 * notifications do not inflate queue-health metrics.
 */
export const inspectDrizzleNotificationQueue = async <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  now: Date,
): Promise<NotificationQueueState> => {
  if (Number.isNaN(now.getTime())) {
    throw new TypeError('Notification queue observation time is invalid.')
  }
  const [row] = await database
    .select({
      readyCount: sql<number>`count(*)::integer`,
      oldestReadyAt: sql<Date | null>`min(
        case
          when ${notificationRequests.state} = 'processing'
            then ${notificationRequests.leaseUntil}
          else ${notificationRequests.availableAt}
        end
      )`.mapWith(notificationRequests.availableAt),
    })
    .from(notificationRequests)
    .where(
      or(
        and(
          eq(notificationRequests.state, 'pending'),
          lte(notificationRequests.availableAt, now),
        ),
        and(
          eq(notificationRequests.state, 'processing'),
          lte(notificationRequests.leaseUntil, now),
        ),
      ),
    )
  return row ?? { readyCount: 0, oldestReadyAt: null }
}

const canonicalJson = (value: unknown): string => {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([left], [right]) => left.localeCompare(right),
    )
    return `{${entries
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}

const requestFromRow = (
  municipalityId: string,
  row: RequestRow,
): NotificationRequest => ({
  id: row.id,
  municipalityId,
  featureKey: row.featureKey,
  templateKey: row.templateKey,
  templateVersion: row.templateVersion,
  recipient: {
    email: row.recipientEmail,
    displayName: row.recipientDisplayName,
  },
  payload: structuredClone(row.payload),
  idempotencyKey: row.idempotencyKey,
  state: row.state,
  attemptCount: row.attemptCount,
  availableAt: row.availableAt,
  createdAt: row.createdAt,
})

const sameImmutableRequest = (
  row: RequestRow,
  input: NotificationRequestDraft,
): boolean =>
  row.templateKey === input.templateKey &&
  row.templateVersion === input.templateVersion &&
  row.recipientDisplayName === input.recipient.displayName &&
  canonicalJson(row.payload) === canonicalJson(input.payload)

const safeIdentifier = z.string().uuid()

export const createDrizzleNotificationDeliveryRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: {
    readonly municipalityId: string
    readonly generateId?: () => string
  },
): NotificationDeliveryRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  const municipalityId = safeIdentifier.parse(options.municipalityId)
  const generateId = options.generateId ?? (() => crypto.randomUUID())

  const lockRequest = async (
    transaction: Transaction,
    requestId: string,
  ): Promise<RequestRow | undefined> =>
    transaction
      .select()
      .from(notificationRequests)
      .where(eq(notificationRequests.id, requestId))
      .limit(1)
      .for('update')
      .then(([row]) => row)

  const activeSuppression = async (
    transaction: Transaction,
    request: RequestRow,
  ): Promise<boolean> => {
    const rows = await transaction
      .select({ id: notificationSuppressions.id })
      .from(notificationSuppressions)
      .where(
        and(
          eq(notificationSuppressions.recipientEmail, request.recipientEmail),
          isNull(notificationSuppressions.liftedAt),
          or(
            isNull(notificationSuppressions.featureKey),
            eq(notificationSuppressions.featureKey, request.featureKey),
          ),
          or(
            isNull(notificationSuppressions.templateKey),
            eq(notificationSuppressions.templateKey, request.templateKey),
          ),
        ),
      )
      .limit(1)
    return rows.length > 0
  }

  const appendAttempt = async (
    transaction: Transaction,
    input: {
      readonly request: RequestRow
      readonly outcome: 'delivered' | 'temporary-failure' | 'permanent-failure'
      readonly errorCode: string | null
      readonly providerMessageId: string | null
      readonly completedAt: Date
    },
  ): Promise<void> => {
    await transaction.insert(notificationAttempts).values({
      id: safeIdentifier.parse(generateId()),
      requestId: input.request.id,
      attemptNumber: input.request.attemptCount,
      outcome: input.outcome,
      errorCode: input.errorCode,
      providerMessageId: input.providerMessageId,
      startedAt: input.request.updatedAt,
      completedAt: input.completedAt,
    })
  }

  const scopedSuppressionCondition = (
    input: NotificationSuppressionInput,
  ): SQL<unknown> => {
    const conditions: SQL<unknown>[] = [
      eq(notificationRequests.recipientEmail, input.recipientEmail),
    ]
    if (input.featureKey !== null) {
      conditions.push(eq(notificationRequests.featureKey, input.featureKey))
    }
    if (input.templateKey !== null) {
      conditions.push(eq(notificationRequests.templateKey, input.templateKey))
    }
    return and(...conditions) as SQL<unknown>
  }

  return {
    municipalityId,

    async enqueue(rawInput) {
      const parsed = notificationRequestDraftSchema.parse(rawInput)
      if (parsed.municipalityId !== municipalityId) {
        throw new Error(
          'Notification request targets another municipality database.',
        )
      }
      const recipient = normalizeNotificationRecipient(parsed.recipient)
      const input = { ...parsed, recipient }
      const id = safeIdentifier.parse(input.id ?? generateId())

      return database.transaction(async (transaction) => {
        const inserted = await transaction
          .insert(notificationRequests)
          .values({
            id,
            featureKey: input.featureKey,
            templateKey: input.templateKey,
            templateVersion: input.templateVersion,
            recipientEmail: recipient.email,
            recipientDisplayName: recipient.displayName,
            payload: input.payload,
            idempotencyKey: input.idempotencyKey,
            state: 'pending',
            attemptCount: 0,
            availableAt: input.availableAt,
            leaseToken: null,
            leaseUntil: null,
            providerMessageId: null,
            lastErrorCode: null,
            deliveredAt: null,
            createdAt: input.createdAt,
            updatedAt: input.createdAt,
          })
          .onConflictDoNothing({
            target: [
              notificationRequests.featureKey,
              notificationRequests.idempotencyKey,
              notificationRequests.recipientEmail,
            ],
          })
          .returning()

        const row =
          inserted[0] ??
          (await transaction
            .select()
            .from(notificationRequests)
            .where(
              and(
                eq(notificationRequests.featureKey, input.featureKey),
                eq(notificationRequests.idempotencyKey, input.idempotencyKey),
                eq(notificationRequests.recipientEmail, recipient.email),
              ),
            )
            .limit(1)
            .then(([existing]) => existing))

        if (!row) {
          throw new Error('Notification enqueue did not produce a request.')
        }
        if (!sameImmutableRequest(row, input)) {
          throw new Error(
            'Notification idempotency key conflicts with immutable content.',
          )
        }
        return requestFromRow(municipalityId, row)
      })
    },

    async find(rawRequestId) {
      const requestId = safeIdentifier.parse(rawRequestId)
      const [row] = await database
        .select()
        .from(notificationRequests)
        .where(eq(notificationRequests.id, requestId))
        .limit(1)
      return row ? requestFromRow(municipalityId, row) : null
    },

    async lease({ requestId: rawRequestId, now, leaseUntil }) {
      const requestId = safeIdentifier.parse(rawRequestId)
      if (leaseUntil <= now) {
        throw new Error('Notification lease must end after it starts.')
      }
      return database.transaction(async (transaction) => {
        const row = await lockRequest(transaction, requestId)
        if (!row) return { kind: 'missing' } as const

        if (row.state === 'processing') {
          if (row.leaseUntil && row.leaseUntil > now) {
            return { kind: 'busy', retryAt: row.leaseUntil } as const
          }
          await appendAttempt(transaction, {
            request: row,
            outcome: 'temporary-failure',
            errorCode: 'lease-expired',
            providerMessageId: null,
            completedAt: now,
          })
        } else if (row.state !== 'pending') {
          return { kind: row.state } as NotificationLeaseResult
        }

        if (row.availableAt > now) return { kind: 'not-ready' } as const
        if (await activeSuppression(transaction, row)) {
          await transaction
            .update(notificationRequests)
            .set({
              state: 'suppressed',
              leaseToken: null,
              leaseUntil: null,
              lastErrorCode: 'recipient-suppressed',
              updatedAt: now,
            })
            .where(eq(notificationRequests.id, requestId))
          return { kind: 'suppressed' } as const
        }
        if (row.attemptCount >= 100) {
          await transaction
            .update(notificationRequests)
            .set({
              state: 'failed',
              leaseToken: null,
              leaseUntil: null,
              lastErrorCode: 'attempt-limit-reached',
              updatedAt: now,
            })
            .where(eq(notificationRequests.id, requestId))
          return { kind: 'failed' } as const
        }

        const leaseToken = safeIdentifier.parse(generateId())
        const [leased] = await transaction
          .update(notificationRequests)
          .set({
            state: 'processing',
            attemptCount: row.attemptCount + 1,
            leaseToken,
            leaseUntil,
            updatedAt: now,
          })
          .where(eq(notificationRequests.id, requestId))
          .returning()
        if (!leased) throw new Error('Notification request lease was lost.')
        return {
          kind: 'leased',
          lease: {
            token: leaseToken,
            request: requestFromRow(municipalityId, leased),
          },
        } as const
      })
    },

    async markDelivered({
      requestId: rawRequestId,
      leaseToken: rawLeaseToken,
      providerMessageId,
      completedAt,
    }) {
      const requestId = safeIdentifier.parse(rawRequestId)
      const leaseToken = safeIdentifier.parse(rawLeaseToken)
      if (!providerMessageId || providerMessageId.length > 500) {
        throw new Error('Invalid notification provider receipt.')
      }
      await database.transaction(async (transaction) => {
        const row = await lockRequest(transaction, requestId)
        if (row?.state !== 'processing' || row.leaseToken !== leaseToken) {
          throw new Error('Notification delivery lease was lost.')
        }
        await appendAttempt(transaction, {
          request: row,
          outcome: 'delivered',
          errorCode: null,
          providerMessageId,
          completedAt,
        })
        await transaction
          .update(notificationRequests)
          .set({
            state: 'delivered',
            leaseToken: null,
            leaseUntil: null,
            providerMessageId,
            lastErrorCode: null,
            deliveredAt: completedAt,
            updatedAt: completedAt,
          })
          .where(eq(notificationRequests.id, requestId))
      })
    },

    async markFailed({
      requestId: rawRequestId,
      leaseToken: rawLeaseToken,
      errorCode: rawErrorCode,
      retryable,
      retryAt,
      completedAt,
    }) {
      const requestId = safeIdentifier.parse(rawRequestId)
      const leaseToken = safeIdentifier.parse(rawLeaseToken)
      const errorCode = notificationErrorCodeSchema.parse(rawErrorCode)
      if (retryable !== (retryAt !== null)) {
        throw new Error('Retryable notification failures require retryAt.')
      }
      await database.transaction(async (transaction) => {
        const row = await lockRequest(transaction, requestId)
        if (row?.state !== 'processing' || row.leaseToken !== leaseToken) {
          throw new Error('Notification delivery lease was lost.')
        }
        await appendAttempt(transaction, {
          request: row,
          outcome: retryable ? 'temporary-failure' : 'permanent-failure',
          errorCode,
          providerMessageId: null,
          completedAt,
        })
        await transaction
          .update(notificationRequests)
          .set({
            state: retryable ? 'pending' : 'failed',
            availableAt: retryAt ?? row.availableAt,
            leaseToken: null,
            leaseUntil: null,
            providerMessageId: null,
            lastErrorCode: errorCode,
            deliveredAt: null,
            updatedAt: completedAt,
          })
          .where(eq(notificationRequests.id, requestId))
      })
    },

    async retry(rawRequestId, now) {
      const requestId = safeIdentifier.parse(rawRequestId)
      const [updated] = await database
        .update(notificationRequests)
        .set({
          state: 'pending',
          availableAt: now,
          leaseToken: null,
          leaseUntil: null,
          providerMessageId: null,
          lastErrorCode: null,
          deliveredAt: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(notificationRequests.id, requestId),
            or(
              eq(notificationRequests.state, 'failed'),
              eq(notificationRequests.state, 'suppressed'),
              eq(notificationRequests.state, 'cancelled'),
            ),
          ),
        )
        .returning({ id: notificationRequests.id })
      return Boolean(updated)
    },

    async cancel(rawRequestId, now) {
      const requestId = safeIdentifier.parse(rawRequestId)
      const [updated] = await database
        .update(notificationRequests)
        .set({
          state: 'cancelled',
          leaseToken: null,
          leaseUntil: null,
          providerMessageId: null,
          deliveredAt: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(notificationRequests.id, requestId),
            or(
              eq(notificationRequests.state, 'pending'),
              eq(notificationRequests.state, 'failed'),
            ),
          ),
        )
        .returning({ id: notificationRequests.id })
      return Boolean(updated)
    },

    async suppress(rawInput) {
      const recipient = normalizeNotificationRecipient({
        email: rawInput.recipientEmail,
        displayName: null,
      })
      const input: NotificationSuppressionInput = {
        ...rawInput,
        recipientEmail: recipient.email,
        featureKey:
          rawInput.featureKey === null
            ? null
            : notificationFeatureKeySchema.parse(rawInput.featureKey),
        templateKey:
          rawInput.templateKey === null
            ? null
            : notificationTemplateKeySchema.parse(rawInput.templateKey),
        reasonCode: notificationErrorCodeSchema.parse(rawInput.reasonCode),
      }
      if (input.templateKey !== null && input.featureKey === null) {
        throw new Error('Template suppression requires a feature scope.')
      }
      const id = safeIdentifier.parse(input.id ?? generateId())
      await database.transaction(async (transaction) => {
        await transaction.insert(notificationSuppressions).values({
          id,
          recipientEmail: input.recipientEmail,
          featureKey: input.featureKey,
          templateKey: input.templateKey,
          reasonCode: input.reasonCode,
          createdAt: input.createdAt,
          liftedAt: null,
        })
        await transaction
          .update(notificationRequests)
          .set({
            state: 'suppressed',
            leaseToken: null,
            leaseUntil: null,
            providerMessageId: null,
            lastErrorCode: 'recipient-suppressed',
            deliveredAt: null,
            updatedAt: input.createdAt,
          })
          .where(
            and(
              scopedSuppressionCondition(input),
              or(
                eq(notificationRequests.state, 'pending'),
                eq(notificationRequests.state, 'failed'),
              ),
            ),
          )
      })
      return id
    },

    async liftSuppression(rawSuppressionId, now) {
      const suppressionId = safeIdentifier.parse(rawSuppressionId)
      const [updated] = await database
        .update(notificationSuppressions)
        .set({ liftedAt: now })
        .where(
          and(
            eq(notificationSuppressions.id, suppressionId),
            isNull(notificationSuppressions.liftedAt),
          ),
        )
        .returning({ id: notificationSuppressions.id })
      return Boolean(updated)
    },
  }
}
