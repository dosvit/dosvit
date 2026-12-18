/** Strict one-municipality Gender Equality beta.2 importer. */

import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { dryRunOnlyMigrationControls } from '../dry-run-migration-target'
import { createDeterministicTargetId } from '../migration-identity'
import type { MigrationManifest } from '../migration-manifest'
import type { JsonValue, MunicipalityMigrationTarget } from '../migration-model'
import {
  type MunicipalityMigrationOptions,
  runMunicipalityMigration,
} from '../run-municipality-migration'
import { buildGenderEqualityPlan } from './build-gender-equality-plan'
import {
  checksumGenderEqualityTransformDecisions,
  type GenderEqualityTransformDecisions,
} from './gender-equality-decisions'
import { GenderEqualityImportError } from './gender-equality-error'
import type {
  GenderEqualityCoreAssignmentEvidence,
  GenderEqualityExecutionIdentity,
  GenderEqualityMigrationValue,
  GenderEqualityPlan,
  GenderEqualityPlanRecord,
} from './gender-equality-model'
import {
  createGenderEqualityApplyReconciler,
  createGenderEqualityPreviewReconciler,
} from './gender-equality-reconciliation'
import type { VerifiedGenderEqualitySourceExport } from './gender-equality-source'
import type { SupportedGenderEqualitySourceVersion } from './gender-equality-version'
import {
  assertGenderEqualityReferences,
  assertGenderEqualityTenantIdentity,
  createPostgresGenderEqualityTarget,
  type PostgresGenderEqualityTargetOptions,
} from './postgres-gender-equality-target'

export const genderEqualityImporterVersion = 'gender-equality/1'
export const genderEqualityLegacySystem = 'legacy-gender-equality-prisma1'

export type GenderEqualityManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: SupportedGenderEqualitySourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createGenderEqualityManifest = (
  input: GenderEqualityManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'gender-equality',
  source: {
    system: genderEqualityLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: genderEqualityImporterVersion,
  batchSize: input.batchSize ?? 4,
})

const validateInputs = (
  manifest: MigrationManifest,
  source: VerifiedGenderEqualitySourceExport,
  decisions: GenderEqualityTransformDecisions,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'gender-equality' &&
    manifest.source.system === genderEqualityLegacySystem &&
    manifest.importerVersion === genderEqualityImporterVersion &&
    manifest.executionIdentity === undefined &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion &&
    decisions.municipalityId === exported.municipalityId &&
    decisions.sourceDatabase === exported.sourceDatabase &&
    decisions.sourceVersion === exported.sourceVersion &&
    decisions.physicalDatabaseFingerprint ===
      exported.physicalDatabaseFingerprint
  if (!matches) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_MANIFEST_SCOPE_MISMATCH',
      'Gender Equality manifest, decisions, and export do not share one scope',
    )
  }
  if (
    manifest.source.exportChecksum !== source.rawChecksum ||
    decisions.sourceExportChecksum !== source.rawChecksum
  ) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_EXPORT_CHECKSUM_MISMATCH',
      'Gender Equality export bytes do not match reviewed manifests',
    )
  }
}

