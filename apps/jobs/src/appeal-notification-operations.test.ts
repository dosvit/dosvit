import type { AppealsNotificationRequestStore } from '@dosvit/appeals/server'
import type { MunicipalityDatabaseRuntime } from '@dosvit/database/runtime'
import type {
  NotificationRequest,
  NotificationRequestDraft,
} from '@dosvit/notification-delivery'
import { describe, expect, it, vi } from 'vitest'

import {
  type AppealsNotificationIntentSource,
  createRuntimeAppealsNotificationOperations,
} from './appeal-notification-operations'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const deliveryId = '20000000-0000-4000-8000-000000000001'
const appealId = '30000000-0000-4000-8000-000000000001'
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
    ? [{ key: 'appeals', navigationEnabled: true, navigationOrder: 1 }]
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

const createSource = (
  overrides: Partial<AppealsNotificationIntentSource> = {},
) =>
  ({
    reconcileOutcomes: vi.fn<
      AppealsNotificationIntentSource['reconcileOutcomes']
    >(async () => ({ delivered: 1, failed: 2, cancelled: 3 })),
    listDispatchable: vi.fn<
      AppealsNotificationIntentSource['listDispatchable']
    >(async () => ({
      intents: [
        {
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
          availableAt: now,
          createdAt: now,
        },
      ],
      nextCursor: null,
    })),
    ...overrides,
  }) satisfies AppealsNotificationIntentSource

const createMemoryStore = () => {
  const requests = new Map<string, NotificationRequest>()
  const enqueue = vi.fn(async (draft: NotificationRequestDraft) => {
    const request: NotificationRequest = {
      ...draft,
      id: draft.id ?? crypto.randomUUID(),
      state: 'pending',
      attemptCount: 0,
    }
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

describe('runtime Appeals notification reconciliation', () => {
  it('reconciles outcomes, materializes the owner, and returns opaque dispatch data', async () => {
    const runtime = createRuntime(true)
    const source = createSource()
    const { requests, store } = createMemoryStore()
    const operations = createRuntimeAppealsNotificationOperations({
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
      deliveredNotifications: 1,
      failedNotifications: 2,
      cancelledNotifications: 3,
      inspectedIntents: 1,
      retriedRequests: 0,
      dispatches: [
        {
          municipalityId,
          requestId: deliveryId,
          idempotencyKey: `appeals-delivery:${deliveryId}`,
        },
      ],
    })
    expect(requests.size).toBe(1)
    expect(JSON.stringify(result)).not.toContain('citizen@example.test')
    expect(source.reconcileOutcomes).toHaveBeenCalledTimes(1)
  })

  it('does not open the municipality database while Appeals is disabled', async () => {
    const runtime = createRuntime(false)
    const source = createSource()
    const createStore = vi.fn(() => createMemoryStore().store)
    const operations = createRuntimeAppealsNotificationOperations({
      runtime,
      source,
      createStore,
    })

    await expect(
      operations.reconcileMunicipality({ municipalityId, now }),
    ).resolves.toEqual({
      kind: 'feature-disabled',
      municipalityId,
      deliveredNotifications: 0,
      failedNotifications: 0,
      cancelledNotifications: 0,
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      retriedRequests: 0,
      dispatches: [],
    })
    expect(runtime.withTenantDatabase).not.toHaveBeenCalled()
    expect(source.reconcileOutcomes).not.toHaveBeenCalled()
    expect(source.listDispatchable).not.toHaveBeenCalled()
    expect(createStore).not.toHaveBeenCalled()
  })

  it('reopens the shared terminal request after a fresh feature retry', async () => {
    const runtime = createRuntime(true)
    const source = createSource({
      reconcileOutcomes: vi.fn(async () => ({
        delivered: 0,
        failed: 0,
        cancelled: 0,
      })),
      listDispatchable: vi.fn<
        AppealsNotificationIntentSource['listDispatchable']
      >(async () => ({
        intents: [
          {
            id: deliveryId,
            appealId,
            appealNumber: 'ЗВ-000017',
            templateKey: 'appeal-status-in-review',
            existingRequestId: deliveryId,
            existingRequestState: 'failed',
            recipient: null,
            detailPath: `/appeals/list/${appealId}`,
            availableAt: now,
            createdAt: now,
          },
        ],
        nextCursor: null,
      })),
    })
    const retry = vi.fn(async () => true)
    const store = {
      enqueue: vi.fn<AppealsNotificationRequestStore['enqueue']>(),
      retry,
    } satisfies AppealsNotificationRequestStore
    const operations = createRuntimeAppealsNotificationOperations({
      runtime,
      source,
      createStore: () => store,
    })

    const result = await operations.reconcileMunicipality({
      municipalityId,
      now,
    })

    expect(result.retriedRequests).toBe(1)
    expect(result.dispatches).toEqual([
      {
        municipalityId,
        requestId: deliveryId,
        idempotencyKey: `appeals-delivery:${deliveryId}`,
      },
    ])
    expect(retry).toHaveBeenCalledWith(deliveryId, now)
    expect(store.enqueue).not.toHaveBeenCalled()
  })
})
