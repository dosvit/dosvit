import type { MunicipalityDatabaseRuntime } from '@dosvit/database/runtime'
import type { JobsNotificationRequestStore } from '@dosvit/jobs-feature/server'
import type { NotificationRequestDraft } from '@dosvit/notification-delivery'
import { describe, expect, it, vi } from 'vitest'

import {
  createRuntimeJobsNotificationOperations,
  type JobsNotificationIntentSource,
} from './jobs-notification-operations'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const intentId = '20000000-0000-4000-8000-000000000001'
const now = new Date('2026-08-01T09:00:00.000Z')

const municipality = (enabled: boolean) => ({
  id: municipalityId,
  key: 'test-hromada',
  name: 'Вигадана тестова громада',
  shortName: 'Тестова громада',
  regionName: 'Тестова область',
  timezone: 'Europe/Kyiv',
  theme: 'default',
  defaultFeatureKey: 'landing',
  logtoOrganizationId: null,
  menuEnabled: true,
  hostname: 'test-hromada.example.test',
  enabledFeatures: enabled
    ? [{ key: 'jobs', navigationEnabled: true, navigationOrder: 1 }]
    : [],
  databaseRoute: {
    municipalityId,
    clusterKey: 'test',
    databaseName: 'test',
    databaseRole: 'test',
  },
})

const createRuntime = (enabled: boolean) =>
  ({
    resolveReadyMunicipalityById: vi.fn(async () => municipality(enabled)),
    listReadyMunicipalities: vi.fn(async () => [municipality(enabled)]),
    withTenantDatabase: vi.fn(async (_municipality, operation) =>
      operation({} as never),
    ),
  }) as unknown as MunicipalityDatabaseRuntime

const createSource = () =>
  ({
    scheduleDueReminders: vi.fn<
      JobsNotificationIntentSource['scheduleDueReminders']
    >(async () => 1),
    reconcileReminderOutcomes: vi.fn<
      JobsNotificationIntentSource['reconcileReminderOutcomes']
    >(async () => ({ delivered: 1, failed: 0 })),
    listDispatchable: vi.fn<JobsNotificationIntentSource['listDispatchable']>(
      async () => ({
        intents: [
          {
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
            ],
            availableAt: now,
            createdAt: now,
          },
        ],
        nextCursor: null,
      }),
    ),
  }) satisfies JobsNotificationIntentSource

const createMemoryStore = () => {
  const requests = new Map<string, ReturnType<typeof requestFromDraft>>()
  const requestFromDraft = (draft: NotificationRequestDraft) => ({
    ...draft,
    id: draft.id ?? crypto.randomUUID(),
    state: 'pending' as const,
    attemptCount: 0,
  })
  const store = {
    enqueue: vi.fn(async (draft: NotificationRequestDraft) => {
      const request = requestFromDraft(draft)
      const existing = requests.get(request.id)
      if (existing) return existing
      requests.set(request.id, request)
      return request
    }),
  } satisfies JobsNotificationRequestStore
  return { requests, store }
}

describe('runtime Jobs notification reconciliation', () => {
  it('schedules reminders, reconciles outcomes, and returns only opaque dispatch data', async () => {
    const runtime = createRuntime(true)
    const source = createSource()
    const { requests, store } = createMemoryStore()
    const operations = createRuntimeJobsNotificationOperations({
      runtime,
      source,
      createStore: () => store,
    })

    const result = await operations.reconcileMunicipality({
      municipalityId,
      now,
    })

    expect(result).toMatchObject({
      kind: 'reconciled',
      municipalityId,
      scheduledReminders: 1,
      deliveredReminders: 1,
      failedReminders: 0,
      inspectedIntents: 1,
      dispatches: [
        {
          municipalityId,
          requestId: intentId,
          idempotencyKey: `jobs-outbox:${intentId}`,
        },
      ],
    })
    expect(source.scheduleDueReminders).toHaveBeenCalledOnce()
    expect(source.reconcileReminderOutcomes).toHaveBeenCalledOnce()
    expect(requests).toHaveLength(1)
    expect(JSON.stringify(result)).not.toContain('jobs@example.test')
    expect(JSON.stringify(result)).not.toContain('Головний спеціаліст')
  })

  it('does not open a tenant database or inspect Jobs rows while disabled', async () => {
    const runtime = createRuntime(false)
    const source = createSource()
    const createStore = vi.fn(() => createMemoryStore().store)
    const operations = createRuntimeJobsNotificationOperations({
      runtime,
      source,
      createStore,
    })

    await expect(
      operations.reconcileMunicipality({ municipalityId, now }),
    ).resolves.toEqual({
      kind: 'feature-disabled',
      municipalityId,
      scheduledReminders: 0,
      deliveredReminders: 0,
      failedReminders: 0,
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      dispatches: [],
    })
    expect(runtime.withTenantDatabase).not.toHaveBeenCalled()
    expect(source.scheduleDueReminders).not.toHaveBeenCalled()
    expect(source.listDispatchable).not.toHaveBeenCalled()
    expect(createStore).not.toHaveBeenCalled()
  })

  it('revisits a pending request without creating another durable identity', async () => {
    const runtime = createRuntime(true)
    const source = createSource()
    source.scheduleDueReminders.mockResolvedValue(0)
    source.reconcileReminderOutcomes.mockResolvedValue({
      delivered: 0,
      failed: 0,
    })
    const { requests, store } = createMemoryStore()
    const operations = createRuntimeJobsNotificationOperations({
      runtime,
      source,
      createStore: () => store,
    })

    const first = await operations.reconcileMunicipality({
      municipalityId,
      now,
    })
    const repaired = await operations.reconcileMunicipality({
      municipalityId,
      now,
    })

    expect(requests).toHaveLength(1)
    expect(repaired.dispatches).toEqual(first.dispatches)
  })
})
