/** Strict version-aware one-municipality legacy Appeals importer. */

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
import type {
  PlatformLegacyRedirectPlan,
  PlatformLegacyRedirectSyncResult,
} from '../platform-legacy-redirects'
import {
  type MunicipalityMigrationOptions,
  runMunicipalityMigration,
} from '../run-municipality-migration'
import {
  checksumAppealsTransformDecisions,
  type VerifiedAppealsTransformDecisions,
} from './appeals-decisions'
import { AppealsImportError } from './appeals-error'
import type {
  AppealsExecutionIdentity,
  AppealsMigrationValue,
  AppealsPlan,
  AppealsPlanRecord,
} from './appeals-model'
import {
  type AppealsObjectTransfer,
  transferAppealsObjects,
} from './appeals-object-transfer'
import {
  type AppealsTargetInspector,
  createAppealsApplyReconciler,
  createAppealsPreviewReconciler,
} from './appeals-reconciliation'
import type { VerifiedAppealsSourceExport } from './appeals-source'
import type { AppealsSourceVersion } from './appeals-version'
import { buildAppealsPlan } from './build-appeals-plan'

export const appealsImporterVersion = 'appeals/1'
export const appealsLegacySystem = 'legacy-appeals-prisma1'

export type AppealsManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: AppealsSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createAppealsManifest = (
  input: AppealsManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'appeals',
  source: {
    system: appealsLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: appealsImporterVersion,
  batchSize: input.batchSize ?? 250,
})

const validateManifestAndInputs = (
  manifest: MigrationManifest,
  source: VerifiedAppealsSourceExport,
  decisions: VerifiedAppealsTransformDecisions,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'appeals' &&
    manifest.source.system === appealsLegacySystem &&
    manifest.importerVersion === appealsImporterVersion &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion &&
    decisions.sourceVersion === exported.sourceVersion
  if (!matches) {
    throw new AppealsImportError(
      'APPEALS_MANIFEST_SCOPE_MISMATCH',
      'Appeals manifest, decisions, and immutable export do not share one scope',
    )
  }
  if (manifest.source.exportChecksum !== source.rawChecksum) {
    throw new AppealsImportError(
      'APPEALS_EXPORT_CHECKSUM_MISMATCH',
      'Appeals export bytes do not match the reviewed manifest',
    )
  }
}

const createPlanExtractor = (records: readonly AppealsPlanRecord[]) => ({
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
      throw new AppealsImportError(
        'APPEALS_CURSOR_INVALID',
        'Appeals migration cursor is invalid',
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
    readonly sourceRecords: readonly AppealsPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<AppealsMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('Appeals dry-run must not read a target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('Appeals dry-run must not write target rows')
    },
  },
}

const createExecutionIdentity = (
  source: VerifiedAppealsSourceExport,
  decisions: VerifiedAppealsTransformDecisions,
  plan: AppealsPlan,
): AppealsExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'appeals-transform/v1',
    sourceVersion: source.source.manifest.sourceVersion,
    sourceAdapter: plan.sourceAdapter,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    decisionsChecksum: checksumAppealsTransformDecisions(decisions),
    timezone: source.source.manifest.sourceTimezone,
    settingsPolicy: 'reviewed-single-selection-complete-relation-graph',
    dictionaryPolicy: 'reviewed-exact-map-uk-created-at-then-id',
    typePolicy: 'COMPLIANT-to-complaint-preserve-raw-evidence',
    actorPolicy: 'reviewed-mapping-no-user-temp-inference',
    adminPolicy: 'reviewed-submitters-no-acting-staff-inference',
    historyPolicy: 'created-at-then-id-reviewed-unknown-actor-cutover-snapshot',
    attachmentOrderPolicy: decisions.attachmentOrderPolicy,
    addressPolicy: 'preserve-text-legacy-unverified-synthetic-cluster-warning',
    richTextPolicy: 'tinymce-html-to-tiptap-allowlist-v1',
    objectPolicy: 'verified-precopy-before-ready-metadata-v1',
    notificationPolicy: 'no-imported-notification-generation',
    actionLogPolicy: 'unavailable-not-imported',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    sourceAdapter: plan.sourceAdapter,
    records: plan.records,
    objects: plan.objects,
    issues: plan.issues,
    counts: plan.counts,
    dimensionCounts: plan.dimensionCounts,
    contentEvidence: plan.contentEvidence,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
    publicRoutes: plan.publicRoutes,
    legacyRedirects: plan.legacyRedirects,
  } as unknown as JsonValue),
})

