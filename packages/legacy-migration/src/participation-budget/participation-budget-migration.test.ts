import { readFileSync } from 'node:fs'

import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import {
  createDeterministicTargetId,
  createLegacyMappingKey,
} from '../migration-identity'
import {
  createMigrationScope,
  parseMigrationManifest,
} from '../migration-manifest'
import { buildParticipationBudgetPlan } from './build-participation-budget-plan'
import {
  parseParticipationBudgetSourceExportJson,
  runParticipationBudgetMigration,
} from './participation-budget-migration'
import {
  checksumParticipationBudgetSourceRecords,
  parseParticipationBudgetSourceExport,
} from './participation-budget-source'
import type { ParticipationBudgetSourceExport } from './participation-budget-source-schema'
import {
  participationBudgetLegacyVersions,
  participationBudgetVersionDispositions,
  selectParticipationBudgetSourceAdapter,
} from './participation-budget-version'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/participation-budget/${name}`, import.meta.url),
    'utf8',
  )

const activeRaw = readFixture('fictional-active-beta3.export.json')
const inactiveRaw = readFixture('fictional-inactive-beta3.export.json')
const activeSource = parseParticipationBudgetSourceExportJson(activeRaw)
const inactiveSource = parseParticipationBudgetSourceExportJson(inactiveRaw)
const activeManifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-active-beta3.migration.json')),
)
const inactiveManifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-inactive-beta3.migration.json')),
)

const refreshEvidence = (
  source: ParticipationBudgetSourceExport,
): ParticipationBudgetSourceExport => {
  source.manifest.sourceCounts = {
    Link: source.records.links.length,
    LinkChange: source.records.linkChanges.length,
    ProviderSnapshot: source.records.providerSnapshots.length,
    ProviderStage: source.records.providerSnapshots.reduce(
      (sum, snapshot) => sum + snapshot.projection.stages.length,
      0,
    ),
    ProviderProject: source.records.providerSnapshots.reduce(
      (sum, snapshot) => sum + snapshot.projection.projects.length,
      0,
    ),
  }
  source.manifest.recordsChecksum = checksumParticipationBudgetSourceRecords(
    source.records,
  )
  return source
}

const planFor = (source: ParticipationBudgetSourceExport) => {
  const scope = createMigrationScope(activeManifest)
  return buildParticipationBudgetPlan(source, {
    scopeId: scope.id,
    targetIdFor: (identity) =>
      createDeterministicTargetId(activeManifest, identity),
    mappingKeyFor: (identity) =>
      createLegacyMappingKey(activeManifest, identity),
  })
}

describe('Participation Budget legacy migration', () => {
  it('dry-runs active beta.3 with exact archived history and a safe current projection', async () => {
    const output = await runParticipationBudgetMigration({
      mode: 'dry-run',
      source: activeSource,
      manifest: activeManifest,
    })

    expect(output.result).toMatchObject({
      status: 'dry-run',
      reconciliation: { verdict: 'preview' },
      evidence: { extractedRecordCount: 1, loadedRecordCount: 1 },
    })
    expect(output.blockers).toEqual([])
    expect(output.plan).toMatchObject({
      sourceAdapter: 'prisma1-beta3-with-provider-evidence',
      featureEnabled: true,
      counts: {
        sourceLinks: 1,
        linkChanges: 2,
        providerSnapshots: 2,
        providerStages: 7,
        providerProjects: 5,
        legacyRecords: 17,
        mappings: 18,
        materializedSnapshots: 1,
        materializedStages: 5,
        materializedProjects: 4,
      },
      routes: ['/participation-budget'],
    })
    const bundle = output.plan.records[0].value
    expect(bundle.settings.providerBaseUrl).toBe(
      'https://participation.example.test/',
    )
    expect(bundle.currentSnapshot).toMatchObject({
      budget: '3250000.00',
      projectsCount: 17,
      projects: [
        { budget: '480000.00', categoryColor: '#FB7000' },
        { budget: '275500.00', categoryColor: '#009688' },
        { budget: '630000.00', categoryColor: '#5E35B1' },
        { status: 'unknown', categoryColor: '#AAAAAA' },
      ],
    })
    expect(
      bundle.legacyRecords.find(
        ({ recordType, legacyId }) =>
          recordType === 'provider-project' && legacyId.includes('PB-104'),
      )?.payload,
    ).toMatchObject({
      status: 'winner-pending-contract',
      votes: 52,
      category: { color: 'future-provider-token' },
    })
    expect(new Set(bundle.mappings.map(({ targetId }) => targetId)).size).toBe(
      bundle.mappings.length,
    )
  })

  it('retains inactive provider history without exposing the route', async () => {
    const output = await runParticipationBudgetMigration({
      mode: 'dry-run',
      source: inactiveSource,
      manifest: inactiveManifest,
    })

    expect(output.blockers).toEqual([])
    expect(output.plan.featureEnabled).toBe(false)
    expect(output.plan.routes).toEqual([])
    expect(output.plan.records[0].value).toMatchObject({
      settings: {
        providerBaseUrl: 'https://participation-archive.example.test/',
      },
      currentSnapshot: {
        projectsCount: 1,
        projects: [{ budget: '125000.00', status: 'deleted' }],
      },
      legacyImport: {
        assignmentState: 'inactive',
        providerSnapshotCoverage: 'sampled',
        providerState: { status: 'unavailable', failureCode: 'timeout' },
      },
    })
  })

  it('maps an empty full Link snapshot explicitly to unconfigured settings', () => {
    const empty = structuredClone(activeSource.source)
    empty.records.links = []
    empty.records.linkChanges = []
    empty.records.providerSnapshots = []
    empty.manifest.historyCoverage = {
      linkChanges: 'unavailable',
      providerSnapshots: 'none',
    }
    empty.manifest.providerState = {
      status: 'unconfigured',
      checkedAt: null,
      checkedProviderBaseUrl: null,
      failureCode: null,
      selectedSnapshotId: null,
    }
    const source = parseParticipationBudgetSourceExport(refreshEvidence(empty))
    const plan = planFor(source)

    expect(plan.records[0].value.settings.providerBaseUrl).toBeNull()
    expect(plan.records[0].value.currentSnapshot).toBeNull()
    expect(plan.counts).toMatchObject({
      sourceLinks: 0,
      providerSnapshots: 0,
      legacyRecords: 0,
      mappings: 1,
    })
    expect(plan.issues).toContainEqual(
      expect.objectContaining({ code: 'source-has-no-settings-row' }),
    )
  })

  it('blocks ambiguous Link rows and unsafe current provider origins', () => {
    const multiple = structuredClone(activeSource.source)
    multiple.records.links.push({
      id: 'legacy-second-link',
      slug: 'https://second.example.test',
    })
    const multiplePlan = planFor(
      parseParticipationBudgetSourceExport(refreshEvidence(multiple)),
    )
    expect(multiplePlan.issues).toContainEqual(
      expect.objectContaining({
        severity: 'blocker',
        code: 'multiple-source-rows',
      }),
    )
    expect(
      multiplePlan.records[0].value.legacyRecords.filter(
        ({ recordType }) => recordType === 'link-current',
      ),
    ).toHaveLength(2)

    for (const slug of [
      '',
      'http://participation.example.test',
      'https://localhost',
      'https://127.0.0.1',
      'https://person:secret@participation.example.test',
      'https://participation.example.test/path',
      ' https://participation.example.test ',
    ]) {
      const invalid = structuredClone(activeSource.source)
      const link = invalid.records.links[0]
      const latestChange = invalid.records.linkChanges[1]
      if (!link || !latestChange) {
        throw new Error('Active fixture has no current Link history')
      }
      const providerState = invalid.manifest.providerState
      const selectedSnapshot = invalid.records.providerSnapshots.find(
        ({ id }) => id === providerState.selectedSnapshotId,
      )
      if (providerState.status !== 'available' || !selectedSnapshot) {
        throw new Error('Active fixture has no selected provider snapshot')
      }
      link.slug = slug
      latestChange.nextSlug = slug
      providerState.checkedProviderBaseUrl = slug
      selectedSnapshot.providerBaseUrl = slug
      const plan = planFor(
        parseParticipationBudgetSourceExport(refreshEvidence(invalid)),
      )
      expect(plan.issues).toContainEqual(
        expect.objectContaining({ code: 'provider-origin-invalid' }),
      )
    }
  })

  it('archives but blocks a selected provider projection that cannot map safely', () => {
    const invalid = structuredClone(activeSource.source)
    const selected = invalid.records.providerSnapshots[1]
    const project = selected?.projection.projects[0]
    if (!selected || !project) throw new Error('Active fixture is incomplete')
    project.budget = null
    const source = parseParticipationBudgetSourceExport(
      refreshEvidence(invalid),
    )
    const plan = planFor(source)

    expect(plan.records[0].value.currentSnapshot).toBeNull()
    expect(plan.issues).toContainEqual(
      expect.objectContaining({
        severity: 'blocker',
        code: 'current-project-cannot-map',
      }),
    )
    expect(
      plan.records[0].value.legacyRecords.find(
        ({ recordType, legacyId }) =>
          recordType === 'provider-project' && legacyId.includes('PB-101'),
      )?.payload,
    ).toMatchObject({ budget: null, votes: 81 })

    const emptyString = structuredClone(activeSource.source)
    const emptyProject =
      emptyString.records.providerSnapshots[1]?.projection.projects[0]
    if (!emptyProject) throw new Error('Active fixture has no selected project')
    emptyProject.name = ''
    const emptyPlan = planFor(
      parseParticipationBudgetSourceExport(refreshEvidence(emptyString)),
    )
    expect(emptyPlan.issues).toContainEqual(
      expect.objectContaining({ code: 'current-project-cannot-map' }),
    )
    expect(
      emptyPlan.records[0].value.legacyRecords.find(
        ({ recordType, legacyId }) =>
          recordType === 'provider-project' && legacyId.includes('PB-101'),
      )?.payload,
    ).toMatchObject({ name: '', votes: 81 })
  })

  it('rejects schema, table, count, record, history, and provider-state drift', () => {
    const changedSchema = JSON.parse(
      activeRaw,
    ) as ParticipationBudgetSourceExport
    changedSchema.manifest.schemaFingerprint = 'a'.repeat(64)
    expect(() => parseParticipationBudgetSourceExport(changedSchema)).toThrow(
      expect.objectContaining({
        code: 'PARTICIPATION_BUDGET_SCHEMA_FINGERPRINT_MISMATCH',
      }),
    )

    const changedTables = JSON.parse(
      activeRaw,
    ) as ParticipationBudgetSourceExport
    changedTables.manifest.businessTableNames = ['Link', 'Unexpected']
    expect(() => parseParticipationBudgetSourceExport(changedTables)).toThrow(
      expect.objectContaining({
        code: 'PARTICIPATION_BUDGET_TABLE_INVENTORY_MISMATCH',
      }),
    )

    const changedCounts = JSON.parse(
      activeRaw,
    ) as ParticipationBudgetSourceExport
    changedCounts.manifest.sourceCounts.ProviderProject = 99
    expect(() => parseParticipationBudgetSourceExport(changedCounts)).toThrow(
      expect.objectContaining({
        code: 'PARTICIPATION_BUDGET_SOURCE_COUNT_MISMATCH',
      }),
    )

    const changedRecord = JSON.parse(
      activeRaw,
    ) as ParticipationBudgetSourceExport
    const firstSnapshot = changedRecord.records.providerSnapshots[0]
    if (!firstSnapshot)
      throw new Error('Active fixture has no provider snapshot')
    firstSnapshot.projection.budget = 1
    expect(() => parseParticipationBudgetSourceExport(changedRecord)).toThrow(
      expect.objectContaining({
        code: 'PARTICIPATION_BUDGET_RECORDS_CHECKSUM_MISMATCH',
      }),
    )

    const brokenHistory = structuredClone(activeSource.source)
    const latestHistoryChange = brokenHistory.records.linkChanges[1]
    if (!latestHistoryChange)
      throw new Error('Active fixture has no Link history')
    latestHistoryChange.previousSlug =
      'https://not-the-previous-value.example.test'
    expect(() =>
      parseParticipationBudgetSourceExport(refreshEvidence(brokenHistory)),
    ).toThrow(
      expect.objectContaining({
        code: 'PARTICIPATION_BUDGET_LINK_HISTORY_CHAIN_INVALID',
      }),
    )

    const outOfOrderHistory = structuredClone(activeSource.source)
    const outOfOrderChange = outOfOrderHistory.records.linkChanges[1]
    if (!outOfOrderChange) throw new Error('Active fixture has no Link history')
    outOfOrderChange.occurredAt = '2024-01-01T00:00:00.000Z'
    expect(() =>
      parseParticipationBudgetSourceExport(refreshEvidence(outOfOrderHistory)),
    ).toThrow(
      expect.objectContaining({
        code: 'PARTICIPATION_BUDGET_LINK_HISTORY_TIME_ORDER_INVALID',
      }),
    )

    const futureVersionHistory = structuredClone(activeSource.source)
    const futureVersionChange = futureVersionHistory.records.linkChanges[1]
    if (!futureVersionChange)
      throw new Error('Active fixture has no Link history')
    futureVersionChange.appVersion = '0.0.3-beta.5'
    expect(() =>
      parseParticipationBudgetSourceExport(
        refreshEvidence(futureVersionHistory),
      ),
    ).toThrow(
      expect.objectContaining({
        code: 'PARTICIPATION_BUDGET_LINK_HISTORY_VERSION_INVALID',
      }),
    )

    const brokenProvider = structuredClone(activeSource.source)
    if (brokenProvider.manifest.providerState.status !== 'available') {
      throw new Error('Active provider state is not available')
    }
    brokenProvider.manifest.providerState.checkedAt = '2026-01-04T10:59:00.000Z'
    expect(() => parseParticipationBudgetSourceExport(brokenProvider)).toThrow(
      expect.objectContaining({
        code: 'PARTICIPATION_BUDGET_AVAILABLE_STATE_MISMATCH',
      }),
    )

    const wrongCheckedOrigin = structuredClone(activeSource.source)
    if (wrongCheckedOrigin.manifest.providerState.status !== 'available') {
      throw new Error('Active provider state is not available')
    }
    wrongCheckedOrigin.manifest.providerState.checkedProviderBaseUrl =
      'https://different.example.test'
    expect(() =>
      parseParticipationBudgetSourceExport(wrongCheckedOrigin),
    ).toThrow(
      expect.objectContaining({
        code: 'PARTICIPATION_BUDGET_CHECKED_ORIGIN_MISMATCH',
      }),
    )
  })

  it('accounts for every tag and the two known untagged version claims', () => {
    expect(participationBudgetLegacyVersions).toHaveLength(19)
    expect(participationBudgetVersionDispositions).toHaveLength(19)
    expect(
      participationBudgetVersionDispositions
        .filter(({ applySupported }) => applySupported)
        .map(({ version }) => version),
    ).toEqual(['0.0.3-beta.3'])
    expect(
      participationBudgetVersionDispositions
        .filter(({ schemaFamily }) => schemaFamily === 'legacy-unique-id')
        .map(({ version }) => version),
    ).toHaveLength(16)
    for (const disposition of participationBudgetVersionDispositions.filter(
      ({ applySupported }) => !applySupported,
    )) {
      expect(() =>
        selectParticipationBudgetSourceAdapter(disposition.version),
      ).toThrow(
        expect.objectContaining({
          code: 'PARTICIPATION_BUDGET_SOURCE_VERSION_REQUIRES_REVIEW',
        }),
      )
    }
    expect(() => selectParticipationBudgetSourceAdapter('1.0.0')).toThrow(
      expect.objectContaining({
        code: 'PARTICIPATION_BUDGET_SOURCE_VERSION_UNKNOWN',
      }),
    )
  })

  it('rejects a wrong municipality database before any target mutation', async () => {
    const wrongTenant = {
      query: async () => ({
        rows: [{ municipality_id: '00000000-0000-4000-8000-000000000999' }],
      }),
    } as unknown as Client

    await expect(
      runParticipationBudgetMigration({
        mode: 'apply',
        source: activeSource,
        manifest: activeManifest,
        client: wrongTenant,
      }),
    ).rejects.toMatchObject({ code: 'TENANT_DATABASE_IDENTITY_MISMATCH' })
  })

  it('binds the immutable export bytes and atomic importer version to the manifest', async () => {
    const wrongChecksum = structuredClone(activeManifest)
    wrongChecksum.source.exportChecksum = 'f'.repeat(64)
    await expect(
      runParticipationBudgetMigration({
        mode: 'dry-run',
        source: activeSource,
        manifest: wrongChecksum,
      }),
    ).rejects.toMatchObject({
      code: 'PARTICIPATION_BUDGET_EXPORT_CHECKSUM_MISMATCH',
    })

    const nonAtomic = { ...activeManifest, batchSize: 2 }
    await expect(
      runParticipationBudgetMigration({
        mode: 'dry-run',
        source: activeSource,
        manifest: nonAtomic,
      }),
    ).rejects.toMatchObject({
      code: 'PARTICIPATION_BUDGET_MANIFEST_SCOPE_MISMATCH',
    })
  })
})
