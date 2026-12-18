import { randomUUID } from 'node:crypto'

import type {
  MigrationDiagnostic,
  MigrationDiagnosticDetails,
  MigrationDiagnosticEvent,
  MigrationDiagnosticSink,
} from './migration-diagnostics'

export { serializeMigrationDiagnostic } from './migration-diagnostics'

import {
  describeMigrationFailure,
  MigrationOperationalError,
} from './migration-error'

export { MigrationOperationalError } from './migration-error'

import { createDeterministicTargetId } from './migration-identity'

export {
  createDeterministicTargetId,
  createLegacyMappingKey,
} from './migration-identity'

import {
  createMigrationScope,
  parseMigrationManifest,
} from './migration-manifest'

export {
  createMigrationScope,
  migrationManifestSchema,
  parseMigrationManifest,
} from './migration-manifest'

import type {
  JsonValue,
  MigrationCheckpoint,
  MigrationExtractor,
  MigrationFailurePhase,
  MigrationLoadReport,
  MigrationReconciler,
  MigrationRunResult,
  MigrationTransformer,
  MunicipalityMigrationTarget,
  ReconciliationReport,
} from './migration-model'

export type * from './migration-diagnostics'
export type * from './migration-manifest'
export type * from './migration-model'

import {
  assertValidLoadReport,
  emptyMigrationEvidence,
  evidenceFromCheckpoint,
  extendMigrationEvidence,
  materializeMigrationRecords,
  validateCheckpoint,
  validateExtractPage,
} from './migration-run-state'

export type MunicipalityMigrationOptions<
  SourceRecord,
  TargetValue extends JsonValue,
> = {
  readonly manifest: unknown
  readonly mode?: 'apply' | 'dry-run'
  readonly extractor: MigrationExtractor<SourceRecord>
  readonly transformer: MigrationTransformer<SourceRecord, TargetValue>
  readonly target: MunicipalityMigrationTarget<TargetValue>
  readonly reconciler: MigrationReconciler
  readonly diagnostics?: MigrationDiagnosticSink
  readonly runId?: string
  readonly now?: () => Date
}

const zeroLoadReport: MigrationLoadReport = {
  inserted: 0,
  updated: 0,
  unchanged: 0,
}

export const runMunicipalityMigration = async <
  SourceRecord,
  TargetValue extends JsonValue,
