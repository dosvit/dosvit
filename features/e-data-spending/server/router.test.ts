import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { eDataSpendingFeatureDefinition } from '../definition'
import type { EDataSpendingServerContext } from './context'
import { createInMemoryEDataSpendingRepository } from './in-memory-repository'
import type { InMemoryEDataSpendingRepository } from './repository'
import { eDataSpendingRouter } from './router'
import { createEDataSpendingTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createEDataSpendingTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

const actorWith = (
  scopes: readonly string[],
  actorOrganizationId = organizationId,
) => ({
  actorId: '74000000-0000-4000-8000-000000000099',
  displayName: 'Вигадана адміністраторка',
  subject: 'fictional-admin',
  organizationId: actorOrganizationId,
  scopes,
})

let repository: InMemoryEDataSpendingRepository
let context: EDataSpendingServerContext

beforeEach(() => {
  repository = createInMemoryEDataSpendingRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [eDataSpendingFeatureDefinition.key],
    },
    requestId: 'request-e-data-router',
    now: new Date('2026-01-02T00:00:00.000Z'),
    eDataSpendingFreshnessWindowMilliseconds: null,
    eDataSpendingRepository: repository,
  }
})

describe('E-data Spending router', () => {
  it('serves the current imported model through the public contract', async () => {
    const transactions = await call(
      eDataSpendingRouter.public.listTransactions,
      {
        page: 1,
        pageSize: 50,
        ownerIds: [],
        sort: 'transaction-date-desc',
      },
      { context },
    )
    const contracts = await call(
      eDataSpendingRouter.public.listContracts,
      {
        page: 1,
        pageSize: 50,
        ownerIds: [],
        sort: 'signed-date-desc',
      },
      { context },
    )

    expect(transactions.total).toBe(1)
    expect(transactions.items[0]?.amount.amount).toBe('9007199254740993.01')
    expect(transactions.items[0]).not.toHaveProperty('sourceHash')
    expect(contracts.total).toBe(1)
  })

  it('returns not found for public and admin access when disabled', async () => {
    context = {
      ...context,
      actor: actorWith([eDataSpendingFeatureDefinition.permissions.readAdmin]),
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }

    await expect(
      call(eDataSpendingRouter.public.about, {}, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })
    await expect(
      call(eDataSpendingRouter.admin.overview, {}, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })
  })

  it('requires authentication, same organization, and the admin-read scope', async () => {
    await expect(
      call(eDataSpendingRouter.admin.overview, {}, { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 })

    context = { ...context, actor: actorWith([]) }
    await expect(
      call(eDataSpendingRouter.admin.overview, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })

    context = {
      ...context,
      actor: actorWith(
        [eDataSpendingFeatureDefinition.permissions.readAdmin],
        'org_other_municipality',
      ),
    }
    await expect(
      call(eDataSpendingRouter.admin.overview, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })

    context = {
      ...context,
      actor: actorWith([eDataSpendingFeatureDefinition.permissions.readAdmin]),
    }
    await expect(
      call(eDataSpendingRouter.admin.overview, {}, { context }),
    ).resolves.toMatchObject({
      current: { transactions: 1, contracts: 1 },
      retained: { transactions: 1, contracts: 0 },
    })
  })

  it('sanitizes, audits, and revision-checks admin About writes', async () => {
    context = {
      ...context,
      actor: actorWith([eDataSpendingFeatureDefinition.permissions.configure]),
    }
    const document = {
      type: 'doc' as const,
      content: [
        {
          type: 'paragraph' as const,
          content: [
            {
              type: 'text' as const,
              text: '<script>test()</script> Оновлена довідка.',
            },
          ],
        },
      ],
    }

    await expect(
      call(
        eDataSpendingRouter.admin.updateAbout,
        { expectedRevision: 0, document },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })

    const updated = await call(
      eDataSpendingRouter.admin.updateAbout,
      { expectedRevision: fixture.about.revision, document },
      { context },
    )

    expect(updated).toMatchObject({ revision: 2 })
    expect(updated.html).toContain('&lt;script&gt;test()&lt;/script&gt;')
    expect(updated.html).not.toContain('<script>')
    expect(repository.listAboutAuditEvents()).toMatchObject([
      {
        actor: {
          municipalityId,
          organizationId,
          subject: 'fictional-admin',
        },
        requestId: context.requestId,
        details: { previousRevision: 1, revision: 2 },
      },
    ])
  })

  it('queues a source-scoped synchronization with the tenant request identity', async () => {
    const requests: unknown[] = []
    context = {
      ...context,
      actor: actorWith([
        eDataSpendingFeatureDefinition.permissions.synchronize,
      ]),
      eDataSpendingSyncPublisher: {
        requestSync: async (input) => {
          requests.push(input)
        },
      },
    }

    await expect(
      call(
        eDataSpendingRouter.admin.requestSync,
        { sourceKind: 'transaction' },
        { context },
      ),
    ).resolves.toEqual({ queued: true, sourceKind: 'transaction' })
    expect(requests).toEqual([
      {
        municipalityId,
        sourceKind: 'transaction',
        idempotencyKey: 'request-e-data-router',
      },
    ])
  })

  it('reports an unavailable synchronization worker without claiming success', async () => {
    context = {
      ...context,
      actor: actorWith([
        eDataSpendingFeatureDefinition.permissions.synchronize,
      ]),
    }
    await expect(
      call(
        eDataSpendingRouter.admin.requestSync,
        { sourceKind: 'contract' },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 })
  })
})
