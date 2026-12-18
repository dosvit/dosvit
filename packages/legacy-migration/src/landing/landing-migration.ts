/** Strict beta.7/beta.8 one-municipality Landing importer. */

import type { Client } from 'pg'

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
import { buildLandingPlan } from './build-landing-plan'
import {
  checksumLandingTransformDecisions,
  type LandingTransformDecisions,
} from './landing-decisions'
import { LandingImportError } from './landing-error'
import type {
  LandingExecutionIdentity,
  LandingMigrationValue,
  LandingPlan,
  LandingPlanRecord,
} from './landing-model'
import {
  type LandingObjectTransfer,
  transferLandingObjects,
} from './landing-object-transfer'
import {
  createLandingApplyReconciler,
  createLandingPreviewReconciler,
} from './landing-reconciliation'
import type { VerifiedLandingSourceExport } from './landing-source'
import type { LandingSourceVersion } from './landing-version'
import {
  assertLandingTenantIdentity,
  createPostgresLandingTarget,
} from './postgres-landing-target'

export const landingImporterVersion = 'landing/1'
export const landingLegacySystem = 'legacy-landing-prisma1'

export type LandingManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: LandingSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createLandingManifest = (
  input: LandingManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'landing',
  source: {
    system: landingLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: landingImporterVersion,
  batchSize: input.batchSize ?? 100,
})

const validateInputs = (
  manifest: MigrationManifest,
  source: VerifiedLandingSourceExport,
  decisions: LandingTransformDecisions,
): void => {
  const exported = source.source.manifest
  if (
    manifest.featureKey !== 'landing' ||
    manifest.source.system !== landingLegacySystem ||
    manifest.importerVersion !== landingImporterVersion ||
    manifest.executionIdentity !== undefined ||
    manifest.municipalityId !== exported.municipalityId ||
    manifest.source.database !== exported.sourceDatabase ||
    manifest.source.version !== exported.sourceVersion ||
    decisions.municipalityId !== exported.municipalityId ||
    decisions.sourceDatabase !== exported.sourceDatabase ||
    decisions.sourceVersion !== exported.sourceVersion
  ) {
    throw new LandingImportError(
      'LANDING_MANIFEST_SCOPE_MISMATCH',
      'Landing manifest, decisions, and immutable export do not share one scope',
    )
  }
  if (
    manifest.source.exportChecksum !== source.rawChecksum ||
    decisions.sourceExportChecksum !== source.rawChecksum
  ) {
    throw new LandingImportError(
      'LANDING_EXPORT_CHECKSUM_MISMATCH',
      'Landing export bytes do not match the reviewed manifests',
    )
  }
  if (
    decisions.physicalDatabaseFingerprint !==
    exported.physicalDatabaseFingerprint
  ) {
    throw new LandingImportError(
      'LANDING_SOURCE_REVIEW_MISMATCH',
      'Landing physical source evidence differs from reviewed decisions',
    )
  }
}

const createPlanExtractor = (records: readonly LandingPlanRecord[]) => ({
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
      throw new LandingImportError(
        'LANDING_CURSOR_INVALID',
        'Landing migration cursor is invalid',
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
    readonly sourceRecords: readonly LandingPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<LandingMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('Landing dry-run must not read a target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('Landing dry-run must not write target rows')
    },
  },
}

const createExecutionIdentity = (
  source: VerifiedLandingSourceExport,
  decisions: LandingTransformDecisions,
  plan: LandingPlan,
): LandingExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'landing-transform/v1',
    sourceVersion: source.source.manifest.sourceVersion,
    sourceCommit: source.source.manifest.sourceCommit,
    sourceRootTree: source.source.manifest.sourceRootTree,
    appTree: source.source.manifest.appTreeFingerprint,
    sourceAdapter: plan.sourceAdapter,
    coreAssignment: source.source.manifest.coreAssignment,
    coreRouting: source.source.manifest.coreRouting,
    coreEnabledFeatureKeys: source.source.manifest.coreEnabledFeatureKeys,
    datamodelTree: source.source.manifest.datamodelTreeFingerprint,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    decisionsChecksum: checksumLandingTransformDecisions(decisions),
    reviewId: decisions.review.reviewId,
    settingsPolicy: 'reviewed-singleton-winner-target-default-v1',
    translationPolicy: 'reviewed-ukrainian-scalar-selection-v1',
    placementPolicy: 'reviewed-canonical-feature-and-contribution-keys-v1',
    galleryOrderPolicy: 'reviewed-source-order-checksum-v1',
    objectPolicy: 'verified-images-and-deterministic-bundled-partners-v1',
    attachmentPolicy: 'empty-reachable-inventory-only-v1',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  } as unknown as JsonValue),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    enabledFeatureKeys: plan.enabledFeatureKeys,
    sourceAdapter: plan.sourceAdapter,
    coreAssignment: plan.coreAssignment,
    coreRouting: plan.coreRouting,
    records: plan.records,
    objects: plan.objects,
    issues: plan.issues,
    counts: plan.counts,
    sourceCounts: plan.sourceCounts,
    statusCounts: plan.statusCounts,
    placementCounts: plan.placementCounts,
    publicRoutes: plan.publicRoutes,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const landingBlockers = (plan: LandingPlan): LandingPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type LandingAssignmentVerifier = (input: {
  readonly municipalityId: string
  readonly featureKey: 'landing'
  readonly expected: LandingPlan['coreAssignment']
}) => Promise<void>

