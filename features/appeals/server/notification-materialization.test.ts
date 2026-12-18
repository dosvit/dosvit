import type {
  NotificationRequest,
  NotificationRequestDraft,
} from '@dosvit/notification-delivery'
import { describe, expect, it, vi } from 'vitest'

import {
  type AppealsNotificationMaterializationIntent,
  type AppealsNotificationRequestStore,
  materializeAppealsNotificationIntents,
} from './notification-materialization'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const deliveryId = '20000000-0000-4000-8000-000000000001'
const appealId = '30000000-0000-4000-8000-000000000001'
const now = new Date('2026-08-01T09:00:00.000Z')

const intent = (
  overrides: Partial<AppealsNotificationMaterializationIntent> = {},
): AppealsNotificationMaterializationIntent => ({
  id: deliveryId,
  appealId,
  appealNumber: 'ЗВ-000017',
  templateKey: 'appeal-status-in-review',
  existingRequestId: null,
  existingRequestState: null,
  recipient: {
    email: 'citizen@example.test',
    displayName: 'Тестова громадянка',
  },
  detailPath: `/appeals/list/${appealId}`,
  availableAt: new Date('2026-08-01T08:55:00.000Z'),
  createdAt: new Date('2026-08-01T08:55:00.000Z'),
  ...overrides,
})

const requestFromDraft = (draft: NotificationRequestDraft) => ({
  ...draft,
  id: draft.id ?? crypto.randomUUID(),
  state: 'pending' as const,
  attemptCount: 0,
})

const createMemoryStore = () => {
  const requests = new Map<string, NotificationRequest>()
  const enqueue = vi.fn(async (draft: NotificationRequestDraft) => {
    const request = requestFromDraft(draft)
    const existing = requests.get(request.id)
    if (existing) return existing
    requests.set(request.id, request)
    return request
  })
  const retry = vi.fn(async (requestId: string, retryAt: Date) => {
    const existing = requests.get(requestId)
    if (!existing || existing.state === 'delivered') return false
    requests.set(requestId, {
      ...existing,
      state: 'pending',
      availableAt: retryAt,
    })
    return true
  })
  return {
    requests,
    store: { enqueue, retry } satisfies AppealsNotificationRequestStore,
  }
}

describe('Appeals notification delivery materialization', () => {
  it('creates one immutable shared request for the explicit Appeal owner', async () => {
    const { requests, store } = createMemoryStore()

    const result = await materializeAppealsNotificationIntents({
      municipalityId,
      featureEnabled: true,
      intents: [intent()],
      now,
      store,
    })

    expect(result).toMatchObject({
      kind: 'reconciled',
      inspectedIntents: 1,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      retriedRequests: 0,
      dispatches: [
        {
          municipalityId,
          requestId: deliveryId,
          idempotencyKey: `appeals-delivery:${deliveryId}`,
        },
      ],
    })
    expect(requests.get(deliveryId)).toMatchObject({
      id: deliveryId,
      featureKey: 'appeals',
      templateKey: 'appeal-status-in-review',
      templateVersion: 1,
      recipient: {
        email: 'citizen@example.test',
        displayName: 'Тестова громадянка',
      },
      payload: {
        number: 'ЗВ-000017',
        detailPath: `/appeals/list/${appealId}`,
      },
      idempotencyKey: `appeals-delivery:${deliveryId}`,
    })
    expect(JSON.stringify(result)).not.toContain('citizen@example.test')
  })

  it('retains unresolved owners and unsupported templates without guessing staff', async () => {
    const { requests, store } = createMemoryStore()

    const result = await materializeAppealsNotificationIntents({
      municipalityId,
      featureEnabled: true,
      intents: [
        intent({ recipient: null }),
        intent({
          id: '20000000-0000-4000-8000-000000000002',
          templateKey: 'appeal-unknown',
        }),
      ],
      now,
      store,
    })

    expect(result).toMatchObject({
      unresolvedRecipients: 1,
      unsupportedTemplates: 1,
      dispatches: [],
    })
    expect(requests).toHaveLength(0)
  })

  it('re-emits an existing pending request without re-reading mutable recipient data', async () => {
    const { store } = createMemoryStore()

    const result = await materializeAppealsNotificationIntents({
      municipalityId,
      featureEnabled: true,
      intents: [
        intent({
          existingRequestId: deliveryId,
          existingRequestState: 'pending',
          recipient: null,
        }),
      ],
      now,
      store,
    })

    expect(result.dispatches).toEqual([
      {
        municipalityId,
        requestId: deliveryId,
        idempotencyKey: `appeals-delivery:${deliveryId}`,
      },
    ])
    expect(store.enqueue).not.toHaveBeenCalled()
    expect(store.retry).not.toHaveBeenCalled()
  })

  it('reopens the matching shared terminal request after an authorized admin retry', async () => {
    const { requests, store } = createMemoryStore()
    requests.set(deliveryId, {
      ...requestFromDraft({
        id: deliveryId,
        municipalityId,
        featureKey: 'appeals',
        templateKey: 'appeal-status-in-review',
        templateVersion: 1,
        recipient: {
          email: 'citizen@example.test',
          displayName: 'Тестова громадянка',
        },
        payload: {
          number: 'ЗВ-000017',
          detailPath: `/appeals/list/${appealId}`,
        },
        idempotencyKey: `appeals-delivery:${deliveryId}`,
        availableAt: now,
        createdAt: now,
      }),
      state: 'failed',
      attemptCount: 3,
    })

    const result = await materializeAppealsNotificationIntents({
      municipalityId,
      featureEnabled: true,
      intents: [
        intent({
          existingRequestId: deliveryId,
          existingRequestState: 'failed',
          recipient: null,
        }),
      ],
      now,
      store,
    })

    expect(result.retriedRequests).toBe(1)
    expect(store.retry).toHaveBeenCalledWith(deliveryId, now)
    expect(requests.get(deliveryId)?.state).toBe('pending')
  })

  it('does not inspect municipality data while Appeals is disabled', async () => {
    const { store } = createMemoryStore()

    await expect(
      materializeAppealsNotificationIntents({
        municipalityId,
        featureEnabled: false,
        intents: [intent()],
        now,
        store,
      }),
    ).resolves.toEqual({
      kind: 'feature-disabled',
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      retriedRequests: 0,
      dispatches: [],
    })
    expect(store.enqueue).not.toHaveBeenCalled()
    expect(store.retry).not.toHaveBeenCalled()
  })
})
