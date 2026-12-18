import type { MunicipalityDatabaseRuntime } from '@dosvit/database/runtime'
import type { NotificationRequestDraft } from '@dosvit/notification-delivery'
import type { PetitionNotificationRequestStore } from '@dosvit/petitions/server'
import { describe, expect, it, vi } from 'vitest'

import {
  createRuntimePetitionNotificationOperations,
  type PetitionNotificationIntentSource,
} from './petition-notification-operations'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const intentId = '20000000-0000-4000-8000-000000000001'
const petitionId = '30000000-0000-4000-8000-000000000001'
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
    ? [{ key: 'petitions', navigationEnabled: true, navigationOrder: 1 }]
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

const source = {
  listDispatchable: vi.fn<PetitionNotificationIntentSource['listDispatchable']>(
    async () => ({
      intents: [
        {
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
          availableAt: now,
          createdAt: now,
        },
      ],
      nextCursor: null,
    }),
  ),
} satisfies PetitionNotificationIntentSource

const createMemoryStore = () => {
  const requestFromDraft = (draft: NotificationRequestDraft) => ({
    ...draft,
    id: draft.id ?? crypto.randomUUID(),
    state: 'pending' as const,
    attemptCount: 0,
  })
  const requests = new Map<string, ReturnType<typeof requestFromDraft>>()
  const store = {
    enqueue: vi.fn(async (draft: NotificationRequestDraft) => {
      const candidate = requestFromDraft(draft)
      const existing = requests.get(candidate.id)
      if (existing) return existing
      requests.set(candidate.id, candidate)
      return candidate
    }),
  } satisfies PetitionNotificationRequestStore
  return { requests, store }
}

describe('runtime Petitions notification reconciliation', () => {
  it('materializes an enabled municipality and returns only opaque dispatch data', async () => {
    const runtime = createRuntime(true)
    const { requests, store } = createMemoryStore()
    const operations = createRuntimePetitionNotificationOperations({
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
      inspectedIntents: 1,
      dispatches: [
        {
          municipalityId,
          requestId: intentId,
          idempotencyKey: `petition-outbox:${intentId}`,
        },
      ],
    })
    expect(JSON.stringify(result)).not.toContain('citizen@example.test')
    expect(requests).toHaveLength(1)
  })

  it('leaves the outbox untouched when the municipality feature is disabled', async () => {
    const runtime = createRuntime(false)
    const localSource = {
      listDispatchable: vi.fn<
        PetitionNotificationIntentSource['listDispatchable']
      >(async () => ({ intents: [], nextCursor: null })),
    } satisfies PetitionNotificationIntentSource
    const createStore = vi.fn(() => createMemoryStore().store)
    const operations = createRuntimePetitionNotificationOperations({
      runtime,
      source: localSource,
      createStore,
    })

    await expect(
      operations.reconcileMunicipality({ municipalityId, now }),
    ).resolves.toEqual({
      kind: 'feature-disabled',
      municipalityId,
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      dispatches: [],
    })
    expect(runtime.withTenantDatabase).not.toHaveBeenCalled()
    expect(localSource.listDispatchable).not.toHaveBeenCalled()
    expect(createStore).not.toHaveBeenCalled()
  })

  it('revisits a pending request with the same identity on a repair run', async () => {
    const runtime = createRuntime(true)
    const { requests, store } = createMemoryStore()
    const operations = createRuntimePetitionNotificationOperations({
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
