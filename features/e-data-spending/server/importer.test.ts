import type { EDataSpendingOwner } from '@dosvit/contracts/e-data-spending'
import { describe, expect, it, vi } from 'vitest'

import { createFakeEDataSpendingUpstream } from './fake-upstream'
import {
  EDataSpendingImportExecutionError,
  type RunEDataSpendingImportInput,
  runEDataSpendingImport,
} from './importer'
import { createInMemoryEDataSpendingRepository } from './in-memory-repository'
import type {
  EDataSpendingRepositorySeed,
  EDataSpendingUpstreamContract,
  EDataSpendingUpstreamTransaction,
} from './model'
import type { EDataSpendingOwnerDirectory } from './upstream'
import { EDataSpendingUpstreamError } from './upstream'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const importedAt = new Date('2026-01-02T02:00:00.000Z')
const owner: EDataSpendingOwner = {
  kind: 'community-structure',
  id: '21000000-0000-4000-8000-000000000003',
  edrpou: '00000000',
  title: 'Вигаданий підрозділ',
  publicPath: '/cc-structure/unit/viddil-testovykh-posluh',
}
const enterpriseOwner: EDataSpendingOwner = {
  kind: 'enterprise',
  id: '30000000-0000-4000-8000-000000000011',
  edrpou: owner.edrpou,
  title: 'Вигадане підприємство з тим самим ЄДРПОУ',
  publicPath: '/enterprises-registry/testove-pidpryiemstvo-test-hromada',
}

