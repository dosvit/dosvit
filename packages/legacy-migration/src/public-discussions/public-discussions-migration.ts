/** Strict beta.15 one-municipality Public Discussions importer. */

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
import type {
  JsonValue,
  MigrationReconciler,
  MigrationRecord,
  MunicipalityMigrationTarget,
} from '../migration-model'
import { validateCheckpoint } from '../migration-run-state'
import {
  type MunicipalityMigrationOptions,
  runMunicipalityMigration,
} from '../run-municipality-migration'
import { buildPublicDiscussionsPlan } from './build-public-discussions-plan'
import {
  assertFreshPublicDiscussionsTarget,
  assertPostgresPublicDiscussionsReferences,
  assertPublicDiscussionsTenantIdentity,
  createPostgresPublicDiscussionsTarget,
  type PostgresPublicDiscussionsTargetOptions,
} from './postgres-public-discussions-target'
import {
  checksumPublicDiscussionsTransformDecisions,
  type PublicDiscussionsTransformDecisions,
} from './public-discussions-decisions'
import { PublicDiscussionsImportError } from './public-discussions-error'
import type {
  PublicDiscussionsExecutionIdentity,
  PublicDiscussionsMigrationValue,
  PublicDiscussionsPlan,
  PublicDiscussionsPlanRecord,
} from './public-discussions-model'
import {
  type PublicDiscussionsObjectTransfer,
  transferPublicDiscussionsObjects,
} from './public-discussions-object-transfer'
import {
  createPublicDiscussionsApplyReconciler,
  createPublicDiscussionsPreviewReconciler,
} from './public-discussions-reconciliation'
import type { VerifiedPublicDiscussionsSourceExport } from './public-discussions-source'
import type { PublicDiscussionsSourceVersion } from './public-discussions-version'

export const publicDiscussionsImporterVersion = 'public-discussions/1'
export const publicDiscussionsLegacySystem = 'legacy-public-discussions-prisma1'

export type PublicDiscussionsManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: PublicDiscussionsSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createPublicDiscussionsManifest = (
  input: PublicDiscussionsManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'public-discussions',
  source: {
    system: publicDiscussionsLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: publicDiscussionsImporterVersion,
  batchSize: input.batchSize ?? 100,
})

const validateInputs = (
  manifest: MigrationManifest,
  source: VerifiedPublicDiscussionsSourceExport,
  decisions: PublicDiscussionsTransformDecisions,
): void => {
  const exported = source.source.manifest
  if (
    manifest.featureKey !== 'public-discussions' ||
    manifest.source.system !== publicDiscussionsLegacySystem ||
    manifest.importerVersion !== publicDiscussionsImporterVersion ||
    manifest.executionIdentity !== undefined ||
    manifest.municipalityId !== exported.municipalityId ||
    manifest.source.database !== exported.sourceDatabase ||
    manifest.source.version !== exported.sourceVersion ||
    decisions.municipalityId !== exported.municipalityId ||
    decisions.sourceDatabase !== exported.sourceDatabase ||
    decisions.sourceVersion !== exported.sourceVersion
  ) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_MANIFEST_SCOPE_MISMATCH',
      'Public Discussions manifest, decisions, and immutable export do not share one scope',
    )
  }
  if (
    manifest.source.exportChecksum !== source.rawChecksum ||
    decisions.sourceExportChecksum !== source.rawChecksum
  ) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_EXPORT_CHECKSUM_MISMATCH',
      'Public Discussions export bytes do not match the reviewed manifests',
    )
  }
  if (
    decisions.physicalDatabaseFingerprint !==
      exported.physicalDatabaseFingerprint ||
    decisions.sourceTimezone !== exported.sourceTimezone ||
    decisions.mysqlSessionTimeZone !== exported.mysqlSessionTimeZone
  ) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_SOURCE_REVIEW_MISMATCH',
      'Public Discussions physical schema or timezone evidence differs from reviewed decisions',
    )
  }
}

