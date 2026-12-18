/** Strict one-municipality Community Structure importer. */

import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { dryRunOnlyMigrationControls } from '../dry-run-migration-target'
import { createDeterministicTargetId } from '../migration-identity'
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
import { buildCommunityStructurePlan } from './build-community-structure-plan'
import {
  type CommunityStructureTransformDecisions,
  checksumCommunityStructureTransformDecisions,
} from './community-structure-decisions'
import { CommunityStructureImportError } from './community-structure-error'
import type {
  CommunityStructureExecutionIdentity,
  CommunityStructureMigrationValue,
  CommunityStructurePlan,
  CommunityStructurePlanRecord,
} from './community-structure-model'
import {
  type CommunityStructureObjectTransfer,
  transferCommunityStructureObjects,
} from './community-structure-object-transfer'
import {
  createCommunityStructureApplyReconciler,
  createCommunityStructurePreviewReconciler,
} from './community-structure-reconciliation'
import type { VerifiedCommunityStructureSourceExport } from './community-structure-source'
import type { SupportedCommunityStructureSourceVersion } from './community-structure-version'
import {
  assertCommunityStructureTenantIdentity,
  assertFreshCommunityStructureTarget,
  assertPostgresCommunityStructureReferences,
  createPostgresCommunityStructureTarget,
} from './postgres-community-structure-target'

export const communityStructureImporterVersion = 'community-structure/1'
export const communityStructureLegacySystem =
  'legacy-community-structure-prisma1'

export type CommunityStructureManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: SupportedCommunityStructureSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createCommunityStructureManifest = (
  input: CommunityStructureManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'community-structure',
  source: {
    system: communityStructureLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: communityStructureImporterVersion,
  batchSize: input.batchSize ?? 250,
})

const validateInputs = (
  manifest: MigrationManifest,
  source: VerifiedCommunityStructureSourceExport,
  decisions: CommunityStructureTransformDecisions,
): void => {
  const exported = source.source.manifest
  if (
    manifest.featureKey !== 'community-structure' ||
    manifest.source.system !== communityStructureLegacySystem ||
    manifest.importerVersion !== communityStructureImporterVersion ||
    manifest.executionIdentity !== undefined ||
    manifest.municipalityId !== exported.municipalityId ||
    manifest.source.database !== exported.sourceDatabase ||
    manifest.source.version !== exported.sourceVersion ||
    decisions.municipalityId !== exported.municipalityId ||
    decisions.sourceDatabase !== exported.sourceDatabase ||
    decisions.sourceVersion !== exported.sourceVersion
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_MANIFEST_SCOPE_MISMATCH',
      'Community Structure manifest, reviewed decisions, and immutable export do not share one scope',
    )
  }
  if (
    manifest.source.exportChecksum !== source.rawChecksum ||
    decisions.sourceExportChecksum !== source.rawChecksum
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_EXPORT_CHECKSUM_MISMATCH',
      'Community Structure export bytes do not match the reviewed inputs',
    )
  }
  if (
    decisions.physicalDatabaseFingerprint !==
      exported.physicalDatabaseFingerprint ||
    decisions.sourceTimezone !== exported.sourceTimezone ||
    decisions.mysqlSessionTimeZone !== exported.mysqlSessionTimeZone
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_SOURCE_REVIEW_MISMATCH',
      'Community Structure physical schema or timezone differs from the reviewed decisions',
    )
  }
}

