import type {
  NotificationRequest,
  NotificationRequestDraft,
} from '@dosvit/notification-delivery'
import { describe, expect, it, vi } from 'vitest'

import {
  materializePetitionNotificationIntents,
  type PetitionNotificationMaterializationIntent,
  type PetitionNotificationRequestStore,
} from './notification-materialization'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const intentId = '20000000-0000-4000-8000-000000000001'
const petitionId = '30000000-0000-4000-8000-000000000001'
const now = new Date('2026-08-01T09:00:00.000Z')

const intent = (
  overrides: Partial<PetitionNotificationMaterializationIntent> = {},
): PetitionNotificationMaterializationIntent => ({
  id: intentId,
  petitionId,
  petitionNumber: 17,
  templateKey: 'petition-published',
  existingRequestId: null,
  recipient: {
    email: 'citizen@example.test',
    displayName: 'Тестова громадянка',
  },
  publicPath: `/petitions/show/${petitionId}`,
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
  return {
    requests,
    store: { enqueue } satisfies PetitionNotificationRequestStore,
  }
}

describe('Petitions notification outbox materialization', () => {
  it('creates the version-1 shared request from the explicit citizen intent', async () => {
    const { requests, store } = createMemoryStore()

    const result = await materializePetitionNotificationIntents({
      municipalityId,
      featureEnabled: true,
      intents: [intent()],
      now,
      store,
    })

    expect(result).toEqual({
      kind: 'reconciled',
      inspectedIntents: 1,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      dispatches: [
        {
          municipalityId,
          requestId: intentId,
          idempotencyKey: `petition-outbox:${intentId}`,
        },
      ],
    })
    expect(requests.get(intentId)).toMatchObject({
      id: intentId,
      featureKey: 'petitions',
      templateKey: 'petition-published',
      templateVersion: 1,
      recipient: {
        email: 'citizen@example.test',
        displayName: 'Тестова громадянка',
      },
      payload: {
        number: '17',
        publicPath: `/petitions/show/${petitionId}`,
      },
      idempotencyKey: `petition-outbox:${intentId}`,
    })
  })

  it('retains null and invalid municipality-local recipients without enqueueing', async () => {
    const { requests, store } = createMemoryStore()
    const nullRecipient = intent({ recipient: null })
    const invalidRecipient = intent({
      id: '20000000-0000-4000-8000-000000000002',
      recipient: { email: 'not-an-email', displayName: null },
    })

    const result = await materializePetitionNotificationIntents({
      municipalityId,
      featureEnabled: true,
      intents: [nullRecipient, invalidRecipient],
      now,
      store,
    })

    expect(result).toMatchObject({
      kind: 'reconciled',
      inspectedIntents: 2,
      unresolvedRecipients: 2,
      dispatches: [],
    })
    expect(requests).toHaveLength(0)
    expect(nullRecipient.recipient).toBeNull()
  })

  it('is a durable no-op when the same outbox intent is reconciled again', async () => {
    const { requests, store } = createMemoryStore()
    const reconcile = () =>
      materializePetitionNotificationIntents({
        municipalityId,
        featureEnabled: true,
        intents: [intent()],
        now,
        store,
      })

    const first = await reconcile()
    const second = await reconcile()

    expect(requests).toHaveLength(1)
    expect(second.dispatches).toEqual(first.dispatches)
    expect(store.enqueue).toHaveBeenCalledTimes(2)
  })

  it('republishes an existing pending request without resolving mutable profile data again', async () => {
    const { store } = createMemoryStore()

    const result = await materializePetitionNotificationIntents({
      municipalityId,
      featureEnabled: true,
      intents: [
        intent({
          existingRequestId: intentId,
          recipient: null,
          publicPath: null,
        }),
      ],
      now,
      store,
    })

    expect(result.dispatches).toEqual([
      {
        municipalityId,
        requestId: intentId,
        idempotencyKey: `petition-outbox:${intentId}`,
      },
    ])
    expect(store.enqueue).not.toHaveBeenCalled()
  })

  it('does not inspect or enqueue intents while Petitions is disabled', async () => {
    const { requests, store } = createMemoryStore()

    const result = await materializePetitionNotificationIntents({
      municipalityId,
      featureEnabled: false,
      intents: [intent()],
      now,
      store,
    })

    expect(result).toEqual({
      kind: 'feature-disabled',
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      dispatches: [],
    })
    expect(requests).toHaveLength(0)
    expect(store.enqueue).not.toHaveBeenCalled()
  })
})
