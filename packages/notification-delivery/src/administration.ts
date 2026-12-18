import type {
  NotificationRequestDetail,
  NotificationRequestList,
  NotificationRequestListInput,
  NotificationRequestSummary,
  NotificationSuppression,
  NotificationSuppressionCreateInput,
  NotificationSuppressionList,
  NotificationSuppressionListInput,
} from '@dosvit/contracts/notifications'
import { notificationSuppressionCreateInputSchema } from '@dosvit/contracts/notifications'
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  type SQL,
} from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { z } from 'zod'

import {
  notificationAttempts,
  notificationRequests,
  notificationSuppressions,
} from './schema'

type RequestRow = typeof notificationRequests.$inferSelect
type AttemptRow = typeof notificationAttempts.$inferSelect
type SuppressionRow = typeof notificationSuppressions.$inferSelect

export type NotificationAdministrationMutation = {
  readonly actor: {
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type NotificationAdministrationAuditAction =
  | 'notifications.request.retried'
  | 'notifications.request.cancelled'
  | 'notifications.suppression.created'
  | 'notifications.suppression.lifted'

export type NotificationAdministrationAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'notifications'
  readonly action: NotificationAdministrationAuditAction
  readonly target: {
    readonly type: 'notification-request' | 'notification-suppression'
    readonly id: string
  }
  /** Recipient addresses and message payloads are deliberately excluded. */
  readonly details: Readonly<Record<string, string | number | null>>
  readonly occurredAt: Date
}

export type NotificationAdministrationAuditWriter = {
  readonly append: (
    event: NotificationAdministrationAuditEvent,
  ) => Promise<unknown>
}

export type NotificationSuppressionCreateResult =
  | {
      readonly kind: 'created'
      readonly suppression: NotificationSuppression
    }
  | { readonly kind: 'conflict' }

export type NotificationAdministrationRepository = {
  readonly municipalityId: string
  listRequests(
    input: NotificationRequestListInput,
  ): Promise<NotificationRequestList>
  findRequest(requestId: string): Promise<NotificationRequestDetail | null>
  retryRequest(
    requestId: string,
    mutation: NotificationAdministrationMutation,
  ): Promise<boolean>
  cancelRequest(
    requestId: string,
    mutation: NotificationAdministrationMutation,
  ): Promise<boolean>
  listSuppressions(
    input: NotificationSuppressionListInput,
  ): Promise<NotificationSuppressionList>
  findSuppression(
    suppressionId: string,
  ): Promise<NotificationSuppression | null>
  createSuppression(
    input: NotificationSuppressionCreateInput,
    mutation: NotificationAdministrationMutation,
  ): Promise<NotificationSuppressionCreateResult>
  liftSuppression(
    suppressionId: string,
    mutation: NotificationAdministrationMutation,
  ): Promise<boolean>
}

const identifierSchema = z.string().uuid()
const administrationMutationSchema = z
  .object({
    actor: z
      .object({
        id: identifierSchema,
        municipalityId: identifierSchema,
        subject: z.string().trim().min(1).max(255),
        organizationId: z.string().trim().min(1).max(80),
        displayName: z.string().trim().min(1).max(500).nullable(),
      })
      .strict(),
    requestId: z.string().trim().min(1).max(128),
    occurredAt: z.date(),
  })
  .strict()

const requestSummary = (row: RequestRow): NotificationRequestSummary => ({
  id: row.id,
  featureKey: row.featureKey,
  templateKey: row.templateKey,
  templateVersion: row.templateVersion,
  recipientEmail: row.recipientEmail,
  recipientDisplayName: row.recipientDisplayName,
  state: row.state,
  attemptCount: row.attemptCount,
  availableAt: row.availableAt.toISOString(),
  lastErrorCode: row.lastErrorCode,
  deliveredAt: row.deliveredAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const attemptSummary = (
  row: AttemptRow,
): NotificationRequestDetail['attempts'][number] => ({
  id: row.id,
  attemptNumber: row.attemptNumber,
  outcome: row.outcome,
  errorCode: row.errorCode,
  providerMessageId: row.providerMessageId,
  startedAt: row.startedAt.toISOString(),
  completedAt: row.completedAt.toISOString(),
})

const suppressionSummary = (row: SuppressionRow): NotificationSuppression => ({
  id: row.id,
  recipientEmail: row.recipientEmail,
  featureKey: row.featureKey,
  templateKey: row.templateKey,
  reasonCode: row.reasonCode,
  createdAt: row.createdAt.toISOString(),
  liftedAt: row.liftedAt?.toISOString() ?? null,
})

const requestConditions = (input: NotificationRequestListInput): SQL[] => {
  const conditions: SQL[] = []
  if (input.states) {
    conditions.push(inArray(notificationRequests.state, input.states))
  }
  if (input.featureKey) {
    conditions.push(eq(notificationRequests.featureKey, input.featureKey))
  }
  if (input.recipientQuery) {
    conditions.push(
      ilike(notificationRequests.recipientEmail, `%${input.recipientQuery}%`),
    )
  }
  return conditions
}

const suppressionConditions = (
  input: NotificationSuppressionListInput,
): SQL[] => {
  const conditions: SQL[] = []
  if (input.activeOnly) {
    conditions.push(isNull(notificationSuppressions.liftedAt))
  }
  if (input.recipientQuery) {
    conditions.push(
      ilike(
        notificationSuppressions.recipientEmail,
        `%${input.recipientQuery}%`,
      ),
    )
  }
  return conditions
}

const whereAll = (conditions: readonly SQL[]): SQL | undefined =>
  conditions.length === 0 ? undefined : and(...conditions)

export const createDrizzleNotificationAdministrationRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: {
    readonly municipalityId: string
    readonly generateId?: () => string
    readonly createAuditWriter: (
      transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
    ) => NotificationAdministrationAuditWriter
  },
): NotificationAdministrationRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  const municipalityId = identifierSchema.parse(options.municipalityId)
  const generateId = options.generateId ?? (() => crypto.randomUUID())
  const parseMutation = (
    rawMutation: NotificationAdministrationMutation,
  ): NotificationAdministrationMutation => {
    const mutation = administrationMutationSchema.parse(rawMutation)
    if (mutation.actor.municipalityId !== municipalityId) {
      throw new Error(
        'Notification administration actor targets another municipality database.',
      )
    }
    return mutation
  }

  const lockRequest = async (
    transaction: Transaction,
    requestId: string,
  ): Promise<RequestRow | null> => {
    const [row] = await transaction
      .select()
      .from(notificationRequests)
      .where(eq(notificationRequests.id, requestId))
      .limit(1)
      .for('update')
    return row ?? null
  }

  const lockSuppression = async (
    transaction: Transaction,
    suppressionId: string,
  ): Promise<SuppressionRow | null> => {
    const [row] = await transaction
      .select()
      .from(notificationSuppressions)
      .where(eq(notificationSuppressions.id, suppressionId))
      .limit(1)
      .for('update')
    return row ?? null
  }

  const appendAudit = (
    transaction: Transaction,
    mutation: NotificationAdministrationMutation,
    event: Omit<
      NotificationAdministrationAuditEvent,
      'actor' | 'requestId' | 'featureKey' | 'occurredAt'
    >,
  ): Promise<unknown> =>
    options.createAuditWriter(transaction).append({
      actor: { kind: 'authenticated', ...mutation.actor },
      requestId: mutation.requestId,
      featureKey: 'notifications',
      ...event,
      occurredAt: mutation.occurredAt,
    })

  const findSuppression = async (
    rawSuppressionId: string,
  ): Promise<NotificationSuppression | null> => {
    const suppressionId = identifierSchema.parse(rawSuppressionId)
    const [row] = await database
      .select()
      .from(notificationSuppressions)
      .where(eq(notificationSuppressions.id, suppressionId))
      .limit(1)
    return row ? suppressionSummary(row) : null
  }

  return {
    municipalityId,

    async listRequests(input) {
      const where = whereAll(requestConditions(input))
      const offset = (input.page - 1) * input.pageSize
      const [rows, totalRows, metricRows] = await Promise.all([
        database
          .select()
          .from(notificationRequests)
          .where(where)
          .orderBy(
            desc(notificationRequests.createdAt),
            desc(notificationRequests.id),
          )
          .limit(input.pageSize)
          .offset(offset),
        database
          .select({ value: count() })
          .from(notificationRequests)
          .where(where),
        database
          .select({ state: notificationRequests.state, value: count() })
          .from(notificationRequests)
          .groupBy(notificationRequests.state),
      ])
      const metrics: NotificationRequestList['metrics'] = {
        pending: 0,
        processing: 0,
        delivered: 0,
        failed: 0,
        cancelled: 0,
        suppressed: 0,
      }
      for (const metric of metricRows) {
        metrics[metric.state] = metric.value
      }

      return {
        items: rows.map(requestSummary),
        total: totalRows[0]?.value ?? 0,
        page: input.page,
        pageSize: input.pageSize,
        metrics,
      }
    },

    async findRequest(rawRequestId) {
      const requestId = identifierSchema.parse(rawRequestId)
      const [row, attempts] = await Promise.all([
        database
          .select()
          .from(notificationRequests)
          .where(eq(notificationRequests.id, requestId))
          .limit(1)
          .then(([request]) => request),
        database
          .select()
          .from(notificationAttempts)
          .where(eq(notificationAttempts.requestId, requestId))
          .orderBy(asc(notificationAttempts.attemptNumber)),
      ])
      if (!row) return null
      return {
        request: {
          ...requestSummary(row),
          providerMessageId: row.providerMessageId,
        },
        attempts: attempts.map(attemptSummary),
      }
    },

    async retryRequest(rawRequestId, mutation) {
      const requestId = identifierSchema.parse(rawRequestId)
      mutation = parseMutation(mutation)
      return database.transaction(async (transaction) => {
        const current = await lockRequest(transaction, requestId)
        if (
          !current ||
          !['failed', 'suppressed', 'cancelled'].includes(current.state)
        ) {
          return false
        }
        const [updated] = await transaction
          .update(notificationRequests)
          .set({
            state: 'pending',
            availableAt: mutation.occurredAt,
            leaseToken: null,
            leaseUntil: null,
            providerMessageId: null,
            lastErrorCode: null,
            deliveredAt: null,
            updatedAt: mutation.occurredAt,
          })
          .where(eq(notificationRequests.id, requestId))
          .returning({ id: notificationRequests.id })
        if (!updated) return false
        await appendAudit(transaction, mutation, {
          action: 'notifications.request.retried',
          target: { type: 'notification-request', id: requestId },
          details: {
            previousState: current.state,
            currentState: 'pending',
            featureKey: current.featureKey,
            templateKey: current.templateKey,
          },
        })
        return true
      })
    },

    async cancelRequest(rawRequestId, mutation) {
      const requestId = identifierSchema.parse(rawRequestId)
      mutation = parseMutation(mutation)
      return database.transaction(async (transaction) => {
        const current = await lockRequest(transaction, requestId)
        if (!current || !['pending', 'failed'].includes(current.state)) {
          return false
        }
        const [updated] = await transaction
          .update(notificationRequests)
          .set({
            state: 'cancelled',
            leaseToken: null,
            leaseUntil: null,
            providerMessageId: null,
            deliveredAt: null,
            updatedAt: mutation.occurredAt,
          })
          .where(eq(notificationRequests.id, requestId))
          .returning({ id: notificationRequests.id })
        if (!updated) return false
        await appendAudit(transaction, mutation, {
          action: 'notifications.request.cancelled',
          target: { type: 'notification-request', id: requestId },
          details: {
            previousState: current.state,
            currentState: 'cancelled',
            featureKey: current.featureKey,
            templateKey: current.templateKey,
          },
        })
        return true
      })
    },

    async listSuppressions(input) {
      const where = whereAll(suppressionConditions(input))
      const offset = (input.page - 1) * input.pageSize
      const [rows, totalRows] = await Promise.all([
        database
          .select()
          .from(notificationSuppressions)
          .where(where)
          .orderBy(
            desc(notificationSuppressions.createdAt),
            desc(notificationSuppressions.id),
          )
          .limit(input.pageSize)
          .offset(offset),
        database
          .select({ value: count() })
          .from(notificationSuppressions)
          .where(where),
      ])
      return {
        items: rows.map(suppressionSummary),
        total: totalRows[0]?.value ?? 0,
        page: input.page,
        pageSize: input.pageSize,
      }
    },

    findSuppression,

    async createSuppression(rawInput, mutation) {
      const input = notificationSuppressionCreateInputSchema.parse(rawInput)
      const id = identifierSchema.parse(generateId())
      mutation = parseMutation(mutation)
      return database.transaction(async (transaction) => {
        const [created] = await transaction
          .insert(notificationSuppressions)
          .values({
            id,
            recipientEmail: input.recipientEmail,
            featureKey: input.featureKey,
            templateKey: input.templateKey,
            reasonCode: input.reasonCode,
            createdAt: mutation.occurredAt,
            liftedAt: null,
          })
          .onConflictDoNothing()
          .returning()
        if (!created) return { kind: 'conflict' } as const

        const conditions: SQL<unknown>[] = [
          eq(notificationRequests.recipientEmail, input.recipientEmail),
        ]
        if (input.featureKey !== null) {
          conditions.push(eq(notificationRequests.featureKey, input.featureKey))
        }
        if (input.templateKey !== null) {
          conditions.push(
            eq(notificationRequests.templateKey, input.templateKey),
          )
        }
        const affected = await transaction
          .update(notificationRequests)
          .set({
            state: 'suppressed',
            leaseToken: null,
            leaseUntil: null,
            providerMessageId: null,
            lastErrorCode: 'recipient-suppressed',
            deliveredAt: null,
            updatedAt: mutation.occurredAt,
          })
          .where(
            and(
              ...conditions,
              or(
                eq(notificationRequests.state, 'pending'),
                eq(notificationRequests.state, 'failed'),
              ),
            ),
          )
          .returning({ id: notificationRequests.id })

        await appendAudit(transaction, mutation, {
          action: 'notifications.suppression.created',
          target: { type: 'notification-suppression', id },
          details: {
            featureKey: input.featureKey,
            templateKey: input.templateKey,
            reasonCode: input.reasonCode,
            suppressedRequestCount: affected.length,
          },
        })
        return {
          kind: 'created',
          suppression: suppressionSummary(created),
        } as const
      })
    },

    async liftSuppression(rawSuppressionId, mutation) {
      const suppressionId = identifierSchema.parse(rawSuppressionId)
      mutation = parseMutation(mutation)
      return database.transaction(async (transaction) => {
        const current = await lockSuppression(transaction, suppressionId)
        if (!current || current.liftedAt !== null) return false
        const [updated] = await transaction
          .update(notificationSuppressions)
          .set({ liftedAt: mutation.occurredAt })
          .where(
            and(
              eq(notificationSuppressions.id, suppressionId),
              isNull(notificationSuppressions.liftedAt),
            ),
          )
          .returning({ id: notificationSuppressions.id })
        if (!updated) return false
        await appendAudit(transaction, mutation, {
          action: 'notifications.suppression.lifted',
          target: { type: 'notification-suppression', id: suppressionId },
          details: {
            featureKey: current.featureKey,
            templateKey: current.templateKey,
            reasonCode: current.reasonCode,
          },
        })
        return true
      })
    },
  }
}
