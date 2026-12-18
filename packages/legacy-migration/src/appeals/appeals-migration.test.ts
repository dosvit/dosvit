import { describe, expect, it } from 'vitest'
import { fictionalAppealsFixtures } from '../../fixtures/appeals/fictional-fixtures'
import { createFictionalAppealsObjectTransfer } from '../../fixtures/appeals/fictional-object-transfer'
import type { MigrationDiagnostic } from '../migration-diagnostics'
import { MigrationOperationalError } from '../migration-error'
import { createDeterministicTargetId } from '../migration-identity'
import type { MigrationManifest } from '../migration-manifest'
import type {
  MigrationCheckpoint,
  MigrationRecord,
  MunicipalityMigrationTarget,
} from '../migration-model'
import {
  parseAppealsTransformDecisionsJson,
  type VerifiedAppealsTransformDecisions,
} from './appeals-decisions'
import {
  type AppealsApplyRuntime,
  createAppealsManifest,
  runAppealsMigration,
} from './appeals-migration'
import type { AppealsMigrationValue, AppealsPlan } from './appeals-model'
import type { AppealsObjectTransfer } from './appeals-object-transfer'
import {
  checksumAppealsSourceObjects,
  checksumAppealsSourceRecords,
  expectedAppealsSourceCounts,
  parseAppealsSourceExport,
  parseAppealsSourceExportJson,
  type VerifiedAppealsSourceExport,
} from './appeals-source'
import type { AppealsSourceExport } from './appeals-source-schema'
import { selectAppealsSourceAdapter } from './appeals-version'

const fixtureFor = (version: string) => {
  const fixture = fictionalAppealsFixtures.find(
    (candidate) => candidate.version === version,
  )
  if (!fixture) throw new Error('Missing fictional Appeals fixture')
  return fixture
}

const contextFor = (version: string, batchSize = 3) => {
  const fixture = fixtureFor(version)
  const source = parseAppealsSourceExportJson(fixture.rawExport)
  const decisions = parseAppealsTransformDecisionsJson(fixture.rawDecisions)
  const manifest = createAppealsManifest({
    municipalityId: source.source.manifest.municipalityId,
    municipalityKey: `fictional-appeals-${version.slice(-2)}`,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: source.source.manifest.sourceVersion,
    exportChecksum: source.rawChecksum,
    batchSize,
  })
  return { fixture, source, decisions, manifest }
}

const mutateSource = (
  version: string,
  mutate: (source: AppealsSourceExport) => void,
): VerifiedAppealsSourceExport => {
  const raw = JSON.parse(fixtureFor(version).rawExport) as AppealsSourceExport
  mutate(raw)
  raw.manifest.sourceCounts = expectedAppealsSourceCounts(raw.records)
  raw.manifest.recordsChecksum = checksumAppealsSourceRecords(raw.records)
  raw.manifest.objectsChecksum = checksumAppealsSourceObjects(raw.records)
  return parseAppealsSourceExportJson(`${JSON.stringify(raw, null, 2)}\n`)
}

const manifestFor = (
  source: VerifiedAppealsSourceExport,
  batchSize = 3,
): MigrationManifest =>
  createAppealsManifest({
    municipalityId: source.source.manifest.municipalityId,
    municipalityKey: `fictional-mutated-${source.source.manifest.sourceVersion.slice(-2)}`,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: source.source.manifest.sourceVersion,
    exportChecksum: source.rawChecksum,
    batchSize,
  })

type MemoryState = {
  commitCalls: number
  redirectCalls: number
  municipalityAssertions: number
  failAfterNextCommit: boolean
  checkpoint: MigrationCheckpoint | null
  omitFirstRecord: boolean
  wrongRoutes: boolean
  readonly records: Map<string, MigrationRecord<AppealsMigrationValue>>
  readonly writeCounts: Map<string, number>
}

