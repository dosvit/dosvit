import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { deliverNotification } from './delivery'
import type { NotificationRequest } from './model'
import {
  createNotificationTemplateRegistry,
  defineNotificationTemplate,
  escapeNotificationHtml,
} from './template'
import {
  createCaptureNotificationTransport,
  createInMemoryNotificationDeliveryStore,
} from './testing'

const municipality = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Вигадана тестова громада',
  canonicalBaseUrl: 'https://test-hromada.dosvit.localhost',
} as const

const requestId = '22222222-2222-4222-8222-222222222222'
const createdAt = new Date('2026-07-31T10:00:00.000Z')

const request = (
  overrides?: Partial<NotificationRequest>,
): NotificationRequest => ({
  id: requestId,
  municipalityId: municipality.id,
  featureKey: 'petitions',
  templateKey: 'petition-published',
  templateVersion: 1,
  recipient: {
    email: 'citizen@example.test',
    displayName: 'Тестова користувачка',
  },
  payload: {
    number: 'ПЕТ-0001',
    publicPath: '/petitions/pet-0001',
  },
  idempotencyKey: 'petition:published:event-1',
  state: 'pending',
  attemptCount: 0,
  availableAt: createdAt,
  createdAt,
  ...overrides,
})

const petitionPublished = defineNotificationTemplate({
  featureKey: 'petitions',
  key: 'petition-published',
  version: 1,
  payloadSchema: z
    .object({
      number: z.string().min(1).max(100),
      publicPath: z.string().startsWith('/').max(500),
    })
    .strict(),
  render: ({ municipality: context, payload }) => {
    const url = new URL(payload.publicPath, context.canonicalBaseUrl).toString()
    return {
      subject: `Петицію ${payload.number} опубліковано`,
      text: `Петицію опубліковано на сайті ${context.title}: ${url}`,
      html: `<p>Петицію <strong>${escapeNotificationHtml(payload.number)}</strong> опубліковано.</p><p><a href="${escapeNotificationHtml(url)}">Переглянути</a></p>`,
    }
  },
})

const templates = createNotificationTemplateRegistry([petitionPublished])

