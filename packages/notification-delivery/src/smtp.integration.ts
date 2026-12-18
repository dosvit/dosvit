import { createHash } from 'node:crypto'

import { z } from 'zod'

import { deliverNotification } from './delivery'
import type { NotificationRequest } from './model'
import {
  createSmtpNotificationTransport,
  readSmtpNotificationConfig,
} from './smtp'
import {
  createNotificationTemplateRegistry,
  defineNotificationTemplate,
} from './template'
import { createInMemoryNotificationDeliveryStore } from './testing'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const requestId = '00000000-0000-4000-8000-00000000f001'
const recipientEmail = 'smtp-proof@example.test'
const subject = 'DOSVIT SMTP integration proof'
const textBody =
  'This fictional message proves the local SMTP delivery boundary.'
const htmlBody =
  '<p>This fictional message proves the local <strong>SMTP delivery boundary</strong>.</p>'

const loopbackHosts = new Set(['127.0.0.1', '::1', '[::1]', 'localhost'])

const requireLoopbackHost = (host: string, label: string): void => {
  if (!loopbackHosts.has(host.toLowerCase())) {
    throw new Error(
      `${label} must use a loopback host for this destructive test.`,
    )
  }
}

const mailpitBaseUrl = (): URL => {
  const raw =
    process.env.DOSVIT_MAILPIT_HTTP_URL ??
    `http://127.0.0.1:${process.env.DOSVIT_MAILPIT_HTTP_PORT ?? '8025'}`
  const value = new URL(raw)
  requireLoopbackHost(value.hostname, 'Mailpit API')
  if (
    value.protocol !== 'http:' ||
    value.username ||
    value.password ||
    (value.pathname !== '/' && value.pathname !== '') ||
    value.search ||
    value.hash
  ) {
    throw new Error(
      'Mailpit API must be an unauthenticated loopback HTTP origin.',
    )
  }
  return value
}

const mailpitMessageSchema = z
  .object({
    ID: z.string().min(1),
    MessageID: z.string().min(1),
    Subject: z.string(),
    Text: z.string(),
    HTML: z.string(),
    To: z.array(
      z
        .object({
          Address: z.string(),
        })
        .passthrough(),
    ),
  })
  .passthrough()

type MailpitMessage = z.output<typeof mailpitMessageSchema>

const requestJson = async (url: URL, init?: RequestInit): Promise<unknown> => {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(2_000),
    ...init,
  })
  if (!response.ok) {
    throw new Error(`Mailpit returned HTTP ${response.status}.`)
  }
  const body = await response.text()
  return response.headers.get('content-type')?.includes('application/json')
    ? JSON.parse(body)
    : body
}

const waitForReady = async (baseUrl: URL): Promise<void> => {
  const deadline = Date.now() + 15_000
  const healthUrl = new URL('/readyz', baseUrl)
  while (Date.now() < deadline) {
    try {
      const response = await fetch(healthUrl, {
        signal: AbortSignal.timeout(1_000),
      })
      if (response.ok) return
    } catch {
      // Mailpit may still be starting. Retry within the bounded deadline.
    }
    await Bun.sleep(100)
  }
  throw new Error('Mailpit did not become ready within 15 seconds.')
}

const deleteAllMessages = async (baseUrl: URL): Promise<void> => {
  await requestJson(new URL('/api/v1/messages', baseUrl), {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  })
}

const waitForLatestMessage = async (baseUrl: URL): Promise<MailpitMessage> => {
  const deadline = Date.now() + 10_000
  const latestUrl = new URL('/api/v1/message/latest', baseUrl)
  while (Date.now() < deadline) {
    try {
      return mailpitMessageSchema.parse(await requestJson(latestUrl))
    } catch {
      // The SMTP acknowledgement may precede Mailpit's API projection briefly.
    }
    await Bun.sleep(100)
  }
  throw new Error(
    'Mailpit did not expose the delivered message within 10 seconds.',
  )
}

const expectedMessageId = (id: string, domain: string): string => {
  const digest = createHash('sha256').update(id).digest('hex').slice(0, 40)
  return `dosvit-${digest}@${domain}`
}