const createMemoryRuntime = (
  manifest: MigrationManifest,
  plan: AppealsPlan,
  committedObjectIds: Set<string>,
): { readonly runtime: AppealsApplyRuntime; readonly state: MemoryState } => {
  const state: MemoryState = {
    commitCalls: 0,
    redirectCalls: 0,
    municipalityAssertions: 0,
    failAfterNextCommit: false,
    checkpoint: null,
    omitFirstRecord: false,
    wrongRoutes: false,
    records: new Map(),
    writeCounts: new Map(),
  }
  const target: MunicipalityMigrationTarget<AppealsMigrationValue> = {
    checkpoints: {
      read: async () =>
        state.checkpoint ? structuredClone(state.checkpoint) : null,
    },
    loader: {
      commitBatch: async ({ expectedRevision, nextCheckpoint, records }) => {
        const revision = state.checkpoint?.revision ?? 0
        if (revision !== expectedRevision) {
          throw new MigrationOperationalError(
            'MEMORY_REVISION_CONFLICT',
            'Fictional Appeals checkpoint revision changed',
          )
        }
        let inserted = 0
        let updated = 0
        let unchanged = 0
        for (const record of records) {
          const previous = state.records.get(record.mappingKey)
          if (!previous) inserted += 1
          else if (JSON.stringify(previous) === JSON.stringify(record)) {
            unchanged += 1
          } else updated += 1
          state.records.set(record.mappingKey, structuredClone(record))
          state.writeCounts.set(
            record.mappingKey,
            (state.writeCounts.get(record.mappingKey) ?? 0) + 1,
          )
          if (record.value.kind === 'stored-object') {
            committedObjectIds.add(record.targetId)
          }
        }
        state.checkpoint = structuredClone(nextCheckpoint)
        state.commitCalls += 1
        if (state.failAfterNextCommit) {
          state.failAfterNextCommit = false
          throw new Error('fictional failure after atomic commit')
        }
        return { inserted, updated, unchanged }
      },
    },
    promoter: {
      promote: async ({ expectedRevision, readyCheckpoint, reconcile }) => {
        const reconciliation = await reconcile()
        const load = {
          inserted: 0,
          updated: 0,
          unchanged: readyCheckpoint.loadedRecordCount,
        }
        if (reconciliation.verdict !== 'matched') {
          return {
            load: { inserted: 0, updated: 0, unchanged: 0 },
            reconciliation,
            checkpoint: null,
          }
        }
        const completedCheckpoint: MigrationCheckpoint = {
          ...readyCheckpoint,
          revision: expectedRevision + 1,
          status: 'completed',
        }
        state.checkpoint = structuredClone(completedCheckpoint)
        return { load, reconciliation, checkpoint: completedCheckpoint }
      },
    },
    staging: {
      stageBatch: (input) => target.loader.commitBatch(input),
      reset: async () => {
        state.checkpoint = null
        state.records.clear()
      },
    },
  }
  return {
    runtime: {
      assertMunicipality: async ({ municipalityId }) => {
        state.municipalityAssertions += 1
        if (municipalityId !== manifest.municipalityId) {
          throw new Error('wrong municipality')
        }
      },
      target,
      inspector: {
        readSnapshot: async () => {
          const records = [...state.records.values()].map((record) =>
            structuredClone(record),
          )
          return {
            records: state.omitFirstRecord ? records.slice(1) : records,
            featureEnabled: plan.featureEnabled,
            publicRoutes: state.wrongRoutes
              ? [...plan.publicRoutes, '/appeals/fictional-leak']
              : [...plan.publicRoutes],
          }
        },
      },
      platformLegacyRedirectWriter: async (redirects) => {
        const firstWrite = state.redirectCalls === 0
        state.redirectCalls += 1
        return {
          inserted: firstWrite ? redirects.length : 0,
          updated: 0,
          unchanged: firstWrite ? 0 : redirects.length,
        }
      },
    },
    state,
  }
}

const preview = async (version: string, manifest?: MigrationManifest) => {
  const context = contextFor(version)
  const objects = createFictionalAppealsObjectTransfer()
  const result = await runAppealsMigration({
    mode: 'dry-run',
    source: context.source,
    decisions: context.decisions,
    manifest: manifest ?? context.manifest,
    objectTransfer: objects.transfer,
  })
  return { ...context, objects, result }
}