>(
  options: MunicipalityMigrationOptions<SourceRecord, TargetValue>,
): Promise<MigrationRunResult> => {
  const manifest = parseMigrationManifest(options.manifest)
  const scope = createMigrationScope(manifest)
  const mode = options.mode ?? 'apply'
  const runId = options.runId ?? randomUUID()
  const now = options.now ?? (() => new Date())
  const emit = async <Event extends MigrationDiagnosticEvent>(
    event: Event,
    details: MigrationDiagnosticDetails[Event],
  ): Promise<void> => {
    if (!options.diagnostics) {
      return
    }
    const diagnostic: MigrationDiagnostic<Event> = {
      timestamp: now().toISOString(),
      runId,
      scopeId: scope.id,
      municipalityKey: scope.municipalityKey,
      featureKey: scope.featureKey,
      event,
      details,
    }
    await options.diagnostics(diagnostic)
  }

  let checkpoint: MigrationCheckpoint | null = null
  let evidence = emptyMigrationEvidence
  let load = zeroLoadReport
  let reconciliation: ReconciliationReport | null = null
  let phase: MigrationFailurePhase = 'checkpoint'

  const fail = async (error: unknown): Promise<MigrationRunResult> => {
    const failure = describeMigrationFailure(phase, error)
    await emit('run.failed', failure)
    return {
      runId,
      scope,
      status: 'failed',
      evidence,
      load,
      reconciliation,
      failure,
    }
  }

  try {
    await emit('run.started', { mode })
    checkpoint =
      mode === 'apply' ? await options.target.checkpoints.read(scope) : null
    if (checkpoint) {
      validateCheckpoint(checkpoint, scope.id, scope.manifestChecksum)
    }
    evidence = evidenceFromCheckpoint(checkpoint)
    await emit('checkpoint.loaded', {
      revision: checkpoint?.revision ?? 0,
      status:
        mode === 'dry-run' ? 'not-read' : (checkpoint?.status ?? 'absent'),
    })

    let cursor = checkpoint?.cursor ?? null
    let revision = checkpoint?.revision ?? 0
    let extractionComplete =
      mode === 'apply' &&
      (checkpoint?.status === 'ready' || checkpoint?.status === 'completed')

    while (!extractionComplete) {
      phase = 'extract'
      const page = await options.extractor.extractPage({
        manifest,
        afterCursor: cursor,
        limit: manifest.batchSize,
      })
      validateExtractPage(page, cursor, manifest.batchSize)
      await emit('extract.completed', {
        recordCount: page.records.length,
        hasNextPage: page.nextCursor !== null,
      })

      phase = 'transform'
      const prepared = await options.transformer.transformPage({
        manifest,
        sourceRecords: page.records,
        targetIdFor: (identity) =>
          createDeterministicTargetId(manifest, identity),
      })
      const records = materializeMigrationRecords(manifest, prepared)
      await emit('transform.completed', {
        sourceRecordCount: page.records.length,
        targetRecordCount: records.length,
      })
      const nextEvidence = extendMigrationEvidence(evidence, page, records)

      if (mode === 'apply') {
        phase = 'load'
        const nextCheckpoint: MigrationCheckpoint = {
          scopeId: scope.id,
          manifestChecksum: scope.manifestChecksum,
          revision: revision + 1,
          status: page.nextCursor === null ? 'ready' : 'running',
          cursor: page.nextCursor,
          ...nextEvidence,
        }
        const report = await options.target.staging.stageBatch({
          scope,
          expectedRevision: revision,
          nextCheckpoint,
          records,
        })
        assertValidLoadReport(report, records.length)
        evidence = nextEvidence
        load = {
          inserted: load.inserted + report.inserted,
          updated: load.updated + report.updated,
          unchanged: load.unchanged + report.unchanged,
        }
        revision = nextCheckpoint.revision
        checkpoint = nextCheckpoint
        await emit('load.completed', report)
        await emit('checkpoint.saved', {
          revision,
          status: nextCheckpoint.status,
        })
      } else {
        evidence = nextEvidence
      }

      cursor = page.nextCursor
      extractionComplete = page.nextCursor === null
    }

    if (mode === 'apply' && checkpoint?.status === 'ready') {
      phase = 'load'
      const promotion = await options.target.promoter.promote({
        scope,
        expectedRevision: checkpoint.revision,
        readyCheckpoint: checkpoint,
        reconcile: async () => {
          phase = 'reconciliation'
          return options.reconciler.reconcile({ scope, mode, evidence })
        },
      })
      reconciliation = promotion.reconciliation
      load =
        reconciliation.verdict === 'matched' ? promotion.load : zeroLoadReport
      if (reconciliation.verdict === 'matched') {
        if (
          promotion.checkpoint?.status !== 'completed' ||
          promotion.checkpoint.revision !== checkpoint.revision + 1
        ) {
          throw new MigrationOperationalError(
            'INVALID_PROMOTION_CHECKPOINT',
            'Migration promoter returned an invalid completed checkpoint',
          )
        }
        checkpoint = promotion.checkpoint
        await emit('checkpoint.saved', {
          revision: checkpoint.revision,
          status: checkpoint.status,
        })
      }
    } else {
      phase = 'reconciliation'
      reconciliation = await options.reconciler.reconcile({
        scope,
        mode,
        evidence,
      })
    }
    await emit('reconciliation.completed', reconciliation)
    if (mode === 'apply' && reconciliation.verdict !== 'matched') {
      return fail(
        new MigrationOperationalError(
          'RECONCILIATION_MISMATCH',
          'Migration reconciliation did not match the target',
        ),
      )
    }

    const status = mode === 'apply' ? 'completed' : 'dry-run'
    await emit('run.completed', { status })
    return {
      runId,
      scope,
      status,
      evidence,
      load,
      reconciliation,
      failure: null,
    }
  } catch (error) {
    return fail(error)
  }
}
