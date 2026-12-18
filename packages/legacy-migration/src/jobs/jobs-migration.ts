/** Strict version-aware one-municipality legacy Jobs importer. */

import { checksumJson } from '../canonical-json'
import { dryRunOnlyMigrationControls } from '../dry-run-migration-target'
import { MigrationOperationalError } from '../migration-error'
import { createDeterministicTargetId } from '../migration-identity'
import {
  createMigrationScope,
  type MigrationManifest,
} from '../migration-manifest'
import type {
  JsonValue,
  MigrationCheckpoint,
  MigrationReconciler,
  MunicipalityMigrationTarget,
} from '../migration-model'
import { validateCheckpoint } from '../migration-run-state'
import {
  type MunicipalityMigrationOptions,
  runMunicipalityMigration,
} from '../run-municipality-migration'
import { buildJobsPlan } from './build-jobs-plan'
import {
  checksumJobsTransformDecisions,
  type VerifiedJobsTransformDecisions,
} from './jobs-decisions'
import { JobsImportError } from './jobs-error'
import type {
  JobsExecutionIdentity,
  JobsMigrationValue,
  JobsPlan,
  JobsPlanRecord,
  JobsReferenceRequirement,
  JobsRolloutHistoryEntry,
} from './jobs-model'
import {
  type JobsObjectTransfer,
  transferJobsObjects,
} from './jobs-object-transfer'
import {
  createJobsApplyReconciler,
  createJobsPreviewReconciler,
  type JobsTargetInspector,
} from './jobs-reconciliation'
import type { VerifiedJobsSourceExport } from './jobs-source'
import type { JobsSourceVersion } from './jobs-version'

export const jobsImporterVersion = 'jobs/1'
export const jobsLegacySystem = 'legacy-jobs-prisma1'

export type JobsManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: JobsSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createJobsManifest = (
  input: JobsManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'jobs',
  source: {
    system: jobsLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: jobsImporterVersion,
  batchSize: input.batchSize ?? 250,
})

const validateManifestAndInputs = (
  manifest: MigrationManifest,
  source: VerifiedJobsSourceExport,
  decisions: VerifiedJobsTransformDecisions,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'jobs' &&
    manifest.source.system === jobsLegacySystem &&
    manifest.importerVersion === jobsImporterVersion &&
    manifest.executionIdentity === undefined &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion &&
    decisions.municipalityId === exported.municipalityId &&
    decisions.sourceDatabase === exported.sourceDatabase &&
    decisions.sourceVersion === exported.sourceVersion
  if (!matches) {
    throw new JobsImportError(
      'JOBS_MANIFEST_SCOPE_MISMATCH',
      'Jobs manifest, decisions, and immutable export do not share one scope',
    )
  }
  if (
    manifest.source.exportChecksum !== source.rawChecksum ||
    decisions.sourceExportChecksum !== source.rawChecksum
  ) {
    throw new JobsImportError(
      'JOBS_EXPORT_CHECKSUM_MISMATCH',
      'Jobs export bytes do not match the reviewed manifests',
    )
  }
  if (
    decisions.physicalDatabaseFingerprint !==
    exported.physicalDatabaseFingerprint
  ) {
    throw new JobsImportError(
      'JOBS_PHYSICAL_SCHEMA_REVIEW_MISMATCH',
      'Jobs physical database fingerprint differs from reviewed decisions',
    )
  }
}

const createPlanExtractor = (records: readonly JobsPlanRecord[]) => ({
  extractPage: async ({
    afterCursor,
    limit,
  }: {
    readonly manifest: MigrationManifest
    readonly afterCursor: string | null
    readonly limit: number
  }) => {
    const offset = afterCursor === null ? 0 : Number(afterCursor)
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      offset > records.length
    ) {
      throw new JobsImportError(
        'JOBS_CURSOR_INVALID',
        'Jobs migration cursor is invalid',
      )
    }
    const page = records.slice(offset, offset + limit)
    const nextOffset = offset + page.length
    return {
      records: page,
      nextCursor: nextOffset < records.length ? String(nextOffset) : null,
      sourceChecksum: checksumJson(page as unknown as JsonValue),
    }
  },
})

