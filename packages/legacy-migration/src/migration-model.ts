import type { MigrationManifest, MigrationScope } from './migration-manifest'

export type JsonPrimitive = boolean | number | string | null
export type JsonValue =
  | JsonPrimitive
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue }

export type LegacyRecordIdentity = {
  readonly entityType: string
  readonly legacyId: string
}

export type ExtractPage<SourceRecord> = {
  readonly records: readonly SourceRecord[]
  readonly nextCursor: string | null
  readonly sourceChecksum: string
}

export type MigrationExtractor<SourceRecord> = {
  readonly extractPage: (input: {
    readonly manifest: MigrationManifest
    readonly afterCursor: string | null
    readonly limit: number
  }) => Promise<ExtractPage<SourceRecord>>
}

export type PreparedMigrationRecord<TargetValue extends JsonValue> = {
  readonly identity: LegacyRecordIdentity
  readonly value: TargetValue
}

export type MigrationRecord<TargetValue extends JsonValue> =
  PreparedMigrationRecord<TargetValue> & {
    readonly mappingKey: string
    readonly targetId: string
  }

export type MigrationTransformer<
  SourceRecord,
  TargetValue extends JsonValue,
> = {
  readonly transformPage: (input: {
    readonly manifest: MigrationManifest
    readonly sourceRecords: readonly SourceRecord[]
    readonly targetIdFor: (identity: LegacyRecordIdentity) => string
  }) => Promise<readonly PreparedMigrationRecord<TargetValue>[]>
}

export type MigrationCheckpoint = {
  readonly scopeId: string
  readonly manifestChecksum: string
  readonly revision: number
  readonly status: 'running' | 'ready' | 'completed'
  readonly cursor: string | null
  readonly extractedRecordCount: number
  readonly loadedRecordCount: number
  readonly sourceChecksum: string
  readonly targetChecksum: string
}

export type MigrationCheckpointReader = {
  readonly read: (scope: MigrationScope) => Promise<MigrationCheckpoint | null>
}

export type MigrationLoadReport = {
  readonly inserted: number
  readonly updated: number
  readonly unchanged: number
}

export type MigrationLoader<TargetValue extends JsonValue> = {
  /**
   * Writes target rows, identity mappings, and `nextCheckpoint` in one
   * transaction. The municipality runner invokes this only through final
   * promotion; it remains public for focused adapter tests and tooling.
   */
  readonly commitBatch: (input: {
    readonly scope: MigrationScope
    readonly expectedRevision: number
    readonly nextCheckpoint: MigrationCheckpoint
    readonly records: readonly MigrationRecord<TargetValue>[]
  }) => Promise<MigrationLoadReport>
}

export type MigrationPromotionReport = {
  /** Committed live-target effects; all counts are zero after a rollback. */
  readonly load: MigrationLoadReport
  readonly reconciliation: ReconciliationReport
  /** Present only when promotion and reconciliation committed successfully. */
  readonly checkpoint: MigrationCheckpoint | null
}

export type MigrationPromoter = {
  /**
   * Promotes every staged record for the scope, reconciles the resulting live
   * projection, and marks the checkpoint completed in one transaction.
   * A mismatched reconciliation must roll the entire promotion back.
   */
  readonly promote: (input: {
    readonly scope: MigrationScope
    readonly expectedRevision: number
    readonly readyCheckpoint: MigrationCheckpoint
    readonly reconcile: () => Promise<ReconciliationReport>
  }) => Promise<MigrationPromotionReport>
}

export type MigrationStagingControl<TargetValue extends JsonValue> = {
  /** Persists transformed rows and the running/ready checkpoint atomically. */
  readonly stageBatch: MigrationLoader<TargetValue>['commitBatch']
  /** Removes an incomplete checkpoint and its staged records atomically. */
  readonly reset: (input: {
    readonly scope: MigrationScope
    readonly expectedRevision: number
  }) => Promise<void>
}

export type MunicipalityMigrationTarget<TargetValue extends JsonValue> = {
  readonly checkpoints: MigrationCheckpointReader
  readonly loader: MigrationLoader<TargetValue>
  readonly promoter: MigrationPromoter
  readonly staging: MigrationStagingControl<TargetValue>
}

export type ReconciliationComparison = {
  readonly name: string
  readonly expected: number | string
  readonly actual: number | string
  readonly matches: boolean
}

export type ReconciliationReport = {
  readonly verdict: 'matched' | 'mismatched' | 'preview'
  readonly comparisons: readonly ReconciliationComparison[]
}

export type MigrationReconciler = {
  readonly reconcile: (input: {
    readonly scope: MigrationScope
    readonly mode: 'apply' | 'dry-run'
    readonly evidence: MigrationEvidence
  }) => Promise<ReconciliationReport>
}

export type MigrationEvidence = {
  readonly extractedRecordCount: number
  readonly loadedRecordCount: number
  readonly sourceChecksum: string
  readonly targetChecksum: string
}

export type MigrationFailurePhase =
  | 'checkpoint'
  | 'extract'
  | 'transform'
  | 'load'
  | 'reconciliation'

export type MigrationFailure = {
  readonly phase: MigrationFailurePhase
  readonly code: string
  readonly message: string
}

export type MigrationRunResult = {
  readonly runId: string
  readonly scope: MigrationScope
  readonly status: 'completed' | 'dry-run' | 'failed'
  readonly evidence: MigrationEvidence
  readonly load: MigrationLoadReport
  readonly reconciliation: ReconciliationReport | null
  readonly failure: MigrationFailure | null
}
