/**
 * Version-aware one-municipality Links importer.
 *
 * Source catalog, complete records, relations, and transform decisions are
 * fingerprinted before the generic checkpoint runner may mutate PostgreSQL.
 */

import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { dryRunOnlyMigrationControls } from '../dry-run-migration-target'
import { createDeterministicTargetId } from '../migration-identity'
import type { MigrationManifest } from '../migration-manifest'
import type { JsonValue, MunicipalityMigrationTarget } from '../migration-model'
import {
  type MunicipalityMigrationOptions,
  runMunicipalityMigration,
} from '../run-municipality-migration'
import { buildLinksPlan } from './build-links-plan'
import { LinksImportError } from './links-error'
import type {
  LinksExecutionIdentity,
  LinksMigrationValue,
  LinksPlan,
  LinksPlanRecord,
} from './links-model'
import {
  createLinksApplyReconciler,
  createLinksPreviewReconciler,
} from './links-reconciliation'
import type { VerifiedLinksSourceExport } from './links-source'
import type { SupportedLinksSourceVersion } from './links-version'
import {
  assertLinksTenantIdentity,
  createPostgresLinksTarget,
  type PostgresLinksTargetOptions,
} from './postgres-links-target'

export const linksImporterVersion = 'links/1'
export const linksLegacySystem = 'legacy-links-prisma1'

export type LinksManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: SupportedLinksSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createLinksManifest = (
  input: LinksManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'links',
  source: {
    system: linksLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: linksImporterVersion,
  batchSize: input.batchSize ?? 250,
})

const validateManifestAndExport = (
  manifest: MigrationManifest,
  source: VerifiedLinksSourceExport,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'links' &&
    manifest.source.system === linksLegacySystem &&
    manifest.importerVersion === linksImporterVersion &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion
  if (!matches) {
    throw new LinksImportError(
      'LINKS_MANIFEST_SCOPE_MISMATCH',
      'Links manifest does not describe the immutable export',
    )
  }
  if (manifest.source.exportChecksum !== source.rawChecksum) {
    throw new LinksImportError(
      'LINKS_EXPORT_CHECKSUM_MISMATCH',
      'Links export bytes do not match the reviewed manifest',
    )
  }
}

const createPlanExtractor = (records: readonly LinksPlanRecord[]) => ({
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
      throw new LinksImportError(
        'LINKS_CURSOR_INVALID',
        'Links migration cursor is invalid',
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
    readonly sourceRecords: readonly LinksPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<LinksMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('Links dry-run must not read a target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('Links dry-run must not write target rows')
    },
  },
}

const createExecutionIdentity = (
  source: VerifiedLinksSourceExport,
  plan: LinksPlan,
): LinksExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'links-transform/v1',
    snapshotKind: source.source.manifest.snapshotKind,
    sourceVersion: source.source.manifest.sourceVersion,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    translationPolicy: 'exactly-one-uk-other-locales-evidence-only',
    lifecyclePolicy: 'active-visible-inactive-retained',
    urlPolicy: 'absolute-http-https-no-credentials',
    colorPolicy: 'exact-reviewed-dosvit-token',
    orderingPolicy: 'source-created-at-then-deterministic-target-id',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    records: plan.records,
    issues: plan.issues,
    counts: plan.counts,
    routes: plan.routes,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const linksBlockers = (plan: LinksPlan): LinksPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type RunLinksMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedLinksSourceExport
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly targetOptions?:
    | Omit<
        PostgresLinksTargetOptions,
        'auditEventId' | 'auditOccurredAt' | 'featureEnabled'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    LinksPlanRecord,
    LinksMigrationValue
  >['diagnostics']
}

export const runLinksMigration = async (options: RunLinksMigrationOptions) => {
  validateManifestAndExport(options.manifest, options.source)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildLinksPlan(options.source.source, targetIdFor)
  const executionIdentity = createExecutionIdentity(options.source, plan)
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = linksBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new LinksImportError(
      'LINKS_UNRESOLVED_BLOCKERS',
      `Links apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  if (options.mode === 'apply' && !options.client) {
    throw new LinksImportError(
      'LINKS_TENANT_CONNECTION_REQUIRED',
      'Links apply requires a municipality database connection',
    )
  }
  if (options.mode === 'apply') {
    await assertLinksTenantIdentity(
      options.client as Client,
      options.manifest.municipalityId,
    )
  }

  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'links-migration-audit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresLinksTarget(options.client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          ...options.targetOptions,
        })
      : previewTarget
  const reconciler =
    options.mode === 'apply'
      ? createLinksApplyReconciler(
          options.client as Client,
          effectiveManifest,
          plan,
        )
      : createLinksPreviewReconciler(plan)
  const result = await runMunicipalityMigration({
    manifest: effectiveManifest,
    mode: options.mode,
    extractor: createPlanExtractor(plan.records),
    transformer: planTransformer,
    target,
    reconciler,
    ...(options.diagnostics ? { diagnostics: options.diagnostics } : {}),
  })
  return { plan, blockers, executionIdentity, result }
}
