/** Strict beta.18 one-municipality Survey importer. */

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
import { buildSurveyPlan } from './build-survey-plan'
import {
  assertFreshSurveyTarget,
  assertPostgresSurveyDocuments,
  assertSurveyTenantIdentity,
  createPostgresSurveyTarget,
  type PostgresSurveyTargetOptions,
} from './postgres-survey-target'
import {
  checksumSurveyTransformDecisions,
  type SurveyTransformDecisions,
} from './survey-decisions'
import { SurveyImportError } from './survey-error'
import type {
  SurveyExecutionIdentity,
  SurveyMigrationValue,
  SurveyPlan,
  SurveyPlanRecord,
} from './survey-model'
import {
  type SurveyObjectTransfer,
  transferSurveyObjects,
} from './survey-object-transfer'
import {
  createSurveyApplyReconciler,
  createSurveyPreviewReconciler,
  type SurveyRouteInventory,
} from './survey-reconciliation'
import type { VerifiedSurveySourceExport } from './survey-source'
import type { SurveySourceVersion } from './survey-version'

export const surveyImporterVersion = 'survey/1'
export const surveyLegacySystem = 'legacy-survey-prisma1'

export type SurveyManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: SurveySourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createSurveyManifest = (
  input: SurveyManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'survey',
  source: {
    system: surveyLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: surveyImporterVersion,
  batchSize: input.batchSize ?? 100,
})

const validateInputs = (
  manifest: MigrationManifest,
  source: VerifiedSurveySourceExport,
  decisions: SurveyTransformDecisions,
): void => {
  const exported = source.source.manifest
  if (
    manifest.featureKey !== 'survey' ||
    manifest.source.system !== surveyLegacySystem ||
    manifest.importerVersion !== surveyImporterVersion ||
    manifest.executionIdentity !== undefined ||
    manifest.municipalityId !== exported.municipalityId ||
    manifest.source.database !== exported.sourceDatabase ||
    manifest.source.version !== exported.sourceVersion ||
    decisions.municipalityId !== exported.municipalityId ||
    decisions.sourceDatabase !== exported.sourceDatabase ||
    decisions.sourceVersion !== exported.sourceVersion
  ) {
    throw new SurveyImportError(
      'SURVEY_MANIFEST_SCOPE_MISMATCH',
      'Survey manifest, decisions, and immutable export do not share one scope',
    )
  }
  if (
    manifest.source.exportChecksum !== source.rawChecksum ||
    decisions.sourceExportChecksum !== source.rawChecksum
  ) {
    throw new SurveyImportError(
      'SURVEY_EXPORT_CHECKSUM_MISMATCH',
      'Survey export does not match the reviewed manifests',
    )
  }
  if (
    decisions.physicalDatabaseFingerprint !==
      exported.physicalDatabaseFingerprint ||
    decisions.sourceTimezone !== exported.sourceTimezone ||
    decisions.mysqlSessionTimeZone !== exported.mysqlSessionTimeZone
  ) {
    throw new SurveyImportError(
      'SURVEY_SOURCE_REVIEW_MISMATCH',
      'Survey physical schema or timezone differs from reviewed decisions',
    )
  }
}

const createPlanExtractor = (records: readonly SurveyPlanRecord[]) => ({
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
      throw new SurveyImportError(
        'SURVEY_CURSOR_INVALID',
        'Survey migration cursor is invalid',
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
    readonly sourceRecords: readonly SurveyPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<SurveyMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('Survey dry-run must not read target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('Survey dry-run must not write target rows')
    },
  },
}

const createExecutionIdentity = (
  source: VerifiedSurveySourceExport,
  decisions: SurveyTransformDecisions,
  plan: SurveyPlan,
): SurveyExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'survey-transform/v1',
    sourceVersion: source.source.manifest.sourceVersion,
    sourceCommit: source.source.manifest.sourceCommit,
    sourceRootTree: source.source.manifest.sourceRootTree,
    applicationTree: source.source.manifest.applicationTreeFingerprint,
    sourceAdapter: plan.sourceAdapter,
    coreAssignment: source.source.manifest.coreAssignment,
    datamodelTreeFingerprint: source.source.manifest.datamodelTreeFingerprint,
    datamodelBlobFingerprints: source.source.manifest.datamodelBlobFingerprints,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    decisionsChecksum: checksumSurveyTransformDecisions(decisions),
    policies: decisions.policies,
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  } as unknown as JsonValue),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    sourceAdapter: plan.sourceAdapter,
    coreAssignment: plan.coreAssignment,
    records: plan.records,
    objects: plan.objects,
    actors: plan.actors,
    documents: plan.documents,
    issues: plan.issues,
    counts: plan.counts,
    sourceCounts: plan.sourceCounts,
    lifecycleCounts: plan.lifecycleCounts,
    publicRoutes: plan.publicRoutes,
    legacyRoutes: plan.legacyRoutes,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const surveyBlockers = (plan: SurveyPlan): SurveyPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type SurveyAssignmentVerifier = (input: {
  readonly municipalityId: string
  readonly featureKey: 'survey'
  readonly expected: SurveyPlan['coreAssignment']
}) => Promise<void>

export type SurveyFeatureStateReader = (input: {
  readonly municipalityId: string
  readonly featureKey: 'survey'
}) => Promise<boolean>

export type SurveyActorVerifier = (input: {
  readonly municipalityId: string
  readonly actors: SurveyPlan['actors']
}) => Promise<void>

