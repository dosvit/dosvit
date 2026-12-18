import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import { createFictionalProzorroTendersFixture } from '../fixtures/prozorro-tenders/fictional-prozorro-tenders-fixtures'
import { createDeterministicTargetId } from '../migration-identity'
import { buildProzorroTendersPlan } from './build-prozorro-tenders-plan'
import { runProzorroTendersMigration } from './prozorro-tenders-migration'
import {
  type ProzorroTendersSourceExport,
  parseProzorroTendersSourceExport,
} from './prozorro-tenders-source'
import {
  prozorroTendersVersionDispositions,
  selectProzorroTendersSourceAdapter,
} from './prozorro-tenders-version'

const beta2 = createFictionalProzorroTendersFixture('1.0.3-beta.2')
const beta3 = createFictionalProzorroTendersFixture('1.0.3-beta.3')

const exportObject = (raw = beta2.rawExport): ProzorroTendersSourceExport =>
  JSON.parse(raw) as ProzorroTendersSourceExport

const build = (
  source = beta2.source.source,
  decisions = beta2.decisions,
  manifest = beta2.manifest,
) =>
  buildProzorroTendersPlan(source, decisions, (identity) =>
    createDeterministicTargetId(manifest, identity),
  )

describe('Prozorro Tenders legacy migration', () => {
  it('dry-runs both authoritative serving releases without target access', async () => {
    const beta2Result = await runProzorroTendersMigration({
      mode: 'dry-run',
      source: beta2.source,
      decisions: beta2.decisions,
      manifest: beta2.manifest,
    })
    const beta3Result = await runProzorroTendersMigration({
      mode: 'dry-run',
      source: beta3.source,
      decisions: beta3.decisions,
      manifest: beta3.manifest,
    })

    expect(beta2Result.result).toMatchObject({
      status: 'dry-run',
      reconciliation: { verdict: 'preview' },
    })
    expect(beta2Result.blockers).toEqual([])
    expect(beta2Result.plan.counts).toEqual({
      sourceSettings: 1,
      selectedSettings: 1,
      discardedSettings: 0,
      sourceTenders: 3,
      mappedTenders: 3,
      sourceUpdaters: 1,
      mappedOwners: 2,
      edrpouOnlyOwners: 1,
      ownerlessTenders: 0,
      targetRecords: 5,
    })
    expect(beta2Result.plan.publicRoutes).toHaveLength(3)
    expect(beta3Result.plan.featureEnabled).toBe(false)
    expect(beta3Result.plan.publicRoutes).toEqual([])
    expect(beta3Result.plan.records).toHaveLength(5)
  })

  it('preserves exact money, timestamp nullability, status policy, and owner decisions', () => {
    const plan = build()
    const tenders = plan.records
      .map(({ value }) => value)
      .filter((value) => value.kind === 'prozorro-tender')

    expect(plan.exactValueSums).toEqual({
      'active:UAH': '125000.5',
      'completed:UAH': '250000.25',
    })
    expect(tenders[0]).toMatchObject({
      sourceId: 'source-701-1',
      value: { amount: '125000.50', currency: 'UAH' },
      statusGroup: 'active',
      publishedAt: '2025-12-01T09:00:00.000Z',
      owners: [
        {
          kind: 'community-structure',
          id: beta2.ids.communityOwner,
          edrpou: '00000701',
        },
      ],
    })
    expect(tenders[1]).toMatchObject({
      statusGroup: 'completed',
      owners: [{ kind: 'enterprise', id: beta2.ids.enterpriseOwner }],
    })
    expect(tenders[2]).toMatchObject({
      publishedAt: null,
      enquiryPeriod: { startAt: null, endAt: null },
      value: null,
      owners: [],
    })
    expect(plan.issues).toContainEqual(
      expect.objectContaining({ code: 'owner-retained-by-edrpou' }),
    )
  })

  it('names all 30 tags, all five schema families, and enables only Core serving versions', () => {
    expect(prozorroTendersVersionDispositions).toHaveLength(30)
    expect(
      new Set(
        prozorroTendersVersionDispositions.map(
          ({ schemaFamily }) => schemaFamily,
        ),
      ).size,
    ).toBe(5)
    expect(
      prozorroTendersVersionDispositions
        .filter(({ applySupported }) => applySupported)
        .map(({ version }) => version),
    ).toEqual(['1.0.3-beta.2', '1.0.3-beta.3'])
    for (const disposition of prozorroTendersVersionDispositions.filter(
      ({ applySupported }) => !applySupported,
    )) {
      expect(() =>
        selectProzorroTendersSourceAdapter(disposition.version),
      ).toThrow(
        expect.objectContaining({
          code: 'PROZORRO_TENDERS_SOURCE_VERSION_REQUIRES_REVIEW',
        }),
      )
    }
    expect(() => selectProzorroTendersSourceAdapter('2.0.0')).toThrow(
      expect.objectContaining({
        code: 'PROZORRO_TENDERS_SOURCE_VERSION_UNKNOWN',
      }),
    )
  })

  it('rejects record drift, unknown tables, partial physical residue, and wrong serving commits', () => {
    const changedRecord = exportObject()
    const firstTender = changedRecord.records.tenders[0]
    if (!firstTender) throw new Error('Fictional tender is missing')
    changedRecord.records.tenders[0] = {
      ...firstTender,
      valueAmount: '999.99',
    }
    expect(() => parseProzorroTendersSourceExport(changedRecord)).toThrow(
      expect.objectContaining({
        code: 'PROZORRO_TENDERS_RECORDS_CHECKSUM_MISMATCH',
      }),
    )

    const unknownTable = exportObject()
    unknownTable.manifest.unexpectedBusinessTables = ['TenderItem']
    expect(() => parseProzorroTendersSourceExport(unknownTable)).toThrow(
      expect.objectContaining({
        code: 'PROZORRO_TENDERS_TABLE_INVENTORY_MISMATCH',
      }),
    )

    const residue = exportObject()
    residue.manifest.abandonedPrefixedTables = ['___TenderEntry']
    expect(() => parseProzorroTendersSourceExport(residue)).toThrow(
      expect.objectContaining({
        code: 'PROZORRO_TENDERS_TABLE_INVENTORY_MISMATCH',
      }),
    )

    const partial = exportObject()
    partial.manifest.physicalTables.TenderEntry.columns =
      partial.manifest.physicalTables.TenderEntry.columns.slice(1)
    expect(() => parseProzorroTendersSourceExport(partial)).toThrow(
      expect.objectContaining({
        code: 'PROZORRO_TENDERS_PHYSICAL_COLUMN_ORDER_INVALID',
      }),
    )

    const wrongCommit = exportObject()
    wrongCommit.manifest.sourceCommit = 'a'.repeat(40)
    expect(() => parseProzorroTendersSourceExport(wrongCommit)).toThrow(
      expect.objectContaining({
        code: 'PROZORRO_TENDERS_SOURCE_COMMIT_MISMATCH',
      }),
    )
  })

  it('rejects non-textual decimals and timestamps without an explicit offset', () => {
    const numericMoney = exportObject()
    const firstTender = numericMoney.records.tenders[0]
    if (!firstTender) throw new Error('Fictional tender is missing')
    numericMoney.records.tenders[0] = {
      ...firstTender,
      valueAmount: 125000.5 as unknown as string,
    }
    expect(() => parseProzorroTendersSourceExport(numericMoney)).toThrow(
      expect.objectContaining({
        code: 'PROZORRO_TENDERS_SOURCE_SHAPE_INVALID',
      }),
    )

    const localTimestamp = exportObject()
    const timestampTender = localTimestamp.records.tenders[0]
    if (!timestampTender) throw new Error('Fictional tender is missing')
    localTimestamp.records.tenders[0] = {
      ...timestampTender,
      dateModified: '2025-12-20T10:00:00',
    }
    expect(() => parseProzorroTendersSourceExport(localTimestamp)).toThrow(
      expect.objectContaining({
        code: 'PROZORRO_TENDERS_SOURCE_SHAPE_INVALID',
      }),
    )
  })

  it('blocks partial money, partial owners, missing owner decisions, and timestamp reversal', () => {
    const source = structuredClone(beta2.source.source)
    const first = source.records.tenders[0]
    const second = source.records.tenders[1]
    const third = source.records.tenders[2]
    if (!first || !second || !third) {
      throw new Error('Fictional tender graph is incomplete')
    }
    source.records.tenders[0] = { ...first, valueCurrency: null }
    source.records.tenders[1] = { ...second, owner_type: null }
    source.records.tenders[2] = {
      ...third,
      createdAt: '2025-12-21T09:00:00.000Z',
      updatedAt: '2025-12-20T09:00:00.000Z',
    }
    const decisions = structuredClone(beta2.decisions)
    decisions.ownerMappings = decisions.ownerMappings.filter(
      ({ legacyOwnerId }) => legacyOwnerId !== 'cc-owner-701',
    )
    const plan = build(source, decisions)

    expect(plan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'invalid-money-group' }),
        expect.objectContaining({ code: 'partial-owner-reference' }),
        expect.objectContaining({ code: 'missing-decision' }),
        expect.objectContaining({ code: 'invalid-timestamp-order' }),
      ]),
    )
  })

  it('binds stable target identity to municipality, database, and source version', () => {
    const identity = {
      entityType: 'prozorro-tender',
      legacyId: 'tender-701-1',
    }
    const stable = createDeterministicTargetId(beta2.manifest, identity)
    expect(
      createDeterministicTargetId(structuredClone(beta2.manifest), identity),
    ).toBe(stable)
    expect(createDeterministicTargetId(beta3.manifest, identity)).not.toBe(
      stable,
    )
    expect(
      createDeterministicTargetId(
        {
          ...beta2.manifest,
          source: {
            ...beta2.manifest.source,
            database: 'another-prozorro-database',
          },
        },
        identity,
      ),
    ).not.toBe(stable)
  })

  it('rejects the wrong municipality database before feature writes', async () => {
    const wrongTenant = {
      query: async () => ({
        rows: [{ municipality_id: '00000000-0000-4000-8000-000000000999' }],
      }),
    } as unknown as Client
    await expect(
      runProzorroTendersMigration({
        mode: 'apply',
        source: beta2.source,
        decisions: beta2.decisions,
        manifest: beta2.manifest,
        client: wrongTenant,
        assignmentVerifier: async () => {},
      }),
    ).rejects.toMatchObject({ code: 'TENANT_DATABASE_IDENTITY_MISMATCH' })
  })
})