const createPlanExtractor = (
  records: readonly PublicDiscussionsPlanRecord[],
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
      throw new PublicDiscussionsImportError(
        'PUBLIC_DISCUSSIONS_CURSOR_INVALID',
        'Public Discussions migration cursor is invalid',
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
    readonly sourceRecords: readonly PublicDiscussionsPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<PublicDiscussionsMigrationValue> =
  {
    ...dryRunOnlyMigrationControls,
    checkpoints: {
      read: async () => {
        throw new Error(
          'Public Discussions dry-run must not read a target checkpoint',
        )
      },
    },
    loader: {
      commitBatch: async () => {
        throw new Error('Public Discussions dry-run must not write target rows')
      },
    },
  }

const createExecutionIdentity = (
  source: VerifiedPublicDiscussionsSourceExport,
  decisions: PublicDiscussionsTransformDecisions,
  plan: PublicDiscussionsPlan,
): PublicDiscussionsExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'public-discussions-transform/v1',
    sourceVersion: source.source.manifest.sourceVersion,
    sourceCommit: source.source.manifest.sourceCommit,
    sourceRootTree: source.source.manifest.sourceRootTree,
    sourceAdapter: plan.sourceAdapter,
    coreAssignment: source.source.manifest.coreAssignment,
    datamodelTreeFingerprint: source.source.manifest.datamodelTreeFingerprint,
    datamodelBlobFingerprints: source.source.manifest.datamodelBlobFingerprints,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    decisionsChecksum: checksumPublicDiscussionsTransformDecisions(decisions),
    policies: decisions.policies,
    datasetClassification: decisions.datasetClassification,
    productionParticipantApproval: decisions.productionParticipantApproval,
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  } as unknown as JsonValue),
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
    publicRoutes: plan.publicRoutes,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
    counterEvidence: plan.counterEvidence,
  } as unknown as JsonValue),
})

export const publicDiscussionsBlockers = (
  plan: PublicDiscussionsPlan,
): PublicDiscussionsPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type PublicDiscussionsAssignmentVerifier = (input: {
  readonly municipalityId: string
  readonly featureKey: 'public-discussions'
  readonly expected: PublicDiscussionsPlan['coreAssignment']
}) => Promise<void>

export type PublicDiscussionsFeatureStateReader = (input: {
  readonly municipalityId: string
  readonly featureKey: 'public-discussions'
}) => Promise<boolean>

export type RunPublicDiscussionsMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedPublicDiscussionsSourceExport
  readonly decisions: PublicDiscussionsTransformDecisions
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly assignmentVerifier?: PublicDiscussionsAssignmentVerifier | undefined
  readonly featureStateReader?: PublicDiscussionsFeatureStateReader | undefined
  readonly publicRoutesReader?: (() => Promise<readonly string[]>) | undefined
  readonly objectTransfer?: PublicDiscussionsObjectTransfer | undefined
  readonly targetOptions?:
    | Omit<
        PostgresPublicDiscussionsTargetOptions,
        | 'auditEventId'
        | 'auditOccurredAt'
        | 'featureEnabled'
        | 'sourceVersion'
        | 'coreAssignmentId'
        | 'sourceInventoryChecksum'
        | 'objectInventoryChecksum'
        | 'participantCount'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    PublicDiscussionsPlanRecord,
    PublicDiscussionsMigrationValue
  >['diagnostics']
}

const materializePlan = (
  manifest: MigrationManifest,
  plan: PublicDiscussionsPlan,
): readonly MigrationRecord<PublicDiscussionsMigrationValue>[] =>
  plan.records.map((prepared) => ({
    ...prepared,
    mappingKey: createLegacyMappingKey(manifest, prepared.identity),
    targetId: createDeterministicTargetId(manifest, prepared.identity),
  }))

