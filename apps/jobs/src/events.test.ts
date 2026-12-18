import { jobEventNames } from '@dosvit/job-events'
import { describe, expect, it } from 'vitest'

import {
  documentsBulkRequestedEvent,
  eDataSpendingSyncRequestedEvent,
  municipalityFeatureChangedEvent,
  newsSearchProjectionRequestedEvent,
  newsSearchRebuildRequestedEvent,
  notificationDeliveryRequestedEvent,
  openBudgetSyncRequestedEvent,
  prozorroTendersSyncRequestedEvent,
  staticPageSearchProjectionRequestedEvent,
  staticPagesSearchRebuildRequestedEvent,
} from './events'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const recordId = '20000000-0000-4000-8000-000000000001'
const requestId = '30000000-0000-4000-8000-000000000001'

describe('jobs runtime event definitions', () => {
  it('uses stable event names and one explicit schema version', () => {
    expect([
      {
        name: staticPageSearchProjectionRequestedEvent.name,
        version: staticPageSearchProjectionRequestedEvent.version,
      },
      {
        name: staticPagesSearchRebuildRequestedEvent.name,
        version: staticPagesSearchRebuildRequestedEvent.version,
      },
      {
        name: newsSearchProjectionRequestedEvent.name,
        version: newsSearchProjectionRequestedEvent.version,
      },
      {
        name: newsSearchRebuildRequestedEvent.name,
        version: newsSearchRebuildRequestedEvent.version,
      },
      {
        name: documentsBulkRequestedEvent.name,
        version: documentsBulkRequestedEvent.version,
      },
      {
        name: municipalityFeatureChangedEvent.name,
        version: municipalityFeatureChangedEvent.version,
      },
      {
        name: notificationDeliveryRequestedEvent.name,
        version: notificationDeliveryRequestedEvent.version,
      },
      {
        name: prozorroTendersSyncRequestedEvent.name,
        version: prozorroTendersSyncRequestedEvent.version,
      },
      {
        name: eDataSpendingSyncRequestedEvent.name,
        version: eDataSpendingSyncRequestedEvent.version,
      },
      {
        name: openBudgetSyncRequestedEvent.name,
        version: openBudgetSyncRequestedEvent.version,
      },
    ]).toEqual([
      {
        name: jobEventNames.staticPageSearchProjectionRequested,
        version: '2026-07-31.1',
      },
      {
        name: jobEventNames.staticPagesSearchRebuildRequested,
        version: '2026-07-31.1',
      },
      {
        name: jobEventNames.newsSearchProjectionRequested,
        version: '2026-07-31.1',
      },
      {
        name: jobEventNames.newsSearchRebuildRequested,
        version: '2026-07-31.1',
      },
      {
        name: jobEventNames.documentsBulkRequested,
        version: '2026-07-31.1',
      },
      {
        name: jobEventNames.municipalityFeatureChanged,
        version: '2026-07-31.1',
      },
      {
        name: jobEventNames.notificationDeliveryRequested,
        version: '2026-07-31.1',
      },
      {
        name: jobEventNames.prozorroTendersSyncRequested,
        version: '2026-07-31.1',
      },
      {
        name: jobEventNames.eDataSpendingSyncRequested,
        version: '2026-07-31.1',
      },
      {
        name: jobEventNames.openBudgetSyncRequested,
        version: '2026-07-31.1',
      },
    ])
  })

  it('validates well-formed events and carries the schema version into sends', async () => {
    const projectionEvent = staticPageSearchProjectionRequestedEvent.create({
      idempotencyKey: 'static-page:record-1:version-7',
      municipalityId,
      recordId,
    })
    const rebuildEvent = staticPagesSearchRebuildRequestedEvent.create({
      generation: 'manual_0001',
      idempotencyKey: 'static-pages:rebuild:manual-1',
      municipalityId,
    })
    const featureChangeEvent = municipalityFeatureChangedEvent.create({
      enabled: true,
      featureKey: 'static-pages',
      idempotencyKey: 'feature-change-001',
      municipalityId,
      occurredAt: '2026-07-31T09:00:00.000+03:00',
    })
    const newsProjectionEvent = newsSearchProjectionRequestedEvent.create({
      idempotencyKey: 'news:record-1:version-7',
      municipalityId,
      recordId,
    })
    const newsRebuildEvent = newsSearchRebuildRequestedEvent.create({
      generation: 'manual_0002',
      idempotencyKey: 'news:rebuild:manual-1',
      municipalityId,
    })
    const notificationEvent = notificationDeliveryRequestedEvent.create({
      idempotencyKey: 'notification:request-1',
      municipalityId,
      requestId,
    })
    const documentsBulkEvent = documentsBulkRequestedEvent.create({
      idempotencyKey: 'bulk:documents:record-1',
      municipalityId,
      runId: recordId,
    })
    const prozorroSyncEvent = prozorroTendersSyncRequestedEvent.create({
      idempotencyKey: 'manual:prozorro:001',
      municipalityId,
      lookbackHours: 72,
    })
    const eDataSyncEvent = eDataSpendingSyncRequestedEvent.create({
      idempotencyKey: 'manual:e-data:001',
      municipalityId,
      sourceKind: 'transaction',
    })
    const openBudgetSyncEvent = openBudgetSyncRequestedEvent.create({
      idempotencyKey: 'manual:open-budget:001',
      municipalityId,
    })

    await expect(projectionEvent.validate()).resolves.toBeUndefined()
    await expect(rebuildEvent.validate()).resolves.toBeUndefined()
    await expect(featureChangeEvent.validate()).resolves.toBeUndefined()
    await expect(newsProjectionEvent.validate()).resolves.toBeUndefined()
    await expect(newsRebuildEvent.validate()).resolves.toBeUndefined()
    await expect(notificationEvent.validate()).resolves.toBeUndefined()
    await expect(documentsBulkEvent.validate()).resolves.toBeUndefined()
    await expect(prozorroSyncEvent.validate()).resolves.toBeUndefined()
    await expect(eDataSyncEvent.validate()).resolves.toBeUndefined()
    await expect(openBudgetSyncEvent.validate()).resolves.toBeUndefined()
    expect([
      projectionEvent.v,
      rebuildEvent.v,
      featureChangeEvent.v,
      newsProjectionEvent.v,
      newsRebuildEvent.v,
      notificationEvent.v,
      documentsBulkEvent.v,
      prozorroSyncEvent.v,
      eDataSyncEvent.v,
      openBudgetSyncEvent.v,
    ]).toEqual([
      '2026-07-31.1',
      '2026-07-31.1',
      '2026-07-31.1',
      '2026-07-31.1',
      '2026-07-31.1',
      '2026-07-31.1',
      '2026-07-31.1',
      '2026-07-31.1',
      '2026-07-31.1',
      '2026-07-31.1',
    ])
  })

  it.each([
    {
      createInvalidEvent: () =>
        prozorroTendersSyncRequestedEvent.create({
          idempotencyKey: 'manual:prozorro:001',
          municipalityId,
          lookbackHours: 10_000,
        }),
      expectedMessage: /lookbackHours/u,
      kind: 'Prozorro lookback',
    },
    {
      createInvalidEvent: () =>
        notificationDeliveryRequestedEvent.create({
          idempotencyKey: 'notification:request-1',
          municipalityId,
          requestId: 'PRIVATE-EMAIL@example.test',
        }),
      expectedMessage: /requestId/u,
      kind: 'notification request',
    },
    {
      createInvalidEvent: () =>
        staticPageSearchProjectionRequestedEvent.create({
          idempotencyKey: 'static-page:record-1:version-7',
          municipalityId: 'NOT-A-MUNICIPALITY-ID',
          recordId,
        }),
      expectedMessage: /municipalityId/u,
      kind: 'projection municipality',
    },
    {
      createInvalidEvent: () =>
        staticPagesSearchRebuildRequestedEvent.create({
          generation: 'short',
          idempotencyKey: 'static-pages:rebuild:manual-1',
          municipalityId,
        }),
      expectedMessage: /generation/u,
      kind: 'rebuild generation',
    },
    {
      createInvalidEvent: () =>
        municipalityFeatureChangedEvent.create({
          enabled: true,
          featureKey: 'Static Pages',
          idempotencyKey: 'feature-change-001',
          municipalityId,
          occurredAt: 'not-a-timestamp',
        }),
      expectedMessage: /featureKey|occurredAt/u,
      kind: 'feature change payload',
    },
  ])(
    'rejects an invalid $kind at the Inngest runtime validation boundary',
    async ({ createInvalidEvent, expectedMessage }) => {
      await expect(createInvalidEvent().validate()).rejects.toThrow(
        expectedMessage,
      )
    },
  )
})
