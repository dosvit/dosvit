/** Strict, atomic beta.3 Participation Budget importer for one municipality. */

import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { dryRunOnlyMigrationControls } from '../dry-run-migration-target'
import {
  createDeterministicTargetId,
  createLegacyMappingKey,
} from '../migration-identity'
import {
  createMigrationScope,
  type MigrationManifest,
} from '../migration-manifest'
import type { JsonValue, MunicipalityMigrationTarget } from '../migration-model'
import { validateCheckpoint } from '../migration-run-state'
import {
  type MunicipalityMigrationOptions,
  runMunicipalityMigration,
} from '../run-municipality-migration'
import { buildParticipationBudgetPlan } from './build-participation-budget-plan'
import { ParticipationBudgetImportError } from './participation-budget-error'
import type {
  ParticipationBudgetExecutionIdentity,
  ParticipationBudgetMigrationValue,
  ParticipationBudgetPlan,
  ParticipationBudgetPlanRecord,
} from './participation-budget-model'
import {
  createParticipationBudgetApplyReconciler,
  createParticipationBudgetPreviewReconciler,
} from './participation-budget-reconciliation'
import type { VerifiedParticipationBudgetSourceExport } from './participation-budget-source'
import type { ParticipationBudgetSourceVersion } from './participation-budget-version'
import {
  assertFreshParticipationBudgetTarget,
  assertParticipationBudgetTenantIdentity,
  createPostgresParticipationBudgetTarget,
  type PostgresParticipationBudgetTargetOptions,
  readParticipationBudgetCheckpoint,
} from './postgres-participation-budget-target'

export const participationBudgetImporterVersion = 'participation-budget/2'
export const participationBudgetLegacySystem =
  'legacy-participation-budget-prisma1'

export type ParticipationBudgetManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: ParticipationBudgetSourceVersion
  readonly exportChecksum: string
}

export const createParticipationBudgetManifest = (
  input: ParticipationBudgetManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'participation-budget',
  source: {
    system: participationBudgetLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: participationBudgetImporterVersion,
  // One bundle keeps current state, exact history, mappings, audit, and
  // checkpoint in a single municipality transaction.
  batchSize: 1,
})

const validateManifest = (
  manifest: MigrationManifest,
  source: VerifiedParticipationBudgetSourceExport,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'participation-budget' &&
    manifest.source.system === participationBudgetLegacySystem &&
    manifest.importerVersion === participationBudgetImporterVersion &&
    manifest.batchSize === 1 &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion
  if (!matches) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_MANIFEST_SCOPE_MISMATCH',
      'Participation Budget manifest does not describe the immutable beta.3 export or atomic bundle policy',
    )
  }
  if (manifest.source.exportChecksum !== source.rawChecksum) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_EXPORT_CHECKSUM_MISMATCH',
      'Participation Budget export bytes do not match the reviewed migration manifest',
    )
  }
}

const createPlanExtractor = (record: ParticipationBudgetPlanRecord) => ({
  extractPage: async ({
    afterCursor,
  }: {
    readonly manifest: MigrationManifest
    readonly afterCursor: string | null
    readonly limit: number
  }) => {
    if (afterCursor !== null && afterCursor !== '1') {
      throw new ParticipationBudgetImportError(
        'PARTICIPATION_BUDGET_CURSOR_INVALID',
        'Participation Budget migration cursor is invalid',
      )
    }
    const records = afterCursor === null ? [record] : []
    return {
      records,
      nextCursor: null,
      sourceChecksum: checksumJson(records as unknown as JsonValue),
    }
  },
})

