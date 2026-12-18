/**
 * Municipality-scoped Static Pages import for the two serving legacy versions.
 *
 * The immutable export is fully characterized before the generic runner is
 * invoked. Apply uses tenant-local tracking so content, mappings, and cursor
 * progress share one PostgreSQL transaction.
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
import { buildStaticPagesPlan } from './build-static-pages-plan'
import {
  assertStaticPagesTenantIdentity,
  createPostgresStaticPagesTarget,
  type PostgresStaticPagesTargetOptions,
} from './postgres-static-pages-target'
import { StaticPagesImportError } from './static-pages-error'
import type {
  StaticPagesExecutionIdentity,
  StaticPagesMigrationValue,
  StaticPagesPlan,
  StaticPagesPlanRecord,
  StaticPagesSourceVersion,
} from './static-pages-model'
import {
  type StaticPagesObjectTransfer,
  transferStaticPagesObjects,
} from './static-pages-object-transfer'
import {
  createStaticPagesApplyReconciler,
  createStaticPagesPreviewReconciler,
} from './static-pages-reconciliation'
import type { VerifiedStaticPagesSourceExport } from './static-pages-source'

export const staticPagesImporterVersion = 'static-pages/2'
export const staticPagesLegacySystem = 'legacy-static-pages-prisma1'

export type StaticPagesManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: StaticPagesSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createStaticPagesManifest = (
  input: StaticPagesManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'static-pages',
  source: {
    system: staticPagesLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: staticPagesImporterVersion,
  batchSize: input.batchSize ?? 500,
})

const validateManifestAndExport = (
  manifest: MigrationManifest,
  source: VerifiedStaticPagesSourceExport,
): void => {
  const sourceManifest = source.source.manifest
  const matches =
    manifest.featureKey === 'static-pages' &&
    manifest.source.system === staticPagesLegacySystem &&
    manifest.importerVersion === staticPagesImporterVersion &&
    manifest.municipalityId === sourceManifest.municipalityId &&
    manifest.source.database === sourceManifest.sourceDatabase &&
    manifest.source.version === sourceManifest.sourceVersion
  if (!matches) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_MANIFEST_SCOPE_MISMATCH',
      'Static Pages manifest does not describe the immutable source export',
    )
  }
  if (manifest.source.exportChecksum !== source.rawChecksum) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_EXPORT_CHECKSUM_MISMATCH',
      'Static Pages export bytes do not match the version-controlled manifest',
    )
  }
}

const createPlanExtractor = (records: readonly StaticPagesPlanRecord[]) => ({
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
      throw new StaticPagesImportError(
        'STATIC_PAGES_CURSOR_INVALID',
        'Static Pages migration cursor is invalid',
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
    readonly sourceRecords: readonly StaticPagesPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<StaticPagesMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('Static Pages dry-run must not read a target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('Static Pages dry-run must not write target records')
    },
  },
}

const createExecutionIdentity = (
  source: VerifiedStaticPagesSourceExport,
  plan: StaticPagesPlan,
): StaticPagesExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'static-pages-transform/v1',
    snapshotKind: source.source.manifest.snapshotKind,
    sourceVersion: source.source.manifest.sourceVersion,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    translationPolicy: 'exactly-one-uk-no-unmapped-locales',
    richTextPolicy: 'tinymce-html-to-tiptap-allowlist-v1',
    nullableBooleanPolicy: 'null-is-false',
    nullableSortPolicy: 'null-is-zero',
    assetPolicy: 'verified-precopy-before-ready-metadata-v2',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    records: plan.records,
    issues: plan.issues,
    counts: plan.counts,
    assets: plan.assets,
  } as unknown as JsonValue),
})

export const staticPagesBlockers = (
  plan: StaticPagesPlan,
): StaticPagesPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type RunStaticPagesMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedStaticPagesSourceExport
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly objectTransfer?: StaticPagesObjectTransfer | undefined
  readonly targetOptions?: PostgresStaticPagesTargetOptions | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    StaticPagesPlanRecord,
    StaticPagesMigrationValue
  >['diagnostics']
}

export const runStaticPagesMigration = async (
  options: RunStaticPagesMigrationOptions,
) => {
  validateManifestAndExport(options.manifest, options.source)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildStaticPagesPlan(options.source.source, targetIdFor)
  const executionIdentity = createExecutionIdentity(options.source, plan)
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = staticPagesBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_UNRESOLVED_BLOCKERS',
      `Static Pages apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  if (options.mode === 'apply' && !options.client) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_TENANT_CONNECTION_REQUIRED',
      'Static Pages apply requires an explicit municipality database connection',
    )
  }
  if (options.mode === 'apply' && plan.objects.length > 0) {
    await assertStaticPagesTenantIdentity(
      options.client as Client,
      options.manifest.municipalityId,
    )
  }
  const objectTransfer = await transferStaticPagesObjects({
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

  const target =
    options.mode === 'apply'
      ? createPostgresStaticPagesTarget(
          options.client as Client,
          options.targetOptions,
        )
      : previewTarget
  const reconciler: MigrationReconciler =
    options.mode === 'apply'
      ? createStaticPagesApplyReconciler(
          options.client as Client,
          effectiveManifest,
          plan,
          objectTransfer,
          options.objectTransfer?.copier,
        )
      : createStaticPagesPreviewReconciler(plan, objectTransfer)
  const result = await runMunicipalityMigration({
    manifest: effectiveManifest,
    mode: options.mode,
    extractor: createPlanExtractor(plan.records),
    transformer: planTransformer,
    target,
    reconciler,
    ...(options.diagnostics ? { diagnostics: options.diagnostics } : {}),
  })
  return {
    plan,
    blockers,
    executionIdentity,
    objectTransfer,
    result,
  }
}