const createPlanExtractor = (records: readonly GenderEqualityPlanRecord[]) => ({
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
      throw new GenderEqualityImportError(
        'GENDER_EQUALITY_CURSOR_INVALID',
        'Gender Equality migration cursor is invalid',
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
    readonly sourceRecords: readonly GenderEqualityPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<GenderEqualityMigrationValue> =
  {
    ...dryRunOnlyMigrationControls,
    checkpoints: {
      read: async () => {
        throw new Error(
          'Gender Equality dry-run must not read a target checkpoint',
        )
      },
    },
    loader: {
      commitBatch: async () => {
        throw new Error('Gender Equality dry-run must not write target rows')
      },
    },
  }

const createExecutionIdentity = (
  source: VerifiedGenderEqualitySourceExport,
  decisions: GenderEqualityTransformDecisions,
  plan: GenderEqualityPlan,
): GenderEqualityExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'gender-equality-transform/v1',
    snapshotKind: source.source.manifest.snapshotKind,
    sourceVersion: source.source.manifest.sourceVersion,
    sourceCommit: source.source.manifest.sourceCommit,
    coreAssignment: source.source.manifest.coreAssignment,
    datamodelTreeFingerprint: source.source.manifest.datamodelTreeFingerprint,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    decisionsChecksum: checksumGenderEqualityTransformDecisions(decisions),
    reviewId: decisions.review.reviewId,
    sectionPolicy: 'exact-fixed-ten-natural-keys-with-inactive-defaults',
    settingsPolicy: 'reviewed-exact-source-partition-and-tag-resolution',
    richTextPolicy: 'legacy-html-to-tiptap-allowlist-v1',
    timestampPolicy: 'source-offset-preserved-defaults-use-captured-at',
    lifecyclePolicy: 'core-authoritative-active-inactive-retained',
    revisionPolicy: 'initial-revision-one',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    sourceVersion: plan.sourceVersion,
    sourceCommit: plan.sourceCommit,
    coreAssignment: plan.coreAssignment,
    featureEnabled: plan.featureEnabled,
    records: plan.records,
    references: plan.references,
    issues: plan.issues,
    counts: plan.counts,
    publishedSectionKeys: plan.publishedSectionKeys,
    publicRoutes: plan.publicRoutes,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const genderEqualityBlockers = (
  plan: GenderEqualityPlan,
): GenderEqualityPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type GenderEqualityAssignmentVerifier = (input: {
  readonly municipalityId: string
  readonly featureKey: 'gender-equality'
  readonly expected: GenderEqualityCoreAssignmentEvidence
}) => Promise<void>

export type RunGenderEqualityMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedGenderEqualitySourceExport
  readonly decisions: GenderEqualityTransformDecisions
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly assignmentVerifier?: GenderEqualityAssignmentVerifier | undefined
  readonly targetOptions?:
    | Omit<
        PostgresGenderEqualityTargetOptions,
        | 'auditEventId'
        | 'auditOccurredAt'
        | 'featureEnabled'
        | 'sourceVersion'
        | 'coreAssignmentId'
        | 'sourceArticleCount'
        | 'sourceSettingsCount'
        | 'sourceInventoryChecksum'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    GenderEqualityPlanRecord,
    GenderEqualityMigrationValue
  >['diagnostics']
}

export const runGenderEqualityMigration = async (
  options: RunGenderEqualityMigrationOptions,
) => {
  validateInputs(options.manifest, options.source, options.decisions)
  const plan = buildGenderEqualityPlan(options.source.source, options.decisions)
  const executionIdentity = createExecutionIdentity(
    options.source,
    options.decisions,
    plan,
  )
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = genderEqualityBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_UNRESOLVED_BLOCKERS',
      `Gender Equality apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  if (
    options.mode === 'apply' &&
    (!options.client || !options.assignmentVerifier)
  ) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_APPLY_RUNTIME_REQUIRED',
      'Gender Equality apply requires tenant PostgreSQL and Core assignment verification',
    )
  }
  if (options.mode === 'apply') {
    try {
      await options.assignmentVerifier?.({
        municipalityId: options.manifest.municipalityId,
        featureKey: 'gender-equality',
        expected: plan.coreAssignment,
      })
    } catch {
      throw new GenderEqualityImportError(
        'GENDER_EQUALITY_CORE_ASSIGNMENT_MISMATCH',
        'Target feature assignment differs from authoritative Core evidence',
      )
    }
    await assertGenderEqualityTenantIdentity(
      options.client as Client,
      options.manifest.municipalityId,
    )
    await assertGenderEqualityReferences(
      options.client as Client,
      plan.references,
    )
  }

  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'gender-equality-migration-audit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresGenderEqualityTarget(options.client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          sourceVersion: plan.sourceVersion,
          coreAssignmentId: plan.coreAssignment.assignmentId,
          sourceArticleCount: plan.counts.sourceArticles,
          sourceSettingsCount: plan.counts.sourceSettings,
          sourceInventoryChecksum: plan.sourceInventoryChecksum,
          ...options.targetOptions,
        })
      : previewTarget
  const reconciler =
    options.mode === 'apply'
      ? createGenderEqualityApplyReconciler(
          options.client as Client,
          effectiveManifest,
          plan,
        )
      : createGenderEqualityPreviewReconciler(plan)
  const result = await runMunicipalityMigration({
    manifest: effectiveManifest,
    mode: options.mode,
    extractor: createPlanExtractor(plan.records),
    transformer: planTransformer,
    target,
    reconciler,
    ...(options.diagnostics ? { diagnostics: options.diagnostics } : {}),
  })
  return { plan, blockers, executionIdentity, result }
}
