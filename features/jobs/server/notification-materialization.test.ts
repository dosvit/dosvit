import type {
  NotificationRequest,
  NotificationRequestDraft,
} from '@dosvit/notification-delivery'
import { describe, expect, it, vi } from 'vitest'

import {
  type JobsNotificationMaterializationIntent,
  type JobsNotificationRequestStore,
  materializeJobsNotificationIntents,
  resolveJobsNotificationRecipient,
} from './notification-materialization'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const intentId = '20000000-0000-4000-8000-000000000001'
const now = new Date('2026-08-01T09:00:00.000Z')

const intent = (
  overrides: Partial<JobsNotificationMaterializationIntent> = {},
): JobsNotificationMaterializationIntent => ({
  id: intentId,
  templateKey: 'jobs-new-application',
  vacancyTitle: 'Головний спеціаліст',
  publicPath: '/jobs/show/30000000-0000-4000-8000-000000000001',
  existingRequestId: null,
  recipientCandidates: [
    {
      displayName: 'Відділ кадрів',
      emails: ['jobs@example.test'],
    },
    {
      displayName: 'Міська рада',
      emails: ['owner@example.test'],
    },
  ],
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
    store: { enqueue } satisfies JobsNotificationRequestStore,
  }
}

describe('Jobs notification outbox materialization', () => {
  it('uses the explicit contact before owner and creates a minimal shared request', async () => {
    const { requests, store } = createMemoryStore()

    const result = await materializeJobsNotificationIntents({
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
          idempotencyKey: `jobs-outbox:${intentId}`,
        },
      ],
    })
    expect(requests.get(intentId)).toMatchObject({
      featureKey: 'jobs',
      templateKey: 'jobs-new-application',
      templateVersion: 1,
      recipient: {
        email: 'jobs@example.test',
        displayName: 'Відділ кадрів',
      },
      payload: {
        vacancyTitle: 'Головний спеціаліст',
        publicPath: '/jobs/show/30000000-0000-4000-8000-000000000001',
      },
      idempotencyKey: `jobs-outbox:${intentId}`,
    })
    expect(JSON.stringify(requests.get(intentId))).not.toContain('resume')
  })

  it('falls back through invalid contact addresses to the owner', () => {
    expect(
      resolveJobsNotificationRecipient([
        { displayName: 'Контакт', emails: ['invalid'] },
        { displayName: 'Власник', emails: ['OWNER@EXAMPLE.TEST'] },
      ]),
    ).toEqual({
      email: 'owner@example.test',
      displayName: 'Власник',
    })
  })

  it('retains unresolved and unsupported intents without enqueueing', async () => {
    const { requests, store } = createMemoryStore()
    const result = await materializeJobsNotificationIntents({
      municipalityId,
      featureEnabled: true,
      intents: [
        intent({ recipientCandidates: [] }),
        intent({
          id: '20000000-0000-4000-8000-000000000002',
          templateKey: 'jobs-unknown',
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

  it('republishes an existing request without resolving mutable contacts', async () => {
    const { store } = createMemoryStore()
    const result = await materializeJobsNotificationIntents({
      municipalityId,
      featureEnabled: true,
      intents: [
        intent({ existingRequestId: intentId, recipientCandidates: [] }),
      ],
      now,
      store,
    })

    expect(result.dispatches).toEqual([
      {
        municipalityId,
        requestId: intentId,
        idempotencyKey: `jobs-outbox:${intentId}`,
      },
    ])
    expect(store.enqueue).not.toHaveBeenCalled()
  })

  it('does no work while Jobs is disabled', async () => {
    const { requests, store } = createMemoryStore()
    const result = await materializeJobsNotificationIntents({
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
