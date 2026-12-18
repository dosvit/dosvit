/** Strict version-aware one-municipality legacy Prozorro Tenders importer. */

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
import { buildProzorroTendersPlan } from './build-prozorro-tenders-plan'
import {
  assertProzorroTendersReferences,
  assertProzorroTendersTenantIdentity,
  createPostgresProzorroTendersTarget,
  type PostgresProzorroTendersTargetOptions,
} from './postgres-prozorro-tenders-target'
import {
  checksumProzorroTendersTransformDecisions,
  type ProzorroTendersTransformDecisions,
} from './prozorro-tenders-decisions'
import { ProzorroTendersImportError } from './prozorro-tenders-error'
import type {
  ProzorroTendersCoreAssignmentEvidence,
  ProzorroTendersExecutionIdentity,
  ProzorroTendersMigrationValue,
  ProzorroTendersPlan,
  ProzorroTendersPlanRecord,
} from './prozorro-tenders-model'
import {
  createPostgresProzorroTendersTargetInspector,
  createProzorroTendersApplyReconciler,
  createProzorroTendersPreviewReconciler,
} from './prozorro-tenders-reconciliation'
import type { VerifiedProzorroTendersSourceExport } from './prozorro-tenders-source'
import type { SupportedProzorroTendersSourceVersion } from './prozorro-tenders-version'

export const prozorroTendersImporterVersion = 'prozorro-tenders/1'
export const prozorroTendersLegacySystem = 'legacy-prozorro-tenders-prisma1'

export type ProzorroTendersManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: SupportedProzorroTendersSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createProzorroTendersManifest = (
  input: ProzorroTendersManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'prozorro-tenders',
  source: {
    system: prozorroTendersLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: prozorroTendersImporterVersion,
  batchSize: input.batchSize ?? 250,
})

const validateInputs = (
  manifest: MigrationManifest,
  source: VerifiedProzorroTendersSourceExport,
  decisions: ProzorroTendersTransformDecisions,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'prozorro-tenders' &&
    manifest.source.system === prozorroTendersLegacySystem &&
    manifest.importerVersion === prozorroTendersImporterVersion &&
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
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_MANIFEST_SCOPE_MISMATCH',
      'Prozorro Tenders manifest, decisions, and export do not share one scope',
    )
  }
  if (
    manifest.source.exportChecksum !== source.rawChecksum ||
    decisions.sourceExportChecksum !== source.rawChecksum
  ) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_EXPORT_CHECKSUM_MISMATCH',
      'Prozorro Tenders export bytes do not match reviewed manifests',
    )
  }
}

