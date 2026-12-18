import type {
  ProzorroTenderOwner,
  ProzorroTenderSettings,
} from '@dosvit/contracts/prozorro-tenders'
import { describe, expect, it, vi } from 'vitest'
import {
  ProzorroImportExecutionError,
  runProzorroTendersImport,
} from './importer'
import { createInMemoryProzorroTendersRepository } from './in-memory-repository'
import type { ProzorroUpstreamTender } from './model'
import { createProzorroTendersTestFixture } from './test-fixture'
import type {
  ProzorroTenderOwnerDirectory,
  ProzorroTendersUpstream,
} from './upstream'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const settings: ProzorroTenderSettings = {
  relatedDocumentsTagId: null,
  revision: 0,
}
const owner: ProzorroTenderOwner = {
  kind: 'community-structure',
  id: '21000000-0000-4000-8000-000000000003',
  edrpou: '00000001',
  title: 'Повністю вигаданий замовник',
  publicPath: '/community-structure/fictional-owner',
}

const upstreamTender = (
  overrides: Partial<ProzorroUpstreamTender> = {},
): ProzorroUpstreamTender => ({
  identifierScheme: 'UA-EDR',
  sourceId: 'fictional-upstream-1',
  tenderId: 'UA-TEST-IMPORT-1',
  title: 'Імпортована вигадана закупівля',
  description: null,
  procuringEntityEdrpou: owner.edrpou,
  status: 'active.tendering',
  procurementMethod: 'open',
  procurementMethodType: 'aboveThresholdUA',
  numberOfBids: 2,
  publishedAt: '2026-01-01T00:00:00.000Z',
  sourceModifiedAt: '2026-01-02T00:00:00.000Z',
  enquiryPeriod: {
    startAt: '2026-01-01T00:00:00.000Z',
    endAt: '2026-01-02T00:00:00.000Z',
  },
  tenderPeriod: {
    startAt: '2026-01-03T00:00:00.000Z',
    endAt: '2026-01-04T00:00:00.000Z',
  },
  value: {
    amount: '100000.01',
    currency: 'UAH',
    valueAddedTaxIncluded: true,
  },
  externalUrl: 'https://prozorro.example.test/tenders/UA-TEST-IMPORT-1',
  sourcePayloadSha256: 'd'.repeat(64),
  ...overrides,
})

const ownerDirectory = (
  owners: readonly ProzorroTenderOwner[] = [owner],
): ProzorroTenderOwnerDirectory => ({
  listActiveOwners: vi.fn(async () => owners),
})

const request = {
  id: '97000000-0000-4000-8000-000000000091',
  idempotencyKey: 'scheduled:2026-01-02',
  startedAt: new Date('2026-01-02T01:00:00.000Z'),
}

