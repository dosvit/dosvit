import {
  createNotificationTemplateRegistry,
  deliverNotification,
} from '@dosvit/notification-delivery'
import {
  createCaptureNotificationTransport,
  createInMemoryNotificationDeliveryStore,
} from '@dosvit/notification-delivery/testing'
import { describe, expect, it } from 'vitest'

import {
  appealsNotificationPayloadSchema,
  appealsNotificationTemplates,
} from './notification-templates'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const requestId = '20000000-0000-4000-8000-000000000001'
const appealId = '30000000-0000-4000-8000-000000000001'
const now = new Date('2026-08-01T09:00:00.000Z')

describe('Appeals notification templates', () => {
  it('registers every generated workflow key with a strict PII-free payload', () => {
    const registry = createNotificationTemplateRegistry(
      appealsNotificationTemplates,
    )

    expect(registry.identities).toEqual([
      'appeals:appeal-status-action-required:v1',
      'appeals:appeal-status-in-review:v1',
      'appeals:appeal-status-legacy-other:v1',
      'appeals:appeal-status-rejected:v1',
      'appeals:appeal-status-resolved:v1',
      'appeals:appeal-status-submitted:v1',
      'appeals:appeal-submitted:v1',
    ])
    expect(
      appealsNotificationPayloadSchema.safeParse({
        number: 'ЗВ-000017',
        detailPath: `/appeals/list/${appealId}`,
        responseBody: 'private response',
      }).success,
    ).toBe(false)
    expect(
      appealsNotificationPayloadSchema.safeParse({
        number: 'ЗВ-000017',
        detailPath: `/admin/application/appeals/edit/${appealId}`,
      }).success,
    ).toBe(false)
  })

  it('delivers escaped municipality-aware owner copy through the shared transport boundary', async () => {
    const request = {
      id: requestId,
      municipalityId,
      featureKey: 'appeals',
      templateKey: 'appeal-status-resolved',
      templateVersion: 1,
      recipient: {
        email: 'citizen@example.test',
        displayName: 'Тестова громадянка',
      },
      payload: {
        number: 'ЗВ-<17>',
        detailPath: `/appeals/list/${appealId}`,
      },
      idempotencyKey: `appeals-delivery:${requestId}`,
      state: 'pending' as const,
      attemptCount: 0,
      availableAt: now,
      createdAt: now,
    }
    const deliveryStore = createInMemoryNotificationDeliveryStore([request])
    const capture = createCaptureNotificationTransport()

    await expect(
      deliverNotification({
        requestId,
        now,
        municipality: {
          id: municipalityId,
          title: 'Вигадана <громада>',
          canonicalBaseUrl: 'https://test-hromada.example.test',
        },
        messageIdDomain: 'notifications.example.test',
        store: deliveryStore.store,
        templates: createNotificationTemplateRegistry(
          appealsNotificationTemplates,
        ),
        transport: capture.transport,
      }),
    ).resolves.toMatchObject({ kind: 'delivered', requestId })

    expect(capture.captures).toHaveLength(1)
    expect(capture.captures[0]?.recipient.email).toBe('citizen@example.test')
    expect(capture.captures[0]?.html).toContain('ЗВ-&lt;17&gt;')
    expect(capture.captures[0]?.html).toContain(
      `https://test-hromada.example.test/appeals/list/${appealId}`,
    )
    expect(capture.captures[0]?.html).not.toContain('<громада>')
  })
})
