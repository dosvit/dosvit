import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

const timestampSchema = z.string().datetime({ offset: true })
const nullableTimestampSchema = timestampSchema.nullable()
const pageSchema = z.number().int().min(1).default(1)
const pageSizeSchema = z.number().int().min(1).max(100).default(25)

export const notificationManagementPermission = 'notifications:manage' as const

export const notificationFeatureKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u)

export const notificationTemplateKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(96)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u)

export const notificationReasonCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u)

export const notificationRequestStateSchema = z.enum([
  'pending',
  'processing',
  'delivered',
  'failed',
  'cancelled',
  'suppressed',
])

export const notificationAttemptOutcomeSchema = z.enum([
  'delivered',
  'temporary-failure',
  'permanent-failure',
])

export const notificationRequestSummarySchema = z
  .object({
    id: z.uuid(),
    featureKey: notificationFeatureKeySchema,
    templateKey: notificationTemplateKeySchema,
    templateVersion: z.number().int().min(1),
    recipientEmail: z.string().trim().toLowerCase().email().max(254),
    recipientDisplayName: z.string().trim().min(1).max(300).nullable(),
    state: notificationRequestStateSchema,
    attemptCount: z.number().int().min(0).max(100),
    availableAt: timestampSchema,
    lastErrorCode: notificationReasonCodeSchema.nullable(),
    deliveredAt: nullableTimestampSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const notificationQueueMetricsSchema = z
  .object({
    pending: z.number().int().min(0),
    processing: z.number().int().min(0),
    delivered: z.number().int().min(0),
    failed: z.number().int().min(0),
    cancelled: z.number().int().min(0),
    suppressed: z.number().int().min(0),
  })
  .strict()

export const notificationRequestListInputSchema = z
  .object({
    page: pageSchema,
    pageSize: pageSizeSchema,
    states: z.array(notificationRequestStateSchema).min(1).max(6).optional(),
    featureKey: notificationFeatureKeySchema.optional(),
    recipientQuery: z.string().trim().max(254).default(''),
  })
  .strict()

export const notificationRequestListSchema = z
  .object({
    items: z.array(notificationRequestSummarySchema),
    total: z.number().int().min(0),
    page: pageSchema,
    pageSize: pageSizeSchema,
    metrics: notificationQueueMetricsSchema,
  })
  .strict()

export const notificationAttemptSchema = z
  .object({
    id: z.uuid(),
    attemptNumber: z.number().int().min(1).max(100),
    outcome: notificationAttemptOutcomeSchema,
    errorCode: notificationReasonCodeSchema.nullable(),
    providerMessageId: z.string().min(1).max(500).nullable(),
    startedAt: timestampSchema,
    completedAt: timestampSchema,
  })
  .strict()

export const notificationRequestDetailSchema = z
  .object({
    request: notificationRequestSummarySchema.extend({
      providerMessageId: z.string().min(1).max(500).nullable(),
    }),
    attempts: z.array(notificationAttemptSchema),
  })
  .strict()

export const notificationSuppressionSchema = z
  .object({
    id: z.uuid(),
    recipientEmail: z.string().trim().toLowerCase().email().max(254),
    featureKey: notificationFeatureKeySchema.nullable(),
    templateKey: notificationTemplateKeySchema.nullable(),
    reasonCode: notificationReasonCodeSchema,
    createdAt: timestampSchema,
    liftedAt: nullableTimestampSchema,
  })
  .strict()

export const notificationSuppressionListInputSchema = z
  .object({
    page: pageSchema,
    pageSize: pageSizeSchema,
    activeOnly: z.boolean().default(true),
    recipientQuery: z.string().trim().max(254).default(''),
  })
  .strict()

export const notificationSuppressionListSchema = z
  .object({
    items: z.array(notificationSuppressionSchema),
    total: z.number().int().min(0),
    page: pageSchema,
    pageSize: pageSizeSchema,
  })
  .strict()

const requestIdInputSchema = z.object({ requestId: z.uuid() }).strict()
const suppressionIdInputSchema = z.object({ suppressionId: z.uuid() }).strict()

export const notificationSuppressionCreateInputSchema = z
  .object({
    recipientEmail: z.string().trim().toLowerCase().email().max(254),
    featureKey: notificationFeatureKeySchema.nullable(),
    templateKey: notificationTemplateKeySchema.nullable(),
    reasonCode: notificationReasonCodeSchema.default('manual-suppression'),
  })
  .strict()
  .refine((value) => value.templateKey === null || value.featureKey !== null, {
    message: 'Template suppression requires a feature scope.',
    path: ['templateKey'],
  })

const notificationMutationResultSchema = z
  .object({ success: z.literal(true) })
  .strict()

const notificationErrors = {
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: {
    message: 'Municipality notification administration permission is required.',
  },
  NOT_FOUND: { message: 'The notification record was not found.' },
  CONFLICT: { message: 'The requested notification transition is not valid.' },
  SERVICE_UNAVAILABLE: {
    message: 'Notification administration is temporarily unavailable.',
  },
} as const

export const notificationsContract = {
  listRequests: oc
    .errors(notificationErrors)
    .input(notificationRequestListInputSchema)
    .output(notificationRequestListSchema),
  getRequest: oc
    .errors(notificationErrors)
    .input(requestIdInputSchema)
    .output(notificationRequestDetailSchema),
  retryRequest: oc
    .errors(notificationErrors)
    .input(requestIdInputSchema)
    .output(notificationMutationResultSchema),
  cancelRequest: oc
    .errors(notificationErrors)
    .input(requestIdInputSchema)
    .output(notificationMutationResultSchema),
  listSuppressions: oc
    .errors(notificationErrors)
    .input(notificationSuppressionListInputSchema)
    .output(notificationSuppressionListSchema),
  createSuppression: oc
    .errors(notificationErrors)
    .input(notificationSuppressionCreateInputSchema)
    .output(notificationSuppressionSchema),
  liftSuppression: oc
    .errors(notificationErrors)
    .input(suppressionIdInputSchema)
    .output(notificationMutationResultSchema),
}

export type NotificationRequestState = z.output<
  typeof notificationRequestStateSchema
>
export type NotificationRequestSummary = z.output<
  typeof notificationRequestSummarySchema
>
export type NotificationRequestListInput = z.output<
  typeof notificationRequestListInputSchema
>
export type NotificationRequestList = z.output<
  typeof notificationRequestListSchema
>
export type NotificationRequestDetail = z.output<
  typeof notificationRequestDetailSchema
>
export type NotificationSuppression = z.output<
  typeof notificationSuppressionSchema
>
export type NotificationSuppressionListInput = z.output<
  typeof notificationSuppressionListInputSchema
>
export type NotificationSuppressionList = z.output<
  typeof notificationSuppressionListSchema
>
export type NotificationSuppressionCreateInput = z.output<
  typeof notificationSuppressionCreateInputSchema
>
export type NotificationsContractClient = ContractRouterClient<
  typeof notificationsContract
>