const smtpEnvironment = (): Record<string, string | undefined> => {
  const username = process.env.DOSVIT_SMTP_USERNAME?.trim()
  const password = process.env.DOSVIT_SMTP_PASSWORD?.trim()
  return {
    DOSVIT_SMTP_HOST: process.env.DOSVIT_SMTP_HOST ?? '127.0.0.1',
    DOSVIT_SMTP_PORT:
      process.env.DOSVIT_MAILPIT_SMTP_PORT ??
      process.env.DOSVIT_SMTP_PORT ??
      '1026',
    DOSVIT_SMTP_SECURE: process.env.DOSVIT_SMTP_SECURE ?? 'false',
    DOSVIT_SMTP_TLS_REJECT_UNAUTHORIZED: 'false',
    DOSVIT_SMTP_FROM_ADDRESS:
      process.env.DOSVIT_SMTP_FROM_ADDRESS ?? 'no-reply@dosvit.local',
    DOSVIT_SMTP_FROM_NAME: process.env.DOSVIT_SMTP_FROM_NAME ?? 'DOSVIT',
    DOSVIT_NOTIFICATION_MESSAGE_ID_DOMAIN:
      process.env.DOSVIT_NOTIFICATION_MESSAGE_ID_DOMAIN ??
      'notifications.dosvit.local',
    DOSVIT_SMTP_USERNAME: username || undefined,
    DOSVIT_SMTP_PASSWORD: password || undefined,
  }
}

export const verifyLocalSmtpDelivery = async (): Promise<void> => {
  const baseUrl = mailpitBaseUrl()
  const smtpConfig = readSmtpNotificationConfig(smtpEnvironment())
  requireLoopbackHost(smtpConfig.host, 'SMTP transport')
  if (smtpConfig.secure) {
    throw new Error(
      'The local Mailpit integration test requires plain loopback SMTP.',
    )
  }

  await waitForReady(baseUrl)
  await deleteAllMessages(baseUrl)

  const now = new Date('2026-01-01T00:00:00.000Z')
  const request: NotificationRequest = {
    id: requestId,
    municipalityId,
    featureKey: 'smtp-verification',
    templateKey: 'delivery-proof',
    templateVersion: 1,
    recipient: { email: recipientEmail, displayName: 'Fictional Recipient' },
    payload: { proof: 'mailpit-local-proof' },
    idempotencyKey: 'smtp-verification:delivery-proof:v1',
    state: 'pending',
    attemptCount: 0,
    availableAt: now,
    createdAt: now,
  }
  const deliveryStore = createInMemoryNotificationDeliveryStore([request])
  const templates = createNotificationTemplateRegistry([
    defineNotificationTemplate({
      featureKey: 'smtp-verification',
      key: 'delivery-proof',
      version: 1,
      payloadSchema: z
        .object({ proof: z.literal('mailpit-local-proof') })
        .strict(),
      render: () => ({ subject, text: textBody, html: htmlBody }),
    }),
  ])

  try {
    const result = await deliverNotification({
      requestId,
      now,
      municipality: {
        id: municipalityId,
        title: 'Тестова громада',
        canonicalBaseUrl: 'http://test.dosvit.localhost',
      },
      messageIdDomain: smtpConfig.messageIdDomain,
      store: deliveryStore.store,
      templates,
      transport: createSmtpNotificationTransport(smtpConfig),
    })
    if (result.kind !== 'delivered') {
      const errorCode = 'errorCode' in result ? ` (${result.errorCode})` : ''
      throw new Error(
        `Expected delivered state, received ${result.kind}${errorCode}.`,
      )
    }
    if (deliveryStore.get(requestId)?.state !== 'delivered') {
      throw new Error('The notification store did not commit delivered state.')
    }

    const message = await waitForLatestMessage(baseUrl)
    const actualMessageId = message.MessageID.replace(/^<|>$/gu, '')
    const expectedId = expectedMessageId(requestId, smtpConfig.messageIdDomain)
    if (actualMessageId !== expectedId) {
      throw new Error('Mailpit received an unexpected stable Message-ID.')
    }
    if (message.Subject !== subject) {
      throw new Error('Mailpit received an unexpected subject.')
    }
    if (
      message.To.length !== 1 ||
      message.To[0]?.Address.toLowerCase() !== recipientEmail
    ) {
      throw new Error('Mailpit received an unexpected recipient envelope.')
    }
    if (message.Text.trim() !== textBody || message.HTML.trim() !== htmlBody) {
      throw new Error('Mailpit received unexpected rendered content.')
    }

    console.info(
      JSON.stringify({
        check: 'notification-smtp-delivery',
        messageId: expectedId,
        requestId,
        state: 'delivered',
      }),
    )
  } finally {
    await deleteAllMessages(baseUrl)
  }
}

if (import.meta.main) await verifyLocalSmtpDelivery()