describe('Prozorro Tenders importer', () => {
  it('imports once per idempotency key and keeps every matching owner', async () => {
    const repository = createInMemoryProzorroTendersRepository(
      {
        municipalityId,
        settings,
        tenders: [],
        importRuns: [],
      },
      { createId: () => '97000000-0000-4000-8000-000000000001' },
    )
    const secondOwner: ProzorroTenderOwner = {
      ...owner,
      kind: 'enterprise',
      id: '30000000-0000-4000-8000-000000000011',
      title: 'Другий вигаданий запис того самого замовника',
    }
    const discover = vi.fn(async () => ({
      items: [
        { sourceId: 'fictional-upstream-1', edrpou: owner.edrpou },
        { sourceId: 'fictional-upstream-1', edrpou: owner.edrpou },
      ],
      nextCursor: null,
    }))
    const fetch = vi.fn(async () => upstreamTender())
    const upstream: ProzorroTendersUpstream = {
      discoverTenderReferences: discover,
      fetchTender: fetch,
    }
    const dependencies = {
      repository,
      owners: ownerDirectory([owner, secondOwner]),
      upstream,
      now: () => new Date('2026-01-02T02:00:00.000Z'),
    }

    const first = await runProzorroTendersImport(request, dependencies)
    const repeated = await runProzorroTendersImport(request, dependencies)

    expect(first).toMatchObject({
      state: 'succeeded',
      discovered: 2,
      fetched: 1,
      created: 1,
    })
    expect(repeated).toEqual(first)
    expect(discover).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(repository.listAllTenderRecords()[0]?.owners).toHaveLength(2)
  })

  it('rejects an identifier mismatch without contaminating the read model', async () => {
    const repository = createInMemoryProzorroTendersRepository({
      municipalityId,
      settings,
      tenders: [],
      importRuns: [],
    })
    const upstream: ProzorroTendersUpstream = {
      discoverTenderReferences: async () => ({
        items: [{ sourceId: 'fictional-upstream-1', edrpou: owner.edrpou }],
        nextCursor: null,
      }),
      fetchTender: async () =>
        upstreamTender({ procuringEntityEdrpou: '99999999' }),
    }

    const run = await runProzorroTendersImport(request, {
      repository,
      owners: ownerDirectory(),
      upstream,
      now: () => new Date('2026-01-02T02:00:00.000Z'),
    })

    expect(run).toMatchObject({
      state: 'succeeded',
      fetched: 1,
      rejected: 1,
      created: 0,
    })
    expect(repository.listAllTenderRecords()).toHaveLength(0)
  })

  it('retires unseen records only after a complete successful scan', async () => {
    const fixture = createProzorroTendersTestFixture(
      municipalityId,
      'Вигадана тестова громада',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const repository = createInMemoryProzorroTendersRepository(fixture)
    const existingActive = fixture.tenders.find(
      (tender) => tender.id === fixture.ids.activeTender,
    )
    if (!existingActive) {
      throw new Error('Active fixture tender is missing.')
    }
    const upstream: ProzorroTendersUpstream = {
      discoverTenderReferences: async () => ({
        items: [{ sourceId: existingActive.sourceId, edrpou: owner.edrpou }],
        nextCursor: null,
      }),
      fetchTender: async () =>
        upstreamTender({
          sourceId: existingActive.sourceId,
          tenderId: existingActive.tenderId,
          title: existingActive.title,
          sourceModifiedAt: existingActive.sourceModifiedAt,
          sourcePayloadSha256: existingActive.sourcePayloadSha256,
        }),
    }

    const run = await runProzorroTendersImport(request, {
      repository,
      owners: ownerDirectory(),
      upstream,
      now: () => new Date('2026-01-02T02:00:00.000Z'),
    })

    expect(run.retired).toBe(1)
    const publicList = await repository.listPublic({
      page: 1,
      pageSize: 50,
      sort: 'source-modified-desc',
      ownerIds: [],
      edrpous: [],
      statuses: [],
      statusGroups: [],
      procurementMethodTypes: [],
    })
    expect(publicList.total).toBe(1)
  })

  it('keeps unseen rows during an incremental feed scan', async () => {
    const fixture = createProzorroTendersTestFixture(
      municipalityId,
      'Вигадана тестова громада',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const repository = createInMemoryProzorroTendersRepository(fixture)
    const discover = vi.fn(async () => ({ items: [], nextCursor: null }))

    const run = await runProzorroTendersImport(
      { ...request, mode: 'incremental' },
      {
        repository,
        owners: ownerDirectory(),
        upstream: {
          discoverTenderReferences: discover,
          fetchTender: async () => null,
        },
        now: () => new Date('2026-01-02T02:00:00.000Z'),
      },
    )

    expect(run).toMatchObject({ state: 'succeeded', retired: 0 })
    expect(
      repository.listAllTenderRecords().filter((tender) => tender.isCurrent),
    ).toHaveLength(2)
    expect(discover).toHaveBeenCalledWith(
      expect.objectContaining({
        trackedSourceIds: expect.arrayContaining([
          fixture.tenders[0]?.sourceId,
          fixture.tenders[1]?.sourceId,
        ]),
      }),
    )
  })

  it('retires current rows when their local owners become inactive', async () => {
    const fixture = createProzorroTendersTestFixture(
      municipalityId,
      'Вигадана тестова громада',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const repository = createInMemoryProzorroTendersRepository(fixture)

    const run = await runProzorroTendersImport(
      { ...request, mode: 'incremental' },
      {
        repository,
        owners: ownerDirectory([]),
        upstream: {
          discoverTenderReferences: async () => ({
            items: [],
            nextCursor: null,
          }),
          fetchTender: async () => null,
        },
        now: () => new Date('2026-01-02T02:00:00.000Z'),
      },
    )

    expect(run.retired).toBe(2)
    expect(
      repository.listAllTenderRecords().filter((tender) => tender.isCurrent),
    ).toHaveLength(0)
  })

  it('retires a tracked row whose upstream procuring entity changed', async () => {
    const fixture = createProzorroTendersTestFixture(
      municipalityId,
      'Вигадана тестова громада',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const repository = createInMemoryProzorroTendersRepository(fixture)
    const existing = fixture.tenders.find(
      (tender) => tender.id === fixture.ids.activeTender,
    )
    if (!existing) throw new Error('Active fixture tender is missing.')

    const run = await runProzorroTendersImport(
      { ...request, mode: 'incremental' },
      {
        repository,
        owners: ownerDirectory(),
        upstream: {
          discoverTenderReferences: async () => ({
            items: [{ sourceId: existing.sourceId, edrpou: '99999999' }],
            nextCursor: null,
          }),
          fetchTender: async () =>
            upstreamTender({
              sourceId: existing.sourceId,
              procuringEntityEdrpou: '99999999',
            }),
        },
        now: () => new Date('2026-01-02T02:00:00.000Z'),
      },
    )

    expect(run).toMatchObject({ fetched: 1, retired: 1 })
    expect(
      repository
        .listAllTenderRecords()
        .find((tender) => tender.sourceId === existing.sourceId),
    ).toMatchObject({ isCurrent: false, owners: [] })
  })

  it('fails without reconciliation when feature enablement cannot be confirmed', async () => {
    const repository = createInMemoryProzorroTendersRepository({
      municipalityId,
      settings,
      tenders: [],
      importRuns: [],
    })

    await expect(
      runProzorroTendersImport(request, {
        repository,
        owners: ownerDirectory(),
        upstream: {
          discoverTenderReferences: async () => ({
            items: [],
            nextCursor: null,
          }),
          fetchTender: async () => null,
        },
        assertEnabled: async () => {
          throw new Error('disabled during synchronization')
        },
      }),
    ).rejects.toMatchObject({ code: 'feature-enablement-unavailable' })
    expect(repository.listImportRuns().at(-1)).toMatchObject({
      state: 'failed',
      failureCode: 'feature-enablement-unavailable',
    })
  })

  it('marks a cursor cycle failed and does not reconcile unseen records', async () => {
    const fixture = createProzorroTendersTestFixture(
      municipalityId,
      'Вигадана тестова громада',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const repository = createInMemoryProzorroTendersRepository(fixture)
    const upstream: ProzorroTendersUpstream = {
      discoverTenderReferences: async () => ({
        items: [],
        nextCursor: 'same-cursor',
      }),
      fetchTender: async () => null,
    }

    await expect(
      runProzorroTendersImport(request, {
        repository,
        owners: ownerDirectory(),
        upstream,
        now: () => new Date('2026-01-02T02:00:00.000Z'),
      }),
    ).rejects.toBeInstanceOf(ProzorroImportExecutionError)

    expect(repository.listImportRuns().at(-1)).toMatchObject({
      state: 'failed',
      failureCode: 'discovery-cursor-cycle',
      retired: 0,
    })
    expect(
      repository.listAllTenderRecords().filter((tender) => tender.isCurrent),
    ).toHaveLength(2)
  })
})
