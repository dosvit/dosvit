/**
 * One-municipality Services import for the authoritative beta.18 assignment.
 * The complete export is planned before any target mutation or object copy.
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
import { buildServicesPlan } from './build-services-plan'
import {
  assertServicesTargetReferences,
  assertServicesTenantIdentity,
  createPostgresServicesTarget,
  type PostgresServicesTargetOptions,
} from './postgres-services-target'
import { ServicesImportError } from './services-error'
import type {
  ServicesExecutionIdentity,
  ServicesMigrationValue,
  ServicesPlan,
  ServicesPlanRecord,
} from './services-model'
import {
  type ServicesObjectTransfer,
  transferServicesObjects,
} from './services-object-transfer'
import {
  createServicesApplyReconciler,
  createServicesPreviewReconciler,
} from './services-reconciliation'
import type { VerifiedServicesSourceExport } from './services-source'
import type { SupportedServicesSourceVersion } from './services-version'

export const servicesImporterVersion = 'services/1'
export const servicesLegacySystem = 'legacy-services-prisma1'

export type ServicesManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: SupportedServicesSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createServicesManifest = (
  input: ServicesManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'services',
  source: {
    system: servicesLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: servicesImporterVersion,
  batchSize: input.batchSize ?? 250,
})

const validateManifestAndExport = (
  manifest: MigrationManifest,
  source: VerifiedServicesSourceExport,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'services' &&
    manifest.source.system === servicesLegacySystem &&
    manifest.importerVersion === servicesImporterVersion &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion
  if (!matches) {
    throw new ServicesImportError(
      'SERVICES_MANIFEST_SCOPE_MISMATCH',
      'Services manifest does not describe the immutable source export',
    )
  }
  if (manifest.source.exportChecksum !== source.rawChecksum) {
    throw new ServicesImportError(
      'SERVICES_EXPORT_CHECKSUM_MISMATCH',
      'Services export bytes do not match the version-controlled manifest',
    )
  }
}

const createPlanExtractor = (records: readonly ServicesPlanRecord[]) => ({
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
      throw new ServicesImportError(
        'SERVICES_CURSOR_INVALID',
        'Services migration cursor is invalid',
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
    readonly sourceRecords: readonly ServicesPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<ServicesMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('Services dry-run must not read a target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('Services dry-run must not write target records')
    },
  },
}

const createExecutionIdentity = (
  source: VerifiedServicesSourceExport,
  plan: ServicesPlan,
): ServicesExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'services-transform/v1',
    snapshotKind: source.source.manifest.snapshotKind,
    sourceVersion: source.source.manifest.sourceVersion,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    translationPolicy: 'exactly-one-uk-no-unmapped-locales',
    richTextPolicy: 'tinymce-html-to-tiptap-allowlist-v1',
    hierarchyPolicy: 'root-plus-one-subsection-level',
    lifecyclePolicy: 'active-published-inactive-draft',
    relationOrderPolicy: 'exported-created-at-then-id-fallback',
    crossFeaturePolicy: 'reviewed-target-reference-map-no-mirror-copy',
    assetPolicy: 'verified-precopy-before-ready-metadata-v1',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    records: plan.records,
    objects: plan.objects,
    issues: plan.issues,
    counts: plan.counts,
    routes: plan.routes,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const servicesBlockers = (plan: ServicesPlan): ServicesPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type RunServicesMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedServicesSourceExport
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly objectTransfer?: ServicesObjectTransfer | undefined
  readonly targetOptions?:
    | Omit<PostgresServicesTargetOptions, 'auditEventId' | 'auditOccurredAt'>
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    ServicesPlanRecord,
    ServicesMigrationValue
  >['diagnostics']
}

export const runServicesMigration = async (
  options: RunServicesMigrationOptions,
) => {
  validateManifestAndExport(options.manifest, options.source)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildServicesPlan(options.source.source, targetIdFor)
  const executionIdentity = createExecutionIdentity(options.source, plan)
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = servicesBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new ServicesImportError(
      'SERVICES_UNRESOLVED_BLOCKERS',
      `Services apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  if (options.mode === 'apply' && !options.client) {
    throw new ServicesImportError(
      'SERVICES_TENANT_CONNECTION_REQUIRED',
      'Services apply requires an explicit municipality database connection',
    )
  }
  if (options.mode === 'apply') {
    await assertServicesTenantIdentity(
      options.client as Client,
      options.manifest.municipalityId,
    )
    await assertServicesTargetReferences(options.client as Client, plan)
  }
  const objectTransfer = await transferServicesObjects({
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
    entityType: 'services-migration-audit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresServicesTarget(options.client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          ...options.targetOptions,
        })
      : previewTarget
  const reconciler: MigrationReconciler =
    options.mode === 'apply'
      ? createServicesApplyReconciler(
          options.client as Client,
          effectiveManifest,
          plan,
          objectTransfer,
          options.objectTransfer?.copier,
        )
      : createServicesPreviewReconciler(plan, objectTransfer)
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
