import { describe, expect, it } from 'vitest'

import manifest from '../fixtures/test-hromada/fixture-content.migration.json'
import fixtureRecords from '../fixtures/test-hromada/fixture-content.raw.json'
import { checksumJson } from './canonical-json'
import type { MigrationDiagnostic } from './migration-diagnostics'
import { MigrationOperationalError } from './migration-error'
import type { MigrationScope } from './migration-manifest'
import type {
  JsonValue,
  MigrationCheckpoint,
  MigrationRecord,
  MunicipalityMigrationTarget,
} from './migration-model'
import { runMunicipalityMigration } from './run-municipality-migration'

type SourcePage = (typeof fixtureRecords)[number]

const createExtractor = (observedCursors: (string | null)[]) => ({
  extractPage: async ({
    afterCursor,
    limit,
  }: {
    readonly afterCursor: string | null
    readonly limit: number
  }) => {
    observedCursors.push(afterCursor)
    const offset =
      afterCursor === null
        ? 0
        : fixtureRecords.findIndex((record) => record.id === afterCursor) + 1
    const records = fixtureRecords.slice(offset, offset + limit)
    const hasNextPage = offset + records.length < fixtureRecords.length
    return {
      records,
      nextCursor: hasNextPage ? (records.at(-1)?.id ?? null) : null,
      sourceChecksum: checksumJson(records),
    }
  },
})