const assertApplyPreconditions = async (
  options: RunPublicDiscussionsMigrationOptions,
  plan: PublicDiscussionsPlan,
  effectiveManifest: MigrationManifest,
): Promise<Client> => {
  if (
    !options.client ||
    !options.assignmentVerifier ||
    !options.featureStateReader ||
    !options.publicRoutesReader
  ) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_APPLY_RUNTIME_REQUIRED',
      'Public Discussions apply requires PostgreSQL, Core assignment, feature-state, and route readers',
    )
  }
  await assertPublicDiscussionsTenantIdentity(
    options.client,
    options.manifest.municipalityId,
  )
  await options.assignmentVerifier({
    municipalityId: options.manifest.municipalityId,
    featureKey: 'public-discussions',
    expected: plan.coreAssignment,
  })
  const enabled = await options.featureStateReader({
    municipalityId: options.manifest.municipalityId,
    featureKey: 'public-discussions',
  })
  if (enabled !== plan.featureEnabled) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_FEATURE_ASSIGNMENT_MISMATCH',
      'Public Discussions target feature state differs from reviewed Core evidence',
    )
  }
  await assertPostgresPublicDiscussionsReferences(
    options.client,
    options.manifest.municipalityId,
    plan.references,
  )
  await assertFreshPublicDiscussionsTarget(
    options.client,
    createMigrationScope(effectiveManifest).id,
  )
  return options.client
}

export const runPublicDiscussionsMigration = async (
  options: RunPublicDiscussionsMigrationOptions,
) => {
  validateInputs(options.manifest, options.source, options.decisions)
  const plan = buildPublicDiscussionsPlan({
    source: options.source,
    decisions: options.decisions,
    targetIdFor: (identity) =>
      createDeterministicTargetId(options.manifest, identity),
  })
  const executionIdentity = createExecutionIdentity(
    options.source,
    options.decisions,
    plan,
  )
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = publicDiscussionsBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_UNRESOLVED_BLOCKERS',
      `Public Discussions apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  const client =
    options.mode === 'apply'
      ? await assertApplyPreconditions(options, plan, effectiveManifest)
      : undefined
  const applyObjectTransfer =
    options.mode === 'apply' ? options.objectTransfer : undefined
  if (options.mode === 'apply' && !applyObjectTransfer) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_TARGET_OBJECT_COPIER_REQUIRED',
      'Public Discussions apply requires an exact target object namespace inventory',
    )
  }
  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'public-discussions-migration-audit',
    legacyId: 'completed',
  })
  const participantCount = plan.counterEvidence.comments
  const target =
    options.mode === 'apply'
      ? createPostgresPublicDiscussionsTarget(client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          sourceVersion: plan.sourceAdapter.version,
          coreAssignmentId: plan.coreAssignment.assignmentId,
          sourceInventoryChecksum: plan.sourceInventoryChecksum,
          objectInventoryChecksum: checksumJson(
            plan.objects as unknown as JsonValue,
          ),
          participantCount,
          ...options.targetOptions,
        })
      : previewTarget
  if (options.mode === 'apply') {
    const scope = createMigrationScope(effectiveManifest)
    const checkpoint = await target.checkpoints.read(scope)
    if (checkpoint) {
      validateCheckpoint(checkpoint, scope.id, scope.manifestChecksum)
    }
  }
  const objectNamespacePrefix = `originals/${options.manifest.municipalityId}/public-discussions/`
  const objectTransfer = await transferPublicDiscussionsObjects({
    mode: options.mode,
    objects: plan.objects,
    namespacePrefix: objectNamespacePrefix,
    ...(options.objectTransfer
      ? {
          reader: options.objectTransfer.reader,
          copier: options.objectTransfer.copier,
        }
      : {}),
    ...(client ? { client } : {}),
  })
  const materialized = materializePlan(effectiveManifest, plan)
  let reconciler: MigrationReconciler
  if (applyObjectTransfer) {
    reconciler = createPublicDiscussionsApplyReconciler({
      client: client as Client,
      plan,
      records: materialized,
      auditEventId,
      auditOccurredAt: options.source.source.manifest.capturedAt,
      objectTransfer,
      objectCopier: applyObjectTransfer.copier,
      objectNamespacePrefix,
      featureStateReader: async () =>
        (options.featureStateReader as PublicDiscussionsFeatureStateReader)({
          municipalityId: options.manifest.municipalityId,
          featureKey: 'public-discussions',
        }),
      publicRoutesReader: options.publicRoutesReader as () => Promise<
        readonly string[]
      >,
    })
  } else {
    reconciler = createPublicDiscussionsPreviewReconciler({
      plan,
      objectTransfer,
    })
  }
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
