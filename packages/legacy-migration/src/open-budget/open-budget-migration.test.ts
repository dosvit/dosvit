import { readFileSync } from 'node:fs'

import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import { createFictionalOpenBudgetObjectTransfer } from '../../fixtures/open-budget/fictional-object-transfer'
import { createDeterministicTargetId } from '../migration-identity'
import { parseMigrationManifest } from '../migration-manifest'
import { buildOpenBudgetPlan } from './build-open-budget-plan'
import {
  createOpenBudgetManifest,
  runOpenBudgetMigration,
} from './open-budget-migration'
import type { OpenBudgetObjectTransfer } from './open-budget-object-transfer'
import {
  type OpenBudgetSourceExport,
  openBudgetBeta6SchemaFingerprint,
  parseOpenBudgetSourceExport,
  parseOpenBudgetSourceExportJson,
} from './open-budget-source'
import {
  openBudgetLegacyVersions,
  openBudgetVersionDispositions,
  selectOpenBudgetSourceAdapter,
} from './open-budget-version'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/open-budget/${name}`, import.meta.url),
    'utf8',
  )

const raw = readFixture('fictional-beta6.export.json')
const verified = parseOpenBudgetSourceExportJson(raw)
const manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta6.migration.json')),
)

const build = (source = verified.source) =>
  buildOpenBudgetPlan(source, (identity) =>
    createDeterministicTargetId(manifest, identity),
  )

describe('Open Budget legacy migration', () => {
  it('dry-runs the complete fictional beta.6 graph with exact periods, sums, and object evidence', async () => {
    const fixture = createFictionalOpenBudgetObjectTransfer()
    const output = await runOpenBudgetMigration({
      mode: 'dry-run',
      source: verified,
      manifest,
      objectTransfer: fixture.transfer,
    })

    expect(output.result).toMatchObject({
      status: 'dry-run',
      reconciliation: { verdict: 'preview' },
      evidence: { extractedRecordCount: 15, loadedRecordCount: 15 },
    })
    expect(output.blockers).toEqual([])
    expect(output.plan.counts).toEqual({
      settings: 1,
      classifiers: 2,
      entries: 3,
      periods: 2,
      values: 6,
      attachments: 1,
      storedObjects: 1,
    })
    expect(output.plan.exactSums).toEqual([
      {
        classifierType: 'income',
        year: 2025,
        quarter: 1,
        plan: '1540000',
        fact: '1490000',
      },
      {
        classifierType: 'expenditure',
        year: 2025,
        quarter: 1,
        plan: '980000',
        fact: '950000',
      },
      {
        classifierType: 'income',
        year: 2025,
        quarter: 2,
        plan: '1605000',
        fact: '1580000',
      },
      {
        classifierType: 'expenditure',
        year: 2025,
        quarter: 2,
        plan: '1000000',
        fact: '1010000',
      },
    ])
    expect(output.objectTransfer).toMatchObject({
      verified: 1,
      copied: 0,
      objects: [
        {
          byteSize: 33,
          sha256:
            'b75561b18c88febe5ba9709eaacd2edee488fe5a9809ee2f248060e622213fc5',
        },
      ],
    })
    expect(fixture.calls).toMatchObject({ reads: 1, copies: 0, removals: 0 })
    expect(output.executionIdentity).toEqual({
      transformInputsChecksum: expect.stringMatching(/^[a-f0-9]{64}$/u),
      effectivePlanChecksum: expect.stringMatching(/^[a-f0-9]{64}$/u),
    })
  })

  it('maps beta.6 identities, packed quarters, flags, groups, and cross-feature references deterministically', () => {
    const first = build()
    const second = build()
    expect(first.records).toEqual(second.records)
    expect(
      first.records.find(
        ({ identity }) => identity.legacyId === 'legacy-report-2025-q1',
      ),
    ).toMatchObject({
      value: { kind: 'period', year: 2025, quarter: 1, revision: 0 },
    })
    expect(
      first.records.find(
        ({ identity }) => identity.legacyId === 'legacy-income-entry-transfer',
      ),
    ).toMatchObject({
      value: {
        kind: 'entry',
        groupCode: 'TR',
        groupName: 'Трансферти',
        isTransfer: true,
      },
    })
    expect(first.records[0]).toMatchObject({
      value: {
        kind: 'settings',
        mode: 'local',
        relatedDocumentsTagId: '26000000-0000-4000-8000-000000000101',
        responsibleUnitId: '26000000-0000-4000-8000-000000000102',
        showParticipationBudget: true,
      },
    })

    const identity = {
      entityType: 'open-budget-entry',
      legacyId: 'legacy-income-entry-tax',
    }
    const stable = createDeterministicTargetId(manifest, identity)
    expect(createDeterministicTargetId(manifest, identity)).toBe(stable)
    expect(
      createDeterministicTargetId(
        {
          ...manifest,
          source: { ...manifest.source, database: 'another-fictional-source' },
        },
        identity,
      ),
    ).not.toBe(stable)
  })

  it('keeps decimal strings exact beyond Number safe range and at fractional scale', () => {
    const changed = structuredClone(verified.source)
    const value = changed.records.documentEntries.find(
      ({ id }) => id === 'legacy-value-q1-tax',
    )
    if (!value) {
      throw new Error('Fictional value is missing')
    }
    value.plan = '9007199254740993.125'
    const plan = build(changed)
    expect(
      plan.records.find(
        ({ identity }) => identity.legacyId === 'legacy-value-q1-tax',
      )?.value,
    ).toMatchObject({ plan: '9007199254740993.125' })
    expect(plan.exactSums[0]).toMatchObject({
      classifierType: 'income',
      plan: '9007199255080993.125',
    })
  })

  it('names all 46 checked-in tags explicitly and supports only authoritative beta.6', () => {
    expect(openBudgetLegacyVersions).toHaveLength(46)
    expect(openBudgetVersionDispositions.map(({ version }) => version)).toEqual(
      openBudgetLegacyVersions,
    )
    expect(
      openBudgetVersionDispositions.filter(({ applySupported }) =>
        Boolean(applySupported),
      ),
    ).toEqual([
      expect.objectContaining({
        version: '1.1.0-beta.6',
        schemaFamily: 'official-serving-beta6',
      }),
    ])
    expect(selectOpenBudgetSourceAdapter('1.1.0-beta.6')).toBe('1.1.0-beta.6')
    expect(() => selectOpenBudgetSourceAdapter('1.1.0-beta.5')).toThrow(
      expect.objectContaining({
        code: 'OPEN_BUDGET_SOURCE_VERSION_REQUIRES_REVIEW',
      }),
    )
    expect(() => selectOpenBudgetSourceAdapter('9.9.9')).toThrow(
      expect.objectContaining({ code: 'OPEN_BUDGET_SOURCE_VERSION_UNKNOWN' }),
    )
  })

  it('rejects schema, table, count, record, object, and strict-shape drift before planning', () => {
    const schema = JSON.parse(raw) as OpenBudgetSourceExport
    schema.manifest.schemaFingerprint = 'a'.repeat(64)
    expect(() => parseOpenBudgetSourceExport(schema)).toThrow(
      expect.objectContaining({
        code: 'OPEN_BUDGET_SCHEMA_FINGERPRINT_MISMATCH',
      }),
    )
    expect(openBudgetBeta6SchemaFingerprint).toMatch(/^[a-f0-9]{64}$/u)

    const tables = JSON.parse(raw) as OpenBudgetSourceExport
    tables.manifest.tableNames = tables.manifest.tableNames.slice(1)
    expect(() => parseOpenBudgetSourceExport(tables)).toThrow(
      expect.objectContaining({
        code: 'OPEN_BUDGET_SCHEMA_TABLE_INVENTORY_MISMATCH',
      }),
    )

    const counts = JSON.parse(raw) as OpenBudgetSourceExport
    counts.manifest.sourceCounts.DocumentEntry += 1
    expect(() => parseOpenBudgetSourceExport(counts)).toThrow(
      expect.objectContaining({ code: 'OPEN_BUDGET_SOURCE_COUNT_MISMATCH' }),
    )

    const records = JSON.parse(raw) as OpenBudgetSourceExport
    const first = records.records.documentEntries[0]
    if (!first) {
      throw new Error('Fictional value is missing')
    }
    records.records.documentEntries[0] = { ...first, plan: '1' }
    expect(() => parseOpenBudgetSourceExport(records)).toThrow(
      expect.objectContaining({
        code: 'OPEN_BUDGET_RECORDS_CHECKSUM_MISMATCH',
      }),
    )

    const objects = JSON.parse(raw) as OpenBudgetSourceExport
    objects.manifest.objectsChecksum = 'b'.repeat(64)
    expect(() => parseOpenBudgetSourceExport(objects)).toThrow(
      expect.objectContaining({
        code: 'OPEN_BUDGET_OBJECTS_CHECKSUM_MISMATCH',
      }),
    )

    const unknown = JSON.parse(raw) as OpenBudgetSourceExport & {
      privateNote?: string
    }
    unknown.privateNote = 'private-value-must-not-leak'
    let failure: unknown
    try {
      parseOpenBudgetSourceExport(unknown)
    } catch (error) {
      failure = error
    }
    expect(failure).toMatchObject({ code: 'OPEN_BUDGET_EXPORT_SHAPE_INVALID' })
    expect((failure as Error).message).not.toContain(
      'private-value-must-not-leak',
    )
  })

  it('turns residue, invalid periods, negative money, and broken relationships into apply blockers', async () => {
    const changed = structuredClone(verified.source)
    changed.manifest.abandonedPrefixedTables = ['___Settings']
    const report = changed.records.reports[0]
    const value = changed.records.documentEntries[0]
    if (!report || !value) {
      throw new Error('Fictional report graph is missing')
    }
    report.quarterId = 0
    value.plan = '-1'
    value.entryId = 'missing-entry'
    const plan = build(changed)
    expect(plan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'abandoned-migration-residue' }),
        expect.objectContaining({ code: 'invalid-period' }),
        expect.objectContaining({ code: 'invalid-money' }),
        expect.objectContaining({ code: 'invalid-reference' }),
      ]),
    )

    let queried = false
    const client = {
      query: async () => {
        queried = true
        throw new Error('Blocked migration must not access its target')
      },
    } as unknown as Client
    const fixture = createFictionalOpenBudgetObjectTransfer()
    await expect(
      runOpenBudgetMigration({
        mode: 'apply',
        source: { ...verified, source: changed },
        manifest,
        client,
        objectTransfer: fixture.transfer,
      }),
    ).rejects.toMatchObject({ code: 'OPEN_BUDGET_UNRESOLVED_BLOCKERS' })
    expect(queried).toBe(false)
    expect(fixture.calls.reads).toBe(0)
    expect(fixture.calls.copies).toBe(0)
  })

  it('imports official settings without inventing an official projection and records unresolved projections as warnings', () => {
    const changed = structuredClone(verified.source)
    const setting = changed.records.settings[0]
    if (!setting) {
      throw new Error('Fictional Settings is missing')
    }
    setting.type = 'NEW'
    setting.budgetId = 'fictional-official-budget'
    changed.records.resolvedReferences = {
      documentTags: [],
      communityStructureUnits: [],
    }
    const plan = build(changed)
    expect(plan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'warning',
          code: 'unresolved-reference',
        }),
      ]),
    )
    expect(
      plan.issues.filter(({ severity }) => severity === 'blocker'),
    ).toEqual([])
    expect(plan.records[0]?.value).toMatchObject({
      kind: 'settings',
      mode: 'official',
      officialBudgetId: 'fictional-official-budget',
      relatedDocumentsTagId: null,
      responsibleUnitId: null,
    })
    expect(plan.records.map(({ value }) => value.kind)).not.toContain(
      'official-projection',
    )
  })

  it('fails closed on changed source-object bytes before any target copy', async () => {
    const fixture = createFictionalOpenBudgetObjectTransfer()
    const wrongTransfer: OpenBudgetObjectTransfer = {
      reader: { read: async () => new TextEncoder().encode('wrong bytes') },
      copier: fixture.transfer.copier,
    }
    await expect(
      runOpenBudgetMigration({
        mode: 'dry-run',
        source: verified,
        manifest,
        objectTransfer: wrongTransfer,
      }),
    ).rejects.toMatchObject({ code: 'OPEN_BUDGET_SOURCE_OBJECT_MISMATCH' })
    expect(fixture.calls.copies).toBe(0)
  })

  it('rejects a wrong municipality database before reading or copying an attachment', async () => {
    const fixture = createFictionalOpenBudgetObjectTransfer()
    const wrongTenantClient = {
      query: async () => ({
        rows: [{ municipality_id: '26000000-0000-4000-8000-000000000999' }],
      }),
    } as unknown as Client
    await expect(
      runOpenBudgetMigration({
        mode: 'apply',
        source: verified,
        manifest,
        client: wrongTenantClient,
        objectTransfer: fixture.transfer,
      }),
    ).rejects.toMatchObject({ code: 'TENANT_DATABASE_IDENTITY_MISMATCH' })
    expect(fixture.calls.reads).toBe(0)
    expect(fixture.calls.copies).toBe(0)
  })

  it('binds the immutable migration manifest to exact export bytes', async () => {
    const fixture = createFictionalOpenBudgetObjectTransfer()
    const changedManifest = createOpenBudgetManifest({
      municipalityId: manifest.municipalityId,
      municipalityKey: manifest.municipalityKey,
      sourceDatabase: manifest.source.database,
      sourceVersion: '1.1.0-beta.6',
      exportChecksum: 'f'.repeat(64),
      batchSize: 3,
    })
    await expect(
      runOpenBudgetMigration({
        mode: 'dry-run',
        source: verified,
        manifest: changedManifest,
        objectTransfer: fixture.transfer,
      }),
    ).rejects.toMatchObject({ code: 'OPEN_BUDGET_EXPORT_CHECKSUM_MISMATCH' })
    expect(fixture.calls.reads).toBe(0)
  })
})
