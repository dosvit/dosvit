import { z } from 'zod'

const notificationWorkerEnvironmentSchema = z
  .object({
    DOSVIT_DEPLOYMENT_ENVIRONMENT: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default('local'),
    DOSVIT_NOTIFICATION_TRANSPORT: z
      .enum(['capture', 'smtp'])
      .default('capture'),
    DOSVIT_NOTIFICATION_MESSAGE_ID_DOMAIN: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/u)
      .default('notifications.dosvit.local'),
    DOSVIT_NOTIFICATION_PUBLIC_SCHEME: z
      .enum(['http', 'https'])
      .default('https'),
    DOSVIT_NOTIFICATION_PUBLIC_PORT: z.coerce
      .number()
      .int()
      .min(1)
      .max(65_535)
      .optional(),
  })
  .superRefine((value, context) => {
    if (
      value.DOSVIT_NOTIFICATION_TRANSPORT === 'capture' &&
      !['local', 'test'].includes(value.DOSVIT_DEPLOYMENT_ENVIRONMENT)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Capture notification transport is local/test only.',
        path: ['DOSVIT_NOTIFICATION_TRANSPORT'],
      })
    }
  })

export type NotificationWorkerConfig = {
  readonly transport: 'capture' | 'smtp'
  readonly messageIdDomain: string
  readonly publicScheme: 'http' | 'https'
  readonly publicPort: number | null
}

export const readNotificationWorkerConfig = (
  environment: Record<string, string | undefined> = process.env,
): NotificationWorkerConfig => {
  const value = notificationWorkerEnvironmentSchema.parse(environment)
  return {
    transport: value.DOSVIT_NOTIFICATION_TRANSPORT,
    messageIdDomain: value.DOSVIT_NOTIFICATION_MESSAGE_ID_DOMAIN,
    publicScheme: value.DOSVIT_NOTIFICATION_PUBLIC_SCHEME,
    publicPort: value.DOSVIT_NOTIFICATION_PUBLIC_PORT ?? null,
  }
}
