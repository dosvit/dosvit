/**
 * One-municipality Open Budget import for the authoritative beta.6 source.
 * The complete snapshot is planned before target mutation or object copy.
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
import { buildOpenBudgetPlan } from './build-open-budget-plan'
import { OpenBudgetImportError } from './open-budget-error'
import type {
  OpenBudgetExecutionIdentity,
  OpenBudgetMigrationValue,
  OpenBudgetPlan,
  OpenBudgetPlanRecord,
} from './open-budget-model'
import {
  type OpenBudgetObjectTransfer,
  transferOpenBudgetObjects,
} from './open-budget-object-transfer'
import {
  createOpenBudgetApplyReconciler,
  createOpenBudgetPreviewReconciler,
} from './open-budget-reconciliation'
import type { VerifiedOpenBudgetSourceExport } from './open-budget-source'
import type { SupportedOpenBudgetSourceVersion } from './open-budget-version'
import {
  assertOpenBudgetTargetReferences,
  assertOpenBudgetTenantIdentity,
  createPostgresOpenBudgetTarget,
  type PostgresOpenBudgetTargetOptions,
} from './postgres-open-budget-target'

export const openBudgetImporterVersion = 'open-budget/1'
export const openBudgetLegacySystem = 'legacy-open-budget-prisma1'

export type OpenBudgetManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: SupportedOpenBudgetSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createOpenBudgetManifest = (
  input: OpenBudgetManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'open-budget',
  source: {
    system: openBudgetLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: openBudgetImporterVersion,
  batchSize: input.batchSize ?? 250,
})

const validateManifestAndExport = (
  manifest: MigrationManifest,
  source: VerifiedOpenBudgetSourceExport,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'open-budget' &&
    manifest.source.system === openBudgetLegacySystem &&
    manifest.importerVersion === openBudgetImporterVersion &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion
  if (!matches) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_MANIFEST_SCOPE_MISMATCH',
      'Open Budget manifest does not describe the immutable source export',
    )
  }
  if (manifest.source.exportChecksum !== source.rawChecksum) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_EXPORT_CHECKSUM_MISMATCH',
      'Open Budget export bytes do not match the version-controlled manifest',
    )
  }
}

const createPlanExtractor = (records: readonly OpenBudgetPlanRecord[]) => ({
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
      throw new OpenBudgetImportError(
        'OPEN_BUDGET_CURSOR_INVALID',
        'Open Budget migration cursor is invalid',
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
    readonly sourceRecords: readonly OpenBudgetPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<OpenBudgetMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('Open Budget dry-run must not read a target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('Open Budget dry-run must not write target records')
    },
  },
}

const createExecutionIdentity = (
  source: VerifiedOpenBudgetSourceExport,
  plan: OpenBudgetPlan,
): OpenBudgetExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'open-budget-transform/v1',
    snapshotKind: source.source.manifest.snapshotKind,
    sourceVersion: source.source.manifest.sourceVersion,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    translationPolicy: 'exactly-one-uk-no-unmapped-locales',
    periodPolicy: 'beta6-quarter-id-pack-1970-q1-through-q4',
    moneyPolicy: 'canonical-nonnegative-decimal-string-no-number-v1',
    timestampPolicy: 'source-instant-to-utc-iso-v1',
    dictionaryOrderPolicy: 'created-at-then-source-id',
    settingsPolicy: 'old-local-new-official-null-showpb-false',
    crossFeaturePolicy: 'reviewed-map-or-null-with-exception',
    attachmentPolicy:
      'settings-referenced-one-file-one-uk-title-lossless-name-and-verified-object-v1',
    assetPolicy: 'verified-precopy-before-ready-metadata-v1',
    officialProjectionPolicy: 'settings-only-no-guessed-projection',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    records: plan.records,
    objects: plan.objects,
    issues: plan.issues,
    counts: plan.counts,
    exactSums: plan.exactSums,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const openBudgetBlockers = (
  plan: OpenBudgetPlan,
): OpenBudgetPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type RunOpenBudgetMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedOpenBudgetSourceExport
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly objectTransfer?: OpenBudgetObjectTransfer | undefined
  readonly targetOptions?:
    | Omit<
        PostgresOpenBudgetTargetOptions,
        'auditEventId' | 'auditOccurredAt' | 'featureEnabled'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    OpenBudgetPlanRecord,
    OpenBudgetMigrationValue
  >['diagnostics']
}

export const runOpenBudgetMigration = async (
  options: RunOpenBudgetMigrationOptions,
) => {
  validateManifestAndExport(options.manifest, options.source)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildOpenBudgetPlan(options.source.source, targetIdFor)
  const executionIdentity = createExecutionIdentity(options.source, plan)
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = openBudgetBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_UNRESOLVED_BLOCKERS',
      `Open Budget apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  if (options.mode === 'apply' && !options.client) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_TENANT_CONNECTION_REQUIRED',
      'Open Budget apply requires an explicit municipality database connection',
    )
  }
  if (options.mode === 'apply') {
    await assertOpenBudgetTenantIdentity(
      options.client as Client,
      options.manifest.municipalityId,
    )
    await assertOpenBudgetTargetReferences(options.client as Client, plan)
  }
  const objectTransfer = await transferOpenBudgetObjects({
    mode: options.mode,
    objects: plan.objects,
    ...(options.objectTransfer
      ? {
          reader: options.objectTransfer.reader,
          copier: options.objectTransfer.copier,
        }
      : {}),
    ...(options.client ? { client: options.client } : {}),
  })
  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'open-budget-migration-audit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresOpenBudgetTarget(options.client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          ...options.targetOptions,
        })
      : previewTarget
  const reconciler: MigrationReconciler =
    options.mode === 'apply'
      ? createOpenBudgetApplyReconciler(
          options.client as Client,
          effectiveManifest,
          plan,
          objectTransfer,
          options.objectTransfer?.copier,
        )
      : createOpenBudgetPreviewReconciler(plan, objectTransfer)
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
