/** Strict full-snapshot importer for authoritative Documents beta.26. */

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
import type {
  PlatformLegacyRedirectPlan,
  PlatformLegacyRedirectSyncResult,
} from '../platform-legacy-redirects'
import {
  type MunicipalityMigrationOptions,
  runMunicipalityMigration,
} from '../run-municipality-migration'
import { buildDocumentsPlan } from './build-documents-plan'
import { DocumentsLegacyImportError } from './documents-error'
import type {
  DocumentsCoreAssignmentEvidence,
  DocumentsExecutionIdentity,
  DocumentsMigrationValue,
  DocumentsPlan,
  DocumentsPlanRecord,
} from './documents-model'
import {
  type DocumentsObjectTransfer,
  transferDocumentsObjects,
} from './documents-object-transfer'
import {
  createDocumentsApplyReconciler,
  createDocumentsPreviewReconciler,
} from './documents-reconciliation'
import type { VerifiedDocumentsSourceExport } from './documents-source'
import {
  assertDocumentsTargetReady,
  assertDocumentsTargetResponsibleUnits,
  assertDocumentsTenantIdentity,
  createPostgresDocumentsTarget,
  type PostgresDocumentsTargetOptions,
} from './postgres-documents-target'

export const documentsImporterVersion = 'documents/1'
export const documentsLegacySystem = 'legacy-documents-prisma1'

export type DocumentsManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: '0.1.1-beta.26'
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createDocumentsManifest = (
  input: DocumentsManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'documents',
  source: {
    system: documentsLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: documentsImporterVersion,
  batchSize: input.batchSize ?? 250,
})

const validateManifestAndExport = (
  manifest: MigrationManifest,
  source: VerifiedDocumentsSourceExport,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'documents' &&
    manifest.source.system === documentsLegacySystem &&
    manifest.importerVersion === documentsImporterVersion &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion
  if (!matches) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_MANIFEST_SCOPE_MISMATCH',
      'Documents manifest does not describe the immutable export',
    )
  }
  if (manifest.source.exportChecksum !== source.rawChecksum) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_EXPORT_CHECKSUM_MISMATCH',
      'Documents export bytes do not match the reviewed manifest',
    )
  }
}

const createPlanExtractor = (records: readonly DocumentsPlanRecord[]) => ({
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
      throw new DocumentsLegacyImportError(
        'DOCUMENTS_CURSOR_INVALID',
        'Documents migration cursor is invalid',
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
    readonly sourceRecords: readonly DocumentsPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<DocumentsMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('Documents dry-run must not read a target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('Documents dry-run must not write target rows')
    },
  },
}

const createExecutionIdentity = (
  source: VerifiedDocumentsSourceExport,
  plan: DocumentsPlan,
): DocumentsExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'documents-transform/v1',
    snapshotKind: source.source.manifest.snapshotKind,
    coreAssignment: source.source.manifest.coreAssignment,
    sourceVersion: source.source.manifest.sourceVersion,
    sourceCommit: source.source.manifest.sourceCommit,
    sourceRootTree: source.source.manifest.sourceRootTree,
    datamodelTreeFingerprint: source.source.manifest.datamodelTreeFingerprint,
    datamodelBlobFingerprints: source.source.manifest.datamodelBlobFingerprints,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    decisionsChecksum: source.source.manifest.decisionsChecksum,
    timezone: source.source.manifest.sourceTimezone,
    objectStorageArea: source.source.manifest.objectStorageArea,
    objectCutoff: source.source.manifest.objectCutoff,
    translationPolicy: 'exactly-one-uk-no-first-row-fallback-v1',
    lifecyclePolicy: 'active-published-inactive-draft-fileless-exception-v1',
    datePolicy: 'source-instant-to-reviewed-iana-calendar-date-v1',
    governancePolicy: 'scalar-relational-exact-reviewed-normalization-v1',
    responsiblePolicy: 'mirror-external-id-reviewed-target-projection-v1',
    relatedPolicy: source.source.decisions.relatedDocumentsOrientation,
    filePolicy: 'verified-allowlisted-precopy-before-ready-metadata-v1',
    archiveOrderPolicy: 'created-at-then-legacy-id-v1',
    deltaPolicy: 'full-snapshot-only-no-tombstones-v1',
  }),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    coreAssignment: plan.coreAssignment,
    records: plan.records,
    objects: plan.objects,
    issues: plan.issues,
    counts: plan.counts,
    routes: plan.routes,
    legacyRedirects: plan.legacyRedirects,
    governanceDecisions: plan.governanceDecisions,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const documentsBlockers = (
  plan: DocumentsPlan,
): DocumentsPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type DocumentsAssignmentVerifier = (input: {
  readonly municipalityId: string
  readonly featureKey: 'documents'
  readonly expected: DocumentsCoreAssignmentEvidence
}) => Promise<void>

