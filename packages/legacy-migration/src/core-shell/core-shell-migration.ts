/**
 * Composes the Core-specific adapter with the generic migration runner.
 *
 * The legacy dump is aggregate, so Core uses one permanent platform scope
 * rather than pretending its shared regions and districts belong to a tenant.
 * Feature-content importers remain municipality-scoped.
 */

import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { dryRunOnlyMigrationControls } from '../dry-run-migration-target'
import { createDeterministicTargetId } from '../migration-identity'
import type { MigrationManifest } from '../migration-manifest'
import type {
  JsonValue,
  MigrationReconciler,
  MunicipalityMigrationTarget,
} from '../migration-model'
import {
  type MunicipalityMigrationOptions,
  runMunicipalityMigration,
} from '../run-municipality-migration'
import { buildCoreShellPlan } from './build-core-shell-plan'
import { CoreShellImportError } from './core-shell-error'
import type {
  CoreShellExceptions,
  CoreShellIssueCode,
  CoreShellMigrationValue,
  CoreShellPlan,
  CoreShellPlanRecord,
  LegacyCoreExport,
} from './core-shell-model'
import { createCoreShellApplyReconciler } from './core-shell-reconciliation'
import { createPostgresCoreShellTarget } from './postgres-core-shell-target'

export const corePlatformScopeId = '00000000-0000-4000-8000-00000000c0e0'
export const coreShellImporterVersion = 'core-shell/1'

export type CoreShellManifestInput = {
  readonly sourceDatabase: string
  readonly sourceVersion: string
  readonly exportChecksum: string
}

export type CoreShellExecutionIdentity = {
  readonly reviewedExceptionsChecksum: string
  readonly effectivePlanChecksum: string
}

export const createCoreShellManifest = (
  input: CoreShellManifestInput,
): MigrationManifest => ({
  municipalityId: corePlatformScopeId,
  municipalityKey: 'core-platform',
  featureKey: 'core-shell',
  source: {
    system: 'legacy-core-mysql',
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: coreShellImporterVersion,
  // The reviewed export fits in one atomic platform transaction. Keeping it
  // together also guarantees geography assignments follow unit upserts.
  batchSize: 10_000,
})

const createPlanExtractor = (records: readonly CoreShellPlanRecord[]) => ({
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
      throw new CoreShellImportError(
        'CORE_CURSOR_INVALID',
        'Core shell migration cursor is invalid',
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
    readonly sourceRecords: readonly CoreShellPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const countIssues = (
  plan: CoreShellPlan,
): Readonly<Record<CoreShellIssueCode, number>> => {
  const counts: Record<CoreShellIssueCode, number> = {
    'invalid-domain': 0,
    'conflicting-navigation': 0,
    'cross-municipality-administrative-center': 0,
    'transition-only-feature': 0,
  }
  for (const issue of plan.issues) {
    counts[issue.code] += 1
  }
  return counts
}

const previewTarget: MunicipalityMigrationTarget<CoreShellMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('Dry-run must not read a target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('Dry-run must not write target records')
    },
  },
}

const createPreviewReconciler = (plan: CoreShellPlan): MigrationReconciler => ({
  reconcile: async () => {
    const issueCounts = countIssues(plan)
    return {
      verdict: 'preview',
      comparisons: [
        ...Object.entries(plan.counts).map(([kind, count]) => ({
          name: `planned-${kind}`,
          expected: count,
          actual: count,
          matches: true,
        })),
        ...Object.entries(issueCounts).map(([code, count]) => ({
          name: `unresolved-${code}`,
          expected: 0,
          actual: count,
          matches: count === 0,
        })),
      ],
    }
  },
})

const createCoreShellExecutionIdentity = (
  exceptions: CoreShellExceptions,
  plan: CoreShellPlan,
): CoreShellExecutionIdentity => ({
  reviewedExceptionsChecksum: checksumJson(exceptions as unknown as JsonValue),
  effectivePlanChecksum: checksumJson({
    records: plan.records,
    issues: plan.issues,
    excluded: plan.excluded,
  } as unknown as JsonValue),
})

export type RunCoreShellMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: LegacyCoreExport
  readonly exceptions: CoreShellExceptions
  readonly manifest: MigrationManifest
  readonly client?: Client
  readonly diagnostics?: MunicipalityMigrationOptions<
    CoreShellPlanRecord,
    CoreShellMigrationValue
  >['diagnostics']
}

export const runCoreShellMigration = async (
  options: RunCoreShellMigrationOptions,
) => {
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildCoreShellPlan(
    options.source,
    options.exceptions,
    targetIdFor,
  )
  const executionIdentity = createCoreShellExecutionIdentity(
    options.exceptions,
    plan,
  )
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  if (options.mode === 'apply' && plan.issues.length > 0) {
    throw new CoreShellImportError(
      'CORE_UNRESOLVED_DECISIONS',
      `Core shell apply is blocked by ${plan.issues.length} unresolved source decisions`,
    )
  }
  if (options.mode === 'apply' && !options.client) {
    throw new CoreShellImportError(
      'CORE_PLATFORM_CONNECTION_REQUIRED',
      'Core shell apply requires an explicit platform database connection',
    )
  }

  const target =
    options.mode === 'apply'
      ? createPostgresCoreShellTarget(options.client as Client)
      : previewTarget
  const reconciler =
    options.mode === 'apply'
      ? createCoreShellApplyReconciler(
          options.client as Client,
          effectiveManifest,
          plan,
        )
      : createPreviewReconciler(plan)
  const result = await runMunicipalityMigration({
    manifest: effectiveManifest,
    mode: options.mode,
    extractor: createPlanExtractor(plan.records),
    transformer: planTransformer,
    target,
    reconciler,
    ...(options.diagnostics ? { diagnostics: options.diagnostics } : {}),
  })
  return {
    plan,
    result,
    issueCounts: countIssues(plan),
    executionIdentity,
  }
}
