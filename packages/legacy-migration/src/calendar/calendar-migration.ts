/** Strict beta.20 one-municipality Calendar importer. */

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
import type {
  PlatformLegacyRedirectPlan,
  PlatformLegacyRedirectSyncResult,
} from '../platform-legacy-redirects'
import {
  type MunicipalityMigrationOptions,
  runMunicipalityMigration,
} from '../run-municipality-migration'
import { buildCalendarPlan } from './build-calendar-plan'
import {
  type CalendarTransformDecisions,
  checksumCalendarTransformDecisions,
} from './calendar-decisions'
import { CalendarImportError } from './calendar-error'
import type {
  CalendarExecutionIdentity,
  CalendarMigrationValue,
  CalendarPlan,
  CalendarPlanRecord,
  CalendarReferenceRequirement,
} from './calendar-model'
import {
  type CalendarObjectTransfer,
  transferCalendarObjects,
} from './calendar-object-transfer'
import {
  createCalendarApplyReconciler,
  createCalendarPreviewReconciler,
} from './calendar-reconciliation'
import type { VerifiedCalendarSourceExport } from './calendar-source'
import type { CalendarSourceVersion } from './calendar-version'
import {
  assertCalendarTenantIdentity,
  assertFreshCalendarTarget,
  assertPostgresCalendarReferences,
  createPostgresCalendarTarget,
  type PostgresCalendarTargetOptions,
} from './postgres-calendar-target'

export const calendarImporterVersion = 'calendar/1'
export const calendarLegacySystem = 'legacy-calendar-prisma1'

export type CalendarManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: CalendarSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createCalendarManifest = (
  input: CalendarManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'calendar',
  source: {
    system: calendarLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: calendarImporterVersion,
  batchSize: input.batchSize ?? 100,
})

const validateInputs = (
  manifest: MigrationManifest,
  source: VerifiedCalendarSourceExport,
  decisions: CalendarTransformDecisions,
): void => {
  const exported = source.source.manifest
  if (
    manifest.featureKey !== 'calendar' ||
    manifest.source.system !== calendarLegacySystem ||
    manifest.importerVersion !== calendarImporterVersion ||
    manifest.executionIdentity !== undefined ||
    manifest.municipalityId !== exported.municipalityId ||
    manifest.source.database !== exported.sourceDatabase ||
    manifest.source.version !== exported.sourceVersion ||
    decisions.municipalityId !== exported.municipalityId ||
    decisions.sourceDatabase !== exported.sourceDatabase ||
    decisions.sourceVersion !== exported.sourceVersion
  ) {
    throw new CalendarImportError(
      'CALENDAR_MANIFEST_SCOPE_MISMATCH',
      'Calendar manifest, decisions, and immutable export do not share one scope',
    )
  }
  if (
    manifest.source.exportChecksum !== source.rawChecksum ||
    decisions.sourceExportChecksum !== source.rawChecksum
  ) {
    throw new CalendarImportError(
      'CALENDAR_EXPORT_CHECKSUM_MISMATCH',
      'Calendar export bytes do not match the reviewed manifests',
    )
  }
  if (
    decisions.physicalDatabaseFingerprint !==
      exported.physicalDatabaseFingerprint ||
    decisions.sourceTimezone !== exported.sourceTimezone ||
    decisions.mysqlSessionTimeZone !== exported.mysqlSessionTimeZone
  ) {
    throw new CalendarImportError(
      'CALENDAR_SOURCE_REVIEW_MISMATCH',
      'Calendar physical schema or timezone evidence differs from reviewed decisions',
    )
  }
}

const createPlanExtractor = (records: readonly CalendarPlanRecord[]) => ({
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
      throw new CalendarImportError(
        'CALENDAR_CURSOR_INVALID',
        'Calendar migration cursor is invalid',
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
    readonly sourceRecords: readonly CalendarPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<CalendarMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('Calendar dry-run must not read a target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('Calendar dry-run must not write target rows')
    },
  },
}

const createExecutionIdentity = (
  source: VerifiedCalendarSourceExport,
  decisions: CalendarTransformDecisions,
  plan: CalendarPlan,
): CalendarExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'calendar-transform/v1',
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
    decisionsChecksum: checksumCalendarTransformDecisions(decisions),
    translationPolicy: decisions.policies.translation,
    timestampPolicy: decisions.policies.mysqlDateTime,
    lifecyclePolicy: decisions.policies.visibility,
    organizerPolicy: decisions.policies.organizer,
    orderingPolicy: {
      gallery: decisions.policies.galleryOrder,
      attachments: decisions.policies.attachmentOrder,
    },
    richTextPolicy: decisions.policies.richText,
    objectPolicy: decisions.policies.media,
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
    mediaCounts: plan.mediaCounts,
    organizerCounts: plan.organizerCounts,
    publicRoutes: plan.publicRoutes,
    legacyRedirects: plan.legacyRedirects,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const calendarBlockers = (plan: CalendarPlan): CalendarPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type CalendarAssignmentVerifier = (input: {
  readonly municipalityId: string
  readonly featureKey: 'calendar'
  readonly expected: CalendarPlan['coreAssignment']
}) => Promise<void>

export type CalendarFeatureStateReader = (input: {
  readonly municipalityId: string
  readonly featureKey: 'calendar'
}) => Promise<boolean>

export type CalendarTerritorialUnitVerifier = (input: {
  readonly municipalityId: string
  readonly references: readonly Extract<
    CalendarReferenceRequirement,
    { readonly kind: 'territorial-unit' }
  >[]
}) => Promise<void>

export type RunCalendarMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedCalendarSourceExport
  readonly decisions: CalendarTransformDecisions
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly assignmentVerifier?: CalendarAssignmentVerifier | undefined
  readonly featureStateReader?: CalendarFeatureStateReader | undefined
  readonly territorialUnitVerifier?: CalendarTerritorialUnitVerifier | undefined
  readonly publicRoutesReader?: (() => Promise<readonly string[]>) | undefined
  readonly platformLegacyRedirectWriter?:
    | ((
        redirects: readonly PlatformLegacyRedirectPlan[],
      ) => Promise<PlatformLegacyRedirectSyncResult>)
    | undefined
  readonly objectTransfer?: CalendarObjectTransfer | undefined
  readonly targetOptions?:
    | Omit<
        PostgresCalendarTargetOptions,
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
    CalendarPlanRecord,
    CalendarMigrationValue
  >['diagnostics']
}

