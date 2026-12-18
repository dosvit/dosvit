/** Strict, version-aware, one-municipality legacy News importer. */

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
import { buildNewsPlan } from './build-news-plan'
import {
  checksumNewsTransformDecisions,
  type NewsTransformDecisions,
} from './news-decisions'
import { NewsImportError } from './news-error'
import type {
  NewsExecutionIdentity,
  NewsMigrationValue,
  NewsPlan,
  NewsPlanRecord,
} from './news-model'
import {
  type NewsObjectTransfer,
  transferNewsObjects,
} from './news-object-transfer'
import {
  createNewsApplyReconciler,
  createNewsPreviewReconciler,
} from './news-reconciliation'
import type { VerifiedNewsSourceExport } from './news-source'
import type { NewsSourceVersion } from './news-version'
import {
  assertNewsDocumentReferences,
  assertNewsTenantIdentity,
  createPostgresNewsTarget,
  createPostgresNewsTargetInspector,
  type PostgresNewsTargetOptions,
} from './postgres-news-target'

export const newsImporterVersion = 'news/1'
export const newsLegacySystem = 'legacy-news-prisma1'

export type NewsManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: NewsSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createNewsManifest = (
  input: NewsManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'news',
  source: {
    system: newsLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: newsImporterVersion,
  batchSize: input.batchSize ?? 100,
})

const validateInputs = (
  manifest: MigrationManifest,
  source: VerifiedNewsSourceExport,
  decisions: NewsTransformDecisions,
): void => {
  const exported = source.source.manifest
  if (
    manifest.featureKey !== 'news' ||
    manifest.source.system !== newsLegacySystem ||
    manifest.importerVersion !== newsImporterVersion ||
    manifest.executionIdentity !== undefined ||
    manifest.municipalityId !== exported.municipalityId ||
    manifest.source.database !== exported.sourceDatabase ||
    manifest.source.version !== exported.sourceVersion ||
    decisions.municipalityId !== exported.municipalityId ||
    decisions.sourceDatabase !== exported.sourceDatabase ||
    decisions.sourceVersion !== exported.sourceVersion
  ) {
    throw new NewsImportError(
      'NEWS_MANIFEST_SCOPE_MISMATCH',
      'News manifest, decisions, and export do not share one scope',
    )
  }
  if (
    manifest.source.exportChecksum !== source.rawChecksum ||
    decisions.sourceExportChecksum !== source.rawChecksum
  ) {
    throw new NewsImportError(
      'NEWS_EXPORT_CHECKSUM_MISMATCH',
      'News export bytes do not match reviewed manifests',
    )
  }
  if (
    decisions.physicalDatabaseFingerprint !==
    exported.physicalDatabaseFingerprint
  ) {
    throw new NewsImportError(
      'NEWS_PHYSICAL_DATABASE_FINGERPRINT_MISMATCH',
      'News decisions do not approve the exported physical database catalog',
    )
  }
}

const createPlanExtractor = (records: readonly NewsPlanRecord[]) => ({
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
      throw new NewsImportError(
        'NEWS_CURSOR_INVALID',
        'News migration cursor is invalid',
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
    readonly sourceRecords: readonly NewsPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<NewsMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('News dry-run must not read a target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('News dry-run must not write target records')
    },
  },
}

const createExecutionIdentity = (
  source: VerifiedNewsSourceExport,
  decisions: NewsTransformDecisions,
  plan: NewsPlan,
): NewsExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'news-transform/v1',
    sourceVersion: source.source.manifest.sourceVersion,
    sourceCommit: source.source.manifest.sourceCommit,
    sourceRootTree: source.source.manifest.sourceRootTree,
    sourceAdapter: plan.sourceAdapter,
    coreAssignment: source.source.manifest.coreAssignment,
    datamodelTreeFingerprint: source.source.manifest.datamodelTreeFingerprint,
    datamodelBlobFingerprints: source.source.manifest.datamodelBlobFingerprints,
    schemaInventoryFingerprint:
      source.source.manifest.schemaInventoryFingerprint,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    decisionsChecksum: checksumNewsTransformDecisions(decisions),
    translationPolicy: 'exactly-one-uk-other-locales-evidence-only',
    lifecyclePolicy: 'active-published-inactive-or-null-draft',
    documentPolicy:
      'temp-and-mirror-set-equality-with-checksummed-exceptions-and-stable-map',
    editorialPolicy: 'one-pin-no-pin-highlight-overlap-reviewed-resolution',
    richTextPolicy: 'allowlisted-tiptap-with-positioned-managed-images-v1',
    objectPolicy: 'verified-byte-precopy-before-ready-metadata-v1',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    sourceAdapter: plan.sourceAdapter,
    coreAssignment: plan.coreAssignment,
    records: plan.records,
    objects: plan.objects,
    documentTargetIds: plan.documentTargetIds,
    issues: plan.issues,
    counts: plan.counts,
    sourceCounts: plan.sourceCounts,
    statusCounts: plan.statusCounts,
    publicRoutes: plan.publicRoutes,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const newsBlockers = (plan: NewsPlan): NewsPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type NewsAssignmentVerifier = (input: {
  readonly municipalityId: string
  readonly featureKey: 'news'
  readonly expected: NewsPlan['coreAssignment']
}) => Promise<void>

export type NewsFeatureStateReader = (input: {
  readonly municipalityId: string
  readonly featureKey: 'news'
}) => Promise<boolean>

export type RunNewsMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedNewsSourceExport
  readonly decisions: NewsTransformDecisions
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly assignmentVerifier?: NewsAssignmentVerifier | undefined
  readonly featureStateReader?: NewsFeatureStateReader | undefined
  readonly publicRoutesReader?: (() => Promise<readonly string[]>) | undefined
  readonly objectTransfer?: NewsObjectTransfer | undefined
  readonly targetOptions?:
    | Omit<
        PostgresNewsTargetOptions,
        | 'auditEventId'
        | 'auditOccurredAt'
        | 'featureEnabled'
        | 'sourceVersion'
        | 'coreAssignmentId'
        | 'sourceInventoryChecksum'
        | 'objectCount'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    NewsPlanRecord,
    NewsMigrationValue
  >['diagnostics']
}