export type RunSurveyMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedSurveySourceExport
  readonly decisions: SurveyTransformDecisions
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly assignmentVerifier?: SurveyAssignmentVerifier | undefined
  readonly featureStateReader?: SurveyFeatureStateReader | undefined
  readonly actorVerifier?: SurveyActorVerifier | undefined
  readonly routeInventoryReader?:
    | (() => Promise<SurveyRouteInventory>)
    | undefined
  readonly objectTransfer?: SurveyObjectTransfer | undefined
  readonly targetOptions?:
    | Omit<
        PostgresSurveyTargetOptions,
        | 'auditEventId'
        | 'auditOccurredAt'
        | 'featureEnabled'
        | 'sourceVersion'
        | 'coreAssignmentId'
        | 'sourceInventoryChecksum'
        | 'objectInventoryChecksum'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    SurveyPlanRecord,
    SurveyMigrationValue
  >['diagnostics']
}

const materializePlan = (
  manifest: MigrationManifest,
  plan: SurveyPlan,
): readonly MigrationRecord<SurveyMigrationValue>[] =>
  plan.records.map((prepared) => ({
    ...prepared,
    mappingKey: createLegacyMappingKey(manifest, prepared.identity),
    targetId: createDeterministicTargetId(manifest, prepared.identity),
  }))

const assertApplyPreconditions = async (
  options: RunSurveyMigrationOptions,
  plan: SurveyPlan,
  effectiveManifest: MigrationManifest,
): Promise<Client> => {
  if (
    !options.client ||
    !options.assignmentVerifier ||
    !options.featureStateReader ||
    !options.actorVerifier ||
    !options.routeInventoryReader
  ) {
    throw new SurveyImportError(
      'SURVEY_APPLY_RUNTIME_REQUIRED',
      'Survey apply requires PostgreSQL, Core, feature, actor, and route verifiers',
    )
  }
  await assertSurveyTenantIdentity(
    options.client,
    options.manifest.municipalityId,
  )
  await options.assignmentVerifier({
    municipalityId: options.manifest.municipalityId,
    featureKey: 'survey',
    expected: plan.coreAssignment,
  })
  const enabled = await options.featureStateReader({
    municipalityId: options.manifest.municipalityId,
    featureKey: 'survey',
  })
  if (enabled !== plan.featureEnabled) {
    throw new SurveyImportError(
      'SURVEY_FEATURE_ASSIGNMENT_MISMATCH',
      'Survey target feature state differs from reviewed Core evidence',
    )
  }
  await options.actorVerifier({
    municipalityId: options.manifest.municipalityId,
    actors: plan.actors,
  })
  await assertPostgresSurveyDocuments(
    options.client,
    options.manifest.municipalityId,
    plan.documents,
  )
  await assertFreshSurveyTarget(
    options.client,
    createMigrationScope(effectiveManifest).id,
  )
  return options.client
}

export const runSurveyMigration = async (
  options: RunSurveyMigrationOptions,
) => {
  validateInputs(options.manifest, options.source, options.decisions)
  const plan = buildSurveyPlan({
    source: options.source,
    decisions: options.decisions,
    targetIdFor: (sourceIdentity) =>
      createDeterministicTargetId(options.manifest, sourceIdentity),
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
  const blockers = surveyBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new SurveyImportError(
      'SURVEY_UNRESOLVED_BLOCKERS',
      `Survey apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  const client =
    options.mode === 'apply'
      ? await assertApplyPreconditions(options, plan, effectiveManifest)
      : undefined
  if (options.mode === 'apply' && !options.objectTransfer) {
    throw new SurveyImportError(
      'SURVEY_TARGET_OBJECT_COPIER_REQUIRED',
      'Survey apply requires an exact target object namespace inventory',
    )
  }
  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'survey-migration-audit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresSurveyTarget(client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          sourceVersion: plan.sourceAdapter.version,
          coreAssignmentId: plan.coreAssignment.assignmentId,
          sourceInventoryChecksum: plan.sourceInventoryChecksum,
          objectInventoryChecksum: checksumJson(
            plan.objects as unknown as JsonValue,
          ),
          ...options.targetOptions,
        })
      : previewTarget
  if (options.mode === 'apply') {
    const scope = createMigrationScope(effectiveManifest)
    const checkpoint = await target.checkpoints.read(scope)
    if (checkpoint)
      validateCheckpoint(checkpoint, scope.id, scope.manifestChecksum)
  }
  const objectTransfer = await transferSurveyObjects({
    mode: options.mode,
    objects: plan.objects,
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
  if (options.mode === 'apply') {
    reconciler = createSurveyApplyReconciler({
      client: client as Client,
      plan,
      records: materialized,
      auditEventId,
      auditOccurredAt: options.source.source.manifest.capturedAt,
      objectTransfer,
      objectCopier: (options.objectTransfer as SurveyObjectTransfer).copier,
      objectNamespacePrefix: `originals/${options.manifest.municipalityId}/survey/`,
      featureStateReader: async () =>
        (options.featureStateReader as SurveyFeatureStateReader)({
          municipalityId: options.manifest.municipalityId,
          featureKey: 'survey',
        }),
      routeInventoryReader:
        options.routeInventoryReader as () => Promise<SurveyRouteInventory>,
      actorVerifier: async () =>
        (options.actorVerifier as SurveyActorVerifier)({
          municipalityId: options.manifest.municipalityId,
          actors: plan.actors,
        }),
    })
  } else {
    reconciler = createSurveyPreviewReconciler({ plan, objectTransfer })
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