describe('notification delivery', () => {
  it('renders and captures one idempotent feature-owned notification', async () => {
    const memory = createInMemoryNotificationDeliveryStore([request()])
    const capture = createCaptureNotificationTransport()

    await expect(
      deliverNotification({
        requestId,
        now: createdAt,
        municipality,
        messageIdDomain: 'notifications.example.test',
        store: memory.store,
        templates,
        transport: capture.transport,
      }),
    ).resolves.toEqual({
      kind: 'delivered',
      attemptCount: 1,
      requestId,
    })

    expect(capture.captures).toHaveLength(1)
    expect(capture.captures[0]).toMatchObject({
      messageId:
        '<dosvit-b454f82c5857ebabf342b7258e5cf7def78b7cd9@notifications.example.test>',
      recipient: { email: 'citizen@example.test' },
      subject: 'Петицію ПЕТ-0001 опубліковано',
    })
    expect(capture.captures[0]?.html).toContain(
      'https://test-hromada.dosvit.localhost/petitions/pet-0001',
    )

    await expect(
      deliverNotification({
        requestId,
        now: new Date('2026-07-31T10:01:00.000Z'),
        municipality,
        messageIdDomain: 'notifications.example.test',
        store: memory.store,
        templates,
        transport: capture.transport,
      }),
    ).resolves.toEqual({ kind: 'delivered', requestId })
    expect(capture.captures).toHaveLength(1)
  })

  it('schedules a bounded retry for temporary transport failure', async () => {
    const memory = createInMemoryNotificationDeliveryStore([request()])
    let calls = 0
    const capture = createCaptureNotificationTransport({
      fail: () => {
        calls += 1
        return calls === 1
          ? { code: 'smtp-unavailable', retryable: true }
          : undefined
      },
    })

    await expect(
      deliverNotification({
        requestId,
        now: createdAt,
        municipality,
        messageIdDomain: 'notifications.example.test',
        store: memory.store,
        templates,
        transport: capture.transport,
      }),
    ).resolves.toEqual({
      kind: 'retry-scheduled',
      attemptCount: 1,
      errorCode: 'smtp-unavailable',
      requestId,
      retryAt: new Date('2026-07-31T10:01:00.000Z'),
    })
    expect(memory.get(requestId)).toMatchObject({
      state: 'pending',
      attemptCount: 1,
      availableAt: new Date('2026-07-31T10:01:00.000Z'),
    })

    await expect(
      deliverNotification({
        requestId,
        now: new Date('2026-07-31T10:00:30.000Z'),
        municipality,
        messageIdDomain: 'notifications.example.test',
        store: memory.store,
        templates,
        transport: capture.transport,
      }),
    ).resolves.toEqual({ kind: 'not-ready', requestId })

    await expect(
      deliverNotification({
        requestId,
        now: new Date('2026-07-31T10:01:00.000Z'),
        municipality,
        messageIdDomain: 'notifications.example.test',
        store: memory.store,
        templates,
        transport: capture.transport,
      }),
    ).resolves.toMatchObject({ kind: 'delivered', attemptCount: 2 })
    expect(capture.captures).toHaveLength(1)
  })

  it('records permanent provider and template failures without exposing content', async () => {
    const providerMemory = createInMemoryNotificationDeliveryStore([request()])
    const rejected = createCaptureNotificationTransport({
      fail: () => ({ code: 'smtp-permanent-rejection', retryable: false }),
    })
    const providerResult = await deliverNotification({
      requestId,
      now: createdAt,
      municipality,
      messageIdDomain: 'notifications.example.test',
      store: providerMemory.store,
      templates,
      transport: rejected.transport,
    })
    expect(providerResult).toEqual({
      kind: 'permanently-failed',
      attemptCount: 1,
      errorCode: 'smtp-permanent-rejection',
      requestId,
      retryAt: null,
    })
    expect(JSON.stringify(providerResult)).not.toContain('citizen@example.test')
    expect(providerMemory.get(requestId)).toMatchObject({ state: 'failed' })

    const templateMemory = createInMemoryNotificationDeliveryStore([
      request({ templateVersion: 2 }),
    ])
    const capture = createCaptureNotificationTransport()
    await expect(
      deliverNotification({
        requestId,
        now: createdAt,
        municipality,
        messageIdDomain: 'notifications.example.test',
        store: templateMemory.store,
        templates,
        transport: capture.transport,
      }),
    ).resolves.toMatchObject({
      kind: 'permanently-failed',
      errorCode: 'template-or-delivery-error',
    })
    expect(capture.captures).toHaveLength(0)
  })

  it('propagates receipt persistence failure without recording a false provider failure', async () => {
    const memory = createInMemoryNotificationDeliveryStore([request()])
    const markFailed = vi.fn(memory.store.markFailed)
    const capture = createCaptureNotificationTransport()

    await expect(
      deliverNotification({
        requestId,
        now: createdAt,
        municipality,
        messageIdDomain: 'notifications.example.test',
        store: {
          ...memory.store,
          markDelivered: async () => {
            throw new Error('simulated commit loss')
          },
          markFailed,
        },
        templates,
        transport: capture.transport,
      }),
    ).rejects.toThrow(/simulated commit loss/u)

    expect(capture.captures).toHaveLength(1)
    expect(markFailed).not.toHaveBeenCalled()
    expect(memory.get(requestId)).toMatchObject({ state: 'processing' })
  })

  it('returns the active lease deadline so a durable worker can wait', async () => {
    const memory = createInMemoryNotificationDeliveryStore([request()])
    const leaseUntil = new Date('2026-07-31T10:05:00.000Z')
    await memory.store.lease({ requestId, now: createdAt, leaseUntil })

    await expect(
      deliverNotification({
        requestId,
        now: new Date('2026-07-31T10:01:00.000Z'),
        municipality,
        messageIdDomain: 'notifications.example.test',
        store: memory.store,
        templates,
        transport: createCaptureNotificationTransport().transport,
      }),
    ).resolves.toEqual({ kind: 'busy', requestId, retryAt: leaseUntil })
  })

  it('rejects duplicate templates and escapes controlled HTML values', () => {
    expect(() =>
      createNotificationTemplateRegistry([
        petitionPublished,
        petitionPublished,
      ]),
    ).toThrow(/Duplicate notification template/u)
    expect(escapeNotificationHtml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;')
  })

  it('requires a positive bounded capture count', () => {
    expect(() =>
      createCaptureNotificationTransport({ maximumCaptures: 0 }),
    ).toThrow(/positive integer/u)
  })
})
