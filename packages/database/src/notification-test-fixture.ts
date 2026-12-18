import type {
  notificationAttempts,
  notificationRequests,
  notificationSuppressions,
} from './tenant/schema'
import type { TestMunicipalitySeed } from './test-municipality'

type InsertRow<Table extends { readonly $inferInsert: unknown }> =
  Table['$inferInsert']

export type NotificationTestFixture = {
  readonly requests: readonly InsertRow<typeof notificationRequests>[]
  readonly attempts: readonly InsertRow<typeof notificationAttempts>[]
  readonly suppressions: readonly InsertRow<typeof notificationSuppressions>[]
  readonly queuedRequestId: string | null
}

const atMinutes = (seededAt: Date, minutes: number): Date =>
  new Date(seededAt.getTime() + minutes * 60_000)

const request = (
  input: InsertRow<typeof notificationRequests>,
): InsertRow<typeof notificationRequests> => input

export const createNotificationTestFixture = (
  municipality: TestMunicipalitySeed,
): NotificationTestFixture => {
  const createdAt = municipality.seededAt

  if (municipality.key === 'test-hromada') {
    const queuedRequestId = '90000000-0000-4000-8000-000000000001'
    const deliveredRequestId = '90000000-0000-4000-8000-000000000002'
    const deliveredAt = atMinutes(createdAt, 5)
    const deliveredProviderMessageId = 'capture:seeded-hromada-delivered'

    return {
      queuedRequestId,
      requests: [
        request({
          id: queuedRequestId,
          featureKey: 'petitions',
          templateKey: 'petition-published',
          templateVersion: 1,
          recipientEmail: 'citizen.hromada@example.test',
          recipientDisplayName: 'Вигадана мешканка громади',
          payload: {
            number: 'TEST-PETITION-001',
            publicPath: '/petitions/test-petition-001',
          },
          idempotencyKey: 'seed:petition-published:001',
          state: 'pending',
          attemptCount: 0,
          availableAt: createdAt,
          leaseToken: null,
          leaseUntil: null,
          providerMessageId: null,
          lastErrorCode: null,
          deliveredAt: null,
          createdAt,
          updatedAt: createdAt,
        }),
        request({
          id: deliveredRequestId,
          featureKey: 'petitions',
          templateKey: 'petition-answered',
          templateVersion: 1,
          recipientEmail: 'answered.hromada@example.test',
          recipientDisplayName: null,
          payload: {
            number: 'TEST-PETITION-002',
            publicPath: '/petitions/test-petition-002',
          },
          idempotencyKey: 'seed:petition-answered:002',
          state: 'delivered',
          attemptCount: 1,
          availableAt: createdAt,
          leaseToken: null,
          leaseUntil: null,
          providerMessageId: deliveredProviderMessageId,
          lastErrorCode: null,
          deliveredAt,
          createdAt,
          updatedAt: deliveredAt,
        }),
      ],
      attempts: [
        {
          id: '90000000-0000-4000-8000-000000000003',
          requestId: deliveredRequestId,
          attemptNumber: 1,
          outcome: 'delivered',
          errorCode: null,
          providerMessageId: deliveredProviderMessageId,
          startedAt: atMinutes(createdAt, 4),
          completedAt: deliveredAt,
        },
      ],
      suppressions: [
        {
          id: '90000000-0000-4000-8000-000000000004',
          recipientEmail: 'opted-out.hromada@example.test',
          featureKey: 'petitions',
          templateKey: 'petition-published',
          reasonCode: 'recipient-request',
          createdAt,
          liftedAt: null,
        },
      ],
    }
  }

  if (municipality.key === 'test-veselka') {
    const failedRequestId = '90000000-0000-4000-8000-000000000101'
    const failedAt = atMinutes(createdAt, 2)

    return {
      queuedRequestId: null,
      requests: [
        request({
          id: failedRequestId,
          featureKey: 'petitions',
          templateKey: 'petition-submitted',
          templateVersion: 1,
          recipientEmail: 'citizen.veselka@example.test',
          recipientDisplayName: null,
          payload: {
            number: 'TEST-PETITION-101',
            publicPath: null,
          },
          idempotencyKey: 'seed:petition-submitted:101',
          state: 'failed',
          attemptCount: 1,
          availableAt: createdAt,
          leaseToken: null,
          leaseUntil: null,
          providerMessageId: null,
          lastErrorCode: 'mailbox-rejected',
          deliveredAt: null,
          createdAt,
          updatedAt: failedAt,
        }),
      ],
      attempts: [
        {
          id: '90000000-0000-4000-8000-000000000102',
          requestId: failedRequestId,
          attemptNumber: 1,
          outcome: 'permanent-failure',
          errorCode: 'mailbox-rejected',
          providerMessageId: null,
          startedAt: atMinutes(createdAt, 1),
          completedAt: failedAt,
        },
      ],
      suppressions: [
        {
          id: '90000000-0000-4000-8000-000000000103',
          recipientEmail: 'restored.veselka@example.test',
          featureKey: null,
          templateKey: null,
          reasonCode: 'recipient-request',
          createdAt,
          liftedAt: atMinutes(createdAt, 10),
        },
      ],
    }
  }

  if (municipality.key === 'test-obrii') {
    const queuedRequestId = '90000000-0000-4000-8000-000000000201'

    return {
      queuedRequestId,
      requests: [
        request({
          id: queuedRequestId,
          featureKey: 'petitions',
          templateKey: 'petition-published',
          templateVersion: 1,
          recipientEmail: 'citizen.obrii@example.test',
          recipientDisplayName: 'Вигаданий мешканець Обрію',
          payload: {
            number: 'TEST-PETITION-201',
            publicPath: '/petitions/test-petition-201',
          },
          idempotencyKey: 'seed:petition-published:201',
          state: 'pending',
          attemptCount: 0,
          availableAt: createdAt,
          leaseToken: null,
          leaseUntil: null,
          providerMessageId: null,
          lastErrorCode: null,
          deliveredAt: null,
          createdAt,
          updatedAt: createdAt,
        }),
      ],
      attempts: [],
      suppressions: [],
    }
  }

  throw new Error(`Unknown test municipality fixture: ${municipality.key}`)
}
