/**
 * Strict version-aware one-municipality Petitions importer.
 *
 * The importer owns source verification and transformation semantics and ships
 * a municipality-bound PostgreSQL adapter. Reviewed decisions remain mandatory
 * for historical identity and privacy choices.
 */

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
import { buildPetitionsPlan } from './build-petitions-plan'
import {
  checksumPetitionsTransformDecisions,
  type VerifiedPetitionsTransformDecisions,
} from './petitions-decisions'
import { PetitionsImportError } from './petitions-error'
import type {
  PetitionsExecutionIdentity,
  PetitionsMigrationValue,
  PetitionsPlan,
  PetitionsPlanRecord,
} from './petitions-model'
import {
  type PetitionsObjectTransfer,
  transferPetitionsObjects,
} from './petitions-object-transfer'
import {
  createPetitionsApplyReconciler,
  createPetitionsPreviewReconciler,
  type PetitionsTargetInspector,
} from './petitions-reconciliation'
import type { VerifiedPetitionsSourceExport } from './petitions-source'
import type { PetitionsSourceVersion } from './petitions-version'
import {
  assertPetitionsTenantIdentity,
  createPostgresPetitionsInspector,
  createPostgresPetitionsTarget,
} from './postgres-petitions-target'

export const petitionsImporterVersion = 'petitions/1'
export const petitionsLegacySystem = 'legacy-petitions-prisma1'

export type PetitionsManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: PetitionsSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createPetitionsManifest = (
  input: PetitionsManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'petitions',
  source: {
    system: petitionsLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: petitionsImporterVersion,
  batchSize: input.batchSize ?? 250,
})

const validateManifestAndInputs = (
  manifest: MigrationManifest,
  source: VerifiedPetitionsSourceExport,
  decisions: VerifiedPetitionsTransformDecisions,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'petitions' &&
    manifest.source.system === petitionsLegacySystem &&
    manifest.importerVersion === petitionsImporterVersion &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion &&
    decisions.sourceVersion === exported.sourceVersion
  if (!matches) {
    throw new PetitionsImportError(
      'PETITIONS_MANIFEST_SCOPE_MISMATCH',
      'Petitions manifest, decisions, and immutable export do not share one scope',
    )
  }
  if (manifest.source.exportChecksum !== source.rawChecksum) {
    throw new PetitionsImportError(
      'PETITIONS_EXPORT_CHECKSUM_MISMATCH',
      'Petitions export bytes do not match the reviewed manifest',
    )
  }
}