describe('Appeals legacy migration', () => {
  it.each([
    ['0.1.1-beta.20', 'prisma-0.1.1-beta.20', true, 3],
    ['0.1.1-beta.21', 'prisma-0.1.1-beta.21', true, 2],
    ['0.1.1-beta.24', 'prisma-0.1.1-beta.24', false, 0],
  ] as const)(
    'dry-runs the complete %s graph with its exact adapter',
    async (version, adapter, featureEnabled, objectCount) => {
      const output = await preview(version)
      expect(output.result.result).toMatchObject({
        status: 'dry-run',
        reconciliation: { verdict: 'preview' },
      })
      expect(output.result.blockers).toEqual([])
      expect(output.result.plan).toMatchObject({
        sourceVersion: version,
        sourceAdapter: adapter,
        featureEnabled,
        counts: { settings: 1, state: 1, appeal: 1 },
      })
      expect(output.result.objectTransfer).toMatchObject({
        verified: objectCount,
        copied: 0,
      })
      const sourceAppeal = output.source.source.records.appeals[0]
      if (!sourceAppeal) throw new Error('Missing fictional source Appeal')
      expect(output.result.plan.legacyRedirects).toEqual([
        {
          id: createDeterministicTargetId(output.manifest, {
            entityType: 'platform-legacy-redirect',
            legacyId: `Appeal:${sourceAppeal.id}`,
          }),
          municipalityId: output.manifest.municipalityId,
          featureKey: 'appeals',
          fromPath: `/appeals/list/${sourceAppeal.id}`,
          toPath: `/appeals/list/${createDeterministicTargetId(
            output.manifest,
            {
              entityType: 'appeal',
              legacyId: sourceAppeal.id,
            },
          )}`,
          createdAt: sourceAppeal.createdAt,
          updatedAt: sourceAppeal.updatedAt,
        },
      ])
      expect(output.result.legacyRedirects).toEqual({
        inserted: 0,
        updated: 0,
        unchanged: 0,
      })
      expect(
        output.result.plan.records.some(({ value }) =>
          value.kind.includes('notification'),
        ),
      ).toBe(false)
      expect(output.objects.calls.copies).toBe(0)
      if (!featureEnabled) expect(output.result.plan.publicRoutes).toEqual([])
    },
  )

  it('preserves misspelled COMPLIANT provenance and normalizes relation order', async () => {
    const beta21 = await preview('0.1.1-beta.21')
    const appeal = beta21.result.plan.records.find(
      ({ value }) => value.kind === 'appeal',
    )
    expect(appeal?.value).toMatchObject({ kind: 'appeal', type: 'complaint' })
    expect(beta21.result.plan.contentEvidence).toEqual([
      expect.objectContaining({ rawType: 'COMPLIANT' }),
    ])

    const beta20 = await preview('0.1.1-beta.20')
    const gallery = beta20.result.plan.records
      .filter(
        (
          record,
        ): record is typeof record & {
          value: Extract<AppealsMigrationValue, { kind: 'file' }>
        } => record.value.kind === 'file' && record.value.role === 'gallery',
      )
      .sort((left, right) => left.value.position - right.value.position)
    expect(gallery.map(({ value }) => value.originalName)).toEqual([
      'fictional-gallery-a-20.png',
      'fictional-gallery-b-20.jpg',
    ])
    expect(beta20.result.plan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'synthetic-coordinate-cluster' }),
      ]),
    )
  })

  it('selects only the three exact serving versions and audit formats', () => {
    expect(selectAppealsSourceAdapter('0.1.1-beta.20')).toMatchObject({
      auditSnapshotFormat: 'basic',
    })
    expect(selectAppealsSourceAdapter('0.1.1-beta.21')).toMatchObject({
      auditSnapshotFormat: 'file-snapshot',
    })
    expect(selectAppealsSourceAdapter('0.1.1-beta.24')).toMatchObject({
      auditSnapshotFormat: 'file-snapshot',
    })
    for (const version of ['0.1.1-beta.22', '0.1.1-beta.23', '1.0.0']) {
      expect(() => selectAppealsSourceAdapter(version)).toThrow(
        expect.objectContaining({ code: 'APPEALS_SOURCE_VERSION_UNKNOWN' }),
      )
    }
  })

  it('rejects schema, table, audit, count, records, objects, and strict-shape drift', () => {
    const raw = fixtureFor('0.1.1-beta.20').rawExport
    const schema = JSON.parse(raw) as AppealsSourceExport
    schema.manifest.schemaFingerprint = 'a'.repeat(64)
    expect(() => parseAppealsSourceExport(schema)).toThrow(
      expect.objectContaining({ code: 'APPEALS_SCHEMA_FINGERPRINT_MISMATCH' }),
    )
    const tables = JSON.parse(raw) as AppealsSourceExport
    tables.manifest.tableNames = tables.manifest.tableNames.slice(1)
    expect(() => parseAppealsSourceExport(tables)).toThrow(
      expect.objectContaining({
        code: 'APPEALS_SCHEMA_TABLE_INVENTORY_MISMATCH',
      }),
    )
    const audit = JSON.parse(raw) as AppealsSourceExport
    audit.manifest.auditSnapshotFormat = 'file-snapshot'
    expect(() => parseAppealsSourceExport(audit)).toThrow(
      expect.objectContaining({ code: 'APPEALS_AUDIT_FORMAT_MISMATCH' }),
    )
    const counts = JSON.parse(raw) as AppealsSourceExport
    counts.manifest.sourceCounts.Appeal += 1
    expect(() => parseAppealsSourceExport(counts)).toThrow(
      expect.objectContaining({ code: 'APPEALS_SOURCE_COUNT_MISMATCH' }),
    )
    const records = JSON.parse(raw) as AppealsSourceExport
    const appeal = records.records.appeals[0]
    if (!appeal) throw new Error('Missing fictional Appeal')
    records.records.appeals[0] = { ...appeal, no: 'DRIFTED' }
    expect(() => parseAppealsSourceExport(records)).toThrow(
      expect.objectContaining({ code: 'APPEALS_RECORDS_CHECKSUM_MISMATCH' }),
    )
    const objects = JSON.parse(raw) as AppealsSourceExport
    objects.manifest.objectsChecksum = 'b'.repeat(64)
    expect(() => parseAppealsSourceExport(objects)).toThrow(
      expect.objectContaining({ code: 'APPEALS_OBJECTS_CHECKSUM_MISMATCH' }),
    )
    const strict = JSON.parse(raw) as AppealsSourceExport & {
      privateNote?: string
    }
    strict.privateNote = 'private-person@fictional.test'
    expect(() => parseAppealsSourceExport(strict)).toThrow(
      expect.objectContaining({ code: 'APPEALS_EXPORT_SHAPE_INVALID' }),
    )
  })

  it('turns unresolved real-data policy into blockers before runtime or object access', async () => {
    const source = mutateSource('0.1.1-beta.20', (value) => {
      const appeal = value.records.appeals[0]
      const file = value.records.files[0]
      if (!appeal || !file) throw new Error('Missing fictional source rows')
      value.records.appeals[0] = { ...appeal, public: null }
      value.records.files[0] = { ...file, sourceObject: null }
      value.manifest.abandonedPrefixedTables = ['___Appeal']
    })
    const decisions = parseAppealsTransformDecisionsJson(
      fixtureFor('0.1.1-beta.20').rawDecisions,
    )
    const manifest = manifestFor(source)
    let municipalityAssertions = 0
    let reads = 0
    await expect(
      runAppealsMigration({
        mode: 'apply',
        source,
        decisions,
        manifest,
        runtime: {
          assertMunicipality: async () => {
            municipalityAssertions += 1
          },
          target: {
            checkpoints: { read: async () => null },
            loader: {
              commitBatch: async () => ({
                inserted: 0,
                updated: 0,
                unchanged: 0,
              }),
            },
            promoter: {
              promote: async () => {
                throw new Error('Blocked migration must not promote')
              },
            },
            staging: {
              stageBatch: async () => {
                throw new Error('Blocked migration must not stage records')
              },
              reset: async () => {
                throw new Error('Blocked migration must not reset staging')
              },
            },
          },
          inspector: {
            readSnapshot: async () => ({
              records: [],
              featureEnabled: true,
              publicRoutes: [],
            }),
          },
          platformLegacyRedirectWriter: async () => {
            throw new Error('Blocked migration must not write redirects')
          },
        },
        objectTransfer: {
          reader: {
            read: async () => {
              reads += 1
              return null
            },
          },
          copier: createFictionalAppealsObjectTransfer().transfer.copier,
        },
      }),
    ).rejects.toMatchObject({ code: 'APPEALS_UNRESOLVED_BLOCKERS' })
    expect(municipalityAssertions).toBe(0)
    expect(reads).toBe(0)
  })

  it('requires exact reviewed dictionary and settings decisions', async () => {
    const context = contextFor('0.1.1-beta.24')
    const missingTopic: VerifiedAppealsTransformDecisions = {
      ...context.decisions,
      topicMappings: [],
    }
    const dryRun = await runAppealsMigration({
      mode: 'dry-run',
      source: context.source,
      decisions: missingTopic,
      manifest: context.manifest,
    })
    expect(dryRun.blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'reviewedMapping' }),
      ]),
    )
    const unknownSettings: VerifiedAppealsTransformDecisions = {
      ...context.decisions,
      selectedSettingsId: 'unknown-settings',
    }
    await expect(
      runAppealsMigration({
        mode: 'dry-run',
        source: context.source,
        decisions: unknownSettings,
        manifest: context.manifest,
      }),
    ).rejects.toMatchObject({ code: 'APPEALS_SELECTED_SETTINGS_UNKNOWN' })
  })

  it('verifies every source object before target objects or rows are written', async () => {
    const output = await preview('0.1.1-beta.20')
    const memory = createMemoryRuntime(
      output.manifest,
      output.result.plan,
      output.objects.committedObjectIds,
    )
    let reads = 0
    const transfer: AppealsObjectTransfer = {
      reader: {
        read: async (source) => {
          reads += 1
          return reads === 2
            ? new TextEncoder().encode('wrong fictional bytes')
            : output.objects.transfer.reader.read(source)
        },
      },
      copier: output.objects.transfer.copier,
    }
    await expect(
      runAppealsMigration({
        mode: 'apply',
        source: output.source,
        decisions: output.decisions,
        manifest: output.manifest,
        runtime: memory.runtime,
        objectTransfer: transfer,
      }),
    ).rejects.toMatchObject({ code: 'APPEALS_SOURCE_OBJECT_MISMATCH' })
    expect(reads).toBe(2)
    expect(output.objects.calls.copies).toBe(0)
    expect(memory.state.commitCalls).toBe(0)
  })

  it('checks municipality identity before reading object bytes', async () => {
    const output = await preview('0.1.1-beta.20')
    const memory = createMemoryRuntime(
      output.manifest,
      output.result.plan,
      output.objects.committedObjectIds,
    )
    let reads = 0
    const runtime: AppealsApplyRuntime = {
      ...memory.runtime,
      assertMunicipality: async () => {
        throw new Error('fictional wrong municipality')
      },
    }
    await expect(
      runAppealsMigration({
        mode: 'apply',
        source: output.source,
        decisions: output.decisions,
        manifest: output.manifest,
        runtime,
        objectTransfer: {
          ...output.objects.transfer,
          reader: {
            read: async (source) => {
              reads += 1
              return output.objects.transfer.reader.read(source)
            },
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'APPEALS_MUNICIPALITY_IDENTITY_MISMATCH' })
    expect(reads).toBe(0)
    expect(memory.state.commitCalls).toBe(0)
  })

  it('binds deterministic IDs to municipality, database, and exact version', () => {
    const base = contextFor('0.1.1-beta.20').manifest
    const identity = { entityType: 'appeal', legacyId: 'fictional-one' }
    const baseId = createDeterministicTargetId(base, identity)
    expect(createDeterministicTargetId(base, identity)).toBe(baseId)
    for (const changed of [
      { ...base, municipalityId: '99000000-0000-4000-8000-000000000099' },
      { ...base, source: { ...base.source, database: 'another_fictional_db' } },
      { ...base, source: { ...base.source, version: '0.1.1-beta.21' } },
    ]) {
      expect(createDeterministicTargetId(changed, identity)).not.toBe(baseId)
    }
  })

  it('resumes after an acknowledged atomic commit and converges to a no-op', async () => {
    const output = await preview('0.1.1-beta.20')
    const memory = createMemoryRuntime(
      output.manifest,
      output.result.plan,
      output.objects.committedObjectIds,
    )
    memory.state.failAfterNextCommit = true
    const first = await runAppealsMigration({
      mode: 'apply',
      source: output.source,
      decisions: output.decisions,
      manifest: output.manifest,
      runtime: memory.runtime,
      objectTransfer: output.objects.transfer,
    })
    expect(first.result).toMatchObject({
      status: 'failed',
      failure: { phase: 'load', code: 'UNEXPECTED_FAILURE' },
    })
    expect(memory.state.redirectCalls).toBe(0)
    const resumed = await runAppealsMigration({
      mode: 'apply',
      source: output.source,
      decisions: output.decisions,
      manifest: output.manifest,
      runtime: memory.runtime,
      objectTransfer: output.objects.transfer,
    })
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.legacyRedirects).toEqual({
      inserted: 1,
      updated: 0,
      unchanged: 0,
    })
    expect(memory.state.records.size).toBe(output.result.plan.records.length)
    const commits = memory.state.commitCalls
    const copies = output.objects.calls.copies
    const writes = [...memory.state.writeCounts.values()].reduce(
      (sum, count) => sum + count,
      0,
    )
    const noOp = await runAppealsMigration({
      mode: 'apply',
      source: output.source,
      decisions: output.decisions,
      manifest: output.manifest,
      runtime: memory.runtime,
      objectTransfer: output.objects.transfer,
    })
    expect(noOp.result.status).toBe('completed')
    expect(noOp.legacyRedirects).toEqual({
      inserted: 0,
      updated: 0,
      unchanged: 1,
    })
    expect(memory.state.commitCalls).toBe(commits)
    expect(output.objects.calls.copies).toBe(copies)
    expect(
      [...memory.state.writeCounts.values()].reduce(
        (sum, count) => sum + count,
        0,
      ),
    ).toBe(writes)
  })

  it('rejects reviewed-decision drift at checkpoint preflight before object access', async () => {
    const output = await preview('0.1.1-beta.20')
    const memory = createMemoryRuntime(
      output.manifest,
      output.result.plan,
      output.objects.committedObjectIds,
    )
    const completed = await runAppealsMigration({
      mode: 'apply',
      source: output.source,
      decisions: output.decisions,
      manifest: output.manifest,
      runtime: memory.runtime,
      objectTransfer: output.objects.transfer,
    })
    expect(completed.result.status).toBe('completed')
    let reads = 0
    const changed: VerifiedAppealsTransformDecisions = {
      ...output.decisions,
      rules: { ...output.decisions.rules, version: 'fictional-v2' },
    }
    await expect(
      runAppealsMigration({
        mode: 'apply',
        source: output.source,
        decisions: changed,
        manifest: output.manifest,
        runtime: memory.runtime,
        objectTransfer: {
          ...output.objects.transfer,
          reader: {
            read: async (source) => {
              reads += 1
              return output.objects.transfer.reader.read(source)
            },
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'MANIFEST_CHECKSUM_MISMATCH' })
    expect(reads).toBe(0)
  })

  it('fails exact reconciliation on feature-route or record drift', async () => {
    const output = await preview('0.1.1-beta.24')
    const memory = createMemoryRuntime(
      output.manifest,
      output.result.plan,
      output.objects.committedObjectIds,
    )
    memory.state.wrongRoutes = true
    const result = await runAppealsMigration({
      mode: 'apply',
      source: output.source,
      decisions: output.decisions,
      manifest: output.manifest,
      runtime: memory.runtime,
    })
    expect(result.result).toMatchObject({
      status: 'failed',
      failure: {
        phase: 'reconciliation',
        code: 'RECONCILIATION_MISMATCH',
      },
      reconciliation: { verdict: 'mismatched' },
    })
  })

  it('rejects an inexact platform legacy redirect result', async () => {
    const output = await preview('0.1.1-beta.24')
    const memory = createMemoryRuntime(
      output.manifest,
      output.result.plan,
      output.objects.committedObjectIds,
    )
    await expect(
      runAppealsMigration({
        mode: 'apply',
        source: output.source,
        decisions: output.decisions,
        manifest: output.manifest,
        runtime: {
          ...memory.runtime,
          platformLegacyRedirectWriter: async () => ({
            inserted: 0,
            updated: 0,
            unchanged: 0,
          }),
        },
      }),
    ).rejects.toMatchObject({
      code: 'APPEALS_LEGACY_REDIRECT_RECONCILIATION_FAILED',
    })
  })

  it('keeps source PII and malformed content out of diagnostics and errors', async () => {
    const context = contextFor('0.1.1-beta.20')
    const diagnostics: MigrationDiagnostic[] = []
    await runAppealsMigration({
      mode: 'dry-run',
      source: context.source,
      decisions: context.decisions,
      manifest: context.manifest,
      objectTransfer: createFictionalAppealsObjectTransfer().transfer,
      diagnostics: (diagnostic) => {
        diagnostics.push(diagnostic)
      },
    })
    const serialized = JSON.stringify(diagnostics)
    for (const personal of [
      'Fictional Citizen Twenty',
      'citizen20@fictional.test',
      '+380000000020',
      'Fictional beta20 Appeal body',
    ]) {
      expect(serialized).not.toContain(personal)
    }
    const malformed = JSON.parse(
      context.fixture.rawExport,
    ) as AppealsSourceExport & {
      leakedValue?: string
    }
    malformed.leakedValue = 'private-person@fictional.test'
    let error: unknown
    try {
      parseAppealsSourceExport(malformed)
    } catch (caught) {
      error = caught
    }
    expect(JSON.stringify(error)).not.toContain('private-person@fictional.test')
  })

  it('requires an approved municipality persistence adapter for apply', async () => {
    const context = contextFor('0.1.1-beta.24')
    await expect(
      runAppealsMigration({
        mode: 'apply',
        source: context.source,
        decisions: context.decisions,
        manifest: context.manifest,
      }),
    ).rejects.toMatchObject({ code: 'APPEALS_APPLY_RUNTIME_REQUIRED' })
  })
})