const emptySeed = (): EDataSpendingRepositorySeed => ({
  municipalityId,
  about: {
    document: { type: 'doc', content: [{ type: 'paragraph' }] },
    html: '<p></p>',
    revision: 0,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  transactions: [],
  contracts: [],
  importRuns: [],
  checkpoints: [],
})

const availableOwners = (
  owners: readonly EDataSpendingOwner[] = [owner],
): EDataSpendingOwnerDirectory => ({
  loadActiveOwners: async () => ({ state: 'available', owners }),
})

const transaction = (
  overrides: Partial<EDataSpendingUpstreamTransaction> = {},
): EDataSpendingUpstreamTransaction => ({
  sourceId: 'fictional-transaction-1',
  documentNumber: 'ВИГАДАНИЙ-ТР-1',
  documentDate: '2026-01-01',
  transactionDate: '2026-01-02T01:00:00.000Z',
  paymentType: null,
  sourceName: 'Вигадане казначейство',
  amount: '9007199254740993.01',
  amountMinorUnits: '900719925474099301',
  currency: 'UAH',
  payerEdrpou: owner.edrpou,
  payerName: owner.title,
  recipientEdrpou: '00000001',
  recipientName: 'Вигаданий отримувач',
  paymentDetails: 'Вигадане призначення платежу.',
  additionalDetails: null,
  externalUrl: 'https://spending.example.test/transactions/fictional-1',
  ...overrides,
})

const contract = (
  overrides: Partial<EDataSpendingUpstreamContract> = {},
): EDataSpendingUpstreamContract => ({
  sourceId: 'fictional-contract-1',
  disposerEdrpou: owner.edrpou,
  documentNumber: 'ВИГАДАНИЙ-ДГ-1',
  documentDate: '2026-01-01',
  signedDate: '2026-01-01',
  subject: 'Вигаданий предмет договору.',
  reason: null,
  amount: '12345678901234567890.12',
  currency: 'USD',
  contractors: [
    {
      displayName: 'Вигаданий постачальник',
      publishedIdentifier: null,
      sourceType: 'hidden-test-party',
    },
  ],
  externalUrl: 'https://spending.example.test/contracts/fictional-1',
  ...overrides,
})

const transactionRequest = (
  id = '74000000-0000-4000-8000-000000000091',
  idempotencyKey = 'scheduled:transactions:2026-01-02',
): RunEDataSpendingImportInput => ({
  id,
  idempotencyKey,
  trigger: 'scheduled',
  startedAt: new Date('2026-01-02T01:00:00.000Z'),
  sourceKind: 'transaction',
  dateFrom: '2026-01-01',
  dateTo: '2026-01-02',
})

const contractRequest = (): RunEDataSpendingImportInput => ({
  id: '74000000-0000-4000-8000-000000000092',
  idempotencyKey: 'scheduled:contracts:2026-01-02',
  trigger: 'scheduled',
  startedAt: new Date('2026-01-02T01:00:00.000Z'),
  sourceKind: 'contract',
})

const sequentialIds = () => {
  let suffix = 1
  return (_identity: string): string =>
    `74000000-0000-4000-8000-${String(suffix++).padStart(12, '0')}`
}

describe('E-data Spending importer', () => {
  it('imports paged exact transactions once and keeps all shared-owner projections', async () => {
    const repository = createInMemoryEDataSpendingRepository(emptySeed())
    const upstream = createFakeEDataSpendingUpstream({
      fixtureName: 'paged-transactions',
      transactionPages: {
        '00000000:start': {
          items: [transaction()],
          nextToken: 'page-2',
          complete: true,
        },
        '00000000:page-2': {
          items: [
            transaction({
              sourceId: 'fictional-transaction-2',
              amount: '0.99',
              amountMinorUnits: '99',
              transactionDate: '2026-01-02T01:30:00.000Z',
            }),
          ],
          nextToken: null,
          complete: true,
        },
      },
    })
    const createId = vi.fn(sequentialIds())
    const dependencies = {
      repository,
      owners: availableOwners([owner, enterpriseOwner]),
      upstream,
      now: () => importedAt,
      createId,
    }

    const imported = await runEDataSpendingImport(
      transactionRequest(),
      dependencies,
    )
    const repeated = await runEDataSpendingImport(
      transactionRequest(),
      dependencies,
    )
    const records = repository.snapshot().transactions

    expect(imported).toMatchObject({
      state: 'succeeded',
      fetched: 2,
      accepted: 2,
      updated: 0,
      unchanged: 0,
      rejected: 0,
    })
    expect(repeated).toEqual(imported)
    expect(upstream.calls).toEqual([
      'transaction:00000000:start',
      'transaction:00000000:page-2',
    ])
    expect(createId).toHaveBeenCalledTimes(2)
    expect(records[0]).toMatchObject({
      amount: { amount: '9007199254740993.01', currency: 'UAH' },
      owners: [{ id: owner.id }, { id: enterpriseOwner.id }],
      sourceHash: expect.stringMatching(/^[a-f0-9]{64}$/u),
    })
  })

  it('returns an idempotent replay before consulting an unavailable owner directory', async () => {
    const repository = createInMemoryEDataSpendingRepository(emptySeed())
    const imported = await runEDataSpendingImport(transactionRequest(), {
      repository,
      owners: availableOwners(),
      upstream: createFakeEDataSpendingUpstream({
        fixtureName: 'first-idempotent-run',
      }),
      now: () => importedAt,
    })
    const ownerLookup = vi.fn(async () => {
      throw new Error('The owner projection is temporarily unavailable.')
    })
    const replayUpstream = createFakeEDataSpendingUpstream({
      fixtureName: 'unused-idempotent-replay',
    })

    const replayed = await runEDataSpendingImport(transactionRequest(), {
      repository,
      owners: { loadActiveOwners: ownerLookup },
      upstream: replayUpstream,
      now: () => importedAt,
    })

    expect(replayed).toEqual(imported)
    expect(ownerLookup).not.toHaveBeenCalled()
    expect(replayUpstream.calls).toEqual([])
  })

  it('imports exact contracts through the same owner projection boundary', async () => {
    const repository = createInMemoryEDataSpendingRepository(emptySeed())
    const upstream = createFakeEDataSpendingUpstream({
      fixtureName: 'contracts',
      contractPages: {
        '00000000:start': {
          items: [contract()],
          nextToken: 'page-2',
          complete: true,
        },
        '00000000:page-2': {
          items: [
            contract({
              sourceId: 'fictional-contract-2',
              documentNumber: 'ВИГАДАНИЙ-ДГ-2',
              documentDate: null,
              signedDate: null,
              amount: '42',
              currency: 'JPY',
              contractors: [],
              externalUrl: null,
            }),
          ],
          nextToken: null,
          complete: true,
        },
      },
    })

    const imported = await runEDataSpendingImport(contractRequest(), {
      repository,
      owners: availableOwners([owner, enterpriseOwner]),
      upstream,
      now: () => importedAt,
      createId: sequentialIds(),
    })

    expect(imported).toMatchObject({
      state: 'succeeded',
      fetched: 2,
      accepted: 2,
    })
    expect(repository.snapshot().contracts[0]).toMatchObject({
      amount: { amount: '12345678901234567890.12', currency: 'USD' },
      owners: [{ id: owner.id }, { id: enterpriseOwner.id }],
      contractors: [{ publishedIdentifier: null }],
    })
    expect(repository.snapshot().contracts[1]).toMatchObject({
      amount: { amount: '42', currency: 'JPY' },
      documentDate: null,
      signedDate: null,
      contractors: [],
      externalUrl: null,
    })
    expect(upstream.calls).toEqual([
      'contract:00000000:start',
      'contract:00000000:page-2',
    ])
  })

  it('quarantines invalid records without retaining raw source identifiers', async () => {
    const repository = createInMemoryEDataSpendingRepository(emptySeed())
    const upstream = createFakeEDataSpendingUpstream({
      fixtureName: 'rejections',
      transactionPages: {
        '00000000:start': {
          items: [
            transaction({
              sourceId: 'secret-minor-unit-mismatch',
              amount: '12.34',
              amountMinorUnits: '1235',
            }),
            transaction({
              sourceId: 'secret-unsupported-scale',
              amount: '12.345',
              amountMinorUnits: null,
              currency: 'USD',
            }),
            transaction({
              sourceId: 'secret-owner-mismatch',
              payerEdrpou: '99999999',
            }),
            transaction({ sourceId: '   ' }),
          ],
          nextToken: null,
          complete: true,
        },
      },
    })

    const imported = await runEDataSpendingImport(transactionRequest(), {
      repository,
      owners: availableOwners(),
      upstream,
      now: () => importedAt,
      createId: sequentialIds(),
    })
    const snapshot = repository.snapshot()

    expect(imported).toMatchObject({
      state: 'succeeded',
      fetched: 4,
      accepted: 0,
      rejected: 4,
    })
    expect(snapshot.transactions).toEqual([])
    expect(
      snapshot.rejections?.map(({ reasonCode }) => reasonCode).sort(),
    ).toEqual([
      'amount-minor-units-mismatch',
      'invalid-source-record',
      'owner-mismatch',
      'unsupported-currency-scale',
    ])
    expect(snapshot.rejections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceIdHash: expect.stringMatching(/^[a-f0-9]{64}$/u),
        }),
      ]),
    )
    expect(JSON.stringify(snapshot.rejections)).not.toContain('secret-')
  })

  it('retries only typed retryable upstream failures with bounded backoff', async () => {
    const repository = createInMemoryEDataSpendingRepository(emptySeed())
    const upstream = createFakeEDataSpendingUpstream({
      fixtureName: 'retry',
      failures: {
        'transaction:00000000:start': {
          error: new EDataSpendingUpstreamError({
            code: 'rate-limited',
            retryable: true,
          }),
          remaining: 2,
        },
      },
    })
    const sleep = vi.fn(async (_milliseconds: number) => undefined)

    await expect(
      runEDataSpendingImport(transactionRequest(), {
        repository,
        owners: availableOwners(),
        upstream,
        now: () => importedAt,
        sleep,
        random: () => 0,
      }),
    ).resolves.toMatchObject({ state: 'succeeded', fetched: 0 })

    expect(upstream.calls).toEqual([
      'transaction:00000000:start',
      'transaction:00000000:start',
      'transaction:00000000:start',
    ])
    expect(sleep.mock.calls).toEqual([[100], [200]])
  })

  it('honors Retry-After and records bounded retry exhaustion', async () => {
    const repository = createInMemoryEDataSpendingRepository(emptySeed())
    const upstream = createFakeEDataSpendingUpstream({
      fixtureName: 'retry-exhaustion',
      failures: {
        'transaction:00000000:start': {
          error: new EDataSpendingUpstreamError({
            code: 'rate-limited',
            retryable: true,
            retryAfterMilliseconds: 750,
          }),
          remaining: 3,
        },
      },
    })
    const sleep = vi.fn(async (_milliseconds: number) => undefined)

    await expect(
      runEDataSpendingImport(transactionRequest(), {
        repository,
        owners: availableOwners(),
        upstream,
        now: () => importedAt,
        sleep,
        random: () => 0,
      }),
    ).rejects.toMatchObject({ code: 'upstream-retry-exhausted' })

    expect(upstream.calls).toHaveLength(3)
    expect(sleep.mock.calls).toEqual([[750], [750]])
    expect(repository.snapshot().importRuns[0]).toMatchObject({
      state: 'failed',
      failureCode: 'upstream-retry-exhausted',
    })
  })

  it('resumes from the committed checkpoint after a later page fails', async () => {
    const repository = createInMemoryEDataSpendingRepository(emptySeed())
    const upstream = createFakeEDataSpendingUpstream({
      fixtureName: 'resume',
      transactionPages: {
        '00000000:start': {
          items: [transaction()],
          nextToken: 'resume-here',
          complete: true,
        },
        '00000000:resume-here': {
          items: [transaction({ sourceId: 'fictional-transaction-2' })],
          nextToken: null,
          complete: true,
        },
      },
      failures: {
        'transaction:00000000:resume-here': {
          error: new EDataSpendingUpstreamError({
            code: 'temporarily-unavailable',
            retryable: false,
          }),
          remaining: 1,
        },
      },
    })
    const dependencies = {
      repository,
      owners: availableOwners(),
      upstream,
      now: () => importedAt,
      createId: sequentialIds(),
    }

    await expect(
      runEDataSpendingImport(transactionRequest(), dependencies),
    ).rejects.toMatchObject({
      code: 'upstream-temporarily-unavailable',
    })
    expect(repository.snapshot()).toMatchObject({
      transactions: [{ sourceId: 'fictional-transaction-1' }],
      checkpoints: [{ continuationToken: 'resume-here' }],
      importRuns: [
        {
          state: 'failed',
          failureCode: 'upstream-temporarily-unavailable',
        },
      ],
    })

    const resumed = await runEDataSpendingImport(
      transactionRequest(
        '74000000-0000-4000-8000-000000000093',
        'scheduled:transactions:2026-01-03',
      ),
      dependencies,
    )

    expect(resumed).toMatchObject({
      state: 'succeeded',
      fetched: 1,
      accepted: 1,
    })
    expect(upstream.calls).toEqual([
      'transaction:00000000:start',
      'transaction:00000000:resume-here',
      'transaction:00000000:resume-here',
    ])
    expect(repository.snapshot().transactions).toHaveLength(2)
  })

  it('applies late corrections but never deletes records absent upstream', async () => {
    const repository = createInMemoryEDataSpendingRepository(emptySeed())
    const firstSource = createFakeEDataSpendingUpstream({
      fixtureName: 'first-version',
      transactionPages: {
        '00000000:start': {
          items: [transaction({ amount: '100.01', amountMinorUnits: '10001' })],
          nextToken: null,
          complete: true,
        },
      },
    })
    const correctedSource = createFakeEDataSpendingUpstream({
      fixtureName: 'corrected-version',
      transactionPages: {
        '00000000:start': {
          items: [transaction({ amount: '150.02', amountMinorUnits: '15002' })],
          nextToken: null,
          complete: true,
        },
      },
    })

    await runEDataSpendingImport(transactionRequest(), {
      repository,
      owners: availableOwners(),
      upstream: firstSource,
      now: () => importedAt,
      createId: sequentialIds(),
    })
    const originalId = repository.snapshot().transactions[0]?.id
    const corrected = await runEDataSpendingImport(
      transactionRequest(
        '74000000-0000-4000-8000-000000000094',
        'scheduled:transactions:2026-01-04',
      ),
      {
        repository,
        owners: availableOwners(),
        upstream: correctedSource,
        now: () => new Date('2026-01-04T02:00:00.000Z'),
        createId: sequentialIds(),
      },
    )

    expect(corrected).toMatchObject({ updated: 1, accepted: 0 })
    expect(repository.snapshot().transactions).toMatchObject([
      {
        id: originalId,
        amount: { amount: '150.02' },
        isCurrent: true,
      },
    ])

    const emptySource = createFakeEDataSpendingUpstream({
      fixtureName: 'temporarily-empty',
    })
    await runEDataSpendingImport(
      transactionRequest(
        '74000000-0000-4000-8000-000000000095',
        'scheduled:transactions:2026-01-05',
      ),
      {
        repository,
        owners: availableOwners(),
        upstream: emptySource,
        now: () => new Date('2026-01-05T02:00:00.000Z'),
      },
    )

    expect(repository.snapshot().transactions).toMatchObject([
      { id: originalId, amount: { amount: '150.02' }, isCurrent: true },
    ])
  })

  it('fails closed on unavailable owners, partial pages, and token cycles', async () => {
    const emptyOwnerRepository = createInMemoryEDataSpendingRepository(
      emptySeed(),
    )
    const emptyOwnerUpstream = createFakeEDataSpendingUpstream({
      fixtureName: 'valid-empty-owners',
    })
    await expect(
      runEDataSpendingImport(transactionRequest(), {
        repository: emptyOwnerRepository,
        owners: availableOwners([]),
        upstream: emptyOwnerUpstream,
        now: () => importedAt,
      }),
    ).resolves.toMatchObject({ state: 'succeeded', fetched: 0 })
    expect(emptyOwnerUpstream.calls).toEqual([])

    const unavailableRepository = createInMemoryEDataSpendingRepository(
      emptySeed(),
    )
    const unusedUpstream = createFakeEDataSpendingUpstream({
      fixtureName: 'unavailable-owners',
    })

    await expect(
      runEDataSpendingImport(transactionRequest(), {
        repository: unavailableRepository,
        owners: {
          loadActiveOwners: async () => ({ state: 'unavailable' }),
        },
        upstream: unusedUpstream,
      }),
    ).rejects.toMatchObject({ code: 'owner-directory-unavailable' })
    expect(unavailableRepository.snapshot().importRuns).toEqual([])
    expect(unusedUpstream.calls).toEqual([])

    const partialRepository = createInMemoryEDataSpendingRepository(emptySeed())
    const partialUpstream = createFakeEDataSpendingUpstream({
      fixtureName: 'partial-page',
      transactionPages: {
        '00000000:start': {
          items: [transaction()],
          nextToken: 'missing-tail',
          complete: false,
        },
      },
    })
    await expect(
      runEDataSpendingImport(transactionRequest(), {
        repository: partialRepository,
        owners: availableOwners(),
        upstream: partialUpstream,
        now: () => importedAt,
      }),
    ).rejects.toMatchObject({ code: 'partial-source-page' })
    expect(partialRepository.snapshot()).toMatchObject({
      transactions: [],
      importRuns: [{ state: 'failed', fetched: 0 }],
    })

    const cyclicRepository = createInMemoryEDataSpendingRepository(emptySeed())
    const cyclicUpstream = createFakeEDataSpendingUpstream({
      fixtureName: 'token-cycle',
      transactionPages: {
        '00000000:start': {
          items: [],
          nextToken: 'same-token',
          complete: true,
        },
        '00000000:same-token': {
          items: [],
          nextToken: 'same-token',
          complete: true,
        },
      },
    })
    await expect(
      runEDataSpendingImport(transactionRequest(), {
        repository: cyclicRepository,
        owners: availableOwners(),
        upstream: cyclicUpstream,
        now: () => importedAt,
      }),
    ).rejects.toBeInstanceOf(EDataSpendingImportExecutionError)
    expect(cyclicRepository.snapshot().importRuns[0]).toMatchObject({
      state: 'failed',
      failureCode: 'continuation-token-cycle',
    })
  })
})