export type LandingPlatformState = {
  readonly featureEnabled: boolean
  readonly defaultFeatureKey: string
  readonly menuDisabled: boolean
  readonly enabledFeatureKeys: readonly string[]
  readonly compiledFeatureKeys: readonly string[]
  readonly compiledContributionKeys: readonly string[]
}

export type LandingPlatformStateReader = (input: {
  readonly municipalityId: string
  readonly featureKey: 'landing'
}) => Promise<LandingPlatformState>

export type RunLandingMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedLandingSourceExport
  readonly decisions: LandingTransformDecisions
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly assignmentVerifier?: LandingAssignmentVerifier | undefined
  readonly platformStateReader?: LandingPlatformStateReader | undefined
  readonly publicRoutesReader?: (() => Promise<readonly string[]>) | undefined
  readonly objectTransfer?: LandingObjectTransfer | undefined
  readonly afterCommit?: (() => Promise<void> | void) | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    LandingPlanRecord,
    LandingMigrationValue
  >['diagnostics']
}

const sameSet = (left: readonly string[], right: readonly string[]): boolean =>
  checksumJson([...new Set(left)].sort()) ===
  checksumJson([...new Set(right)].sort())

const assertApplyPreconditions = async (
  options: RunLandingMigrationOptions,
  plan: LandingPlan,
): Promise<{
  readonly client: Client
  readonly platform: LandingPlatformState
}> => {
  if (
    !options.client ||
    !options.assignmentVerifier ||
    !options.platformStateReader ||
    !options.publicRoutesReader
  ) {
    throw new LandingImportError(
      'LANDING_APPLY_RUNTIME_REQUIRED',
      'Landing apply requires PostgreSQL, Core assignment, platform-state, and route adapters',
    )
  }
  try {
    await assertLandingTenantIdentity(
      options.client,
      options.manifest.municipalityId,
    )
  } catch {
    throw new LandingImportError(
      'LANDING_MUNICIPALITY_IDENTITY_MISMATCH',
      'Landing target is not the reviewed municipality database',
    )
  }
  let platform: LandingPlatformState
  try {
    await options.assignmentVerifier({
      municipalityId: options.manifest.municipalityId,
      featureKey: 'landing',
      expected: plan.coreAssignment,
    })
    platform = await options.platformStateReader({
      municipalityId: options.manifest.municipalityId,
      featureKey: 'landing',
    })
    const shortcuts = plan.records.flatMap(({ value }) =>
      value.kind === 'shortcut' ? [value.featureKey] : [],
    )
    const sections = plan.records.flatMap(({ value }) =>
      value.kind === 'section' ? [value.contributionKey] : [],
    )
    if (
      platform.featureEnabled !== plan.featureEnabled ||
      platform.defaultFeatureKey !== plan.coreRouting.defaultFeatureKey ||
      platform.menuDisabled !== plan.coreRouting.menuDisabled ||
      !sameSet(platform.enabledFeatureKeys, plan.enabledFeatureKeys) ||
      shortcuts.some((key) => !platform.compiledFeatureKeys.includes(key)) ||
      sections.some((key) => !platform.compiledContributionKeys.includes(key))
    ) {
      throw new Error('platform mismatch')
    }
  } catch {
    throw new LandingImportError(
      'LANDING_PLATFORM_STATE_MISMATCH',
      'Landing target assignment, default, registry, or enablement differs from reviewed Core evidence',
    )
  }
  return { client: options.client, platform }
}

