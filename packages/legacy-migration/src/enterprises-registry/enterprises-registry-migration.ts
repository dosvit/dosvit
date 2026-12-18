/**
 * Version-aware one-municipality Enterprises Registry importer.
 *
 * The immutable source graph, reviewed cross-feature decisions, repository
 * schema identity, and object bytes are verified before PostgreSQL writes.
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
import { buildEnterprisesRegistryPlan } from './build-enterprises-registry-plan'
import {
  checksumEnterprisesRegistryTransformDecisions,
  type EnterprisesRegistryTransformDecisions,
} from './enterprises-registry-decisions'
import { EnterprisesRegistryImportError } from './enterprises-registry-error'
import type {
  EnterprisesRegistryExecutionIdentity,
  EnterprisesRegistryMigrationValue,
  EnterprisesRegistryPlan,
  EnterprisesRegistryPlanRecord,
} from './enterprises-registry-model'
import {
  type EnterprisesRegistryObjectTransfer,
  transferEnterprisesRegistryObjects,
} from './enterprises-registry-object-transfer'
import {
  createEnterprisesRegistryApplyReconciler,
  createEnterprisesRegistryPreviewReconciler,
} from './enterprises-registry-reconciliation'
import type { VerifiedEnterprisesRegistrySourceExport } from './enterprises-registry-source'
import type { EnterprisesRegistrySourceVersion } from './enterprises-registry-version'
import {
  assertEnterprisesRegistryDocumentReferences,
  assertEnterprisesRegistryTenantIdentity,
  createPostgresEnterprisesRegistryTarget,
  createPostgresEnterprisesRegistryTargetInspector,
  type PostgresEnterprisesRegistryTargetOptions,
} from './postgres-enterprises-registry-target'

export const enterprisesRegistryImporterVersion = 'enterprises-registry/1'
export const enterprisesRegistryLegacySystem =
  'legacy-enterprises-registry-prisma1'

export type EnterprisesRegistryManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: EnterprisesRegistrySourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createEnterprisesRegistryManifest = (
  input: EnterprisesRegistryManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'enterprises-registry',
  source: {
    system: enterprisesRegistryLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: enterprisesRegistryImporterVersion,
  batchSize: input.batchSize ?? 100,
})

const validateInputs = (
  manifest: MigrationManifest,
  source: VerifiedEnterprisesRegistrySourceExport,
  decisions: EnterprisesRegistryTransformDecisions,
): void => {
  const exported = source.source.manifest
  if (
    manifest.featureKey !== 'enterprises-registry' ||
    manifest.source.system !== enterprisesRegistryLegacySystem ||
    manifest.importerVersion !== enterprisesRegistryImporterVersion ||
    manifest.executionIdentity !== undefined ||
    manifest.municipalityId !== exported.municipalityId ||
    manifest.source.database !== exported.sourceDatabase ||
    manifest.source.version !== exported.sourceVersion ||
    decisions.municipalityId !== exported.municipalityId ||
    decisions.sourceDatabase !== exported.sourceDatabase ||
    decisions.sourceVersion !== exported.sourceVersion
  ) {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_MANIFEST_SCOPE_MISMATCH',
      'Enterprises Registry manifest, decisions, and export do not share one scope',
    )
  }
  if (
    manifest.source.exportChecksum !== source.rawChecksum ||
    decisions.sourceExportChecksum !== source.rawChecksum
  ) {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_EXPORT_CHECKSUM_MISMATCH',
      'Enterprises Registry export bytes do not match reviewed manifests',
    )
  }
}

const createPlanExtractor = (
  records: readonly EnterprisesRegistryPlanRecord[],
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
      throw new EnterprisesRegistryImportError(
        'ENTERPRISES_REGISTRY_CURSOR_INVALID',
        'Enterprises Registry migration cursor is invalid',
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
    readonly sourceRecords: readonly EnterprisesRegistryPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<EnterprisesRegistryMigrationValue> =
  {
    ...dryRunOnlyMigrationControls,
    checkpoints: {
      read: async () => {
        throw new Error(
          'Enterprises Registry dry-run must not read a target checkpoint',
        )
      },
    },
    loader: {
      commitBatch: async () => {
        throw new Error(
          'Enterprises Registry dry-run must not write target records',
        )
      },
    },
  }

const createExecutionIdentity = (
  source: VerifiedEnterprisesRegistrySourceExport,
  decisions: EnterprisesRegistryTransformDecisions,
  plan: EnterprisesRegistryPlan,
): EnterprisesRegistryExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'enterprises-registry-transform/v1',
    sourceVersion: source.source.manifest.sourceVersion,
    sourceCommit: source.source.manifest.sourceCommit,
    coreAssignment: source.source.manifest.coreAssignment,
    datamodelTreeFingerprint: source.source.manifest.datamodelTreeFingerprint,
    schemaInventoryFingerprint:
      source.source.manifest.schemaInventoryFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    decisionsChecksum: checksumEnterprisesRegistryTransformDecisions(decisions),
    translationPolicy: 'exactly-one-uk-other-locales-evidence-only',
    lifecyclePolicy: 'active-published-at-created-inactive-unpublished',
    dictionaryPolicy: 'explicit-display-no-null-inference',
    schedulePolicy: 'label-or-day-name-working-and-optional-break-v1',
    territorialPolicy: 'reviewed-core-id-to-platform-uuid',
    documentsPolicy: 'mirror-and-temp-set-equality-reviewed-id-map',
    assetPolicy: 'verified-byte-precopy-before-ready-metadata-v1',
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
    publicRoutes: plan.publicRoutes,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const enterprisesRegistryBlockers = (
  plan: EnterprisesRegistryPlan,
): EnterprisesRegistryPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type EnterprisesRegistryAssignmentVerifier = (input: {
  readonly municipalityId: string
  readonly featureKey: 'enterprises-registry'
  readonly expected: EnterprisesRegistryPlan['coreAssignment']
}) => Promise<void>

export type EnterprisesRegistryTerritorialUnitValidator = {
  readonly findMissing: (
    municipalityId: string,
    targetIds: readonly string[],
  ) => Promise<readonly string[]>
}

export type RunEnterprisesRegistryMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedEnterprisesRegistrySourceExport
  readonly decisions: EnterprisesRegistryTransformDecisions
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly assignmentVerifier?:
    | EnterprisesRegistryAssignmentVerifier
    | undefined
  readonly territorialUnitValidator?:
    | EnterprisesRegistryTerritorialUnitValidator
    | undefined
  readonly objectTransfer?: EnterprisesRegistryObjectTransfer | undefined
  readonly targetOptions?:
    | Omit<
        PostgresEnterprisesRegistryTargetOptions,
        | 'auditEventId'
        | 'auditOccurredAt'
        | 'featureEnabled'
        | 'sourceVersion'
        | 'coreAssignmentId'
        | 'sourceInventoryChecksum'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    EnterprisesRegistryPlanRecord,
    EnterprisesRegistryMigrationValue
  >['diagnostics']
}

export const runEnterprisesRegistryMigration = async (
  options: RunEnterprisesRegistryMigrationOptions,
) => {
  validateInputs(options.manifest, options.source, options.decisions)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildEnterprisesRegistryPlan(
    options.source.source,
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
  const blockers = enterprisesRegistryBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_UNRESOLVED_BLOCKERS',
      `Enterprises Registry apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  if (
    options.mode === 'apply' &&
    (!options.client ||
      !options.assignmentVerifier ||
      !options.territorialUnitValidator)
  ) {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_APPLY_RUNTIME_REQUIRED',
      'Enterprises Registry apply requires tenant PostgreSQL, Core assignment verification, and platform territorial validation',
    )
  }
  if (options.mode === 'apply') {
    try {
      await options.assignmentVerifier?.({
        municipalityId: options.manifest.municipalityId,
        featureKey: 'enterprises-registry',
        expected: plan.coreAssignment,
      })
    } catch {
      throw new EnterprisesRegistryImportError(
        'ENTERPRISES_REGISTRY_CORE_ASSIGNMENT_MISMATCH',
        'Target feature assignment differs from authoritative Core evidence',
      )
    }
    await assertEnterprisesRegistryTenantIdentity(
      options.client as Client,
      options.manifest.municipalityId,
    )
    const territorialIds = plan.references
      .filter(({ kind }) => kind === 'territorial-unit')
      .map(({ targetId }) => targetId)
    const missing = await options.territorialUnitValidator?.findMissing(
      options.manifest.municipalityId,
      territorialIds,
    )
    if (!missing || missing.length > 0) {
      throw new EnterprisesRegistryImportError(
        'ENTERPRISES_REGISTRY_TERRITORIAL_UNIT_MISMATCH',
        'Mapped Enterprises Registry territorial unit is absent from the platform database',
      )
    }
    await assertEnterprisesRegistryDocumentReferences(
      options.client as Client,
      plan.references
        .filter(({ kind }) => kind === 'document')
        .map(({ targetId }) => targetId),
    )
  }
  const objectTransfer = await transferEnterprisesRegistryObjects({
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
    entityType: 'enterprises-registry-migration-audit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresEnterprisesRegistryTarget(options.client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          sourceVersion: plan.sourceVersion,
          coreAssignmentId: plan.coreAssignment.assignmentId,
          sourceInventoryChecksum: plan.sourceInventoryChecksum,
          ...options.targetOptions,
        })
      : previewTarget
  const reconciler: MigrationReconciler =
    options.mode === 'apply'
      ? createEnterprisesRegistryApplyReconciler(
          createPostgresEnterprisesRegistryTargetInspector(
            options.client as Client,
          ),
          effectiveManifest,
          plan,
          objectTransfer,
          options.objectTransfer?.copier,
        )
      : createEnterprisesRegistryPreviewReconciler(plan, objectTransfer)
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
