import type {
  NotificationRequestDetail,
  NotificationRequestList,
  NotificationSuppression,
} from '@dosvit/contracts/notifications'
import type { NotificationAdministrationRepository } from '@dosvit/notification-delivery/administration'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Context } from './context'
import { notificationsRouter } from './notifications-router'

const now = new Date('2026-08-01T08:00:00.000Z')
const municipalityId = '90000000-0000-4000-8000-000000000010'
const organizationId = 'org_test_hromada'
const requestId = '90000000-0000-4000-8000-000000000011'
const suppressionId = '90000000-0000-4000-8000-000000000012'
const actorId = '90000000-0000-4000-8000-000000000020'
const rpcRequestId = 'notification-router-test'

const requestDetail: NotificationRequestDetail = {
  request: {
    id: requestId,
    featureKey: 'petitions',
    templateKey: 'petition-published',
    templateVersion: 1,
    recipientEmail: 'citizen@example.test',
    recipientDisplayName: null,
    state: 'failed',
    attemptCount: 1,
    availableAt: now.toISOString(),
    lastErrorCode: 'mailbox-rejected',
    deliveredAt: null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    providerMessageId: null,
  },
  attempts: [],
}

const { providerMessageId: _providerMessageId, ...requestSummary } =
  requestDetail.request

const requestList: NotificationRequestList = {
  items: [requestSummary],
  total: 1,
  page: 1,
  pageSize: 25,
  metrics: {
    pending: 0,
    processing: 0,
    delivered: 0,
    failed: 1,
    cancelled: 0,
    suppressed: 0,
  },
}

const suppression: NotificationSuppression = {
  id: suppressionId,
  recipientEmail: 'citizen@example.test',
  featureKey: 'petitions',
  templateKey: null,
  reasonCode: 'manual-suppression',
  createdAt: now.toISOString(),
  liftedAt: null,
}

const createRepository = (): NotificationAdministrationRepository => ({
  municipalityId,
  listRequests: vi.fn(async () => requestList),
  findRequest: vi.fn(async () => requestDetail),
  retryRequest: vi.fn(async () => true),
  cancelRequest: vi.fn(async () => true),
  listSuppressions: vi.fn(async () => ({
    items: [suppression],
    total: 1,
    page: 1,
    pageSize: 25,
  })),
  findSuppression: vi.fn(async () => suppression),
  createSuppression: vi.fn(async () => ({
    kind: 'created' as const,
    suppression,
  })),
  liftSuppression: vi.fn(async () => true),
})

const createContext = (
  repository: NotificationAdministrationRepository,
  options: {
    readonly actor?: boolean
    readonly actorOrganizationId?: string
    readonly scopes?: readonly string[]
  } = {},
): Context =>
  ({
    now,
    requestId: rpcRequestId,
    actor:
      options.actor === false
        ? null
        : {
            actorId,
            displayName: 'Тестова менеджерка',
            email: 'manager@example.test',
            phone: null,
            subject: 'user_manager',
            organizationId: options.actorOrganizationId ?? organizationId,
            scopes: options.scopes ?? ['notifications:manage'],
          },
    municipality: { id: municipalityId, organizationId },
    notificationAdministrationRepository: repository,
  }) as unknown as Context

let repository: NotificationAdministrationRepository

const expectedMutation = {
  actor: {
    id: actorId,
    municipalityId,
    subject: 'user_manager',
    organizationId,
    displayName: 'Тестова менеджерка',
  },
  requestId: rpcRequestId,
  occurredAt: now,
}

beforeEach(() => {
  repository = createRepository()
})

describe('notifications router', () => {
  it('lists only through the resolved municipality repository', async () => {
    await expect(
      call(
        notificationsRouter.listRequests,
        { page: 1, pageSize: 25, recipientQuery: '' },
        { context: createContext(repository) },
      ),
    ).resolves.toEqual(requestList)
    expect(repository.listRequests).toHaveBeenCalledWith({
      page: 1,
      pageSize: 25,
      recipientQuery: '',
    })
  })

  it.each([
    ['anonymous', { actor: false }, 'UNAUTHORIZED'],
    ['wrong organization', { actorOrganizationId: 'org_other' }, 'FORBIDDEN'],
    ['missing scope', { scopes: [] }, 'FORBIDDEN'],
  ] as const)('rejects %s access', async (_label, options, code) => {
    await expect(
      call(
        notificationsRouter.listRequests,
        { page: 1, pageSize: 25, recipientQuery: '' },
        { context: createContext(repository, options) },
      ),
    ).rejects.toMatchObject({ code })
    expect(repository.listRequests).not.toHaveBeenCalled()
  })

  it('rejects a repository wired to another municipality database', async () => {
    repository = {
      ...repository,
      municipalityId: '90000000-0000-4000-8000-000000000099',
    }
    await expect(
      call(
        notificationsRouter.listRequests,
        { page: 1, pageSize: 25, recipientQuery: '' },
        { context: createContext(repository) },
      ),
    ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' })
    expect(repository.listRequests).not.toHaveBeenCalled()
  })

  it('retries a retained failed request at the server clock', async () => {
    await expect(
      call(
        notificationsRouter.retryRequest,
        { requestId },
        { context: createContext(repository) },
      ),
    ).resolves.toEqual({ success: true })
    expect(repository.retryRequest).toHaveBeenCalledWith(
      requestId,
      expectedMutation,
    )
  })

  it('distinguishes missing requests from invalid transitions', async () => {
    vi.mocked(repository.findRequest).mockResolvedValueOnce(null)
    await expect(
      call(
        notificationsRouter.retryRequest,
        { requestId },
        { context: createContext(repository) },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    vi.mocked(repository.retryRequest).mockResolvedValueOnce(false)
    await expect(
      call(
        notificationsRouter.retryRequest,
        { requestId },
        { context: createContext(repository) },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('creates and lifts municipality-local suppressions', async () => {
    await expect(
      call(
        notificationsRouter.createSuppression,
        {
          recipientEmail: suppression.recipientEmail,
          featureKey: suppression.featureKey,
          templateKey: suppression.templateKey,
          reasonCode: suppression.reasonCode,
        },
        { context: createContext(repository) },
      ),
    ).resolves.toEqual(suppression)
    expect(repository.createSuppression).toHaveBeenCalledWith(
      {
        recipientEmail: suppression.recipientEmail,
        featureKey: suppression.featureKey,
        templateKey: suppression.templateKey,
        reasonCode: suppression.reasonCode,
      },
      expectedMutation,
    )

    await expect(
      call(
        notificationsRouter.liftSuppression,
        { suppressionId },
        { context: createContext(repository) },
      ),
    ).resolves.toEqual({ success: true })
    expect(repository.liftSuppression).toHaveBeenCalledWith(
      suppressionId,
      expectedMutation,
    )
  })

  it('maps an already active suppression to a conflict', async () => {
    vi.mocked(repository.createSuppression).mockResolvedValueOnce({
      kind: 'conflict',
    })
    await expect(
      call(
        notificationsRouter.createSuppression,
        {
          recipientEmail: suppression.recipientEmail,
          featureKey: suppression.featureKey,
          templateKey: suppression.templateKey,
          reasonCode: suppression.reasonCode,
        },
        { context: createContext(repository) },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })
})
