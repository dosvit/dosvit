import type {
  ProzorroImportRun,
  ProzorroTenderOwner,
} from '@dosvit/contracts/prozorro-tenders'
import type {
  ProzorroTendersUpstream,
  ProzorroUpstreamTender,
} from '@dosvit/prozorro-tenders/server'
import { describe, expect, it, vi } from 'vitest'

import {
  createProzorroTendersSyncOperations,
  type ProzorroSyncTargetSnapshot,
  type ProzorroTendersSyncDataSource,
} from './prozorro-tenders-operations'

const municipalityOne = '10000000-0000-4000-8000-000000000001'
const municipalityTwo = '10000000-0000-4000-8000-000000000002'
const runOne = '20000000-0000-4000-8000-000000000001'
const runTwo = '20000000-0000-4000-8000-000000000002'
const sourceOne = '11111111111111111111111111111111'
const sourceTwo = '22222222222222222222222222222222'
const movedSource = '33333333333333333333333333333333'

const owner = (
  municipalityId: string,
  edrpou: string,
): ProzorroTenderOwner => ({
  kind: 'community-structure',
  id: municipalityId,
  edrpou,
  title: `Вигаданий замовник ${edrpou}`,
  publicPath: `/cc-structure/unit/owner-${edrpou}`,
})

const targetOne: ProzorroSyncTargetSnapshot = {
  municipalityId: municipalityOne,
  lastSuccessfulImportAt: '2026-08-01T11:00:00.000Z',
  owners: [owner(municipalityOne, '00000001')],
  trackedSourceIds: [sourceOne, movedSource],
}

const targetTwo: ProzorroSyncTargetSnapshot = {
  municipalityId: municipalityTwo,
  lastSuccessfulImportAt: '2026-08-01T11:30:00.000Z',
  owners: [owner(municipalityTwo, '00000002')],
  trackedSourceIds: [sourceTwo],
}

const detail = (sourceId: string, edrpou: string): ProzorroUpstreamTender => ({
  identifierScheme: 'UA-EDR',
  sourceId,
  tenderId: `UA-TEST-${sourceId.slice(0, 8)}`,
  title: 'Повністю вигадана закупівля',
  description: null,
  procuringEntityEdrpou: edrpou,
  status: 'active.tendering',
  procurementMethod: 'open',
  procurementMethodType: 'aboveThresholdUA',
  numberOfBids: null,
  publishedAt: null,
  sourceModifiedAt: '2026-08-01T11:45:00.000Z',
  enquiryPeriod: { startAt: null, endAt: null },
  tenderPeriod: { startAt: null, endAt: null },
  value: null,
  externalUrl: 'https://prozorro.gov.ua/tender/UA-TEST',
  sourcePayloadSha256: 'a'.repeat(64),
})

const completedRun = (
  municipalityId: string,
  idempotencyKey: string,
): ProzorroImportRun => ({
  id: municipalityId === municipalityOne ? runOne : runTwo,
  idempotencyKey,
  state: 'succeeded',
  startedAt: '2026-08-01T12:00:00.000Z',
  finishedAt: '2026-08-01T12:00:01.000Z',
  discovered: 1,
  fetched: 1,
  created: 0,
  updated: 1,
  unchanged: 0,
  rejected: 0,
  retired: 0,
  failureCode: null,
})

const createDataSource = () => {
  const scopedReferences = new Map<string, readonly string[]>()
  const dataSource: ProzorroTendersSyncDataSource = {
    findTarget: vi.fn<ProzorroTendersSyncDataSource['findTarget']>(
      async (municipalityId) =>
        municipalityId === municipalityOne
          ? { kind: 'ready', target: targetOne }
          : { kind: 'municipality-not-found', municipalityId },
    ),
    listTargets: vi.fn(async () => [targetOne, targetTwo]),
    runTargetImport: vi.fn<ProzorroTendersSyncDataSource['runTargetImport']>(
      async (input) => {
        const page = await input.upstream.discoverTenderReferences({
          edrpous: input.target.owners.map((candidate) => candidate.edrpou),
          trackedSourceIds: input.target.trackedSourceIds,
          cursor: null,
        })
        scopedReferences.set(
          input.target.municipalityId,
          page.items.map((reference) => reference.sourceId),
        )
        for (const reference of page.items) {
          await input.upstream.fetchTender(reference.sourceId)
        }
        return {
          kind: 'synchronized',
          municipalityId: input.target.municipalityId,
          run: completedRun(input.target.municipalityId, input.idempotencyKey),
        }
      },
    ),
  }
  return { dataSource, scopedReferences }
}

