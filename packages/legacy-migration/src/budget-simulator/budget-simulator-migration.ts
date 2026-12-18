/** Strict one-municipality Budget Simulator beta.4 importer. */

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
import { BudgetSimulatorImportError } from './budget-simulator-error'
import type {
  BudgetSimulatorExecutionIdentity,
  BudgetSimulatorMigrationValue,
  BudgetSimulatorPlan,
  BudgetSimulatorPlanRecord,
} from './budget-simulator-model'
import {
  createBudgetSimulatorApplyReconciler,
  createBudgetSimulatorPreviewReconciler,
} from './budget-simulator-reconciliation'
import type { VerifiedBudgetSimulatorSourceExport } from './budget-simulator-source'
import type { SupportedBudgetSimulatorSourceVersion } from './budget-simulator-version'
import { buildBudgetSimulatorPlan } from './build-budget-simulator-plan'
import {
  assertBudgetSimulatorTenantIdentity,
  createPostgresBudgetSimulatorTarget,
  type PostgresBudgetSimulatorTargetOptions,
} from './postgres-budget-simulator-target'

export const budgetSimulatorImporterVersion = 'budget-simulator/1'
export const budgetSimulatorLegacySystem = 'legacy-budget-simulator-prisma1'

export type BudgetSimulatorManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: SupportedBudgetSimulatorSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createBudgetSimulatorManifest = (
  input: BudgetSimulatorManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'budget-simulator',
  source: {
    system: budgetSimulatorLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: budgetSimulatorImporterVersion,
  batchSize: input.batchSize ?? 1,
})

const validateManifestAndExport = (
  manifest: MigrationManifest,
  source: VerifiedBudgetSimulatorSourceExport,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'budget-simulator' &&
    manifest.source.system === budgetSimulatorLegacySystem &&
    manifest.importerVersion === budgetSimulatorImporterVersion &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion
  if (!matches) {
    throw new BudgetSimulatorImportError(
      'BUDGET_SIMULATOR_MANIFEST_SCOPE_MISMATCH',
      'Budget Simulator manifest does not describe the immutable export',
    )
  }
  if (manifest.source.exportChecksum !== source.rawChecksum) {
    throw new BudgetSimulatorImportError(
      'BUDGET_SIMULATOR_EXPORT_CHECKSUM_MISMATCH',
      'Budget Simulator export bytes do not match the reviewed manifest',
    )
  }
}

const createPlanExtractor = (
  records: readonly BudgetSimulatorPlanRecord[],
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
      throw new BudgetSimulatorImportError(
        'BUDGET_SIMULATOR_CURSOR_INVALID',
        'Budget Simulator migration cursor is invalid',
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
    readonly sourceRecords: readonly BudgetSimulatorPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<BudgetSimulatorMigrationValue> =
  {
    ...dryRunOnlyMigrationControls,
    checkpoints: {
      read: async () => {
        throw new Error(
          'Budget Simulator dry-run must not read a target checkpoint',
        )
      },
    },
    loader: {
      commitBatch: async () => {
        throw new Error('Budget Simulator dry-run must not write target rows')
      },
    },
  }

const createExecutionIdentity = (
  source: VerifiedBudgetSimulatorSourceExport,
  plan: BudgetSimulatorPlan,
): BudgetSimulatorExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'budget-simulator-transform/v1',
    snapshotKind: source.source.manifest.snapshotKind,
    sourceVersion: source.source.manifest.sourceVersion,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    cardinalityPolicy: 'zero-unconfigured-one-exact-more-than-one-blocked',
    providerPathPolicy: 'exact-safe-segment-no-normalization',
    timestampPolicy: 'captured-at-provenance-because-source-has-no-timestamps',
    lifecyclePolicy: 'core-authoritative-active-inactive-retained',
    presentationPolicy: 'fixed-https-origin-external-link-only',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    records: plan.records,
    issues: plan.issues,
    counts: plan.counts,
    routes: plan.routes,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const budgetSimulatorBlockers = (
  plan: BudgetSimulatorPlan,
): BudgetSimulatorPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type RunBudgetSimulatorMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedBudgetSimulatorSourceExport
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly targetOptions?:
    | Omit<
        PostgresBudgetSimulatorTargetOptions,
        | 'auditEventId'
        | 'auditOccurredAt'
        | 'featureEnabled'
        | 'sourceRowCount'
        | 'configured'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    BudgetSimulatorPlanRecord,
    BudgetSimulatorMigrationValue
  >['diagnostics']
}

export const runBudgetSimulatorMigration = async (
  options: RunBudgetSimulatorMigrationOptions,
) => {
  validateManifestAndExport(options.manifest, options.source)
  const plan = buildBudgetSimulatorPlan(options.source.source)
  const executionIdentity = createExecutionIdentity(options.source, plan)
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = budgetSimulatorBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new BudgetSimulatorImportError(
      'BUDGET_SIMULATOR_UNRESOLVED_BLOCKERS',
      `Budget Simulator apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  if (options.mode === 'apply' && !options.client) {
    throw new BudgetSimulatorImportError(
      'BUDGET_SIMULATOR_TENANT_CONNECTION_REQUIRED',
      'Budget Simulator apply requires a municipality database connection',
    )
  }
  if (options.mode === 'apply') {
    await assertBudgetSimulatorTenantIdentity(
      options.client as Client,
      options.manifest.municipalityId,
    )
  }

  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'budget-simulator-migration-audit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresBudgetSimulatorTarget(options.client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          sourceRowCount: plan.counts.sourceRows,
          configured: plan.counts.configuredRows === 1,
          ...options.targetOptions,
        })
      : previewTarget
  const reconciler =
    options.mode === 'apply'
      ? createBudgetSimulatorApplyReconciler(
          options.client as Client,
          effectiveManifest,
          plan,
        )
      : createBudgetSimulatorPreviewReconciler(plan)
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
