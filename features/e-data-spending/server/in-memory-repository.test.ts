import { describe, expect, it } from 'vitest'

import { createInMemoryEDataSpendingRepository } from './in-memory-repository'
import { createEDataSpendingTestFixture } from './test-fixture'
import { updateEDataSpendingAbout } from './use-cases'

const fixture = createEDataSpendingTestFixture(
  '00000000-0000-4000-8000-000000000001',
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const freshPolicy = {
  now: new Date('2026-01-02T00:00:00.000Z'),
  staleAfterMilliseconds: null,
} as const

describe('in-memory E-data Spending repository', () => {
  it('lists only current public records without persistence metadata', async () => {
    const repository = createInMemoryEDataSpendingRepository(fixture)
    const transactions = await repository.listTransactions(
      {
        page: 1,
        pageSize: 50,
        ownerIds: [],
        sort: 'amount-desc',
      },
      freshPolicy,
    )
    const contracts = await repository.listContracts(
      {
        page: 1,
        pageSize: 50,
        ownerIds: [],
        sort: 'amount-desc',
      },
      freshPolicy,
    )

    expect(transactions).toMatchObject({
      total: 1,
      items: [{ amount: { amount: '9007199254740993.01', currency: 'UAH' } }],
      freshness: { state: 'fresh' },
    })
    expect(transactions.items[0]).not.toHaveProperty('sourceId')
    expect(transactions.items[0]).not.toHaveProperty('sourceHash')
    expect(transactions.items[0]).not.toHaveProperty('lastImportRunId')
    expect(contracts).toMatchObject({
      total: 1,
      items: [
        { amount: { amount: '12345678901234567890.12', currency: 'USD' } },
      ],
    })
  })

  it('filters exact contract amounts and shared-owner projections', async () => {
    const repository = createInMemoryEDataSpendingRepository(fixture)
    const exact = await repository.listContracts(
      {
        page: 1,
        pageSize: 50,
        ownerIds: [fixture.transactions[0]?.owners[1]?.id ?? ''],
        amountFrom: '12345678901234567890.12',
        amountTo: '12345678901234567890.12',
        currency: 'USD',
        sort: 'amount-asc',
      },
      freshPolicy,
    )
    const above = await repository.listContracts(
      {
        page: 1,
        pageSize: 50,
        ownerIds: [],
        amountFrom: '12345678901234567890.13',
        sort: 'amount-asc',
      },
      freshPolicy,
    )
    const facets = await repository.transactionFacets()

    expect(exact.total).toBe(1)
    expect(above.total).toBe(0)
    expect(facets.owners).toHaveLength(2)
    expect(facets.owners.map(({ count }) => count)).toEqual([1, 1])
    expect(new Set(facets.owners.map(({ owner }) => owner.edrpou))).toEqual(
      new Set(['00000000']),
    )
  })

  it('aggregates exact money by currency and exposes retained counts', async () => {
    const repository = createInMemoryEDataSpendingRepository(fixture)
    const overview = await repository.adminOverview({
      now: new Date('2026-01-03T00:00:00.000Z'),
      staleAfterMilliseconds: 1_000,
    })

    expect(overview).toMatchObject({
      current: { transactions: 1, contracts: 1 },
      retained: { transactions: 1, contracts: 0 },
      transactionAmounts: [{ currency: 'UAH', amount: '9007199254740993.01' }],
      contractAmounts: [{ currency: 'USD', amount: '12345678901234567890.12' }],
      freshness: {
        transaction: { state: 'stale' },
        contract: { state: 'stale' },
      },
    })
  })

  it('serves the last-good model while exposing the latest failed attempt', async () => {
    const successfulRun = fixture.importRuns.find(
      (run) => run.sourceKind === 'transaction',
    )
    if (!successfulRun) {
      throw new Error('The rich fixture is missing its transaction import run.')
    }
    const repository = createInMemoryEDataSpendingRepository({
      ...fixture,
      importRuns: [
        ...fixture.importRuns,
        {
          ...successfulRun,
          id: '74000000-0000-4000-8000-000000000098',
          idempotencyKey: 'fixture:failed-transaction-import',
          state: 'failed',
          startedAt: '2026-01-02T02:00:00.000Z',
          finishedAt: '2026-01-02T02:01:00.000Z',
          fetched: 0,
          accepted: 0,
          failureCode: 'fictional-provider-down',
        },
      ],
    })

    const transactions = await repository.listTransactions(
      {
        page: 1,
        pageSize: 50,
        ownerIds: [],
        sort: 'transaction-date-desc',
      },
      freshPolicy,
    )
    const overview = await repository.adminOverview(freshPolicy)

    expect(transactions).toMatchObject({
      total: 1,
      freshness: {
        state: 'failed',
        lastSuccessfulImportAt: '2026-01-01T00:00:00.000Z',
        lastAttemptAt: '2026-01-02T02:00:00.000Z',
      },
    })
    expect(overview.lastRuns.transaction).toMatchObject({
      state: 'failed',
      failureCode: 'fictional-provider-down',
    })
  })

  it('sanitizes and audits optimistic About updates', async () => {
    const repository = createInMemoryEDataSpendingRepository(fixture)
    const mutation = {
      actor: {
        id: '74000000-0000-4000-8000-000000000099',
        municipalityId: fixture.municipalityId,
        subject: 'fictional-admin',
        organizationId: 'org_test_hromada',
        displayName: 'Вигадана адміністраторка',
      },
      requestId: 'request-e-data-about',
      occurredAt: new Date('2026-01-02T00:00:00.000Z'),
    }
    const document = {
      type: 'doc' as const,
      content: [
        {
          type: 'paragraph' as const,
          content: [
            {
              type: 'text' as const,
              text: '<script>alert(1)</script> Безпечний текст.',
            },
          ],
        },
      ],
    }

    await expect(
      updateEDataSpendingAbout({
        repository,
        expectedRevision: 0,
        document,
        mutation,
      }),
    ).resolves.toEqual({ kind: 'revision-conflict' })

    const saved = await updateEDataSpendingAbout({
      repository,
      expectedRevision: fixture.about.revision,
      document,
      mutation,
    })

    expect(saved).toMatchObject({
      kind: 'saved',
      about: {
        revision: 2,
        html: '<p>&lt;script&gt;alert(1)&lt;/script&gt; Безпечний текст.</p>',
      },
    })
    expect(repository.listAboutAuditEvents()).toMatchObject([
      {
        action: 'e-data-spending.about.updated',
        requestId: mutation.requestId,
        details: { previousRevision: 1, revision: 2 },
      },
    ])
  })

  it('does not mutate About when durable audit persistence fails', async () => {
    const repository = createInMemoryEDataSpendingRepository(fixture, {
      appendAboutAuditEvent: async () => {
        throw new Error('fictional audit outage')
      },
    })
    const original = await repository.getAbout()
    const originalEvents = repository.listAboutAuditEvents()

    await expect(
      updateEDataSpendingAbout({
        repository,
        expectedRevision: fixture.about.revision,
        document: {
          type: 'doc',
          content: [{ type: 'paragraph' }],
        },
        mutation: {
          actor: {
            id: '74000000-0000-4000-8000-000000000099',
            municipalityId: fixture.municipalityId,
            subject: 'fictional-admin',
            organizationId: 'org_test_hromada',
            displayName: 'Вигадана адміністраторка',
          },
          requestId: 'request-e-data-about-audit-failure',
          occurredAt: new Date('2026-01-02T00:00:00.000Z'),
        },
      }),
    ).rejects.toThrow('fictional audit outage')

    await expect(repository.getAbout()).resolves.toEqual(original)
    expect(repository.listAboutAuditEvents()).toEqual(originalEvents)
  })

  it('commits a retried import page only once', async () => {
    const repository = createInMemoryEDataSpendingRepository(fixture)
    const runId = '74000000-0000-4000-8000-000000000097'
    const page = {
      runId,
      sourceKind: 'transaction' as const,
      ownerEdrpou: '00000000',
      adapterContractVersion: 'fictional-contract-v1',
      scopeFingerprint: 'fictional-scope',
      continuationToken: 'page-2',
      records: [],
      rejections: [],
      fetched: 3,
      seenAt: new Date('2026-01-02T00:00:00.000Z'),
    }
    await repository.beginImport({
      id: runId,
      idempotencyKey: 'fixture:retried-page',
      sourceKind: 'transaction',
      trigger: 'scheduled',
      scopeFingerprint: page.scopeFingerprint,
      adapterContractVersion: page.adapterContractVersion,
      startedAt: new Date('2026-01-02T00:00:00.000Z'),
    })

    await repository.commitImportPage(page)
    await repository.commitImportPage(page)

    const snapshot = repository.snapshot()
    expect(snapshot.importRuns.find((run) => run.id === runId)).toMatchObject({
      state: 'running',
      fetched: 3,
      accepted: 0,
      rejected: 0,
    })
    expect(
      snapshot.checkpoints.filter(
        (checkpoint) =>
          checkpoint.sourceKind === page.sourceKind &&
          checkpoint.ownerEdrpou === page.ownerEdrpou &&
          checkpoint.adapterContractVersion === page.adapterContractVersion,
      ),
    ).toHaveLength(1)
  })
})