const planTransformer = {
  transformPage: async ({
    sourceRecords,
  }: {
    readonly manifest: MigrationManifest
    readonly sourceRecords: readonly JobsPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<JobsMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('Jobs dry-run must not read a target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('Jobs dry-run must not write target rows')
    },
  },
}

const createExecutionIdentity = (
  source: VerifiedJobsSourceExport,
  decisions: VerifiedJobsTransformDecisions,
  plan: JobsPlan,
): JobsExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'jobs-transform/v1',
    sourceVersion: source.source.manifest.sourceVersion,
    sourceCommit: source.source.manifest.sourceCommit,
    sourceAdapter: plan.sourceAdapter,
    datamodelTreeFingerprint: source.source.manifest.datamodelTreeFingerprint,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    decisionsChecksum: checksumJobsTransformDecisions(decisions),
    reviewId: decisions.review.reviewId,
    policyId: decisions.personalDataPolicy.policyId,
    timezone: source.source.manifest.sourceTimezone,
    settingsPolicy: 'reviewed-single-graph-or-explicit-absent-defaults',
    actorPolicy: 'resume-bound-reviewed-mapping-no-user-temp-inference',
    referencePolicy: 'vacancy-bound-reviewed-reference-and-target-preflight',
    duplicatePolicy: 'exact-reviewed-partition-per-vacancy-actor',
    representationPolicy: 'reviewed-exactly-one-text-or-pdf',
    richTextPolicy: 'tinymce-html-to-tiptap-allowlist-v1',
    lifecyclePolicy: 'source-state-reviewed-archive-instant',
    objectPolicy: 'verified-pdf-precopy-before-ready-metadata-v1',
    notificationPolicy: 'no-historical-notification-generation',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    sourceVersion: plan.sourceVersion,
    sourceCommit: plan.sourceCommit,
    sourceAdapter: plan.sourceAdapter,
    rolloutHistory: plan.rolloutHistory,
    records: plan.records,
    objects: plan.objects,
    references: plan.references,
    issues: plan.issues,
    counts: plan.counts,
    dimensionCounts: plan.dimensionCounts,
    dispositionCounts: plan.dispositionCounts,
    sourceCounts: plan.sourceCounts,
    resumeCountEvidence: plan.resumeCountEvidence,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
    publicRoutes: plan.publicRoutes,
  } as unknown as JsonValue),
})

export const jobsBlockers = (plan: JobsPlan): JobsPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type JobsApplyRuntime = {
  readonly assertMunicipality: (input: {
    readonly municipalityId: string
  }) => Promise<void>
  readonly assertFeatureAssignment: (input: {
    readonly municipalityId: string
    readonly featureKey: 'jobs'
    readonly expectedEnabled: boolean
    readonly sourceVersion: JobsSourceVersion
    readonly sourceCommit: string
    readonly rolloutHistory: readonly JobsRolloutHistoryEntry[]
  }) => Promise<void>
  readonly assertReferences: (input: {
    readonly municipalityId: string
    readonly references: readonly JobsReferenceRequirement[]
  }) => Promise<void>
  readonly target: MunicipalityMigrationTarget<JobsMigrationValue>
  readonly inspector: JobsTargetInspector
}

export type JobsApplyRuntimeFactoryInput = {
  readonly manifest: MigrationManifest
  readonly plan: JobsPlan
  readonly capturedAt: string
  readonly objectTransfer?: JobsObjectTransfer | undefined
}

export type RunJobsMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedJobsSourceExport
  readonly decisions: VerifiedJobsTransformDecisions
  readonly manifest: MigrationManifest
  readonly runtime?: JobsApplyRuntime | undefined
  readonly runtimeFactory?:
    | ((input: JobsApplyRuntimeFactoryInput) => Promise<JobsApplyRuntime>)
    | undefined
  readonly objectTransfer?: JobsObjectTransfer | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    JobsPlanRecord,
    JobsMigrationValue
  >['diagnostics']
}