const materializePlan = (
  manifest: MigrationManifest,
  plan: CalendarPlan,
): readonly MigrationRecord<CalendarMigrationValue>[] =>
  plan.records.map((prepared) => ({
    ...prepared,
    mappingKey: createLegacyMappingKey(manifest, prepared.identity),
    targetId: createDeterministicTargetId(manifest, prepared.identity),
  }))

const assertApplyPreconditions = async (
  options: RunCalendarMigrationOptions,
  plan: CalendarPlan,
  effectiveManifest: MigrationManifest,
): Promise<Client> => {
  if (
    !options.client ||
    !options.assignmentVerifier ||
    !options.featureStateReader ||
    !options.territorialUnitVerifier ||
    !options.publicRoutesReader ||
    !options.platformLegacyRedirectWriter
  ) {
    throw new CalendarImportError(
      'CALENDAR_APPLY_RUNTIME_REQUIRED',
      'Calendar apply requires tenant/platform PostgreSQL, Core assignment, feature-state, geography, and route readers',
    )
  }
  await assertCalendarTenantIdentity(
    options.client,
    options.manifest.municipalityId,
  )
  await options.assignmentVerifier({
    municipalityId: options.manifest.municipalityId,
    featureKey: 'calendar',
    expected: plan.coreAssignment,
  })
  const enabled = await options.featureStateReader({
    municipalityId: options.manifest.municipalityId,
    featureKey: 'calendar',
  })
  if (enabled !== plan.featureEnabled) {
    throw new CalendarImportError(
      'CALENDAR_FEATURE_ASSIGNMENT_MISMATCH',
      'Calendar target feature state differs from reviewed Core evidence',
    )
  }
  await assertPostgresCalendarReferences(
    options.client,
    options.manifest.municipalityId,
    plan.references,
  )
  await options.territorialUnitVerifier({
    municipalityId: options.manifest.municipalityId,
    references: plan.references.filter(
      (
        reference,
      ): reference is Extract<
        CalendarReferenceRequirement,
        { readonly kind: 'territorial-unit' }
      > => reference.kind === 'territorial-unit',
    ),
  })
  await assertFreshCalendarTarget(
    options.client,
    createMigrationScope(effectiveManifest).id,
  )
  return options.client
}

export const runCalendarMigration = async (
  options: RunCalendarMigrationOptions,
) => {
  validateInputs(options.manifest, options.source, options.decisions)
  const plan = buildCalendarPlan({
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
  const blockers = calendarBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new CalendarImportError(
      'CALENDAR_UNRESOLVED_BLOCKERS',
      `Calendar apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  const client =
    options.mode === 'apply'
      ? await assertApplyPreconditions(options, plan, effectiveManifest)
      : undefined
  const applyObjectTransfer =
    options.mode === 'apply' ? options.objectTransfer : undefined
  if (options.mode === 'apply' && !applyObjectTransfer) {
    throw new CalendarImportError(
      'CALENDAR_TARGET_OBJECT_COPIER_REQUIRED',
      'Calendar apply requires an exact target object namespace inventory',
    )
  }
  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'calendar-migration-audit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresCalendarTarget(client as Client, {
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
    if (checkpoint) {
      validateCheckpoint(checkpoint, scope.id, scope.manifestChecksum)
    }
  }
  const objectTransfer = await transferCalendarObjects({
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
  if (applyObjectTransfer) {
    reconciler = createCalendarApplyReconciler({
      client: client as Client,
      plan,
      records: materialized,
      auditEventId,
      auditOccurredAt: options.source.source.manifest.capturedAt,
      objectTransfer,
      objectCopier: applyObjectTransfer.copier,
      objectNamespacePrefix: `originals/${options.manifest.municipalityId}/calendar/`,
      featureStateReader: async () =>
        (options.featureStateReader as CalendarFeatureStateReader)({
          municipalityId: options.manifest.municipalityId,
          featureKey: 'calendar',
        }),
      publicRoutesReader: options.publicRoutesReader as () => Promise<
        readonly string[]
      >,
    })
  } else {
    reconciler = createCalendarPreviewReconciler({ plan, objectTransfer })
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
  const legacyRedirects =
    options.mode === 'apply'
      ? await (
          options.platformLegacyRedirectWriter as NonNullable<
            RunCalendarMigrationOptions['platformLegacyRedirectWriter']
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
