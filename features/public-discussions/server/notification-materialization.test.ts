import type {
  NotificationRequest,
  NotificationRequestDraft,
} from '@dosvit/notification-delivery'
import { describe, expect, it, vi } from 'vitest'

import {
  materializePublicDiscussionsNotificationIntents,
  type PublicDiscussionsNotificationMaterializationIntent,
  type PublicDiscussionsNotificationRequestStore,
} from './notification-materialization'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const intentId = '20000000-0000-4000-8000-000000000001'
const actId = '30000000-0000-4000-8000-000000000001'
const now = new Date('2026-08-01T09:00:00.000Z')

const intent = (
  overrides: Partial<PublicDiscussionsNotificationMaterializationIntent> = {},
): PublicDiscussionsNotificationMaterializationIntent => ({
  id: intentId,
  revision: 0,
  kind: 'closed',
  actId,
  actTitle: 'Громадське обговорення',
  recipient: {
    email: 'citizen@example.test',
    displayName: 'Тестова громадянка',
  },
  existingRequestState: null,
  availableAt: new Date('2026-08-01T08:55:00.000Z'),
  createdAt: new Date('2026-08-01T08:55:00.000Z'),
  ...overrides,
})

const createMemoryStore = () => {
  const requests = new Map<string, NotificationRequest>()
  const enqueue = vi.fn(async (draft: NotificationRequestDraft) => {
    const request = {
      ...draft,
      id: draft.id ?? crypto.randomUUID(),
      state: 'pending' as const,
      attemptCount: 0,
    }
    const existing = requests.get(request.id)
    if (existing) return existing
    requests.set(request.id, request)
    return request
  })
  return {
    requests,
    store: { enqueue } satisfies PublicDiscussionsNotificationRequestStore,
  }
}

describe('Public Discussions notification outbox materialization', () => {
  it.each([
    ['opened', 'public-discussions-opened'],
    ['closed', 'public-discussions-closed'],
    ['comment-reply', 'public-discussions-comment-reply'],
  ] as const)(
    'maps %s intents to the feature-owned template',
    async (kind, templateKey) => {
      const { requests, store } = createMemoryStore()

      const result = await materializePublicDiscussionsNotificationIntents({
        municipalityId,
        featureEnabled: true,
        intents: [intent({ kind })],
        now,
        store,
      })

      expect(result).toMatchObject({
        kind: 'reconciled',
        inspectedIntents: 1,
        dispatches: [
          {
            municipalityId,
            requestId: intentId,
            idempotencyKey: `public-discussions-delivery:${intentId}`,
          },
        ],
        acknowledgementTargets: [{ id: intentId, revision: 0 }],
      })
      expect(requests.get(intentId)).toMatchObject({
        id: intentId,
        featureKey: 'public-discussions',
        templateKey,
        templateVersion: 1,
        payload: {
          title: 'Громадське обговорення',
          publicPath: `/public-discussions/show/${actId}`,
        },
        idempotencyKey: `public-discussions-intent:${intentId}`,
      })
    },
  )

  it('deduplicates repair scans and republishes an existing pending request', async () => {
    const { requests, store } = createMemoryStore()
    const reconcile = () =>
      materializePublicDiscussionsNotificationIntents({
        municipalityId,
        featureEnabled: true,
        intents: [intent()],
        now,
        store,
      })

    const first = await reconcile()
    const repaired = await reconcile()
    const existing = await materializePublicDiscussionsNotificationIntents({
      municipalityId,
      featureEnabled: true,
      intents: [
        intent({
          existingRequestState: 'processing',
          recipient: null,
          actTitle: '',
        }),
      ],
      now,
      store,
    })

    expect(requests).toHaveLength(1)
    expect(repaired.dispatches).toEqual(first.dispatches)
    expect(existing.dispatches).toEqual(first.dispatches)
    expect(store.enqueue).toHaveBeenCalledTimes(2)
  })

  it('retains unresolved recipients, but consumes terminal requests safely', async () => {
    const { store } = createMemoryStore()
    const unresolvedId = '20000000-0000-4000-8000-000000000002'
    const terminalId = '20000000-0000-4000-8000-000000000003'

    const result = await materializePublicDiscussionsNotificationIntents({
      municipalityId,
      featureEnabled: true,
      intents: [
        intent({ id: unresolvedId, recipient: null }),
        intent({
          id: terminalId,
          revision: 2,
          existingRequestState: 'suppressed',
        }),
      ],
      now,
      store,
    })

    expect(result).toMatchObject({
      unresolvedRecipients: 1,
      terminalRequests: 1,
      dispatches: [],
      acknowledgementTargets: [{ id: terminalId, revision: 2 }],
    })
    expect(store.enqueue).not.toHaveBeenCalled()
  })

  it('does not inspect or expose content while Public Discussions is disabled', async () => {
    const { store } = createMemoryStore()

    const result = await materializePublicDiscussionsNotificationIntents({
      municipalityId,
      featureEnabled: false,
      intents: [intent({ actTitle: 'PRIVATE TITLE' })],
      now,
      store,
    })

    expect(result).toEqual({
      kind: 'feature-disabled',
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      terminalRequests: 0,
      dispatches: [],
      acknowledgementTargets: [],
    })
    expect(JSON.stringify(result)).not.toContain('PRIVATE TITLE')
    expect(store.enqueue).not.toHaveBeenCalled()
  })
})