const createPlanExtractor = (
  records: readonly ProzorroTendersPlanRecord[],
) => ({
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
      throw new ProzorroTendersImportError(
        'PROZORRO_TENDERS_CURSOR_INVALID',
        'Prozorro Tenders migration cursor is invalid',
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
    readonly sourceRecords: readonly ProzorroTendersPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<ProzorroTendersMigrationValue> =
  {
    ...dryRunOnlyMigrationControls,
    checkpoints: {
      read: async () => {
        throw new Error(
          'Prozorro Tenders dry-run must not read a target checkpoint',
        )
      },
    },
    loader: {
      commitBatch: async () => {
        throw new Error('Prozorro Tenders dry-run must not write target rows')
      },
    },
  }

const createExecutionIdentity = (
  source: VerifiedProzorroTendersSourceExport,
  decisions: ProzorroTendersTransformDecisions,
  plan: ProzorroTendersPlan,
): ProzorroTendersExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'prozorro-tenders-transform/v1',
    snapshotKind: source.source.manifest.snapshotKind,
    sourceVersion: source.source.manifest.sourceVersion,
    sourceCommit: source.source.manifest.sourceCommit,
    coreAssignment: source.source.manifest.coreAssignment,
    datamodelTreeFingerprint: source.source.manifest.datamodelTreeFingerprint,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    decisionsChecksum: checksumProzorroTendersTransformDecisions(decisions),
    reviewId: decisions.review.reviewId,
    moneyPolicy: 'mysql-float-text-to-postgres-numeric-no-js-number',
    timestampPolicy: 'offset-required-canonical-utc-target',
    ownerPolicy: 'reviewed-map-or-explicit-edrpou-only',
    settingsPolicy: 'reviewed-exact-source-partition-and-tag-resolution',
    updaterPolicy: 'checksummed-evidence-never-trusted-as-checkpoint',
    linkPolicy: 'reviewed-credential-free-https-template',
    lifecyclePolicy: 'core-authoritative-active-inactive-retained',
    statusPolicy: 'legacy-explicit-active-set-v1',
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
    statusCounts: plan.statusCounts,
    edrpouCounts: plan.edrpouCounts,
    exactValueSums: plan.exactValueSums,
    publicRoutes: plan.publicRoutes,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const prozorroTendersBlockers = (
  plan: ProzorroTendersPlan,
): ProzorroTendersPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type ProzorroTendersAssignmentVerifier = (input: {
  readonly municipalityId: string
  readonly featureKey: 'prozorro-tenders'
  readonly expected: ProzorroTendersCoreAssignmentEvidence
}) => Promise<void>

export type RunProzorroTendersMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedProzorroTendersSourceExport
  readonly decisions: ProzorroTendersTransformDecisions
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly assignmentVerifier?: ProzorroTendersAssignmentVerifier | undefined
  readonly targetOptions?:
    | Omit<
        PostgresProzorroTendersTargetOptions,
        | 'auditEventId'
        | 'auditOccurredAt'
        | 'featureEnabled'
        | 'sourceVersion'
        | 'coreAssignmentId'
        | 'sourceTenderCount'
        | 'sourceSettingsCount'
        | 'sourceUpdaterCount'
        | 'sourceInventoryChecksum'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    ProzorroTendersPlanRecord,
    ProzorroTendersMigrationValue
  >['diagnostics']
}

export const runProzorroTendersMigration = async (
  options: RunProzorroTendersMigrationOptions,
) => {
  validateInputs(options.manifest, options.source, options.decisions)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildProzorroTendersPlan(
    options.source.source,
    options.decisions,
    targetIdFor,
  )
  const executionIdentity = createExecutionIdentity(
    options.source,
    options.decisions,
    plan,
  )
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = prozorroTendersBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_UNRESOLVED_BLOCKERS',
      `Prozorro Tenders apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  if (
    options.mode === 'apply' &&
    (!options.client || !options.assignmentVerifier)
  ) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_APPLY_RUNTIME_REQUIRED',
      'Prozorro Tenders apply requires tenant PostgreSQL and Core assignment verification',
    )
  }
  if (options.mode === 'apply') {
    try {
      await options.assignmentVerifier?.({
        municipalityId: options.manifest.municipalityId,
        featureKey: 'prozorro-tenders',
        expected: plan.coreAssignment,
      })
    } catch {
      throw new ProzorroTendersImportError(
        'PROZORRO_TENDERS_CORE_ASSIGNMENT_MISMATCH',
        'Target feature assignment differs from authoritative Core evidence',
      )
    }
    await assertProzorroTendersTenantIdentity(
      options.client as Client,
      options.manifest.municipalityId,
    )
    await assertProzorroTendersReferences(
      options.client as Client,
      plan.references,
    )
  }
  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'prozorro-tenders-migration-audit',
    legacyId: 'completed',
  })
  const inspector =
    options.mode === 'apply'
      ? createPostgresProzorroTendersTargetInspector(options.client as Client)
      : null
  const target =
    options.mode === 'apply'
      ? createPostgresProzorroTendersTarget(options.client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          sourceVersion: plan.sourceVersion,
          coreAssignmentId: plan.coreAssignment.assignmentId,
          sourceTenderCount: plan.counts.sourceTenders,
          sourceSettingsCount: plan.counts.sourceSettings,
          sourceUpdaterCount: plan.counts.sourceUpdaters,
          sourceInventoryChecksum: plan.sourceInventoryChecksum,
          ...options.targetOptions,
        })
      : previewTarget
  const reconciler =
    options.mode === 'apply' && inspector
      ? createProzorroTendersApplyReconciler(inspector, effectiveManifest, plan)
      : createProzorroTendersPreviewReconciler(plan)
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

export type {
  ProzorroTendersTransformDecisions,
  VerifiedProzorroTendersSourceExport,
}