export const appealsBlockers = (plan: AppealsPlan): AppealsPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type AppealsApplyRuntime = {
  readonly assertMunicipality: (input: {
    readonly municipalityId: string
  }) => Promise<void>
  readonly target: MunicipalityMigrationTarget<AppealsMigrationValue>
  readonly inspector: AppealsTargetInspector
  readonly platformLegacyRedirectWriter: (
    redirects: readonly PlatformLegacyRedirectPlan[],
  ) => Promise<PlatformLegacyRedirectSyncResult>
}

export type AppealsApplyRuntimeFactoryInput = {
  readonly manifest: MigrationManifest
  readonly plan: AppealsPlan
  readonly capturedAt: string
  readonly objectTransfer?: AppealsObjectTransfer | undefined
}

export type RunAppealsMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedAppealsSourceExport
  readonly decisions: VerifiedAppealsTransformDecisions
  readonly manifest: MigrationManifest
  readonly runtime?: AppealsApplyRuntime | undefined
  readonly runtimeFactory?:
    | ((input: AppealsApplyRuntimeFactoryInput) => Promise<AppealsApplyRuntime>)
    | undefined
  readonly objectTransfer?: AppealsObjectTransfer | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    AppealsPlanRecord,
    AppealsMigrationValue
  >['diagnostics']
}

export const runAppealsMigration = async (
  options: RunAppealsMigrationOptions,
) => {
  validateManifestAndInputs(options.manifest, options.source, options.decisions)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildAppealsPlan(options.source, options.decisions, targetIdFor)
  const executionIdentity = createExecutionIdentity(
    options.source,
    options.decisions,
    plan,
  )
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = appealsBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new AppealsImportError(
      'APPEALS_UNRESOLVED_BLOCKERS',
      `Appeals apply is blocked by ${blockers.length} source issue(s)`,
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
  if (
    options.mode === 'apply' &&
    (!runtime || typeof runtime.platformLegacyRedirectWriter !== 'function')
  ) {
    throw new AppealsImportError(
      'APPEALS_APPLY_RUNTIME_REQUIRED',
      'Appeals apply requires an approved municipality persistence adapter',
    )
  }
  if (options.mode === 'apply') {
    try {
      await runtime?.assertMunicipality({
        municipalityId: options.manifest.municipalityId,
      })
    } catch {
      throw new AppealsImportError(
        'APPEALS_MUNICIPALITY_IDENTITY_MISMATCH',
        'Appeals target is not the reviewed municipality database',
      )
    }
    const scope = createMigrationScope(effectiveManifest)
    let checkpoint: MigrationCheckpoint | null
    try {
      checkpoint = await (
        runtime as AppealsApplyRuntime
      ).target.checkpoints.read(scope)
    } catch (error) {
      if (error instanceof MigrationOperationalError) throw error
      throw new AppealsImportError(
        'APPEALS_CHECKPOINT_PREFLIGHT_FAILED',
        'Appeals target checkpoint preflight failed',
      )
    }
    if (checkpoint) {
      validateCheckpoint(checkpoint, scope.id, scope.manifestChecksum)
    }
  }
  const objectTransfer = await transferAppealsObjects({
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
      ? (runtime as AppealsApplyRuntime).target
      : previewTarget
  const reconciler: MigrationReconciler =
    options.mode === 'apply'
      ? createAppealsApplyReconciler(
          effectiveManifest,
          plan,
          objectTransfer,
          (runtime as AppealsApplyRuntime).inspector,
          options.objectTransfer?.copier,
        )
      : createAppealsPreviewReconciler(plan, objectTransfer)
  const result = await runMunicipalityMigration({
    manifest: effectiveManifest,
    mode: options.mode,
    extractor: createPlanExtractor(plan.records),
    transformer: planTransformer,
    target,
    reconciler,
    ...(options.diagnostics ? { diagnostics: options.diagnostics } : {}),
  })
  const legacyRedirects =
    options.mode === 'apply' && result.status === 'completed'
      ? await (runtime as AppealsApplyRuntime).platformLegacyRedirectWriter(
          plan.legacyRedirects,
        )
      : { inserted: 0, updated: 0, unchanged: 0 }
  if (
    legacyRedirects.inserted +
      legacyRedirects.updated +
      legacyRedirects.unchanged !==
    (result.status === 'completed' ? plan.legacyRedirects.length : 0)
  ) {
    throw new AppealsImportError(
      'APPEALS_LEGACY_REDIRECT_RECONCILIATION_FAILED',
      'Appeals platform legacy redirect count does not match the immutable plan',
    )
  }
  return {
    plan,
    blockers,
    executionIdentity,
    objectTransfer,
    legacyRedirects,
    result,
  }
}
