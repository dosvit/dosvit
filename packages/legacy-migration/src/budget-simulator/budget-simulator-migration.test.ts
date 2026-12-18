import { readFileSync } from 'node:fs'

import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import { parseMigrationManifest } from '../migration-manifest'
import { runBudgetSimulatorMigration } from './budget-simulator-migration'
import {
  type BudgetSimulatorSourceExport,
  parseBudgetSimulatorSourceExport,
  parseBudgetSimulatorSourceExportJson,
} from './budget-simulator-source'
import {
  budgetSimulatorVersionDispositions,
  selectBudgetSimulatorSourceAdapter,
} from './budget-simulator-version'
import { buildBudgetSimulatorPlan } from './build-budget-simulator-plan'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/budget-simulator/${name}`, import.meta.url),
    'utf8',
  )

const raw = readFixture('fictional-beta4.export.json')
const source = parseBudgetSimulatorSourceExportJson(raw)
const manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta4.migration.json')),
)

describe('Budget Simulator legacy migration', () => {
  it('dry-runs the authoritative beta.4 source without target access', async () => {
    const output = await runBudgetSimulatorMigration({
      mode: 'dry-run',
      source,
      manifest,
    })

    expect(output.result).toMatchObject({
      status: 'dry-run',
      reconciliation: { verdict: 'preview' },
      evidence: { extractedRecordCount: 1, loadedRecordCount: 1 },
    })
    expect(output.blockers).toEqual([])
    expect(output.plan).toMatchObject({
      featureEnabled: true,
      counts: { sourceRows: 1, selectedRows: 1, configuredRows: 1 },
      routes: ['/budget-simulator'],
    })
    expect(output.plan.records[0].value).toEqual({
      kind: 'budget-simulator-settings',
      legacyRowId: 'legacy-budget-simulator-iframe-1',
      providerPath: 'fictional-test-hromada',
      revision: 1,
      importedAt: '2026-01-03T10:00:00.000Z',
    })
  })

  it('maps zero rows to an explicit unconfigured singleton', () => {
    const empty = structuredClone(source.source)
    empty.records.iframes = []
    empty.manifest.sourceCounts.Iframe = 0
    const plan = buildBudgetSimulatorPlan(empty)

    expect(plan.counts).toEqual({
      sourceRows: 0,
      selectedRows: 0,
      configuredRows: 0,
    })
    expect(plan.records[0].value).toMatchObject({
      legacyRowId: null,
      providerPath: null,
      revision: 1,
    })
    expect(plan.issues).toContainEqual(
      expect.objectContaining({
        severity: 'warning',
        code: 'source-has-no-settings-row',
      }),
    )
  })

  it('blocks ambiguous cardinality, invalid paths, and silent normalization', () => {
    const multiple = structuredClone(source.source)
    const first = multiple.records.iframes[0]
    if (!first) {
      throw new Error('Fictional Budget Simulator export has no Iframe row')
    }
    multiple.records.iframes.push({ ...first, id: 'second-iframe' })
    expect(buildBudgetSimulatorPlan(multiple).issues).toContainEqual(
      expect.objectContaining({ code: 'multiple-source-rows' }),
    )

    const invalid = structuredClone(source.source)
    invalid.records.iframes[0] = { ...first, slug: '../another-host' }
    expect(buildBudgetSimulatorPlan(invalid).issues).toContainEqual(
      expect.objectContaining({ code: 'invalid-provider-path' }),
    )

    const padded = structuredClone(source.source)
    padded.records.iframes[0] = {
      ...first,
      slug: ` ${first.slug} `,
    }
    expect(buildBudgetSimulatorPlan(padded).issues).toContainEqual(
      expect.objectContaining({
        code: 'provider-path-normalization-required',
      }),
    )
  })

  it('rejects record, normalized schema, table, and source-count drift', () => {
    const changedRecord = JSON.parse(raw) as BudgetSimulatorSourceExport
    const first = changedRecord.records.iframes[0]
    if (!first) {
      throw new Error('Fictional Budget Simulator export has no Iframe row')
    }
    changedRecord.records.iframes[0] = { ...first, slug: 'changed' }
    expect(() => parseBudgetSimulatorSourceExport(changedRecord)).toThrow(
      expect.objectContaining({
        code: 'BUDGET_SIMULATOR_RECORDS_CHECKSUM_MISMATCH',
      }),
    )

    const changedSchema = JSON.parse(raw) as BudgetSimulatorSourceExport
    changedSchema.schemaInventory.tables.Iframe.columns.reverse()
    expect(() => parseBudgetSimulatorSourceExport(changedSchema)).toThrow()

    const changedTables = JSON.parse(raw) as BudgetSimulatorSourceExport
    changedTables.manifest.businessTableNames = ['Iframe', 'Unexpected']
    expect(() => parseBudgetSimulatorSourceExport(changedTables)).toThrow(
      expect.objectContaining({
        code: 'BUDGET_SIMULATOR_TABLE_INVENTORY_MISMATCH',
      }),
    )

    const changedCounts = JSON.parse(raw) as BudgetSimulatorSourceExport
    changedCounts.manifest.sourceCounts.Iframe = 2
    expect(() => parseBudgetSimulatorSourceExport(changedCounts)).toThrow(
      expect.objectContaining({
        code: 'BUDGET_SIMULATOR_SOURCE_COUNT_MISMATCH',
      }),
    )
  })

  it('names every tag and supports only the authoritative beta.4 adapter', () => {
    expect(budgetSimulatorVersionDispositions).toHaveLength(12)
    expect(
      budgetSimulatorVersionDispositions
        .filter(({ applySupported }) => applySupported)
        .map(({ version }) => version),
    ).toEqual(['0.0.2-beta.4'])
    for (const disposition of budgetSimulatorVersionDispositions.filter(
      ({ applySupported }) => !applySupported,
    )) {
      expect(() =>
        selectBudgetSimulatorSourceAdapter(disposition.version),
      ).toThrow(
        expect.objectContaining({
          code: 'BUDGET_SIMULATOR_SOURCE_VERSION_REQUIRES_REVIEW',
        }),
      )
    }
    expect(() => selectBudgetSimulatorSourceAdapter('1.0.0')).toThrow(
      expect.objectContaining({
        code: 'BUDGET_SIMULATOR_SOURCE_VERSION_UNKNOWN',
      }),
    )
  })

  it('keeps inactive assignment separate from retained settings data', () => {
    const inactive = structuredClone(source.source)
    inactive.manifest.featureAssignment = 'inactive'
    const plan = buildBudgetSimulatorPlan(inactive)
    expect(plan.featureEnabled).toBe(false)
    expect(plan.routes).toEqual([])
    expect(plan.records[0].value.providerPath).toBe('fictional-test-hromada')
  })

  it('rejects the wrong municipality database before target writes', async () => {
    const wrongTenant = {
      query: async () => ({
        rows: [{ municipality_id: '00000000-0000-4000-8000-000000000999' }],
      }),
    } as unknown as Client

    await expect(
      runBudgetSimulatorMigration({
        mode: 'apply',
        source,
        manifest,
        client: wrongTenant,
      }),
    ).rejects.toMatchObject({ code: 'TENANT_DATABASE_IDENTITY_MISMATCH' })
  })
})
