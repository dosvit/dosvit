/** Strict beta.12/beta.13 one-municipality Broadcasts importer. */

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
import type {
  PlatformLegacyRedirectPlan,
  PlatformLegacyRedirectSyncResult,
} from '../platform-legacy-redirects'
import {
  type MunicipalityMigrationOptions,
  runMunicipalityMigration,
} from '../run-municipality-migration'
import {
  type BroadcastsTransformDecisions,
  checksumBroadcastsTransformDecisions,
} from './broadcasts-decisions'
import { BroadcastsImportError } from './broadcasts-error'
import type {
  BroadcastsExecutionIdentity,
  BroadcastsMigrationValue,
  BroadcastsPlan,
  BroadcastsPlanRecord,
} from './broadcasts-model'
import {
  type BroadcastsObjectTransfer,
  transferBroadcastsObjects,
} from './broadcasts-object-transfer'
import {
  createBroadcastsApplyReconciler,
  createBroadcastsPreviewReconciler,
} from './broadcasts-reconciliation'
import type { VerifiedBroadcastsSourceExport } from './broadcasts-source'
import type { SupportedBroadcastsSourceVersion } from './broadcasts-version'
import { buildBroadcastsPlan } from './build-broadcasts-plan'
import {
  assertBroadcastsTenantIdentity,
  assertPostgresBroadcastsReferences,
  createPostgresBroadcastsTarget,
} from './postgres-broadcasts-target'

export const broadcastsImporterVersion = 'broadcasts/1'
export const broadcastsLegacySystem = 'legacy-broadcasts-prisma1'

export type BroadcastsManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: SupportedBroadcastsSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createBroadcastsManifest = (
  input: BroadcastsManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'broadcasts',
  source: {
    system: broadcastsLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: broadcastsImporterVersion,
  batchSize: input.batchSize ?? 250,
})

const validateInputs = (
  manifest: MigrationManifest,
  source: VerifiedBroadcastsSourceExport,
  decisions: BroadcastsTransformDecisions,
): void => {
  const exported = source.source.manifest
  const sameScope =
    manifest.featureKey === 'broadcasts' &&
    manifest.source.system === broadcastsLegacySystem &&
    manifest.importerVersion === broadcastsImporterVersion &&
    manifest.executionIdentity === undefined &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion &&
    decisions.municipalityId === exported.municipalityId &&
    decisions.sourceDatabase === exported.sourceDatabase &&
    decisions.sourceVersion === exported.sourceVersion
  if (!sameScope) {
    throw new BroadcastsImportError(
      'BROADCASTS_MANIFEST_SCOPE_MISMATCH',
      'Broadcasts manifest, decisions, and immutable export do not share one scope',
    )
  }
  if (
    manifest.source.exportChecksum !== source.rawChecksum ||
    decisions.sourceExportChecksum !== source.rawChecksum
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_EXPORT_CHECKSUM_MISMATCH',
      'Broadcasts export bytes do not match the reviewed manifests',
    )
  }
  if (
    decisions.physicalDatabaseFingerprint !==
      exported.physicalDatabaseFingerprint ||
    decisions.sourceTimezone !== exported.sourceTimezone ||
    decisions.mysqlSessionTimeZone !== exported.mysqlSessionTimeZone
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_SOURCE_REVIEW_MISMATCH',
      'Broadcasts physical schema or timezone evidence differs from reviewed decisions',
    )
  }
}