export type RunDocumentsMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedDocumentsSourceExport
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly assignmentVerifier?: DocumentsAssignmentVerifier | undefined
  readonly platformLegacyRedirectWriter?:
    | ((
        redirects: readonly PlatformLegacyRedirectPlan[],
      ) => Promise<PlatformLegacyRedirectSyncResult>)
    | undefined
  readonly objectTransfer?: DocumentsObjectTransfer | undefined
  readonly targetOptions?:
    | Omit<
        PostgresDocumentsTargetOptions,
        'auditEventId' | 'auditOccurredAt' | 'featureEnabled' | 'plan'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    DocumentsPlanRecord,
    DocumentsMigrationValue
  >['diagnostics']
}

export const runDocumentsMigration = async (
  options: RunDocumentsMigrationOptions,
) => {
  validateManifestAndExport(options.manifest, options.source)
  const targetIdFor = (sourceIdentity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, sourceIdentity)
  const plan = buildDocumentsPlan(options.source.source, targetIdFor)
  const executionIdentity = createExecutionIdentity(options.source, plan)
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = documentsBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_UNRESOLVED_BLOCKERS',
      `Documents apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  if (
    options.mode === 'apply' &&
    (!options.client ||
      !options.assignmentVerifier ||
      !options.platformLegacyRedirectWriter)
  ) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_APPLY_RUNTIME_REQUIRED',
      'Documents apply requires tenant/platform PostgreSQL and Core assignment verification',
    )
  }
  if (options.mode === 'apply') {
    try {
      await options.assignmentVerifier?.({
        municipalityId: options.manifest.municipalityId,
        featureKey: 'documents',
        expected: plan.coreAssignment,
      })
    } catch {
      throw new DocumentsLegacyImportError(
        'DOCUMENTS_CORE_ASSIGNMENT_MISMATCH',
        'Target feature assignment differs from authoritative Core evidence',
      )
    }
    const client = options.client as Client
    await assertDocumentsTenantIdentity(client, options.manifest.municipalityId)
    await assertDocumentsTargetReady(
      client,
      `${options.manifest.municipalityId}/documents`,
    )
    await assertDocumentsTargetResponsibleUnits(
      client,
      options.source.source.decisions.responsibleUnits,
    )
  }
  const objectTransfer = await transferDocumentsObjects({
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
    entityType: 'DocumentsMigrationAudit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresDocumentsTarget(options.client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          plan,
          ...options.targetOptions,
        })
      : previewTarget
  const reconciler: MigrationReconciler =
    options.mode === 'apply'
      ? createDocumentsApplyReconciler(
          options.client as Client,
          effectiveManifest,
          plan,
          objectTransfer,
          options.source.source.manifest.capturedAt,
          options.objectTransfer?.copier,
        )
      : createDocumentsPreviewReconciler(plan, objectTransfer)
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
            RunDocumentsMigrationOptions['platformLegacyRedirectWriter']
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
