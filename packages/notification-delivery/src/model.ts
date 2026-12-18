import { z } from 'zod'

const uuidSchema = z.string().uuid()
const featureKeyPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u
const templateKeyPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u
const idempotencyKeyPattern = /^[A-Za-z0-9][A-Za-z0-9:._-]*$/u
const safeCodePattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u

export const notificationFeatureKeySchema = z
  .string()
  .min(1)
  .max(64)
  .regex(featureKeyPattern)

export const notificationTemplateKeySchema = z
  .string()
  .min(1)
  .max(96)
  .regex(templateKeyPattern)

export const notificationTemplateVersionSchema = z
  .number()
  .int()
  .min(1)
  .max(2_147_483_647)

export const notificationIdempotencyKeySchema = z
  .string()
  .min(1)
  .max(128)
  .regex(idempotencyKeyPattern)

export const notificationErrorCodeSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(safeCodePattern)

export const notificationRecipientSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    displayName: z.string().trim().min(1).max(300).nullable(),
  })
  .strict()

export const notificationPayloadSchema = z.record(z.string(), z.json())

export const notificationRequestDraftSchema = z
  .object({
    id: uuidSchema.optional(),
    municipalityId: uuidSchema,
    featureKey: notificationFeatureKeySchema,
    templateKey: notificationTemplateKeySchema,
    templateVersion: notificationTemplateVersionSchema,
    recipient: notificationRecipientSchema,
    payload: notificationPayloadSchema,
    idempotencyKey: notificationIdempotencyKeySchema,
    availableAt: z.date(),
    createdAt: z.date(),
  })
  .strict()
  .refine((value) => value.availableAt >= value.createdAt, {
    message: 'Notification availability cannot precede creation.',
    path: ['availableAt'],
  })

export const notificationRequestStateSchema = z.enum([
  'pending',
  'processing',
  'delivered',
  'failed',
  'cancelled',
  'suppressed',
])

export const notificationRequestSchema = z
  .object({
    id: uuidSchema,
    municipalityId: uuidSchema,
    featureKey: notificationFeatureKeySchema,
    templateKey: notificationTemplateKeySchema,
    templateVersion: notificationTemplateVersionSchema,
    recipient: notificationRecipientSchema,
    payload: notificationPayloadSchema,
    idempotencyKey: notificationIdempotencyKeySchema,
    state: notificationRequestStateSchema,
    attemptCount: z.number().int().min(0).max(100),
    availableAt: z.date(),
    createdAt: z.date(),
  })
  .strict()

export const notificationRenderedContentSchema = z
  .object({
    subject: z.string().trim().min(1).max(200),
    text: z.string().trim().min(1).max(50_000),
    html: z.string().trim().min(1).max(100_000).nullable(),
  })
  .strict()

export const notificationMessageSchema = notificationRenderedContentSchema
  .extend({
    messageId: z
      .string()
      .min(3)
      .max(300)
      .regex(/^<[^<>\s@]+@[^<>\s@]+>$/u),
    recipient: notificationRecipientSchema,
  })
  .strict()

export type NotificationRecipient = z.output<typeof notificationRecipientSchema>
export type NotificationRequest = z.output<typeof notificationRequestSchema>
export type NotificationRequestDraft = z.output<
  typeof notificationRequestDraftSchema
>
export type NotificationRequestState = z.output<
  typeof notificationRequestStateSchema
>
export type NotificationRenderedContent = z.output<
  typeof notificationRenderedContentSchema
>
export type NotificationMessage = z.output<typeof notificationMessageSchema>

export type NotificationMunicipality = {
  readonly id: string
  readonly title: string
  readonly canonicalBaseUrl: string
}

export const normalizeNotificationRecipient = (
  recipient: NotificationRecipient,
): NotificationRecipient => notificationRecipientSchema.parse(recipient)