export const runLandingMigration = async (
  options: RunLandingMigrationOptions,
) => {
  validateInputs(options.manifest, options.source, options.decisions)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildLandingPlan(options.source, options.decisions, targetIdFor)
  const executionIdentity = createExecutionIdentity(
    options.source,
    options.decisions,
    plan,
  )
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = landingBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new LandingImportError(
      'LANDING_UNRESOLVED_BLOCKERS',
      `Landing apply is blocked by ${blockers.length} source issue(s)`,
    )
  }

  let runtime:
    | { readonly client: Client; readonly platform: LandingPlatformState }
    | undefined
  if (options.mode === 'apply') {
    runtime = await assertApplyPreconditions(options, plan)
    const scope = createMigrationScope(effectiveManifest)
    let checkpoint: MigrationCheckpoint | null
    try {
      checkpoint = await createPostgresLandingTarget(runtime.client, {
        auditEventId: createDeterministicTargetId(options.manifest, {
          entityType: 'landing-migration-audit',
          legacyId: String(plan.coreAssignment.assignmentId),
        }),
        auditOccurredAt: options.source.source.manifest.capturedAt,
        featureEnabled: plan.featureEnabled,
        sourceVersion: plan.sourceAdapter.version,
        coreAssignmentId: plan.coreAssignment.assignmentId,
        sourceInventoryChecksum: plan.sourceInventoryChecksum,
        objectCount: plan.objects.length,
        verifyStoredObject: async () => false,
      }).checkpoints.read(scope)
    } catch (error) {
      if (error instanceof MigrationOperationalError) throw error
      throw new LandingImportError(
        'LANDING_CHECKPOINT_PREFLIGHT_FAILED',
        'Landing target checkpoint preflight failed',
      )
    }
    if (checkpoint) {
      validateCheckpoint(checkpoint, scope.id, scope.manifestChecksum)
    }
  }

  const objectTransfer = await transferLandingObjects({
    mode: options.mode,
    objects: plan.objects,
    ...(options.objectTransfer
      ? {
          reader: options.objectTransfer.reader,
          copier: options.objectTransfer.copier,
        }
      : {}),
    ...(runtime ? { client: runtime.client } : {}),
  })
  const auditEventId = createDeterministicTargetId(options.manifest, {
    entityType: 'landing-migration-audit',
    legacyId: String(plan.coreAssignment.assignmentId),
  })
  const target =
    options.mode === 'apply'
      ? createPostgresLandingTarget((runtime as { client: Client }).client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          sourceVersion: plan.sourceAdapter.version,
          coreAssignmentId: plan.coreAssignment.assignmentId,
          sourceInventoryChecksum: plan.sourceInventoryChecksum,
          objectCount: plan.objects.length,
          verifyStoredObject: async ({ targetId, value }) => {
            const object = plan.objects.find(
              ({ target: plannedTarget }) =>
                plannedTarget.objectId === targetId,
            )
            if (!object || !options.objectTransfer?.copier) return false
            const stat = await options.objectTransfer.copier.inspect(
              object.target,
            )
            return (
              stat?.byteSize === value.sizeBytes && stat.sha256 === value.sha256
            )
          },
          ...(options.afterCommit ? { afterCommit: options.afterCommit } : {}),
        })
      : previewTarget
  const reconciler: MigrationReconciler =
    options.mode === 'apply'
      ? createLandingApplyReconciler(
          (runtime as { client: Client }).client,
          effectiveManifest,
          plan,
          objectTransfer,
          {
            verifyAssignment: async () =>
              options.assignmentVerifier?.({
                municipalityId: options.manifest.municipalityId,
                featureKey: 'landing',
                expected: plan.coreAssignment,
              }),
            readPlatformState: async () => {
              const state = await options.platformStateReader?.({
                municipalityId: options.manifest.municipalityId,
                featureKey: 'landing',
              })
              if (!state)
                throw new LandingImportError(
                  'LANDING_PLATFORM_STATE_MISMATCH',
                  'Landing target platform state is unavailable during reconciliation',
                )
              return state
            },
            readPublicRoutes: options.publicRoutesReader,
          },
          options.objectTransfer?.copier,
        )
      : createLandingPreviewReconciler(plan, objectTransfer)
  const result = await runMunicipalityMigration({
    manifest: effectiveManifest,
    mode: options.mode,
    extractor: createPlanExtractor(plan.records),
    transformer: planTransformer,
    target,
    reconciler,
    ...(options.diagnostics ? { diagnostics: options.diagnostics } : {}),
  })
  return { result, plan, blockers, objectTransfer, executionIdentity }
}