const createPlanExtractor = (records: readonly BroadcastsPlanRecord[]) => ({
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
      throw new BroadcastsImportError(
        'BROADCASTS_CURSOR_INVALID',
        'Broadcasts migration cursor is invalid',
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
    readonly sourceRecords: readonly BroadcastsPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<BroadcastsMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('Broadcasts dry-run must not read a target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('Broadcasts dry-run must not write target rows')
    },
  },
}

const createExecutionIdentity = (
  source: VerifiedBroadcastsSourceExport,
  decisions: BroadcastsTransformDecisions,
  plan: BroadcastsPlan,
): BroadcastsExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'broadcasts-transform/v1',
    sourceVersion: source.source.manifest.sourceVersion,
    sourceCommit: source.source.manifest.sourceCommit,
    sourceRootTree: source.source.manifest.sourceRootTree,
    sourceAdapter: plan.sourceAdapter,
    coreAssignment: source.source.manifest.coreAssignment,
    rolloutHistory: source.source.manifest.rolloutHistory,
    datamodelTreeFingerprint: source.source.manifest.datamodelTreeFingerprint,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    decisionsChecksum: checksumBroadcastsTransformDecisions(decisions),
    reviewId: decisions.review.reviewId,
    timezone: source.source.manifest.sourceTimezone,
    lifecyclePolicy: 'active-published-inactive-draft-event-time-preserved',
    aboutPolicy: 'reviewed-exact-two-kind-partition-uk-only',
    youtubePolicy:
      'approved-structural-parser-conflicts-reviewed-no-network-identity',
    governancePolicy:
      'exact-reviewed-documents-identity-map-with-pair-preflight',
    richTextPolicy: 'legacy-html-to-tiptap-allowlist-v1',
    objectPolicy: 'verified-image-precopy-before-ready-metadata-v1',
    pinPolicy: 'counted-evidence-no-unobservable-target-field',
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
    statusCounts: plan.statusCounts,
    kindCounts: plan.kindCounts,
    pinCounts: plan.pinCounts,
    publicRoutes: plan.publicRoutes,
    legacyRedirects: plan.legacyRedirects,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const broadcastsBlockers = (
  plan: BroadcastsPlan,
): BroadcastsPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type BroadcastsAssignmentVerifier = (input: {
  readonly municipalityId: string
  readonly featureKey: 'broadcasts'
  readonly expected: BroadcastsPlan['coreAssignment']
}) => Promise<void>

export type BroadcastsFeatureStateReader = (input: {
  readonly municipalityId: string
  readonly featureKey: 'broadcasts'
}) => Promise<boolean>

export type RunBroadcastsMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedBroadcastsSourceExport
  readonly decisions: BroadcastsTransformDecisions
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly assignmentVerifier?: BroadcastsAssignmentVerifier | undefined
  readonly featureStateReader?: BroadcastsFeatureStateReader | undefined
  readonly publicRoutesReader?: (() => Promise<readonly string[]>) | undefined
  readonly platformLegacyRedirectWriter?:
    | ((
        redirects: readonly PlatformLegacyRedirectPlan[],
      ) => Promise<PlatformLegacyRedirectSyncResult>)
    | undefined
  readonly objectTransfer?: BroadcastsObjectTransfer | undefined
  readonly afterCommit?: (() => Promise<void> | void) | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    BroadcastsPlanRecord,
    BroadcastsMigrationValue
  >['diagnostics']
}

const assertApplyPreconditions = async (
  options: RunBroadcastsMigrationOptions,
  plan: BroadcastsPlan,
): Promise<Client> => {
  if (
    !options.client ||
    !options.assignmentVerifier ||
    !options.featureStateReader ||
    !options.platformLegacyRedirectWriter
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_APPLY_RUNTIME_REQUIRED',
      'Broadcasts apply requires tenant/platform PostgreSQL, Core assignment, and feature-state adapters',
    )
  }
  try {
    await assertBroadcastsTenantIdentity(
      options.client,
      options.manifest.municipalityId,
    )
  } catch {
    throw new BroadcastsImportError(
      'BROADCASTS_MUNICIPALITY_IDENTITY_MISMATCH',
      'Broadcasts target is not the reviewed municipality database',
    )
  }
  try {
    await options.assignmentVerifier({
      municipalityId: options.manifest.municipalityId,
      featureKey: 'broadcasts',
      expected: plan.coreAssignment,
    })
    const enabled = await options.featureStateReader({
      municipalityId: options.manifest.municipalityId,
      featureKey: 'broadcasts',
    })
    if (enabled !== plan.featureEnabled) throw new Error('state mismatch')
  } catch {
    throw new BroadcastsImportError(
      'BROADCASTS_FEATURE_ASSIGNMENT_MISMATCH',
      'Broadcasts target feature assignment differs from reviewed Core evidence',
    )
  }
  try {
    await assertPostgresBroadcastsReferences(options.client, {
      municipalityId: options.manifest.municipalityId,
      references: plan.references,
    })
  } catch {
    throw new BroadcastsImportError(
      'BROADCASTS_TARGET_REFERENCE_MISMATCH',
      'Broadcasts target does not contain every exact reviewed Documents reference',
    )
  }
  return options.client
}

