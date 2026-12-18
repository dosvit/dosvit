import type {
  NotificationRequest,
  NotificationRequestDraft,
} from '@dosvit/notification-delivery'
import { describe, expect, it, vi } from 'vitest'

import {
  materializeSurveyNotificationIntents,
  type SurveyNotificationMaterializationIntent,
  type SurveyNotificationRequestStore,
} from './notification-materialization'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const intentId = '20000000-0000-4000-8000-000000000001'
const surveyId = '30000000-0000-4000-8000-000000000001'
const now = new Date('2026-08-01T09:00:00.000Z')

const intent = (
  overrides: Partial<SurveyNotificationMaterializationIntent> = {},
): SurveyNotificationMaterializationIntent => ({
  id: intentId,
  revision: 0,
  kind: 'finished',
  surveyId,
  surveyTitle: 'Опитування громади',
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
    store: { enqueue } satisfies SurveyNotificationRequestStore,
  }
}

describe('Survey notification outbox materialization', () => {
  it.each([
    ['opened', 'survey-opened'],
    ['finished', 'survey-finished'],
    ['comment-reply', 'survey-comment-reply'],
  ] as const)(
    'maps %s intents to the feature-owned template',
    async (kind, templateKey) => {
      const { requests, store } = createMemoryStore()

      const result = await materializeSurveyNotificationIntents({
        municipalityId,
        featureEnabled: true,
        intents: [intent({ kind })],
        now,
        store,
      })

      expect(result).toMatchObject({
        kind: 'reconciled',
        inspectedIntents: 1,
        unresolvedRecipients: 0,
        dispatches: [
          {
            municipalityId,
            requestId: intentId,
            idempotencyKey: `survey-delivery:${intentId}`,
          },
        ],
        acknowledgementTargets: [{ id: intentId, revision: 0 }],
      })
      expect(requests.get(intentId)).toMatchObject({
        id: intentId,
        featureKey: 'survey',
        templateKey,
        templateVersion: 1,
        payload: {
          title: 'Опитування громади',
          publicPath: `/survey/show/${surveyId}`,
        },
        idempotencyKey: `survey-intent:${intentId}`,
      })
    },
  )

  it('deduplicates repair scans and republishes a pending request without profile rereads', async () => {
    const { requests, store } = createMemoryStore()
    const reconcile = () =>
      materializeSurveyNotificationIntents({
        municipalityId,
        featureEnabled: true,
        intents: [intent()],
        now,
        store,
      })

    const first = await reconcile()
    const repaired = await reconcile()
    const existing = await materializeSurveyNotificationIntents({
      municipalityId,
      featureEnabled: true,
      intents: [
        intent({
          existingRequestState: 'pending',
          recipient: null,
          surveyTitle: '',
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

  it('retains unresolved recipients, but acknowledges already-terminal requests', async () => {
    const { store } = createMemoryStore()
    const unresolvedId = '20000000-0000-4000-8000-000000000002'
    const terminalId = '20000000-0000-4000-8000-000000000003'

    const result = await materializeSurveyNotificationIntents({
      municipalityId,
      featureEnabled: true,
      intents: [
        intent({ id: unresolvedId, recipient: null }),
        intent({
          id: terminalId,
          revision: 4,
          existingRequestState: 'delivered',
        }),
      ],
      now,
      store,
    })

    expect(result).toMatchObject({
      unresolvedRecipients: 1,
      terminalRequests: 1,
      dispatches: [],
      acknowledgementTargets: [{ id: terminalId, revision: 4 }],
    })
    expect(store.enqueue).not.toHaveBeenCalled()
  })

  it('does not inspect or expose intent content while Survey is disabled', async () => {
    const { store } = createMemoryStore()

    const result = await materializeSurveyNotificationIntents({
      municipalityId,
      featureEnabled: false,
      intents: [intent({ surveyTitle: 'PRIVATE TITLE' })],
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
