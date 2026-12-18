/** Strict, version-aware one-municipality E-data Spending legacy importer. */

import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { dryRunOnlyMigrationControls } from '../dry-run-migration-target'
import { createDeterministicTargetId } from '../migration-identity'
import {
  createMigrationScope,
  type MigrationManifest,
} from '../migration-manifest'
import type { JsonValue, MunicipalityMigrationTarget } from '../migration-model'
import {
  type MunicipalityMigrationOptions,
  runMunicipalityMigration,
} from '../run-municipality-migration'
import { buildEDataSpendingLegacyPlan } from './build-e-data-spending-plan'
import { EDataSpendingLegacyImportError } from './e-data-spending-error'
import type {
  EDataSpendingLegacyExecutionIdentity,
  EDataSpendingLegacyMigrationValue,
  EDataSpendingLegacyPlan,
  EDataSpendingLegacyPlanRecord,
} from './e-data-spending-model'
import {
  createEDataSpendingApplyReconciler,
  createEDataSpendingPreviewReconciler,
} from './e-data-spending-reconciliation'
import type { VerifiedEDataSpendingSourceExport } from './e-data-spending-source'
import type { SupportedEDataSpendingSourceVersion } from './e-data-spending-version'
import {
  assertEDataSpendingTargetOwners,
  assertEDataSpendingTargetReady,
  assertEDataSpendingTenantIdentity,
  createPostgresEDataSpendingTarget,
  type PostgresEDataSpendingTargetOptions,
} from './postgres-e-data-spending-target'

export const eDataSpendingLegacyImporterVersion = 'e-data-spending/1'
export const eDataSpendingLegacySystem = 'legacy-e-data-spending-prisma1'

export type EDataSpendingManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: SupportedEDataSpendingSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createEDataSpendingManifest = (
  input: EDataSpendingManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'e-data-spending',
  source: {
    system: eDataSpendingLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: eDataSpendingLegacyImporterVersion,
  batchSize: input.batchSize ?? 250,
})

const validateManifestAndExport = (
  manifest: MigrationManifest,
  source: VerifiedEDataSpendingSourceExport,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'e-data-spending' &&
    manifest.source.system === eDataSpendingLegacySystem &&
    manifest.importerVersion === eDataSpendingLegacyImporterVersion &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion
  if (!matches) {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_MANIFEST_SCOPE_MISMATCH',
      'E-data Spending manifest does not describe the immutable export',
    )
  }
  if (manifest.source.exportChecksum !== source.rawChecksum) {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_EXPORT_CHECKSUM_MISMATCH',
      'E-data Spending export bytes do not match the reviewed manifest',
    )
  }
}

const createPlanExtractor = (
  records: readonly EDataSpendingLegacyPlanRecord[],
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
      throw new EDataSpendingLegacyImportError(
        'E_DATA_SPENDING_CURSOR_INVALID',
        'E-data Spending migration cursor is invalid',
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
    readonly sourceRecords: readonly EDataSpendingLegacyPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<EDataSpendingLegacyMigrationValue> =
  {
    ...dryRunOnlyMigrationControls,
    checkpoints: {
      read: async () => {
        throw new Error(
          'E-data Spending dry-run must not read a target checkpoint',
        )
      },
    },
    loader: {
      commitBatch: async () => {
        throw new Error('E-data Spending dry-run must not write target rows')
      },
    },
  }

const createExecutionIdentity = (
  source: VerifiedEDataSpendingSourceExport,
  plan: EDataSpendingLegacyPlan,
): EDataSpendingLegacyExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'e-data-spending-legacy-transform/v1',
    snapshotKind: source.source.manifest.snapshotKind,
    sourceVersion: source.source.manifest.sourceVersion,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    decisionsChecksum: source.source.manifest.decisionsChecksum,
    moneyPolicy: 'database-text-uah-minor-unit-match-no-javascript-number-v1',
    timestampPolicy: 'source-instant-to-utc-iso-midnight-date-only-v1',
    ownerPolicy: 'reviewed-map-all-projections-sharing-edrpou-v1',
    contractorPolicy: 'reviewed-published-hidden-absent-disposition-v1',
    contentPolicy: 'uk-only-strict-html-to-tiptap-v1',
    linkPolicy: 'do-not-synthesize-unverified-upstream-links',
    lifecyclePolicy: 'all-source-rows-current-disabled-data-retained',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    records: plan.records,
    issues: plan.issues,
    counts: plan.counts,
    exactSums: plan.exactSums,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const eDataSpendingLegacyBlockers = (
  plan: EDataSpendingLegacyPlan,
): EDataSpendingLegacyPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type RunEDataSpendingLegacyMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedEDataSpendingSourceExport
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly targetOptions?:
    | Omit<
        PostgresEDataSpendingTargetOptions,
        'auditEventId' | 'auditOccurredAt' | 'featureEnabled'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    EDataSpendingLegacyPlanRecord,
    EDataSpendingLegacyMigrationValue
  >['diagnostics']
}

export const runEDataSpendingLegacyMigration = async (
  options: RunEDataSpendingLegacyMigrationOptions,
) => {
  validateManifestAndExport(options.manifest, options.source)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildEDataSpendingLegacyPlan(options.source.source, targetIdFor)
  const executionIdentity = createExecutionIdentity(options.source, plan)
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = eDataSpendingLegacyBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_UNRESOLVED_BLOCKERS',
      `E-data Spending apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  if (options.mode === 'apply' && !options.client) {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_TENANT_CONNECTION_REQUIRED',
      'E-data Spending apply requires a municipality database connection',
    )
  }
  if (options.mode === 'apply') {
    const client = options.client as Client
    await assertEDataSpendingTenantIdentity(
      client,
      options.manifest.municipalityId,
    )
    await assertEDataSpendingTargetOwners(client, plan)
    await assertEDataSpendingTargetReady(
      client,
      createMigrationScope(effectiveManifest).id,
    )
  }
  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'e-data-spending-migration-audit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresEDataSpendingTarget(options.client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          ...options.targetOptions,
        })
      : previewTarget
  const reconciler =
    options.mode === 'apply'
      ? createEDataSpendingApplyReconciler(
          options.client as Client,
          effectiveManifest,
          plan,
        )
      : createEDataSpendingPreviewReconciler(plan)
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