const planTransformer = {
  transformPage: async ({
    sourceRecords,
  }: {
    readonly manifest: MigrationManifest
    readonly sourceRecords: readonly ParticipationBudgetPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<ParticipationBudgetMigrationValue> =
  {
    ...dryRunOnlyMigrationControls,
    checkpoints: {
      read: async () => {
        throw new Error(
          'Participation Budget dry-run must not read target checkpoints',
        )
      },
    },
    loader: {
      commitBatch: async () => {
        throw new Error('Participation Budget dry-run must not write targets')
      },
    },
  }

const createExecutionIdentity = (
  source: VerifiedParticipationBudgetSourceExport,
  plan: ParticipationBudgetPlan,
): ParticipationBudgetExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'participation-budget-transform/v2',
    sourceVersion: source.source.manifest.sourceVersion,
    sourceCommit: source.source.manifest.sourceCommit,
    datamodelBlobGitOid: source.source.manifest.datamodelBlobGitOid,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    coreAssignment: source.source.manifest.coreAssignment,
    historyCoverage: source.source.manifest.historyCoverage,
    providerState: source.source.manifest.providerState,
    linkPolicy:
      'zero-unconfigured-one-deterministic-more-than-one-blocked-root-origin-canonicalized',
    providerEvidencePolicy:
      'archive-every-exact-beta3-projection-materialize-selected-only',
    categoryPolicy: 'beta3-sdk-token-palette-with-sdk-gray-fallback',
    statusPolicy: 'known-beta3-statuses-otherwise-unknown-exact-raw-archived',
    timestampPolicy: 'exact-source-string-archived-target-instant-utc',
    historyPolicy:
      'beta3-link-logs-never-complete-provider-snapshots-never-complete',
    transactionPolicy: 'single-bundle-with-mappings-audit-checkpoint',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    sourceAdapter: plan.sourceAdapter,
    sourceVersion: plan.sourceVersion,
    sourceCommit: plan.sourceCommit,
    coreAssignment: plan.coreAssignment,
    featureEnabled: plan.featureEnabled,
    records: plan.records,
    issues: plan.issues,
    counts: plan.counts,
    routes: plan.routes,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const participationBudgetBlockers = (
  plan: ParticipationBudgetPlan,
): readonly ParticipationBudgetPlan['issues'][number][] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type RunParticipationBudgetMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedParticipationBudgetSourceExport
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly targetOptions?:
    | Omit<
        PostgresParticipationBudgetTargetOptions,
        | 'auditEventId'
        | 'auditOccurredAt'
        | 'featureEnabled'
        | 'sourceCounts'
        | 'historyCoverage'
        | 'providerStatus'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    ParticipationBudgetPlanRecord,
    ParticipationBudgetMigrationValue
  >['diagnostics']
}

export const runParticipationBudgetMigration = async (
  options: RunParticipationBudgetMigrationOptions,
) => {
  validateManifest(options.manifest, options.source)
  const initialScope = createMigrationScope(options.manifest)
  const plan = buildParticipationBudgetPlan(options.source.source, {
    scopeId: initialScope.id,
    targetIdFor: (identity) =>
      createDeterministicTargetId(options.manifest, identity),
    mappingKeyFor: (identity) =>
      createLegacyMappingKey(options.manifest, identity),
  })
  const executionIdentity = createExecutionIdentity(options.source, plan)
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const scope = createMigrationScope(effectiveManifest)
  const blockers = participationBudgetBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_UNRESOLVED_BLOCKERS',
      `Participation Budget apply is blocked by ${blockers.length} reviewed source issue(s)`,
    )
  }
  if (options.mode === 'apply' && !options.client) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_TENANT_CONNECTION_REQUIRED',
      'Participation Budget apply requires one municipality database connection',
    )
  }
  if (options.mode === 'apply') {
    const client = options.client as Client
    await assertParticipationBudgetTenantIdentity(
      client,
      effectiveManifest.municipalityId,
    )
    const checkpoint = await readParticipationBudgetCheckpoint(client, scope)
    if (checkpoint) {
      validateCheckpoint(checkpoint, scope.id, scope.manifestChecksum)
    }
    await assertFreshParticipationBudgetTarget(client, scope.id, checkpoint)
  }
  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'participation-budget-migration-audit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresParticipationBudgetTarget(options.client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          sourceCounts: options.source.source.manifest.sourceCounts,
          historyCoverage: options.source.source.manifest.historyCoverage,
          providerStatus: options.source.source.manifest.providerState.status,
          ...options.targetOptions,
        })
      : previewTarget
  const reconciler =
    options.mode === 'apply'
      ? createParticipationBudgetApplyReconciler(
          options.client as Client,
          effectiveManifest,
          plan,
        )
      : createParticipationBudgetPreviewReconciler(plan)
  const result = await runMunicipalityMigration({
    manifest: effectiveManifest,
    mode: options.mode,
    extractor: createPlanExtractor(plan.records[0]),
    transformer: planTransformer,
    target,
    reconciler,
    ...(options.diagnostics ? { diagnostics: options.diagnostics } : {}),
  })
  return { plan, blockers, executionIdentity, result }
}

export { ParticipationBudgetImportError } from './participation-budget-error'
export {
  parseParticipationBudgetSourceExport,
  parseParticipationBudgetSourceExportJson,
} from './participation-budget-source'
export type {
  ParticipationBudgetSourceExport,
  ParticipationBudgetSourceProviderSnapshot,
} from './participation-budget-source-schema'
export {
  participationBudgetLegacyVersions,
  participationBudgetVersionDispositions,
  selectParticipationBudgetSourceAdapter,
} from './participation-budget-version'
export { buildParticipationBudgetPlan }
