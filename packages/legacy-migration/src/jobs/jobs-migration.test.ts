import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'
import { checksumJson } from '../canonical-json'
import {
  createFictionalJobsMigrationFixture,
  createFictionalJobsObjectTransfer,
  type FictionalJobsMigrationFixture,
} from '../fixtures/jobs/fictional-jobs-fixtures'
import type { MigrationDiagnostic } from '../migration-diagnostics'
import { MigrationOperationalError } from '../migration-error'
import type { MigrationScope } from '../migration-manifest'
import type {
  JsonValue,
  MigrationCheckpoint,
  MigrationRecord,
  MunicipalityMigrationTarget,
} from '../migration-model'
import {
  type JobsTransformDecisions,
  parseJobsTransformDecisions,
} from './jobs-decisions'
import {
  createJobsManifest,
  type JobsApplyRuntime,
  runJobsMigration,
} from './jobs-migration'
import type { JobsMigrationValue, JobsPlan } from './jobs-model'
import { transferJobsObjects } from './jobs-object-transfer'
import {
  checksumJobsSourceObjects,
  checksumJobsSourceRecords,
  expectedJobsSourceCounts,
  type JobsSourceExport,
  jobsDatamodelBlobFingerprints,
  jobsDatamodelTreeFingerprint,
  jobsServingTableNames,
  parseJobsSourceExport,
  parseJobsSourceExportJson,
} from './jobs-source'
import { selectJobsSourceAdapter } from './jobs-version'

type MemoryRuntimeState = {
  commitCalls: number
  municipalityAssertions: number
  featureAssertions: number
  referenceAssertions: number
  failAfterNextCommit: boolean
  checkpoint: MigrationCheckpoint | null
  readonly records: Map<string, MigrationRecord<JobsMigrationValue>>
  readonly writeCounts: Map<string, number>
}

const createMemoryRuntime = (
  fixture: FictionalJobsMigrationFixture,
  plan: JobsPlan,
  committedObjectIds: Set<string>,
  overrides?: {
    readonly municipalityMismatch?: boolean
    readonly featureMismatch?: boolean
    readonly assignmentEvidenceMismatch?: boolean
    readonly referenceMismatch?: boolean
    readonly publicRoutes?: readonly string[]
    readonly publicSearchObjectIds?: readonly string[]
  },
): {
  readonly runtime: JobsApplyRuntime
  readonly state: MemoryRuntimeState
} => {
  const state: MemoryRuntimeState = {
    commitCalls: 0,
    municipalityAssertions: 0,
    featureAssertions: 0,
    referenceAssertions: 0,
    failAfterNextCommit: false,
    checkpoint: null,
    records: new Map(),
    writeCounts: new Map(),
  }
  const target: MunicipalityMigrationTarget<JobsMigrationValue> = {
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
            'Fictional target checkpoint revision changed',
          )
        }
        let inserted = 0
        let updated = 0
        let unchanged = 0
        for (const record of records) {
          const previous = state.records.get(record.mappingKey)
          if (!previous) inserted += 1
          else if (JSON.stringify(previous) === JSON.stringify(record))
            unchanged += 1
          else updated += 1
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
    state,
    runtime: {
      assertMunicipality: async ({ municipalityId }) => {
        state.municipalityAssertions += 1
        if (
          overrides?.municipalityMismatch ||
          municipalityId !== fixture.manifest.municipalityId
        ) {
          throw new Error('wrong municipality')
        }
      },
      assertFeatureAssignment: async ({
        expectedEnabled,
        sourceVersion,
        sourceCommit,
        rolloutHistory,
      }) => {
        state.featureAssertions += 1
        if (
          overrides?.featureMismatch ||
          overrides?.assignmentEvidenceMismatch ||
          expectedEnabled !== plan.featureEnabled ||
          sourceVersion !== plan.sourceVersion ||
          sourceCommit !== plan.sourceCommit ||
          checksumJson(rolloutHistory as unknown as JsonValue) !==
            checksumJson(plan.rolloutHistory as unknown as JsonValue)
        ) {
          throw new Error('wrong feature assignment')
        }
      },
      assertReferences: async ({ references }) => {
        state.referenceAssertions += 1
        if (
          overrides?.referenceMismatch ||
          checksumJson(references as unknown as JsonValue) !==
            checksumJson(plan.references as unknown as JsonValue)
        ) {
          throw new Error('wrong references')
        }
      },
      target,
      inspector: {
        readSnapshot: async (scope: MigrationScope) => {
          if (!state.checkpoint) throw new Error('missing checkpoint')
          return {
            records: [...state.records.values()].map((record) =>
              structuredClone(record),
            ),
            featureEnabled: overrides?.featureMismatch
              ? !plan.featureEnabled
              : plan.featureEnabled,
            publicRoutes: [...(overrides?.publicRoutes ?? plan.publicRoutes)],
            identityMappingCount: state.records.size,
            publicSearchObjectIds: [
              ...(overrides?.publicSearchObjectIds ?? []),
            ],
            historicalSideEffectCount: 0,
            checkpoint: {
              scopeId: scope.id,
              manifestChecksum: scope.manifestChecksum,
              status: 'completed',
            },
            completionAudit: {
              municipalityId: fixture.manifest.municipalityId,
              featureKey: 'jobs',
              action: 'jobs.legacy-import.completed',
              targetId: scope.id,
              details: {
                scopeId: scope.id,
                manifestChecksum: scope.manifestChecksum,
                extractedRecordCount: state.checkpoint.extractedRecordCount,
                loadedRecordCount: state.checkpoint.loadedRecordCount,
                sourceChecksum: state.checkpoint.sourceChecksum,
                targetChecksum: state.checkpoint.targetChecksum,
                featureEnabled: plan.featureEnabled,
              },
            },
          }
        },
      },
    },
  }
}