const createPlanExtractor = (records: readonly PetitionsPlanRecord[]) => ({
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
      throw new PetitionsImportError(
        'PETITIONS_CURSOR_INVALID',
        'Petitions migration cursor is invalid',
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
    readonly sourceRecords: readonly PetitionsPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<PetitionsMigrationValue> = {
  ...dryRunOnlyMigrationControls,
  checkpoints: {
    read: async () => {
      throw new Error('Petitions dry-run must not read a target checkpoint')
    },
  },
  loader: {
    commitBatch: async () => {
      throw new Error('Petitions dry-run must not write target rows')
    },
  },
}

const createExecutionIdentity = (
  source: VerifiedPetitionsSourceExport,
  decisions: VerifiedPetitionsTransformDecisions,
  plan: PetitionsPlan,
): PetitionsExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'petitions-transform/v1',
    sourceVersion: source.source.manifest.sourceVersion,
    sourceAdapter: plan.sourceAdapter,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    decisionsChecksum: checksumPetitionsTransformDecisions(decisions),
    timezone: source.source.manifest.sourceTimezone,
    translationPolicy: 'exactly-one-uk-other-locales-evidence-only',
    richTextPolicy: 'tinymce-html-to-tiptap-allowlist-v1',
    actorPolicy: 'reviewed-mapping-no-user-temp-inference',
    privacyPolicy: 'prohibit-author-signature-reviewed-decision',
    deadlinePolicy: 'reviewed-exact-instants-no-duration-reconstruction',
    votePolicy: 'authoritative-rows-reviewed-duplicate-selection',
    historyPolicy: 'immutable-source-events-reviewed-unknown-actor',
    lifecyclePolicy: 'preserve-source-state-no-cutover-transition',
    objectPolicy: 'verified-precopy-before-ready-metadata-v1',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    sourceAdapter: plan.sourceAdapter,
    records: plan.records,
    objects: plan.objects,
    issues: plan.issues,
    counts: plan.counts,
    routes: plan.routes,
    legacyRedirects: plan.legacyRedirects,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const petitionsBlockers = (
  plan: PetitionsPlan,
): PetitionsPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type PetitionsApplyRuntime = {
  readonly assertMunicipality: (input: {
    readonly municipalityId: string
  }) => Promise<void>
  readonly target: MunicipalityMigrationTarget<PetitionsMigrationValue>
  readonly inspector: PetitionsTargetInspector
  readonly platformLegacyRedirectWriter: (
    redirects: readonly PlatformLegacyRedirectPlan[],
  ) => Promise<PlatformLegacyRedirectSyncResult>
}

export type RunPetitionsMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedPetitionsSourceExport
  readonly decisions: VerifiedPetitionsTransformDecisions
  readonly manifest: MigrationManifest
  readonly runtime?: PetitionsApplyRuntime | undefined
  readonly client?: Client | undefined
  readonly platformLegacyRedirectWriter?:
    | ((
        redirects: readonly PlatformLegacyRedirectPlan[],
      ) => Promise<PlatformLegacyRedirectSyncResult>)
    | undefined
  readonly objectTransfer?: PetitionsObjectTransfer | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    PetitionsPlanRecord,
    PetitionsMigrationValue
  >['diagnostics']
}

export const runPetitionsMigration = async (
  options: RunPetitionsMigrationOptions,
) => {
  validateManifestAndInputs(options.manifest, options.source, options.decisions)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildPetitionsPlan(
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
  const blockers = petitionsBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new PetitionsImportError(
      'PETITIONS_UNRESOLVED_BLOCKERS',
      `Petitions apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  const auditEventId = createDeterministicTargetId(options.manifest, {
    entityType: 'petitions-migration-audit',
    legacyId: 'completed',
  })
  const bundledRuntime: PetitionsApplyRuntime | undefined =
    options.client && options.platformLegacyRedirectWriter
      ? {
          assertMunicipality: ({ municipalityId }) =>
            assertPetitionsTenantIdentity(
              options.client as Client,
              municipalityId,
            ),
          target: createPostgresPetitionsTarget(options.client, {
            auditEventId,
            auditOccurredAt: options.source.source.manifest.capturedAt,
            featureEnabled: plan.featureEnabled,
            publicRoutes: plan.routes,
            records: plan.records,
            verifyStoredObject: async ({ targetId, value }) => {
              const object = plan.objects.find(
                ({ target }) => target.objectId === targetId,
              )
              if (!object || !options.objectTransfer?.copier) return false
              const stat = await options.objectTransfer.copier.inspect(
                object.target,
              )
              return (
                stat?.byteSize === value.sizeBytes &&
                stat.sha256 === value.sha256
              )
            },
          }),
          inspector: createPostgresPetitionsInspector(options.client, {
            records: plan.records,
            auditEventId,
          }),
          platformLegacyRedirectWriter: options.platformLegacyRedirectWriter,
        }
      : undefined
  const runtime = options.runtime ?? bundledRuntime
  if (options.mode === 'apply' && !runtime) {
    throw new PetitionsImportError(
      'PETITIONS_APPLY_RUNTIME_REQUIRED',
      'Petitions apply requires a municipality PostgreSQL client or approved persistence adapter',
    )
  }
  if (options.mode === 'apply') {
    try {
      await runtime?.assertMunicipality({
        municipalityId: options.manifest.municipalityId,
      })
    } catch {
      throw new PetitionsImportError(
        'PETITIONS_MUNICIPALITY_IDENTITY_MISMATCH',
        'Petitions target is not the reviewed municipality database',
      )
    }
    const scope = createMigrationScope(effectiveManifest)
    let checkpoint: MigrationCheckpoint | null
    try {
      checkpoint = await (
        runtime as PetitionsApplyRuntime
      ).target.checkpoints.read(scope)
    } catch (error) {
      if (error instanceof MigrationOperationalError) {
        throw error
      }
      throw new PetitionsImportError(
        'PETITIONS_CHECKPOINT_PREFLIGHT_FAILED',
        'Petitions target checkpoint preflight failed',
      )
    }
    if (checkpoint) {
      validateCheckpoint(checkpoint, scope.id, scope.manifestChecksum)
    }
  }
  const objectTransfer = await transferPetitionsObjects({
    mode: options.mode,
    objects: plan.objects,
    ...(options.objectTransfer
      ? {
          reader: options.objectTransfer.reader,
          copier: options.objectTransfer.copier,
        }
      : {}),
  })
  const target =
    options.mode === 'apply'
      ? (runtime as PetitionsApplyRuntime).target
      : previewTarget
  const reconciler: MigrationReconciler =
    options.mode === 'apply'
      ? createPetitionsApplyReconciler(
          effectiveManifest,
          plan,
          objectTransfer,
          (runtime as PetitionsApplyRuntime).inspector,
          options.objectTransfer?.copier,
        )
      : createPetitionsPreviewReconciler(plan, objectTransfer)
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
    options.mode === 'apply' && result.status === 'completed'
      ? await (runtime as PetitionsApplyRuntime).platformLegacyRedirectWriter(
          plan.legacyRedirects,
        )
      : { inserted: 0, updated: 0, unchanged: 0 }
  if (
    legacyRedirects.inserted +
      legacyRedirects.updated +
      legacyRedirects.unchanged !==
    (result.status === 'completed' ? plan.legacyRedirects.length : 0)
  ) {
    throw new PetitionsImportError(
      'PETITIONS_LEGACY_REDIRECT_RECONCILIATION_FAILED',
      'Petitions platform legacy redirect count does not match the immutable plan',
    )
  }
  return {
    plan,
    blockers,
    executionIdentity,
    objectTransfer,
    legacyRedirects,
    result,
  }
}
