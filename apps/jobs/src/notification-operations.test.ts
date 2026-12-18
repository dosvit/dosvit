import type { MunicipalityDatabaseRuntime } from '@dosvit/database/runtime'
import {
  createNotificationTemplateRegistry,
  defineNotificationTemplate,
} from '@dosvit/notification-delivery'
import type { NotificationDeliveryRepository } from '@dosvit/notification-delivery/drizzle-repository'
import { createCaptureNotificationTransport } from '@dosvit/notification-delivery/testing'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { createRuntimeNotificationDeliveryOperations } from './notification-operations'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const requestId = '20000000-0000-4000-8000-000000000001'
const now = new Date('2026-07-31T10:00:00.000Z')

const request = {
  id: requestId,
  municipalityId,
  featureKey: 'petitions',
  templateKey: 'petition-published',
  templateVersion: 1,
  recipient: { email: 'citizen@example.test', displayName: null },
  payload: { number: 'ПЕТ-0001' },
  idempotencyKey: 'petition:event-1',
  state: 'pending',
  attemptCount: 0,
  availableAt: now,
  createdAt: now,
} as const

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
  hostname: 'test-hromada.dosvit.localhost',
  enabledFeatures: enabled
    ? [{ key: 'petitions', navigationEnabled: true, navigationOrder: 1 }]
    : [],
  databaseRoute: {
    municipalityId,
    clusterKey: 'local',
    databaseName: 'test',
    databaseRole: 'test',
  },
})

const templates = createNotificationTemplateRegistry([
  defineNotificationTemplate({
    featureKey: 'petitions',
    key: 'petition-published',
    version: 1,
    payloadSchema: z.object({ number: z.string() }).strict(),
    render: ({ municipality: context, payload }) => ({
      subject: `Петиція ${payload.number}`,
      text: context.canonicalBaseUrl,
      html: null,
    }),
  }),
])

const createRuntime = (enabled: boolean) =>
  ({
    resolveReadyMunicipalityById: vi.fn(async () => municipality(enabled)),
    withTenantDatabase: vi.fn(async (_municipality, operation) =>
      operation({} as never),
    ),
  }) as unknown as MunicipalityDatabaseRuntime

describe('runtime notification operations', () => {
  it('fails closed when municipality routing is absent', async () => {
    const runtime = {
      resolveReadyMunicipalityById: vi.fn(async () => null),
    } as unknown as MunicipalityDatabaseRuntime
    const capture = createCaptureNotificationTransport()
    const operations = createRuntimeNotificationDeliveryOperations({
      runtime,
      templates,
      transport: capture.transport,
      messageIdDomain: 'notifications.example.test',
      publicScheme: 'https',
      publicPort: null,
    })
    await expect(
      operations.deliver({ municipalityId, requestId, now }),
    ).resolves.toEqual({ kind: 'missing', requestId })
    expect(capture.captures).toHaveLength(0)
  })

  it('cancels pending delivery when its feature is disabled', async () => {
    const repository = {
      find: vi.fn(async () => request),
      cancel: vi.fn(async () => true),
    } as unknown as NotificationDeliveryRepository
    const runtime = createRuntime(false)
    const capture = createCaptureNotificationTransport()
    const operations = createRuntimeNotificationDeliveryOperations({
      runtime,
      templates,
      transport: capture.transport,
      messageIdDomain: 'notifications.example.test',
      publicScheme: 'https',
      publicPort: null,
      createRepository: () => repository,
    })

    await expect(
      operations.deliver({ municipalityId, requestId, now }),
    ).resolves.toEqual({ kind: 'cancelled', requestId })
    expect(repository.cancel).toHaveBeenCalledWith(requestId, now)
    expect(capture.captures).toHaveLength(0)
  })
})