const assertApplyPreconditions = async (
  runtime: JobsApplyRuntime,
  manifest: MigrationManifest,
  plan: JobsPlan,
): Promise<void> => {
  try {
    await runtime.assertMunicipality({
      municipalityId: manifest.municipalityId,
    })
  } catch {
    throw new JobsImportError(
      'JOBS_MUNICIPALITY_IDENTITY_MISMATCH',
      'Jobs target is not the reviewed municipality database',
    )
  }
  try {
    await runtime.assertFeatureAssignment({
      municipalityId: manifest.municipalityId,
      featureKey: 'jobs',
      expectedEnabled: plan.featureEnabled,
      sourceVersion: plan.sourceVersion,
      sourceCommit: plan.sourceCommit,
      rolloutHistory: plan.rolloutHistory,
    })
  } catch {
    throw new JobsImportError(
      'JOBS_FEATURE_ASSIGNMENT_MISMATCH',
      'Jobs target feature assignment differs from the reviewed Core export',
    )
  }
  try {
    await runtime.assertReferences({
      municipalityId: manifest.municipalityId,
      references: plan.references,
    })
  } catch {
    throw new JobsImportError(
      'JOBS_TARGET_REFERENCE_MISMATCH',
      'Jobs target does not contain every reviewed owning reference',
    )
  }
}

export const runJobsMigration = async (options: RunJobsMigrationOptions) => {
  validateManifestAndInputs(options.manifest, options.source, options.decisions)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildJobsPlan(options.source, options.decisions, targetIdFor)
  const executionIdentity = createExecutionIdentity(
    options.source,
    options.decisions,
    plan,
  )
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = jobsBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new JobsImportError(
      'JOBS_UNRESOLVED_BLOCKERS',
      `Jobs apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  const runtime =
    options.mode === 'apply' && !options.runtime && options.runtimeFactory
      ? await options.runtimeFactory({
          manifest: effectiveManifest,
          plan,
          capturedAt: options.source.source.manifest.capturedAt,
          ...(options.objectTransfer
            ? { objectTransfer: options.objectTransfer }
            : {}),
        })
      : options.runtime
  if (options.mode === 'apply' && !runtime) {
    throw new JobsImportError(
      'JOBS_APPLY_RUNTIME_REQUIRED',
      'Jobs apply requires an approved municipality persistence adapter',
    )
  }
  if (options.mode === 'apply') {
    const applyRuntime = runtime as JobsApplyRuntime
    await assertApplyPreconditions(applyRuntime, options.manifest, plan)
    const scope = createMigrationScope(effectiveManifest)
    let checkpoint: MigrationCheckpoint | null
    try {
      checkpoint = await applyRuntime.target.checkpoints.read(scope)
    } catch (error) {
      if (error instanceof MigrationOperationalError) throw error
      throw new JobsImportError(
        'JOBS_CHECKPOINT_PREFLIGHT_FAILED',
        'Jobs target checkpoint preflight failed',
      )
    }
    if (checkpoint) {
      validateCheckpoint(checkpoint, scope.id, scope.manifestChecksum)
    }
  }
  const objectTransfer = await transferJobsObjects({
    mode: options.mode,
    objects: plan.objects,
    ...(options.objectTransfer
      ? {
          reader: options.objectTransfer.reader,
          copier: options.objectTransfer.copier,
        }
      : {}),
  })
  const target =
    options.mode === 'apply'
      ? (runtime as JobsApplyRuntime).target
      : previewTarget
  const reconciler: MigrationReconciler =
    options.mode === 'apply'
      ? createJobsApplyReconciler(
          effectiveManifest,
          plan,
          objectTransfer,
          (runtime as JobsApplyRuntime).inspector,
          options.objectTransfer?.copier,
        )
      : createJobsPreviewReconciler(plan, objectTransfer)
  const result = await runMunicipalityMigration({
    manifest: effectiveManifest,
    mode: options.mode,
    extractor: createPlanExtractor(plan.records),
    transformer: planTransformer,
    target,
    reconciler,
    ...(options.diagnostics ? { diagnostics: options.diagnostics } : {}),
  })
  return { plan, blockers, executionIdentity, objectTransfer, result }
}