const preview = async (fixture: FictionalJobsMigrationFixture) => {
  const objects = createFictionalJobsObjectTransfer(fixture)
  const output = await runJobsMigration({
    mode: 'dry-run',
    source: fixture.source,
    decisions: fixture.decisions,
    manifest: fixture.manifest,
    objectTransfer: objects.transfer,
  })
  return { output, objects }
}

const rawSha256 = (raw: string): string =>
  createHash('sha256').update(raw).digest('hex')

const rebindJobsSource = (
  fixture: FictionalJobsMigrationFixture,
  mutate: (source: JobsSourceExport) => void,
  options: { readonly keepReviewedPhysicalFingerprint?: boolean } = {},
) => {
  const value = JSON.parse(fixture.sourceRaw) as JobsSourceExport
  mutate(value)
  value.manifest.sourceCounts = expectedJobsSourceCounts(value.records)
  value.manifest.recordsChecksum = checksumJobsSourceRecords(value.records)
  value.manifest.objectsChecksum = checksumJobsSourceObjects(value.records)
  const raw = JSON.stringify(value)
  const exportChecksum = rawSha256(raw)
  const decisionValue = JSON.parse(
    fixture.decisionsRaw,
  ) as JobsTransformDecisions
  decisionValue.sourceExportChecksum = exportChecksum
  if (!options.keepReviewedPhysicalFingerprint) {
    decisionValue.physicalDatabaseFingerprint =
      value.manifest.physicalDatabaseFingerprint
  }
  const source = parseJobsSourceExportJson(raw)
  return {
    value,
    source,
    decisions: parseJobsTransformDecisions(decisionValue),
    manifest: createJobsManifest({
      municipalityId: value.manifest.municipalityId,
      municipalityKey: fixture.manifest.municipalityKey,
      sourceDatabase: value.manifest.sourceDatabase,
      sourceVersion: source.source.manifest.sourceVersion,
      exportChecksum,
      batchSize: fixture.manifest.batchSize,
    }),
  }
}

