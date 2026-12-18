import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

import type { NotificationRequest } from './model'

export const notificationRequestState = pgEnum('notification_request_state', [
  'pending',
  'processing',
  'delivered',
  'failed',
  'cancelled',
  'suppressed',
])

export const notificationAttemptOutcome = pgEnum(
  'notification_attempt_outcome',
  ['delivered', 'temporary-failure', 'permanent-failure'],
)

export const notificationRequests = pgTable(
  'notification_requests',
  {
    id: uuid().primaryKey(),
    featureKey: varchar({ length: 64 }).notNull(),
    templateKey: varchar({ length: 96 }).notNull(),
    templateVersion: integer().notNull(),
    recipientEmail: varchar({ length: 254 }).notNull(),
    recipientDisplayName: varchar({ length: 300 }),
    payload: jsonb().$type<NotificationRequest['payload']>().notNull(),
    idempotencyKey: varchar({ length: 128 }).notNull(),
    state: notificationRequestState().notNull().default('pending'),
    attemptCount: integer().notNull().default(0),
    availableAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    leaseToken: uuid(),
    leaseUntil: timestamp({ withTimezone: true, mode: 'date' }),
    providerMessageId: varchar({ length: 500 }),
    lastErrorCode: varchar({ length: 64 }),
    deliveredAt: timestamp({ withTimezone: true, mode: 'date' }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('notification_requests_logical_unique').on(
      table.featureKey,
      table.idempotencyKey,
      table.recipientEmail,
    ),
    index('notification_requests_queue_index').on(
      table.state,
      table.availableAt,
      table.id,
    ),
    index('notification_requests_feature_index').on(
      table.featureKey,
      table.createdAt,
      table.id,
    ),
    check(
      'notification_requests_feature_key_check',
      sql`${table.featureKey} ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'`,
    ),
    check(
      'notification_requests_template_key_check',
      sql`${table.templateKey} ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'`,
    ),
    check(
      'notification_requests_idempotency_key_check',
      sql`${table.idempotencyKey} ~ '^[A-Za-z0-9][A-Za-z0-9:._-]*$'`,
    ),
    check(
      'notification_requests_recipient_check',
      sql`${table.recipientEmail} = lower(btrim(${table.recipientEmail}))
        and position('@' in ${table.recipientEmail}) > 1`,
    ),
    check(
      'notification_requests_payload_check',
      sql`jsonb_typeof(${table.payload}) = 'object'
        and octet_length(${table.payload}::text) <= 100000`,
    ),
    check(
      'notification_requests_attempt_count_check',
      sql`${table.attemptCount} between 0 and 100`,
    ),
    check(
      'notification_requests_error_code_check',
      sql`${table.lastErrorCode} is null or ${table.lastErrorCode} ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'`,
    ),
    check(
      'notification_requests_state_shape_check',
      sql`(
          ${table.state} = 'processing'
          and ${table.leaseToken} is not null
          and ${table.leaseUntil} is not null
          and ${table.deliveredAt} is null
          and ${table.providerMessageId} is null
        ) or (
          ${table.state} = 'delivered'
          and ${table.leaseToken} is null
          and ${table.leaseUntil} is null
          and ${table.deliveredAt} is not null
          and ${table.providerMessageId} is not null
        ) or (
          ${table.state} in ('pending', 'failed', 'cancelled', 'suppressed')
          and ${table.leaseToken} is null
          and ${table.leaseUntil} is null
          and ${table.deliveredAt} is null
          and ${table.providerMessageId} is null
        )`,
    ),
    check(
      'notification_requests_timestamps_check',
      sql`${table.updatedAt} >= ${table.createdAt}
        and ${table.availableAt} >= ${table.createdAt}
        and (${table.leaseUntil} is null or ${table.leaseUntil} > ${table.updatedAt})
        and (${table.deliveredAt} is null or ${table.deliveredAt} >= ${table.createdAt})`,
    ),
  ],
)

export const notificationAttempts = pgTable(
  'notification_attempts',
  {
    id: uuid().primaryKey(),
    requestId: uuid()
      .notNull()
      .references(() => notificationRequests.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    attemptNumber: integer().notNull(),
    outcome: notificationAttemptOutcome().notNull(),
    errorCode: varchar({ length: 64 }),
    providerMessageId: varchar({ length: 500 }),
    startedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    completedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('notification_attempts_request_number_unique').on(
      table.requestId,
      table.attemptNumber,
    ),
    index('notification_attempts_completed_index').on(
      table.completedAt,
      table.id,
    ),
    check(
      'notification_attempts_number_check',
      sql`${table.attemptNumber} between 1 and 100`,
    ),
    check(
      'notification_attempts_result_shape_check',
      sql`(
          ${table.outcome} = 'delivered'
          and ${table.providerMessageId} is not null
          and ${table.errorCode} is null
        ) or (
          ${table.outcome} in ('temporary-failure', 'permanent-failure')
          and ${table.providerMessageId} is null
          and ${table.errorCode} is not null
          and ${table.errorCode} ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'
        )`,
    ),
    check(
      'notification_attempts_timestamps_check',
      sql`${table.completedAt} >= ${table.startedAt}`,
    ),
  ],
)

export const notificationSuppressions = pgTable(
  'notification_suppressions',
  {
    id: uuid().primaryKey(),
    recipientEmail: varchar({ length: 254 }).notNull(),
    featureKey: varchar({ length: 64 }),
    templateKey: varchar({ length: 96 }),
    reasonCode: varchar({ length: 64 }).notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    liftedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('notification_suppressions_active_scope_unique')
      .on(
        table.recipientEmail,
        sql`coalesce(${table.featureKey}, '*')`,
        sql`coalesce(${table.templateKey}, '*')`,
      )
      .where(sql`${table.liftedAt} is null`),
    index('notification_suppressions_recipient_index').on(
      table.recipientEmail,
      table.createdAt,
    ),
    check(
      'notification_suppressions_recipient_check',
      sql`${table.recipientEmail} = lower(btrim(${table.recipientEmail}))
        and position('@' in ${table.recipientEmail}) > 1`,
    ),
    check(
      'notification_suppressions_scope_check',
      sql`(${table.featureKey} is null or ${table.featureKey} ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$')
        and (${table.templateKey} is null or ${table.templateKey} ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$')
        and (${table.templateKey} is null or ${table.featureKey} is not null)`,
    ),
    check(
      'notification_suppressions_reason_check',
      sql`${table.reasonCode} ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'`,
    ),
    check(
      'notification_suppressions_timestamps_check',
      sql`${table.liftedAt} is null or ${table.liftedAt} >= ${table.createdAt}`,
    ),
  ],
)

/** The delivery/audit history is append-only; requests mutate only state. */
export const notificationDeliverySchema = {
  notificationAttemptOutcome,
  notificationAttempts,
  notificationRequestState,
  notificationRequests,
  notificationSuppressions,
}
