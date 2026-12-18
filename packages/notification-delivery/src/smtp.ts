import nodemailer from 'nodemailer'
import type SMTPTransport from 'nodemailer/lib/smtp-transport'
import { z } from 'zod'

import type {
  NotificationTransport,
  NotificationTransportReceipt,
} from './transport'
import { NotificationTransportError } from './transport'

const optionalSmtpCredential = (maximumLength: number) =>
  z.preprocess(
    (value) =>
      typeof value === 'string' && value.trim() === '' ? undefined : value,
    z.string().min(1).max(maximumLength).optional(),
  )

const smtpEnvironmentSchema = z
  .object({
    DOSVIT_SMTP_HOST: z.string().trim().min(1).max(255),
    DOSVIT_SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
    DOSVIT_SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    DOSVIT_SMTP_TLS_REJECT_UNAUTHORIZED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    DOSVIT_SMTP_USERNAME: optionalSmtpCredential(500),
    DOSVIT_SMTP_PASSWORD: optionalSmtpCredential(2_000),
    DOSVIT_SMTP_FROM_ADDRESS: z.string().trim().toLowerCase().email().max(254),
    DOSVIT_SMTP_FROM_NAME: z.string().trim().min(1).max(200).default('DOSVIT'),
    DOSVIT_NOTIFICATION_MESSAGE_ID_DOMAIN: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/u)
      .default('notifications.dosvit.local'),
  })
  .superRefine((value, context) => {
    if (
      Boolean(value.DOSVIT_SMTP_USERNAME) !==
      Boolean(value.DOSVIT_SMTP_PASSWORD)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'SMTP username and password must be configured together.',
        path: ['DOSVIT_SMTP_PASSWORD'],
      })
    }
    if (
      !value.DOSVIT_SMTP_TLS_REJECT_UNAUTHORIZED &&
      !['127.0.0.1', '::1', '[::1]', 'localhost'].includes(
        value.DOSVIT_SMTP_HOST.toLowerCase(),
      )
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'SMTP certificate verification can be disabled only for a loopback test server.',
        path: ['DOSVIT_SMTP_TLS_REJECT_UNAUTHORIZED'],
      })
    }
  })

export type SmtpNotificationConfig = {
  readonly host: string
  readonly port: number
  readonly secure: boolean
  readonly tlsRejectUnauthorized: boolean
  readonly username: string | null
  readonly password: string | null
  readonly fromAddress: string
  readonly fromName: string
  readonly messageIdDomain: string
}

export const readSmtpNotificationConfig = (
  environment: Record<string, string | undefined> = process.env,
): SmtpNotificationConfig => {
  const value = smtpEnvironmentSchema.parse(environment)
  return {
    host: value.DOSVIT_SMTP_HOST,
    port: value.DOSVIT_SMTP_PORT,
    secure: value.DOSVIT_SMTP_SECURE,
    tlsRejectUnauthorized: value.DOSVIT_SMTP_TLS_REJECT_UNAUTHORIZED,
    username: value.DOSVIT_SMTP_USERNAME ?? null,
    password: value.DOSVIT_SMTP_PASSWORD ?? null,
    fromAddress: value.DOSVIT_SMTP_FROM_ADDRESS,
    fromName: value.DOSVIT_SMTP_FROM_NAME,
    messageIdDomain: value.DOSVIT_NOTIFICATION_MESSAGE_ID_DOMAIN,
  }
}

type SmtpError = {
  readonly code?: unknown
  readonly responseCode?: unknown
}

const smtpFailure = (error: unknown): NotificationTransportError => {
  const value = error as SmtpError
  const responseCode =
    typeof value?.responseCode === 'number' ? value.responseCode : null
  if (responseCode !== null && responseCode >= 400 && responseCode < 500) {
    return new NotificationTransportError({
      code: 'smtp-temporary-rejection',
      retryable: true,
      cause: error,
    })
  }
  if (responseCode !== null && responseCode >= 500) {
    return new NotificationTransportError({
      code: 'smtp-permanent-rejection',
      retryable: false,
      cause: error,
    })
  }
  if (
    typeof value?.code === 'string' &&
    ['ECONNECTION', 'ECONNRESET', 'ESOCKET', 'ETIMEDOUT'].includes(value.code)
  ) {
    return new NotificationTransportError({
      code: 'smtp-unavailable',
      retryable: true,
      cause: error,
    })
  }
  return new NotificationTransportError({
    code: 'smtp-send-failed',
    retryable: false,
    cause: error,
  })
}

export const createSmtpNotificationTransport = (
  config: SmtpNotificationConfig,
): NotificationTransport => {
  const options: SMTPTransport.Options = {
    host: config.host,
    port: config.port,
    secure: config.secure,
    tls: { rejectUnauthorized: config.tlsRejectUnauthorized },
    disableFileAccess: true,
    disableUrlAccess: true,
    auth:
      config.username && config.password
        ? { user: config.username, pass: config.password }
        : undefined,
  }
  const smtp = nodemailer.createTransport(options)
  return {
    send: async (message): Promise<NotificationTransportReceipt> => {
      try {
        const result = await smtp.sendMail({
          from: { address: config.fromAddress, name: config.fromName },
          to: {
            address: message.recipient.email,
            name: message.recipient.displayName ?? '',
          },
          messageId: message.messageId,
          subject: message.subject,
          text: message.text,
          html: message.html ?? undefined,
        })
        return { providerMessageId: result.messageId || message.messageId }
      } catch (error) {
        throw smtpFailure(error)
      }
    },
  }
}