const transformer = {
  transformPage: async ({
    sourceRecords,
    targetIdFor,
  }: {
    readonly sourceRecords: readonly SourcePage[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) =>
    sourceRecords.map((source) => {
      const identity = {
        entityType: 'page',
        legacyId: source.id,
      }
      return {
        identity,
        value: {
          title: source.title,
          relatedTargetId: targetIdFor(identity),
        },
      }
    }),
}

const createMemoryTarget = (
  failAfterCommit: number | null = null,
  reconciliationMismatches = 0,
) => {
  let checkpoint: MigrationCheckpoint | null = null
  let commitCount = 0
  let promotionCount = 0
  let checkpointReadCount = 0
  let injected = false
  let remainingReconciliationMismatches = reconciliationMismatches
  let records = new Map<
    string,
    { readonly record: MigrationRecord<JsonValue>; writes: number }
  >()
  const stagedRecords = new Map<string, MigrationRecord<JsonValue>>()
  let visibleRecords = records

  const target: MunicipalityMigrationTarget<JsonValue> = {
    checkpoints: {
      read: async (_scope: MigrationScope) => {
        checkpointReadCount += 1
        return checkpoint
      },
    },
    loader: {
      commitBatch: async ({
        expectedRevision,
        nextCheckpoint,
        records: batch,
      }: {
        readonly scope: MigrationScope
        readonly expectedRevision: number
        readonly nextCheckpoint: MigrationCheckpoint
        readonly records: readonly MigrationRecord<JsonValue>[]
      }) => {
        if ((checkpoint?.revision ?? 0) !== expectedRevision) {
          throw new MigrationOperationalError(
            'CHECKPOINT_CONFLICT',
            'Fixture checkpoint changed concurrently',
          )
        }

        for (const record of batch) {
          stagedRecords.set(record.targetId, record)
        }
        checkpoint = nextCheckpoint
        commitCount += 1

        if (failAfterCommit === commitCount && !injected) {
          injected = true
          throw new MigrationOperationalError(
            'INJECTED_AFTER_COMMIT',
            'Fixture connection was lost after commit',
          )
        }

        return {
          inserted: batch.length,
          updated: 0,
          unchanged: 0,
        }
      },
    },
    promoter: {
      promote: async ({ expectedRevision, readyCheckpoint, reconcile }) => {
        if (
          checkpoint?.revision !== expectedRevision ||
          checkpoint.status !== 'ready'
        ) {
          throw new MigrationOperationalError(
            'CHECKPOINT_CONFLICT',
            'Fixture checkpoint changed before promotion',
          )
        }
        promotionCount += 1
        const candidate = new Map(records)
        let inserted = 0
        let updated = 0
        for (const record of stagedRecords.values()) {
          const existing = candidate.get(record.targetId)
          if (existing) {
            updated += 1
            candidate.set(record.targetId, {
              record,
              writes: existing.writes + 1,
            })
          } else {
            inserted += 1
            candidate.set(record.targetId, { record, writes: 1 })
          }
        }
        visibleRecords = candidate
        const reconciliation = await reconcile()
        visibleRecords = records
        const load = {
          inserted,
          updated,
          unchanged: stagedRecords.size - inserted - updated,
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
        records = candidate
        visibleRecords = records
        stagedRecords.clear()
        checkpoint = completedCheckpoint
        return { load, reconciliation, checkpoint: completedCheckpoint }
      },
    },
    staging: {
      stageBatch: (input) => target.loader.commitBatch(input),
      reset: async ({ expectedRevision }) => {
        if (
          checkpoint?.revision !== expectedRevision ||
          checkpoint.status === 'completed'
        ) {
          throw new MigrationOperationalError(
            'CHECKPOINT_RESET_CONFLICT',
            'Fixture checkpoint cannot be reset',
          )
        }
        checkpoint = null
        stagedRecords.clear()
      },
    },
  }

  const reconciler = {
    reconcile: async ({
      mode,
      evidence,
    }: {
      readonly scope: MigrationScope
      readonly mode: 'apply' | 'dry-run'
      readonly evidence: {
        readonly loadedRecordCount: number
      }
    }) => {
      const forceMismatch =
        mode === 'apply' && remainingReconciliationMismatches > 0
      if (forceMismatch) remainingReconciliationMismatches -= 1
      const matches =
        !forceMismatch && visibleRecords.size === evidence.loadedRecordCount
      return {
        verdict:
          mode === 'dry-run'
            ? ('preview' as const)
            : matches
              ? ('matched' as const)
              : ('mismatched' as const),
        comparisons: [
          {
            name: 'record-count',
            expected: evidence.loadedRecordCount,
            actual: forceMismatch ? 'injected-mismatch' : visibleRecords.size,
            matches,
          },
        ],
      }
    },
  }

  return {
    target,
    reconciler,
    getCheckpoint: () => checkpoint,
    getCheckpointReadCount: () => checkpointReadCount,
    getCommitCount: () => commitCount,
    getPromotionCount: () => promotionCount,
    getRecords: () => [...records.values()],
    getStagedRecords: () => [...stagedRecords.values()],
  }
}

describe('runMunicipalityMigration', () => {
  it('dry-runs every ETL page without writes or checkpoints', async () => {
    const observedCursors: (string | null)[] = []
    const memory = createMemoryTarget()
    const diagnostics: MigrationDiagnostic[] = []

    const result = await runMunicipalityMigration({
      manifest,
      mode: 'dry-run',
      extractor: createExtractor(observedCursors),
      transformer,
      target: memory.target,
      reconciler: memory.reconciler,
      diagnostics: (event) => {
        diagnostics.push(event)
      },
      runId: 'dry-run-fixture',
      now: () => new Date('2026-01-01T00:00:00.000Z'),
    })

    expect(result.status).toBe('dry-run')
    expect(result.evidence).toMatchObject({
      extractedRecordCount: 5,
      loadedRecordCount: 5,
    })
    expect(observedCursors).toEqual([null, 'legacy-002', 'legacy-004'])
    expect(memory.getCheckpoint()).toBeNull()
    expect(memory.getCheckpointReadCount()).toBe(0)
    expect(memory.getRecords()).toHaveLength(0)
    expect(memory.getCommitCount()).toBe(0)
    expect(diagnostics.map(({ event }) => event)).toContain(
      'reconciliation.completed',
    )
    expect(() =>
      diagnostics.map((event) => JSON.stringify(event)),
    ).not.toThrow()
  })

  it('resumes staged extraction after a post-commit failure without touching live rows', async () => {
    const observedCursors: (string | null)[] = []
    const memory = createMemoryTarget(2)
    const run = () =>
      runMunicipalityMigration({
        manifest,
        extractor: createExtractor(observedCursors),
        transformer,
        target: memory.target,
        reconciler: memory.reconciler,
      })

    const failed = await run()
    expect(failed).toMatchObject({
      status: 'failed',
      failure: {
        phase: 'load',
        code: 'INJECTED_AFTER_COMMIT',
      },
    })
    expect(memory.getCheckpoint()).toMatchObject({
      revision: 2,
      status: 'running',
      cursor: 'legacy-004',
    })
    expect(memory.getRecords()).toHaveLength(0)
    expect(memory.getStagedRecords()).toHaveLength(4)

    const resumed = await run()
    expect(resumed.status).toBe('completed')
    expect(observedCursors).toEqual([null, 'legacy-002', 'legacy-004'])
    expect(memory.getRecords()).toHaveLength(5)
    expect(memory.getRecords().map(({ writes }) => writes)).toEqual([
      1, 1, 1, 1, 1,
    ])
    expect(memory.getCommitCount()).toBe(3)
    expect(memory.getPromotionCount()).toBe(1)
    expect(memory.getStagedRecords()).toHaveLength(0)

    const repeated = await run()
    expect(repeated.status).toBe('completed')
    expect(memory.getCommitCount()).toBe(3)
    expect(memory.getPromotionCount()).toBe(1)
    expect(memory.getRecords().map(({ writes }) => writes)).toEqual([
      1, 1, 1, 1, 1,
    ])
  })

  it('rolls back a mismatched promotion and retries reconciliation from ready staging', async () => {
    const observedCursors: (string | null)[] = []
    const memory = createMemoryTarget(null, 1)
    const run = () =>
      runMunicipalityMigration({
        manifest,
        extractor: createExtractor(observedCursors),
        transformer,
        target: memory.target,
        reconciler: memory.reconciler,
      })

    const failed = await run()
    expect(failed).toMatchObject({
      status: 'failed',
      failure: {
        phase: 'reconciliation',
        code: 'RECONCILIATION_MISMATCH',
      },
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'mismatched' },
    })
    expect(memory.getCheckpoint()).toMatchObject({
      revision: 3,
      status: 'ready',
      cursor: null,
    })
    expect(memory.getRecords()).toHaveLength(0)
    expect(memory.getStagedRecords()).toHaveLength(5)

    const resumed = await run()
    expect(resumed).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(observedCursors).toEqual([null, 'legacy-002', 'legacy-004'])
    expect(memory.getPromotionCount()).toBe(2)
    expect(memory.getRecords()).toHaveLength(5)
    expect(memory.getStagedRecords()).toHaveLength(0)
  })

  it('can atomically reset an incomplete staged migration', async () => {
    const memory = createMemoryTarget(null, 1)
    const failed = await runMunicipalityMigration({
      manifest,
      extractor: createExtractor([]),
      transformer,
      target: memory.target,
      reconciler: memory.reconciler,
    })
    expect(failed.status).toBe('failed')

    await memory.target.staging.reset({
      scope: failed.scope,
      expectedRevision: memory.getCheckpoint()?.revision ?? -1,
    })
    expect(memory.getCheckpoint()).toBeNull()
    expect(memory.getStagedRecords()).toHaveLength(0)
    expect(memory.getRecords()).toHaveLength(0)
  })

  it('blocks resume when importer rules change under a checkpoint', async () => {
    const observedCursors: (string | null)[] = []
    const memory = createMemoryTarget()
    const baseOptions = {
      extractor: createExtractor(observedCursors),
      transformer,
      target: memory.target,
      reconciler: memory.reconciler,
    }

    const completed = await runMunicipalityMigration({
      ...baseOptions,
      manifest,
    })
    expect(completed.status).toBe('completed')

    const changed = await runMunicipalityMigration({
      ...baseOptions,
      manifest: {
        ...manifest,
        importerVersion: 'fixture-content/2',
      },
    })
    expect(changed).toMatchObject({
      status: 'failed',
      failure: {
        phase: 'checkpoint',
        code: 'MANIFEST_CHECKSUM_MISMATCH',
      },
    })
    expect(observedCursors).toEqual([null, 'legacy-002', 'legacy-004'])
  })
})
