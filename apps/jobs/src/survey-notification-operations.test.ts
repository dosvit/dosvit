import type { MunicipalityDatabaseRuntime } from '@dosvit/database/runtime'
import type { NotificationRequestDraft } from '@dosvit/notification-delivery'
import type { SurveyNotificationRequestStore } from '@dosvit/survey/server'
import { describe, expect, it, vi } from 'vitest'

import {
  createRuntimeSurveyNotificationOperations,
  type SurveyNotificationIntentSource,
} from './survey-notification-operations'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const intentId = '20000000-0000-4000-8000-000000000001'
const surveyId = '30000000-0000-4000-8000-000000000001'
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
    ? [{ key: 'survey', navigationEnabled: true, navigationOrder: 1 }]
    : [],
  databaseRoute: {
    municipalityId,
    clusterKey: 'test',
    databaseName: 'test',
    databaseRole: 'test',
  },
})

const createRuntime = (initiallyEnabled: boolean) => {
  let enabled = initiallyEnabled
  const runtime = {
    resolveReadyMunicipalityById: vi.fn(async () => municipality(enabled)),
    listReadyMunicipalities: vi.fn(async () => [municipality(enabled)]),
    withTenantDatabase: vi.fn(async (_municipality, operation) =>
      operation({} as never),
    ),
  } as unknown as MunicipalityDatabaseRuntime
  return { runtime, setEnabled: (value: boolean) => (enabled = value) }
}

const createSource = (
  recipient: {
    readonly email: string
    readonly displayName: string | null
  } | null = {
    email: 'citizen@example.test',
    displayName: 'Тестова громадянка',
  },
) =>
  ({
    listDispatchable: vi.fn<SurveyNotificationIntentSource['listDispatchable']>(
      async () => ({
        intents: [
          {
            id: intentId,
            revision: 3,
            kind: 'finished',
            surveyId,
            surveyTitle: 'Приватний заголовок опитування',
            recipient,
            existingRequestState: null,
            availableAt: now,
            createdAt: now,
          },
        ],
        nextCursor: null,
      }),
    ),
    markProcessed: vi.fn<SurveyNotificationIntentSource['markProcessed']>(
      async ({ targets }) => targets.length,
    ),
  }) satisfies SurveyNotificationIntentSource

const createMemoryStore = () => {
  const requests = new Map<string, NotificationRequestDraft>()
  const store = {
    enqueue: vi.fn(async (draft: NotificationRequestDraft) => {
      requests.set(draft.id ?? crypto.randomUUID(), draft)
      return {
        ...draft,
        id: draft.id ?? crypto.randomUUID(),
        state: 'pending' as const,
        attemptCount: 0,
      }
    }),
  } satisfies SurveyNotificationRequestStore
  return { requests, store }
}

describe('runtime Survey notification reconciliation', () => {
  it('materializes an enabled municipality and returns only opaque worker data', async () => {
    const { runtime } = createRuntime(true)
    const source = createSource()
    const { requests, store } = createMemoryStore()
    const operations = createRuntimeSurveyNotificationOperations({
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
          idempotencyKey: `survey-delivery:${intentId}`,
        },
      ],
      targets: [{ municipalityId, id: intentId, revision: 3 }],
    })
    expect(requests).toHaveLength(1)
    expect(JSON.stringify(result)).not.toContain('citizen@example.test')
    expect(JSON.stringify(result)).not.toContain('Приватний заголовок')
  })

  it('keeps unresolved actors durable and untouched', async () => {
    const { runtime } = createRuntime(true)
    const source = createSource(null)
    const { store } = createMemoryStore()
    const operations = createRuntimeSurveyNotificationOperations({
      runtime,
      source,
      createStore: () => store,
    })

    const result = await operations.reconcileMunicipality({
      municipalityId,
      now,
    })

    expect(result).toMatchObject({
      unresolvedRecipients: 1,
      dispatches: [],
      targets: [],
    })
    expect(store.enqueue).not.toHaveBeenCalled()
    expect(source.markProcessed).not.toHaveBeenCalled()
  })

  it('does not read while disabled and refuses acknowledgement after disablement', async () => {
    const { runtime, setEnabled } = createRuntime(false)
    const source = createSource()
    const createStore = vi.fn(() => createMemoryStore().store)
    const operations = createRuntimeSurveyNotificationOperations({
      runtime,
      source,
      createStore,
    })

    await expect(
      operations.reconcileMunicipality({ municipalityId, now }),
    ).resolves.toMatchObject({ kind: 'feature-disabled', targets: [] })
    expect(runtime.withTenantDatabase).not.toHaveBeenCalled()
    expect(source.listDispatchable).not.toHaveBeenCalled()

    setEnabled(true)
    const reconciled = await operations.reconcileMunicipality({
      municipalityId,
      now,
    })
    setEnabled(false)
    await expect(
      operations.acknowledge({ targets: reconciled.targets, processedAt: now }),
    ).resolves.toEqual({
      requestedIntents: 1,
      acknowledgedIntents: 0,
      skippedIntents: 1,
      skippedMunicipalities: 1,
      staleIntents: 0,
    })
    expect(source.markProcessed).not.toHaveBeenCalled()
  })
})