const assertApplyPreconditions = async (
  options: RunNewsMigrationOptions,
  plan: NewsPlan,
): Promise<Client> => {
  if (
    !options.client ||
    !options.assignmentVerifier ||
    !options.featureStateReader ||
    !options.publicRoutesReader
  ) {
    throw new NewsImportError(
      'NEWS_APPLY_RUNTIME_REQUIRED',
      'News apply requires PostgreSQL, Core assignment, feature-state, and route readers',
    )
  }
  try {
    await assertNewsTenantIdentity(
      options.client,
      options.manifest.municipalityId,
    )
  } catch {
    throw new NewsImportError(
      'NEWS_MUNICIPALITY_IDENTITY_MISMATCH',
      'News target is not the reviewed municipality database',
    )
  }
  try {
    await options.assignmentVerifier({
      municipalityId: options.manifest.municipalityId,
      featureKey: 'news',
      expected: plan.coreAssignment,
    })
    const enabled = await options.featureStateReader({
      municipalityId: options.manifest.municipalityId,
      featureKey: 'news',
    })
    if (enabled !== plan.featureEnabled) throw new Error('state mismatch')
  } catch {
    throw new NewsImportError(
      'NEWS_FEATURE_ASSIGNMENT_MISMATCH',
      'News target feature assignment differs from reviewed Core evidence',
    )
  }
  try {
    await assertNewsDocumentReferences(options.client, plan.documentTargetIds)
  } catch {
    throw new NewsImportError(
      'NEWS_DOCUMENT_REFERENCE_MISMATCH',
      'News target does not contain every reviewed Documents reference',
    )
  }
  return options.client
}

export const runNewsMigration = async (options: RunNewsMigrationOptions) => {
  validateInputs(options.manifest, options.source, options.decisions)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildNewsPlan(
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
  const blockers = newsBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new NewsImportError(
      'NEWS_UNRESOLVED_BLOCKERS',
      `News apply is blocked by ${blockers.length} source issue(s)`,
    )
  }

  let client: Client | undefined
  if (options.mode === 'apply') {
    client = await assertApplyPreconditions(options, plan)
  }
  const objectTransfer = await transferNewsObjects({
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
  const target =
    options.mode === 'apply'
      ? createPostgresNewsTarget(client as Client, {
          auditEventId: createDeterministicTargetId(effectiveManifest, {
            entityType: 'news-migration-audit',
            legacyId: 'completed',
          }),
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          sourceVersion: options.source.source.manifest.sourceVersion,
          coreAssignmentId: plan.coreAssignment.assignmentId,
          sourceInventoryChecksum: plan.sourceInventoryChecksum,
          objectCount: plan.objects.length,
          ...options.targetOptions,
        })
      : previewTarget
  const reconciler: MigrationReconciler =
    options.mode === 'apply'
      ? createNewsApplyReconciler(
          createPostgresNewsTargetInspector(client as Client),
          effectiveManifest,
          plan,
          objectTransfer,
          {
            featureEnabled: async () =>
              (options.featureStateReader as NewsFeatureStateReader)({
                municipalityId: options.manifest.municipalityId,
                featureKey: 'news',
              }),
            publicRoutes: options.publicRoutesReader as () => Promise<
              readonly string[]
            >,
            objectCopier: options.objectTransfer?.copier,
          },
        )
      : createNewsPreviewReconciler(plan, objectTransfer)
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