const createPlanExtractor = (
  records: readonly CommunityStructurePlanRecord[],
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
      throw new CommunityStructureImportError(
        'COMMUNITY_STRUCTURE_CURSOR_INVALID',
        'Community Structure migration cursor is invalid',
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
    readonly sourceRecords: readonly CommunityStructurePlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<CommunityStructureMigrationValue> =
  {
    ...dryRunOnlyMigrationControls,
    checkpoints: {
      read: async () => {
        throw new Error(
          'Community Structure dry-run must not read a target checkpoint',
        )
      },
    },
    loader: {
      commitBatch: async () => {
        throw new Error(
          'Community Structure dry-run must not write target rows',
        )
      },
    },
  }

const createExecutionIdentity = (
  source: VerifiedCommunityStructureSourceExport,
  decisions: CommunityStructureTransformDecisions,
  plan: CommunityStructurePlan,
): CommunityStructureExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'community-structure-transform/v1',
    snapshotKind: source.source.manifest.snapshotKind,
    sourceVersion: source.source.manifest.sourceVersion,
    sourceCommit: source.source.manifest.sourceCommit,
    sourceRootTree: source.source.manifest.sourceRootTree,
    sourceAdapter: plan.sourceAdapter,
    coreAssignment: plan.coreAssignment,
    rolloutHistory: source.source.manifest.rolloutHistory,
    datamodelTreeFingerprint: source.source.manifest.datamodelTreeFingerprint,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    sourceTableChecksums: source.source.manifest.sourceTableChecksums,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    decisionsChecksum: checksumCommunityStructureTransformDecisions(decisions),
    reviewId: decisions.review.reviewId,
    policies: decisions.policies,
    hierarchyPolicy:
      'units-first-then-parent-manager-edges-with-cycle-and-lifecycle-validation',
    termPolicy:
      'reviewed-grouping-explicit-office-status-unknown-dates-remain-null',
    objectPolicy:
      'verify-all-source-bytes-copy-deterministic-keys-before-database-load',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    sourceAdapter: plan.sourceAdapter,
    coreAssignment: plan.coreAssignment,
    records: plan.records,
    objects: plan.objects,
    references: plan.references,
    issues: plan.issues,
    counts: plan.counts,
    sourceCounts: plan.sourceCounts,
    kindCounts: plan.kindCounts,
    statusCounts: plan.statusCounts,
    officeCounts: plan.officeCounts,
    electedRoleCounts: plan.electedRoleCounts,
    hierarchy: plan.hierarchy,
    mediaCounts: plan.mediaCounts,
    publicRoutes: plan.publicRoutes,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const communityStructureBlockers = (
  plan: CommunityStructurePlan,
): CommunityStructurePlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type CommunityStructureAssignmentVerifier = (input: {
  readonly municipalityId: string
  readonly featureKey: 'community-structure'
  readonly expected: CommunityStructurePlan['coreAssignment']
}) => Promise<void>

export type CommunityStructureFeatureStateReader = (input: {
  readonly municipalityId: string
  readonly featureKey: 'community-structure'
}) => Promise<boolean>

export type RunCommunityStructureMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedCommunityStructureSourceExport
  readonly decisions: CommunityStructureTransformDecisions
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly assignmentVerifier?: CommunityStructureAssignmentVerifier | undefined
  readonly featureStateReader?: CommunityStructureFeatureStateReader | undefined
  readonly publicRoutesReader?: (() => Promise<readonly string[]>) | undefined
  readonly objectTransfer?: CommunityStructureObjectTransfer | undefined
  readonly afterCommit?: (() => Promise<void> | void) | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    CommunityStructurePlanRecord,
    CommunityStructureMigrationValue
  >['diagnostics']
}

export const runCommunityStructureMigration = async (
  options: RunCommunityStructureMigrationOptions,
) => {
  validateInputs(options.manifest, options.source, options.decisions)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildCommunityStructurePlan(
    options.source,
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
  const blockers = communityStructureBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_UNRESOLVED_BLOCKERS',
      `Community Structure apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  if (
    options.mode === 'apply' &&
    (!options.client ||
      !options.assignmentVerifier ||
      !options.featureStateReader ||
      !options.publicRoutesReader)
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_APPLY_DEPENDENCY_REQUIRED',
      'Community Structure apply requires tenant DB, Core assignment, feature-state, and public-route readers',
    )
  }

  if (options.mode === 'apply') {
    const client = options.client as Client
    const scope = createMigrationScope(effectiveManifest)
    await assertCommunityStructureTenantIdentity(
      client,
      options.manifest.municipalityId,
    )
    await options.assignmentVerifier?.({
      municipalityId: options.manifest.municipalityId,
      featureKey: 'community-structure',
      expected: plan.coreAssignment,
    })
    const featureEnabled = await options.featureStateReader?.({
      municipalityId: options.manifest.municipalityId,
      featureKey: 'community-structure',
    })
    if (featureEnabled !== plan.featureEnabled) {
      throw new CommunityStructureImportError(
        'COMMUNITY_STRUCTURE_FEATURE_STATE_MISMATCH',
        'Target Community Structure feature state differs from authoritative Core assignment',
      )
    }
    const routes = [...((await options.publicRoutesReader?.()) ?? [])].sort()
    if (
      checksumJson(routes as unknown as JsonValue) !==
      checksumJson([...plan.publicRoutes].sort() as unknown as JsonValue)
    ) {
      throw new CommunityStructureImportError(
        'COMMUNITY_STRUCTURE_PUBLIC_ROUTES_MISMATCH',
        'Target public routes differ from the enabled/disabled Community Structure plan',
      )
    }
    await assertPostgresCommunityStructureReferences(
      client,
      options.manifest.municipalityId,
      plan.references,
    )
    await assertFreshCommunityStructureTarget(client, scope.id)
  }

  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'community-structure-migration-audit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresCommunityStructureTarget(options.client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          sourceVersion: plan.sourceAdapter.version,
          coreAssignmentId: plan.coreAssignment.assignmentId,
          sourceInventoryChecksum: plan.sourceInventoryChecksum,
          objectInventoryChecksum: checksumJson(
            plan.objects as unknown as JsonValue,
          ),
          ...(options.afterCommit ? { afterCommit: options.afterCommit } : {}),
        })
      : previewTarget
  if (options.mode === 'apply') {
    const scope = createMigrationScope(effectiveManifest)
    const checkpoint = await target.checkpoints.read(scope)
    if (checkpoint) {
      validateCheckpoint(checkpoint, scope.id, scope.manifestChecksum)
    }
  }
  if (options.mode === 'apply' && !options.objectTransfer) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_TARGET_OBJECT_COPIER_REQUIRED',
      'Community Structure apply requires an exact target object namespace inventory',
    )
  }
  const objectTransfer = await transferCommunityStructureObjects({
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
  const reconciler =
    options.mode === 'apply'
      ? createCommunityStructureApplyReconciler(
          options.client as Client,
          effectiveManifest,
          plan,
          {
            readFeatureEnabled: async () =>
              (
                options.featureStateReader as CommunityStructureFeatureStateReader
              )({
                municipalityId: options.manifest.municipalityId,
                featureKey: 'community-structure',
              }),
            readPublicRoutes: options.publicRoutesReader as () => Promise<
              readonly string[]
            >,
            objectTransfer,
            objectCopier: (
              options.objectTransfer as CommunityStructureObjectTransfer
            ).copier,
            objectNamespacePrefix: `originals/${options.manifest.municipalityId}/community-structure/`,
          },
        )
      : createCommunityStructurePreviewReconciler(plan, objectTransfer)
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