export const runBroadcastsMigration = async (
  options: RunBroadcastsMigrationOptions,
) => {
  validateInputs(options.manifest, options.source, options.decisions)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildBroadcastsPlan(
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
  const blockers = broadcastsBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new BroadcastsImportError(
      'BROADCASTS_UNRESOLVED_BLOCKERS',
      `Broadcasts apply is blocked by ${blockers.length} source issue(s)`,
    )
  }

  let client: Client | undefined
  if (options.mode === 'apply') {
    client = await assertApplyPreconditions(options, plan)
    const scope = createMigrationScope(effectiveManifest)
    let checkpoint: MigrationCheckpoint | null
    try {
      checkpoint = await createPostgresBroadcastsTarget(client, {
        auditEventId: createDeterministicTargetId(options.manifest, {
          entityType: 'broadcasts-migration-audit',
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
      throw new BroadcastsImportError(
        'BROADCASTS_CHECKPOINT_PREFLIGHT_FAILED',
        'Broadcasts target checkpoint preflight failed',
      )
    }
    if (checkpoint)
      validateCheckpoint(checkpoint, scope.id, scope.manifestChecksum)
  }

  const objectTransfer = await transferBroadcastsObjects({
    mode: options.mode,
    objects: plan.objects,
    ...(options.objectTransfer
      ? {
          reader: options.objectTransfer.reader,
          copier: options.objectTransfer.copier,
        }
      : {}),
  })
  const auditEventId = createDeterministicTargetId(options.manifest, {
    entityType: 'broadcasts-migration-audit',
    legacyId: String(plan.coreAssignment.assignmentId),
  })
  const target =
    options.mode === 'apply'
      ? createPostgresBroadcastsTarget(client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          sourceVersion: plan.sourceAdapter.version,
          coreAssignmentId: plan.coreAssignment.assignmentId,
          sourceInventoryChecksum: plan.sourceInventoryChecksum,
          objectCount: plan.objects.length,
          verifyStoredObject: async ({ targetId, value }) => {
            const object = plan.objects.find(
              ({ target }) => target.objectId === targetId,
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
      ? createBroadcastsApplyReconciler(
          client as Client,
          effectiveManifest,
          plan,
          objectTransfer,
          {
            readFeatureEnabled: () =>
              (options.featureStateReader as BroadcastsFeatureStateReader)({
                municipalityId: options.manifest.municipalityId,
                featureKey: 'broadcasts',
              }),
            ...(options.publicRoutesReader
              ? { readPublicRoutes: options.publicRoutesReader }
              : {}),
          },
          options.objectTransfer?.copier,
        )
      : createBroadcastsPreviewReconciler(plan, objectTransfer)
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
    options.mode === 'apply'
      ? await (
          options.platformLegacyRedirectWriter as NonNullable<
            RunBroadcastsMigrationOptions['platformLegacyRedirectWriter']
          >
        )(plan.legacyRedirects)
      : { inserted: 0, updated: 0, unchanged: 0 }
  return {
    plan,
    blockers,
    executionIdentity,
    objectTransfer,
    legacyRedirects,
    result,
  }
}