describe('Prozorro fleet synchronization operations', () => {
  it('scans the official feed once and routes buffered details by municipality', async () => {
    const discover = vi.fn<ProzorroTendersUpstream['discoverTenderReferences']>(
      async (input) => {
        expect(input.edrpous).toEqual(['00000001', '00000002'])
        expect(input.trackedSourceIds).toEqual(
          [sourceOne, sourceTwo, movedSource].sort(),
        )
        return {
          items: [
            { sourceId: sourceOne, edrpou: '00000001' },
            { sourceId: sourceTwo, edrpou: '00000002' },
            { sourceId: movedSource, edrpou: '99999999' },
          ],
          nextCursor: null,
        }
      },
    )
    const fetchTender = vi.fn<ProzorroTendersUpstream['fetchTender']>(
      async (sourceId) =>
        detail(
          sourceId,
          sourceId === sourceOne
            ? '00000001'
            : sourceId === sourceTwo
              ? '00000002'
              : '99999999',
        ),
    )
    const createUpstream = vi.fn(
      (): ProzorroTendersUpstream => ({
        discoverTenderReferences: discover,
        fetchTender,
      }),
    )
    const { dataSource, scopedReferences } = createDataSource()
    const ids = [runOne, runTwo]
    const operations = createProzorroTendersSyncOperations({
      createId: () => ids.shift() ?? crypto.randomUUID(),
      createUpstream,
      dataSource,
      now: () => new Date('2026-08-01T12:00:00.000Z'),
      overlapMinutes: 10,
    })

    const result = await operations.synchronizeFleet({
      idempotencyKey: 'scheduled:test-window',
    })

    expect(createUpstream).toHaveBeenCalledWith(
      `${Math.floor(Date.parse('2026-08-01T10:50:00.000Z') / 1_000)}.0`,
    )
    expect(discover).toHaveBeenCalledOnce()
    expect(fetchTender).toHaveBeenCalledTimes(3)
    expect(dataSource.runTargetImport).toHaveBeenCalledTimes(2)
    expect(scopedReferences.get(municipalityOne)).toEqual([
      sourceOne,
      movedSource,
    ])
    expect(scopedReferences.get(municipalityTwo)).toEqual([sourceTwo])
    expect(result).toMatchObject({
      fetchedDetails: 3,
      scannedReferences: 3,
      targets: [
        { kind: 'synchronized', municipalityId: municipalityOne },
        { kind: 'synchronized', municipalityId: municipalityTwo },
      ],
    })
  })

  it('uses an explicit manual lookback instead of a prior checkpoint', async () => {
    const createUpstream = vi.fn(
      (): ProzorroTendersUpstream => ({
        discoverTenderReferences: async () => ({
          items: [],
          nextCursor: null,
        }),
        fetchTender: async () => null,
      }),
    )
    const { dataSource } = createDataSource()
    const operations = createProzorroTendersSyncOperations({
      createUpstream,
      dataSource,
      now: () => new Date('2026-08-01T12:00:00.000Z'),
    })

    await operations.synchronizeMunicipality({
      municipalityId: municipalityOne,
      idempotencyKey: 'manual:lookback',
      lookbackHours: 72,
    })

    expect(createUpstream).toHaveBeenCalledWith(
      `${Math.floor(Date.parse('2026-07-29T12:00:00.000Z') / 1_000)}.0`,
    )
    expect(dataSource.runTargetImport).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: 'manual:lookback' }),
    )
  })

  it('returns a disabled/missing result without touching the upstream', async () => {
    const dataSource: ProzorroTendersSyncDataSource = {
      findTarget: async (municipalityId) => ({
        kind: 'feature-disabled',
        municipalityId,
      }),
      listTargets: async () => [],
      runTargetImport: vi.fn(),
    }
    const createUpstream = vi.fn(
      (): ProzorroTendersUpstream => ({
        discoverTenderReferences: async () => ({
          items: [],
          nextCursor: null,
        }),
        fetchTender: async () => null,
      }),
    )
    const operations = createProzorroTendersSyncOperations({
      createUpstream,
      dataSource,
    })

    await expect(
      operations.synchronizeMunicipality({
        municipalityId: municipalityOne,
        idempotencyKey: 'manual:disabled',
      }),
    ).resolves.toEqual({
      fetchedDetails: 0,
      scannedReferences: 0,
      targets: [{ kind: 'feature-disabled', municipalityId: municipalityOne }],
    })
    expect(createUpstream).not.toHaveBeenCalled()
  })

  it('fails before tenant imports when discovery or detail transport fails', async () => {
    const { dataSource } = createDataSource()
    const failure = new Error('official feed unavailable')
    const operations = createProzorroTendersSyncOperations({
      dataSource,
      createUpstream: () => ({
        discoverTenderReferences: async () => {
          throw failure
        },
        fetchTender: async () => null,
      }),
    })

    await expect(
      operations.synchronizeFleet({ idempotencyKey: 'scheduled:failure' }),
    ).rejects.toBe(failure)
    expect(dataSource.runTargetImport).not.toHaveBeenCalled()
  })
})