const first = <Value>(values: readonly Value[]): Value => {
  const value = values[0]
  if (value === undefined)
    throw new Error('Expected non-empty fictional fixture')
  return value
}

describe('Jobs legacy migration', () => {
  it('dry-runs rich, sparse, and disabled fixtures for all installed versions', async () => {
    const rich = await preview(createFictionalJobsMigrationFixture('rich'))
    const sparse = await preview(createFictionalJobsMigrationFixture('sparse'))
    const disabled = await preview(
      createFictionalJobsMigrationFixture('disabled'),
    )

    expect(rich.output).toMatchObject({
      blockers: [],
      result: { status: 'dry-run', reconciliation: { verdict: 'preview' } },
      plan: {
        sourceVersion: '0.1.1-beta.12',
        featureEnabled: true,
        counts: {
          settings: 1,
          category: 1,
          vacancy: 2,
          requirement: 6,
          'stored-object': 2,
          'competition-result': 1,
          application: 2,
          'resume-file': 1,
        },
      },
      objectTransfer: { verified: 2, copied: 0 },
    })
    expect(sparse.output).toMatchObject({
      blockers: [],
      plan: {
        sourceVersion: '0.1.1-beta.13',
        featureEnabled: true,
        counts: { vacancy: 1, application: 0, 'stored-object': 0 },
      },
    })
    expect(disabled.output).toMatchObject({
      blockers: [],
      plan: {
        sourceVersion: '0.1.1-beta.14',
        featureEnabled: false,
        counts: { vacancy: 1, application: 1, 'stored-object': 1 },
        publicRoutes: [],
      },
    })
    expect(rich.objects.calls.copies).toBe(0)
    expect(disabled.objects.calls.copies).toBe(0)
    expect(rich.output.plan.publicRoutes).toEqual([
      '/jobs',
      '/jobs/show/vacancy-hromada-archived',
      '/jobs/show/vacancy-hromada-primary',
    ])
  })

  it('pins exact serving versions, commits, and behavior-only deltas', () => {
    expect(jobsDatamodelTreeFingerprint).toBe(
      '25a31e430d18a0abfbbc9d610b359a73e4edaea9',
    )
    expect(Object.keys(jobsDatamodelBlobFingerprints)).toHaveLength(6)
    expect(jobsServingTableNames).toHaveLength(28)
    expect(jobsServingTableNames).toContain(
      '_JobsRestrictionsToJobsRestrictionsRequirements',
    )
    expect(selectJobsSourceAdapter('0.1.1-beta.12')).toMatchObject({
      sourceCommit: '752d4221b0af38d8fc0bcd742f3c2ed68d105926',
      auditSnapshotFormat: 'basic',
      resumeSearchCountAvailable: false,
    })
    expect(selectJobsSourceAdapter('0.1.1-beta.13')).toMatchObject({
      sourceCommit: '42e71a65c1ad90d436076e0a15d497a26f9172a2',
      auditSnapshotFormat: 'file-snapshot',
      resumeSearchCountAvailable: false,
    })
    expect(selectJobsSourceAdapter('0.1.1-beta.14')).toMatchObject({
      sourceCommit: 'a8a968611da844bd72fba6937a5fb4e62d03e016',
      auditSnapshotFormat: 'file-snapshot',
      resumeSearchCountAvailable: true,
    })
    expect(() => selectJobsSourceAdapter('0.1.1-beta.11')).toThrow(
      expect.objectContaining({ code: 'JOBS_SOURCE_VERSION_UNKNOWN' }),
    )
    expect(() => selectJobsSourceAdapter('1.0.0')).toThrow(
      expect.objectContaining({ code: 'JOBS_SOURCE_VERSION_UNKNOWN' }),
    )
  })

  it('rejects tree, logical schema, physical inventory, residue, count, checksum, and shape drift', () => {
    const fixture = createFictionalJobsMigrationFixture('rich')
    const mutate = (apply: (source: JobsSourceExport) => void) => {
      const source = JSON.parse(fixture.sourceRaw) as JobsSourceExport
      apply(source)
      return source
    }
    expect(() =>
      parseJobsSourceExport(
        mutate((source) => {
          source.manifest.datamodelTreeFingerprint = 'a'.repeat(40)
        }),
      ),
    ).toThrow(
      expect.objectContaining({ code: 'JOBS_DATAMODEL_FINGERPRINT_MISMATCH' }),
    )
    expect(() =>
      parseJobsSourceExport(
        mutate((source) => {
          source.manifest.schemaFingerprint = 'a'.repeat(64)
        }),
      ),
    ).toThrow(
      expect.objectContaining({ code: 'JOBS_SCHEMA_FINGERPRINT_MISMATCH' }),
    )
    expect(() =>
      parseJobsSourceExport(
        mutate((source) => {
          source.manifest.tableNames = source.manifest.tableNames.slice(1)
        }),
      ),
    ).toThrow(
      expect.objectContaining({ code: 'JOBS_SCHEMA_TABLE_INVENTORY_MISMATCH' }),
    )
    expect(() =>
      parseJobsSourceExport(
        mutate((source) => {
          const table = first(source.manifest.tableNames)
          const descriptor = source.manifest.physicalTables[table]
          if (!descriptor) throw new Error('Missing fictional descriptor')
          descriptor.engine = 'MyISAM'
        }),
      ),
    ).toThrow(
      expect.objectContaining({
        code: 'JOBS_PHYSICAL_TABLE_FINGERPRINT_MISMATCH',
      }),
    )
    expect(() =>
      parseJobsSourceExport(
        mutate((source) => {
          const table = first(source.manifest.tableNames)
          delete source.manifest.physicalTables[table]
        }),
      ),
    ).toThrow(
      expect.objectContaining({
        code: 'JOBS_PHYSICAL_TABLE_DESCRIPTORS_INCOMPLETE',
      }),
    )
    expect(() =>
      parseJobsSourceExport(
        mutate((source) => {
          const table = first(source.manifest.tableNames)
          const descriptor = source.manifest.physicalTables[table]
          if (!descriptor) throw new Error('Missing fictional descriptor')
          const index = first(descriptor.indexes)
          first(index.columns).name = 'unknown_column'
        }),
      ),
    ).toThrow(
      expect.objectContaining({ code: 'JOBS_PHYSICAL_INDEX_COLUMN_UNKNOWN' }),
    )
    expect(() =>
      parseJobsSourceExport(
        mutate((source) => {
          source.manifest.abandonedPrefixedTables = ['___Vacancy']
        }),
      ),
    ).toThrow(expect.objectContaining({ code: 'JOBS_ABANDONED_V1_RESIDUE' }))
    expect(() =>
      parseJobsSourceExport(
        mutate((source) => {
          source.manifest.sourceCounts.Vacancy += 1
        }),
      ),
    ).toThrow(expect.objectContaining({ code: 'JOBS_SOURCE_COUNT_MISMATCH' }))
    expect(() =>
      parseJobsSourceExport(
        mutate((source) => {
          first(source.records.vacancies).title = 'Drifted fictional title'
        }),
      ),
    ).toThrow(
      expect.objectContaining({ code: 'JOBS_RECORDS_CHECKSUM_MISMATCH' }),
    )
    expect(() =>
      parseJobsSourceExport(
        mutate((source) => {
          ;(source as JobsSourceExport & { extra?: boolean }).extra = true
        }),
      ),
    ).toThrow(expect.objectContaining({ code: 'JOBS_EXPORT_SHAPE_INVALID' }))
  })

  it('requires each actual physical database fingerprint to be reviewed', async () => {
    const fixture = createFictionalJobsMigrationFixture('sparse')
    const rebound = rebindJobsSource(
      fixture,
      (value) => {
        const table = first(value.manifest.tableNames)
        const descriptor = value.manifest.physicalTables[table]
        if (!descriptor) throw new Error('Missing fictional descriptor')
        descriptor.engine = 'MyISAM'
        value.manifest.physicalTableFingerprints[table] = checksumJson(
          value.manifest.physicalTables[table] as unknown as JsonValue,
        )
        value.manifest.physicalDatabaseFingerprint = checksumJson(
          [...value.manifest.tableNames].sort().map((name) => ({
            table: name,
            fingerprint: value.manifest.physicalTableFingerprints[name],
          })) as JsonValue,
        )
      },
      { keepReviewedPhysicalFingerprint: true },
    )
    await expect(
      runJobsMigration({
        mode: 'dry-run',
        source: rebound.source,
        decisions: rebound.decisions,
        manifest: rebound.manifest,
      }),
    ).rejects.toMatchObject({ code: 'JOBS_PHYSICAL_SCHEMA_REVIEW_MISMATCH' })
  })

  it('produces byte-for-byte repeatable fictional exports, decisions, plans, and IDs', async () => {
    const first = createFictionalJobsMigrationFixture('rich')
    const second = createFictionalJobsMigrationFixture('rich')
    expect(second.sourceRaw).toBe(first.sourceRaw)
    expect(second.decisionsRaw).toBe(first.decisionsRaw)

    const firstPlan = (await preview(first)).output
    const secondPlan = (await preview(second)).output
    expect(secondPlan.executionIdentity).toEqual(firstPlan.executionIdentity)
    expect(secondPlan.plan).toEqual(firstPlan.plan)
  })

  it('blocks source values that exceed target contract and database limits', async () => {
    const fixture = createFictionalJobsMigrationFixture('rich')
    const rebound = rebindJobsSource(fixture, (source) => {
      const vacancy = first(source.records.vacancies)
      vacancy.experience = Array.from(
        { length: 5 },
        () => `<p>${'漢'.repeat(80_000)}</p>`,
      ).join('')
      first(source.records.resumes).accompanyingText = 'x'.repeat(1_001)
      source.records.scalarLists.additionalRequirements.push(
        ...Array.from({ length: 500 }, (_, index) => ({
          vacancyId: vacancy.id,
          position: index + 1,
          value: `Synthetic requirement ${index + 1}`,
        })),
      )
      const document = source.records.scalarLists.documents.find(
        ({ vacancyId }) => vacancyId === vacancy.id,
      )
      if (!document) throw new Error('Missing fictional document requirement')
      document.position = 1_000_001
    })
    const objects = createFictionalJobsObjectTransfer(fixture)
    const output = await runJobsMigration({
      mode: 'dry-run',
      source: rebound.source,
      decisions: rebound.decisions,
      manifest: rebound.manifest,
      objectTransfer: objects.transfer,
    })
    expect(output.blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'invalid-target-value',
          path: 'experience',
        }),
        expect.objectContaining({
          code: 'invalid-target-value',
          path: 'accompanyingText',
        }),
        expect.objectContaining({
          code: 'invalid-target-value',
          path: 'additional-requirement',
        }),
        expect.objectContaining({
          code: 'invalid-target-value',
          path: 'required-document.position',
        }),
      ]),
    )
  })

  it('blocks apply before any target access when reviewed decisions are incomplete', async () => {
    const fixture = createFictionalJobsMigrationFixture('sparse')
    const dry = await preview(fixture)
    const committed = new Set<string>()
    const memory = createMemoryRuntime(fixture, dry.output.plan, committed)
    const decisions = parseJobsTransformDecisions({
      ...fixture.decisions,
      organizationReferences: [],
    })
    await expect(
      runJobsMigration({
        mode: 'apply',
        source: fixture.source,
        decisions,
        manifest: fixture.manifest,
        runtime: memory.runtime,
      }),
    ).rejects.toMatchObject({ code: 'JOBS_UNRESOLVED_BLOCKERS' })
    expect(memory.state.municipalityAssertions).toBe(0)
    expect(memory.state.commitCalls).toBe(0)
  })

  it('requires municipality, feature assignment, and every external reference preflight', async () => {
    const fixture = createFictionalJobsMigrationFixture('sparse')
    const plan = (await preview(fixture)).output.plan
    for (const [override, code] of [
      [{ municipalityMismatch: true }, 'JOBS_MUNICIPALITY_IDENTITY_MISMATCH'],
      [{ featureMismatch: true }, 'JOBS_FEATURE_ASSIGNMENT_MISMATCH'],
      [
        { assignmentEvidenceMismatch: true },
        'JOBS_FEATURE_ASSIGNMENT_MISMATCH',
      ],
      [{ referenceMismatch: true }, 'JOBS_TARGET_REFERENCE_MISMATCH'],
    ] as const) {
      const committed = new Set<string>()
      const memory = createMemoryRuntime(fixture, plan, committed, override)
      await expect(
        runJobsMigration({
          mode: 'apply',
          source: fixture.source,
          decisions: fixture.decisions,
          manifest: fixture.manifest,
          runtime: memory.runtime,
        }),
      ).rejects.toMatchObject({ code })
      expect(memory.state.commitCalls).toBe(0)
    }
  })

  it('applies in bounded batches, resumes after an atomic post-commit failure, and no-ops on rerun', async () => {
    const fixture = createFictionalJobsMigrationFixture('rich')
    const plan = (await preview(fixture)).output.plan
    const committed = new Set<string>()
    const objects = createFictionalJobsObjectTransfer(fixture, committed)
    const memory = createMemoryRuntime(fixture, plan, committed)
    memory.state.failAfterNextCommit = true

    const failed = await runJobsMigration({
      mode: 'apply',
      source: fixture.source,
      decisions: fixture.decisions,
      manifest: fixture.manifest,
      runtime: memory.runtime,
      objectTransfer: objects.transfer,
    })
    expect(failed.result).toMatchObject({ status: 'failed' })
    expect(memory.state.checkpoint).toMatchObject({
      revision: 1,
      status: 'running',
    })

    const resumed = await runJobsMigration({
      mode: 'apply',
      source: fixture.source,
      decisions: fixture.decisions,
      manifest: fixture.manifest,
      runtime: memory.runtime,
      objectTransfer: objects.transfer,
    })
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(memory.state.records.size).toBe(plan.records.length)
    expect([...memory.state.writeCounts.values()]).toEqual(
      expect.arrayContaining([1]),
    )
    expect(
      [...memory.state.writeCounts.values()].every((count) => count === 1),
    ).toBe(true)
    const callsAfterResume = memory.state.commitCalls
    const copiesAfterResume = objects.calls.copies

    const rerun = await runJobsMigration({
      mode: 'apply',
      source: fixture.source,
      decisions: fixture.decisions,
      manifest: fixture.manifest,
      runtime: memory.runtime,
      objectTransfer: objects.transfer,
    })
    expect(rerun.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
    })
    expect(memory.state.commitCalls).toBe(callsAfterResume)
    expect(objects.calls.copies).toBe(copiesAfterResume)
    expect(rerun.objectTransfer.unchanged).toBe(plan.objects.length)
  })

  it('blocks reviewed-decision drift against an existing checkpoint before object access', async () => {
    const fixture = createFictionalJobsMigrationFixture('rich')
    const plan = (await preview(fixture)).output.plan
    const committed = new Set<string>()
    const objects = createFictionalJobsObjectTransfer(fixture, committed)
    const memory = createMemoryRuntime(fixture, plan, committed)
    const completed = await runJobsMigration({
      mode: 'apply',
      source: fixture.source,
      decisions: fixture.decisions,
      manifest: fixture.manifest,
      runtime: memory.runtime,
      objectTransfer: objects.transfer,
    })
    expect(completed.result.status).toBe('completed')
    const copies = objects.calls.copies
    const changed = parseJobsTransformDecisions({
      ...fixture.decisions,
      review: { ...fixture.decisions.review, changeTicket: 'changed-review' },
    })
    await expect(
      runJobsMigration({
        mode: 'apply',
        source: fixture.source,
        decisions: changed,
        manifest: fixture.manifest,
        runtime: memory.runtime,
        objectTransfer: objects.transfer,
      }),
    ).rejects.toMatchObject({ code: 'MANIFEST_CHECKSUM_MISMATCH' })
    expect(objects.calls.copies).toBe(copies)
  })

  it('verifies PDF size, checksum, signature, idempotent copy, and committed conflicts', async () => {
    const fixture = createFictionalJobsMigrationFixture('rich')
    const plan = (await preview(fixture)).output.plan
    const object = first(plan.objects)
    const invalidPdf = new TextEncoder().encode('not-a-pdf')
    const invalidObject = {
      ...object,
      source: {
        ...object.source,
        byteSize: invalidPdf.byteLength,
        sha256: createHash('sha256').update(invalidPdf).digest('hex'),
      },
    }
    await expect(
      transferJobsObjects({
        mode: 'dry-run',
        objects: [invalidObject],
        reader: { read: async () => invalidPdf },
      }),
    ).rejects.toMatchObject({
      code: 'JOBS_SOURCE_OBJECT_PDF_SIGNATURE_INVALID',
    })

    const committed = new Set<string>([object.target.objectId])
    const storage = createFictionalJobsObjectTransfer(fixture, committed)
    storage.targetBytes.set(object.target.objectId, new Uint8Array([1, 2, 3]))
    await expect(
      transferJobsObjects({
        mode: 'apply',
        objects: [object],
        reader: storage.transfer.reader,
        copier: storage.transfer.copier,
      }),
    ).rejects.toMatchObject({ code: 'JOBS_TARGET_OBJECT_CONFLICT' })
  })

  it('fails exact reconciliation on route/search drift and preserves disabled data', async () => {
    const fixture = createFictionalJobsMigrationFixture('disabled')
    const plan = (await preview(fixture)).output.plan
    const committed = new Set<string>()
    const objects = createFictionalJobsObjectTransfer(fixture, committed)
    const memory = createMemoryRuntime(fixture, plan, committed, {
      publicRoutes: ['/jobs'],
      publicSearchObjectIds: ['leaked-private-object'],
    })
    const output = await runJobsMigration({
      mode: 'apply',
      source: fixture.source,
      decisions: fixture.decisions,
      manifest: fixture.manifest,
      runtime: memory.runtime,
      objectTransfer: objects.transfer,
    })
    expect(output.result).toMatchObject({
      status: 'failed',
      failure: { code: 'RECONCILIATION_MISMATCH' },
    })
    expect(memory.state.records.size).toBe(plan.records.length)
    expect(plan.featureEnabled).toBe(false)
  })

  it('emits only PII-free operational diagnostics', async () => {
    const fixture = createFictionalJobsMigrationFixture('rich')
    const plan = (await preview(fixture)).output.plan
    const committed = new Set<string>()
    const objects = createFictionalJobsObjectTransfer(fixture, committed)
    const memory = createMemoryRuntime(fixture, plan, committed)
    const diagnostics: MigrationDiagnostic[] = []
    const output = await runJobsMigration({
      mode: 'apply',
      source: fixture.source,
      decisions: fixture.decisions,
      manifest: fixture.manifest,
      runtime: memory.runtime,
      objectTransfer: objects.transfer,
      diagnostics: (diagnostic) => {
        diagnostics.push(diagnostic)
      },
    })
    expect(output.result.status).toBe('completed')
    const serialized = JSON.stringify(diagnostics)
    for (const secret of [
      'Вигаданий кандидат Один',
      'fictional-1@jobs.example.test',
      '+380000000001',
      'Синтетичне текстове резюме',
      'Внутрішня тестова нотатка',
    ]) {
      expect(serialized).not.toContain(secret)
    }
    expect(serialized).toContain('load.completed')
  })
})
